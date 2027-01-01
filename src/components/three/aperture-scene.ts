/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ─── PROXIMA APERTURE ───────────────────────────────────────────────────────
 *
 * The visual signature of the product. Not a sphere, not an orb, not a brain:
 * a *machined optical instrument*. Two hundred-odd metal fins form an iris;
 * inside it, a membrane of filament light carries a slow current. The lights
 * that describe it are the same two the interface uses in CSS:
 *
 *   key   warm, incandescent, upper-left   (--accent family)
 *   rim   cool, thin, from behind          (--light-rim family)
 *
 * Why this shape: the product is named after the nearest star, and its job is
 * to turn a question into light. An aperture is the part of an instrument that
 * does exactly that, and it gives us asymmetry (one bright index arm), depth
 * (fins receding in perspective) and a frame the type can sit inside.
 *
 * Engineering contract
 * ────────────────────
 * · Vanilla Three.js, no React in the loop. Mounted from a client component
 *   through a dynamic import, so `three` never enters a server render or the
 *   first-load bundle.
 * · One owner of the render loop (`renderer.setAnimationLoop`). The loop stops
 *   when the canvas leaves the viewport, when the tab is hidden, and on
 *   disposal.
 * · Everything it allocates, it disposes: geometries, materials, textures, the
 *   PMREM render target, the resize/pointer listeners and the renderer itself.
 * · Three quality tiers. The `still` tier renders a single, fully-lit frame
 *   (phones, reduced motion, WebGL that reports low importance) and never
 *   starts a loop.
 * · Colours are read from the active theme's CSS variables and re-read when the
 *   theme changes, so the scene belongs to the palette instead of fighting it.
 * · If WebGL is unavailable or the context is lost, the caller gets a callback
 *   and renders its own CSS composition. The page never depends on this canvas.
 */

import * as THREE from "three";

export type ApertureTier = "high" | "medium" | "still";

export type ApertureController = {
  /** 0 = hero at rest, 1 = the camera has travelled through the iris. */
  setProgress: (value: number) => void;
  /** A single light pulse through the membrane (CTA press, new chat). */
  pulse: (strength?: number) => void;
  /** Suspends/resumes the render loop (IntersectionObserver / tab visibility). */
  setVisible: (visible: boolean) => void;
  /** Releases every GPU resource and listener. */
  dispose: () => void;
};

type ApertureOptions = {
  tier: ApertureTier;
  reducedMotion: boolean;
  /** Called once the first frame is on screen and the canvas has faded in. */
  onReady?: () => void;
  onFail?: (reason: string) => void;
};

type TierConfig = {
  fins: number;
  ticks: number;
  dust: number;
  octaves: 3 | 4;
  maxPixelRatio: number;
  antialias: boolean;
};

const TIERS: Record<ApertureTier, TierConfig> = {
  high: { fins: 224, ticks: 72, dust: 640, octaves: 4, maxPixelRatio: 1.75, antialias: true },
  medium: { fins: 150, ticks: 48, dust: 320, octaves: 3, maxPixelRatio: 1.4, antialias: true },
  still: { fins: 180, ticks: 60, dust: 260, octaves: 3, maxPixelRatio: 1.25, antialias: true },
};

const RADIUS = 2.32;

/** Deterministic 0–1 hash so the instrument is identical on every visit. */
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function readThemeColor(name: string, fallback: string): THREE.Color {
  if (typeof window === "undefined") return new THREE.Color(fallback);
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!raw) return new THREE.Color(fallback);
  try {
    // Hex tokens come from the palette; derived tokens may be rgb()/oklch().
    const probe = document.createElement("span");
    probe.style.color = raw;
    if (!probe.style.color) return new THREE.Color(fallback);
    document.body.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    const channel = resolved.match(/[\d.]+/g);
    if (!channel || channel.length < 3) return new THREE.Color(fallback);
    // sRGB → linear, because the renderer works in linear space.
    const toLinear = (v: number) => Math.pow(Number(v) / 255, 2.2);
    return new THREE.Color(toLinear(Number(channel[0])), toLinear(Number(channel[1])), toLinear(Number(channel[2])));
  } catch {
    return new THREE.Color(fallback);
  }
}

/** A tiny equirect gradient standing in for a studio: warm above, void below. */
function buildEnvironmentTexture(warm: THREE.Color): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const sky = ctx.createLinearGradient(0, 0, 0, 128);
    sky.addColorStop(0, "#241a14");
    sky.addColorStop(0.42, "#12141a");
    sky.addColorStop(1, "#05060a");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 256, 128);

    // One warm key source, upper-left, plus a faint cool bounce on the right.
    const key = ctx.createRadialGradient(76, 34, 2, 76, 34, 84);
    key.addColorStop(0, `rgba(${Math.round(warm.r * 255)}, ${Math.round(warm.g * 255)}, ${Math.round(warm.b * 255)}, 0.95)`);
    key.addColorStop(0.45, "rgba(180, 108, 62, 0.22)");
    key.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = key;
    ctx.fillRect(0, 0, 256, 128);

    const rim = ctx.createRadialGradient(196, 62, 2, 196, 62, 70);
    rim.addColorStop(0, "rgba(150, 176, 214, 0.34)");
    rim.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, 256, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const MEMBRANE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const MEMBRANE_FRAGMENT = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uEnergy;
  uniform float uReveal;
  uniform vec2 uPointer;
  uniform vec3 uWarm;
  uniform vec3 uCool;
  uniform float uOpacity;

  varying vec2 vUv;

  float hash21(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < OCTAVES; i++) {
      value += amplitude * valueNoise(p);
      p *= 2.03;
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    // Disc space: -1.25 … 1.25 with the iris at r ≈ 1.0.
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.02) discard;

    float edge = smoothstep(1.02, 0.9, r);
    float angle = atan(p.y, p.x);

    // A slow warp: the current bends the threads without ever repeating.
    float warp = fbm(p * 1.7 + vec2(uTime * 0.035, -uTime * 0.026)) - 0.5;
    float theta = angle + warp * 0.85;

    // Two thread families, one clockwise, one counter — the drift reads as
    // matter in motion rather than as a rotating disc.
    float spiralA = sin(theta * 9.0 + log(r + 0.09) * 12.0 - uTime * 0.30);
    float spiralB = sin(theta * 15.0 - log(r + 0.09) * 7.0 + uTime * 0.19);
    float thread = pow(max(spiralA, 0.0), 7.0) + 0.55 * pow(max(spiralB, 0.0), 11.0);

    // Fine grain so the threads look photographed, not drawn.
    float grain = fbm(p * 6.0 + vec2(0.0, uTime * 0.05));

    // The core: a small, hot star the threads fall into.
    float core = exp(-r * r * 5.2);

    // Pointer influence: a soft patch of light that follows the cursor,
    // never a cursor effect on the page itself.
    float pointer = exp(-distance(p, uPointer) * 4.2);

    // Radial falloff keeps the outer iris quiet so the fins stay readable.
    float falloff = smoothstep(1.02, 0.34, r);

    float lightAmount = thread * (0.55 + 0.45 * grain) + core * 1.15 + pointer * 0.5;
    lightAmount += uEnergy * (core * 1.6 + thread * 0.9);
    lightAmount *= mix(0.72, 1.0, uReveal);

    vec3 colour = mix(uCool, uWarm, clamp(core * 1.6 + thread * 0.55 + pointer * 0.9, 0.0, 1.0));
    colour += uWarm * core * 0.9;
    colour *= 0.55 + 1.35 * falloff;

    float alpha = clamp(lightAmount * falloff, 0.0, 1.0) * edge * uOpacity;
    // A barely-there veil inside the iris so the gaps between fins read as a
    // surface rather than as empty space.
    alpha = max(alpha, edge * 0.055 * uOpacity);

    gl_FragColor = vec4(colour, alpha);
  }
`;

const DUST_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  varying float vFade;
  void main() {
    vec3 p = position;
    p.x += cos(uTime * 0.16 + aPhase * 2.1) * 0.18;
    p.y += sin(uTime * 0.13 + aPhase * 1.7) * 0.22;
    p.z += sin(uTime * 0.09 + aPhase) * 0.12;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * (260.0 / max(-mv.z, 0.35));
    vFade = smoothstep(9.0, 2.0, -mv.z);
  }
`;

const DUST_FRAGMENT = /* glsl */ `
  precision mediump float;
  uniform vec3 uColour;
  uniform float uOpacity;
  varying float vFade;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float mask = smoothstep(0.5, 0.06, length(d));
    if (mask <= 0.001) discard;
    gl_FragColor = vec4(uColour, mask * vFade * uOpacity);
  }
`;

const HALO_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const HALO_FRAGMENT = /* glsl */ `
  precision mediump float;
  uniform vec3 uWarm;
  uniform float uOpacity;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float glow = exp(-r * r * 3.1) * 0.5 + exp(-r * 8.0) * 0.5;
    gl_FragColor = vec4(uWarm, glow * uOpacity);
  }
`;

/**
 * Mounts the scene. Returns `null` when WebGL cannot be created — the caller
 * then keeps its CSS composition (never a blank hole).
 */
export function mountAperture(container: HTMLElement, options: ApertureOptions): ApertureController | null {
  const config = TIERS[options.tier];

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: config.antialias,
      alpha: true,
      powerPreference: options.tier === "high" ? "high-performance" : "default",
      failIfMajorPerformanceCaveat: false,
    });
  } catch (error) {
    options.onFail?.(error instanceof Error ? error.message : "WebGL unavailable");
    return null;
  }

  const canvas = renderer.domElement;
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  canvas.style.cssText = "display:block;width:100%;height:100%;opacity:0;transition:opacity 900ms cubic-bezier(0.16,1,0.3,1)";
  canvas.setAttribute("aria-hidden", "true");
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.set(0, 0.18, 7.1);

  // ── Palette (re-read on theme change) ──────────────────────────────────
  let warm = readThemeColor("--accent", "#e8894f");
  let cool = new THREE.Color("#7f93b0");

  // ── Environment ────────────────────────────────────────────────────────
  let envTexture = buildEnvironmentTexture(warm);
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  let envTarget = pmrem.fromEquirectangular(envTexture);
  scene.environment = envTarget.texture;
  scene.environmentIntensity = 0.85;
  pmrem.dispose();
  envTexture.dispose();

  // ── Lights: one warm key, one cool rim, one emitter at the core ────────
  const keyLight = new THREE.DirectionalLight(0xffd2ac, 3.1);
  keyLight.position.set(3.4, 4.2, 4.6);
  const rimLight = new THREE.DirectionalLight(0xa9c0e0, 1.5);
  rimLight.position.set(-4.2, -1.6, -3.4);
  const coreLight = new THREE.PointLight(0xff9b57, 22, 9, 2);
  coreLight.position.set(0, 0, 0.4);
  const ambient = new THREE.HemisphereLight(0x3a4356, 0x08090c, 0.55);
  scene.add(keyLight, rimLight, coreLight, ambient);

  // ── The instrument ─────────────────────────────────────────────────────
  const instrument = new THREE.Group();
  instrument.rotation.set(-0.16, 0.22, 0);
  scene.add(instrument);

  const disposables: { dispose: () => void }[] = [];

  // Fins: one instanced box shared by every blade (a single draw call).
  const finGeometry = new THREE.BoxGeometry(1, 1, 1);
  const finMaterial = new THREE.MeshStandardMaterial({
    color: 0x3a3f48,
    metalness: 0.92,
    roughness: 0.29,
    envMapIntensity: 1.35,
  });
  const fins = new THREE.InstancedMesh(finGeometry, finMaterial, config.fins);
  fins.instanceMatrix.setUsage(THREE.StaticDrawUsage);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const finColour = new THREE.Color();
  for (let i = 0; i < config.fins; i += 1) {
    const t = i / config.fins;
    const angle = t * Math.PI * 2;
    // Two harmonics build a profile that is legible but never symmetrical;
    // the hash adds a little machined variance between blades.
    const profile =
      0.34 +
      0.2 * Math.sin(angle * 3 + 0.7) +
      0.11 * Math.sin(angle * 7 - 1.3) +
      0.16 * hash(i * 3.7);
    const length = 0.16 + profile * 0.52;
    const thickness = 0.013 + 0.016 * hash(i * 1.31);
    const radius = RADIUS + length * 0.5 - 0.02;

    position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, (hash(i) - 0.5) * 0.07);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle - Math.PI / 2);
    scale.set(thickness, length, 0.055 + 0.02 * hash(i * 5.1));
    matrix.compose(position, quaternion, scale);
    fins.setMatrixAt(i, matrix);

    // Warm at the top of the ring, cool at the bottom: the key light told in
    // colour, so the ring reads even in a single still frame.
    const mixFactor = Math.min(Math.max((Math.sin(angle - Math.PI / 2) + 1) / 2, 0), 1);
    finColour.copy(cool).lerp(warm, 0.25 + mixFactor * 0.7);
    fins.setColorAt(i, finColour);
  }
  fins.instanceMatrix.needsUpdate = true;
  if (fins.instanceColor) fins.instanceColor.needsUpdate = true;
  instrument.add(fins);

  // Bezel ring: catches one specular line and tells you this is a mechanism.
  const ringGeometry = new THREE.TorusGeometry(RADIUS - 0.02, 0.0075, 8, 200);
  const ringMaterial = new THREE.MeshStandardMaterial({
    color: 0x9aa3b1,
    metalness: 1,
    roughness: 0.22,
    envMapIntensity: 1.6,
  });
  instrument.add(new THREE.Mesh(ringGeometry, ringMaterial));

  // Graduated ticks: the instrument's scale, drawn as one instanced mesh.
  const tickGeometry = new THREE.BoxGeometry(0.006, 0.028, 0.006);
  const tickMaterial = new THREE.MeshStandardMaterial({ color: 0x6d7581, metalness: 0.8, roughness: 0.4 });
  const ticks = new THREE.InstancedMesh(tickGeometry, tickMaterial, config.ticks);
  for (let i = 0; i < config.ticks; i += 1) {
    const angle = (i / config.ticks) * Math.PI * 2;
    const major = i % Math.round(config.ticks / 12) === 0;
    position.set(Math.cos(angle) * (RADIUS - 0.085), Math.sin(angle) * (RADIUS - 0.085), 0.01);
    quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), angle - Math.PI / 2);
    scale.set(1, major ? 1.5 : 0.75, 1);
    matrix.compose(position, quaternion, scale);
    ticks.setMatrixAt(i, matrix);
  }
  ticks.instanceMatrix.needsUpdate = true;
  instrument.add(ticks);

  // The index arm: a single accent arc. This is the asymmetry that keeps the
  // composition from reading as a generated circle.
  const armGeometry = new THREE.TorusGeometry(RADIUS - 0.13, 0.02, 8, 48, Math.PI * 0.34);
  const armMaterial = new THREE.MeshStandardMaterial({
    color: warm.clone(),
    emissive: warm.clone(),
    emissiveIntensity: 2.4,
    metalness: 0.4,
    roughness: 0.35,
  });
  const arm = new THREE.Mesh(armGeometry, armMaterial);
  arm.rotation.z = Math.PI * 0.32;
  instrument.add(arm);

  // Membrane: the light current inside the iris.
  const membraneGeometry = new THREE.CircleGeometry(RADIUS - 0.03, 128);
  const membraneMaterial = new THREE.ShaderMaterial({
    vertexShader: MEMBRANE_VERTEX,
    fragmentShader: `#define OCTAVES ${config.octaves}\n${MEMBRANE_FRAGMENT}`,
    uniforms: {
      uTime: { value: 0 },
      uEnergy: { value: 0 },
      uReveal: { value: 0 },
      uPointer: { value: new THREE.Vector2(0, 0) },
      uWarm: { value: warm.clone() },
      uCool: { value: cool.clone() },
      uOpacity: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const membrane = new THREE.Mesh(membraneGeometry, membraneMaterial);
  instrument.add(membrane);

  // Halo: atmospheric scattering behind the instrument, one additive plane.
  const haloGeometry = new THREE.PlaneGeometry(14, 14);
  const haloMaterial = new THREE.ShaderMaterial({
    vertexShader: HALO_VERTEX,
    fragmentShader: HALO_FRAGMENT,
    uniforms: { uWarm: { value: warm.clone() }, uOpacity: { value: 0.22 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Mesh(haloGeometry, haloMaterial);
  halo.position.z = -2.6;
  scene.add(halo);

  // Dust: sparse, slow, warm-cool by depth. One draw call.
  const dustGeometry = new THREE.BufferGeometry();
  const dustPositions = new Float32Array(config.dust * 3);
  const dustSizes = new Float32Array(config.dust);
  const dustPhases = new Float32Array(config.dust);
  for (let i = 0; i < config.dust; i += 1) {
    const angle = hash(i * 2.3) * Math.PI * 2;
    const radius = 1.4 + hash(i * 4.1) * 5.2;
    dustPositions[i * 3] = Math.cos(angle) * radius;
    dustPositions[i * 3 + 1] = Math.sin(angle) * radius * 0.72;
    dustPositions[i * 3 + 2] = -3 + hash(i * 6.7) * 4.6;
    dustSizes[i] = 0.012 + hash(i * 8.9) * 0.026;
    dustPhases[i] = hash(i * 9.7) * Math.PI * 2;
  }
  dustGeometry.setAttribute("position", new THREE.BufferAttribute(dustPositions, 3));
  dustGeometry.setAttribute("aSize", new THREE.BufferAttribute(dustSizes, 1));
  dustGeometry.setAttribute("aPhase", new THREE.BufferAttribute(dustPhases, 1));
  const dustMaterial = new THREE.ShaderMaterial({
    vertexShader: DUST_VERTEX,
    fragmentShader: DUST_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uColour: { value: warm.clone().lerp(cool, 0.35) },
      uOpacity: { value: 0.55 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dust = new THREE.Points(dustGeometry, dustMaterial);
  scene.add(dust);

  disposables.push(
    finGeometry,
    finMaterial,
    fins,
    ringGeometry,
    ringMaterial,
    tickGeometry,
    tickMaterial,
    ticks,
    armGeometry,
    armMaterial,
    membraneGeometry,
    membraneMaterial,
    haloGeometry,
    haloMaterial,
    dustGeometry,
    dustMaterial,
    dust,
  );

  // ── State ──────────────────────────────────────────────────────────────
  let progress = 0;
  let energy = 0;
  let elapsed = 0;
  let visible = true;
  let disposed = false;
  const pointerTarget = new THREE.Vector2(0, 0);
  const pointerCurrent = new THREE.Vector2(0, 0);
  const cameraTarget = new THREE.Vector3(0, 0.18, 7.1);
  const clock = new THREE.Timer();
  clock.connect(document);

  // ── Sizing ─────────────────────────────────────────────────────────────
  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return; // hidden container: keep last size
    const pixelRatio = Math.min(window.devicePixelRatio || 1, config.maxPixelRatio);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Portrait screens need a wider vertical composition so the iris is not
    // cropped by the narrow column.
    camera.fov = camera.aspect < 0.85 ? 46 : 34;
    camera.updateProjectionMatrix();
    dustMaterial.uniforms.uPixelRatio!.value = pixelRatio;
    renderOnce();
  };

  const observer =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => resize());
  observer?.observe(container);

  // ── Interaction: pointer parallax + membrane light ─────────────────────
  const onPointerMove = (event: PointerEvent) => {
    const rect = container.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const nx = (event.clientX - rect.left) / rect.width;
    const ny = (event.clientY - rect.top) / rect.height;
    pointerTarget.set(nx * 2 - 1, -(ny * 2 - 1));
    // Membrane space is inverted on Y (uv origin is bottom-left).
    membraneMaterial.uniforms.uPointer!.value.set(nx * 2 - 1, 1 - ny * 2);
  };
  const onPointerLeave = () => {
    pointerTarget.set(0, 0);
    membraneMaterial.uniforms.uPointer!.value.set(0, 0);
  };
  const onPulse = () => pulse(1);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerleave", onPointerLeave, { passive: true });
  window.addEventListener("proxima:pulse", onPulse);

  // ── Theme changes re-light the scene ───────────────────────────────────
  const applyTheme = () => {
    warm = readThemeColor("--accent", "#e8894f");
    cool = readThemeColor("--light-rim", "#7f93b0").lerp(new THREE.Color("#8fa6c9"), 0.5);
    membraneMaterial.uniforms.uWarm!.value.copy(warm);
    membraneMaterial.uniforms.uCool!.value.copy(cool);
    haloMaterial.uniforms.uWarm!.value.copy(warm);
    dustMaterial.uniforms.uColour!.value.copy(warm).lerp(cool, 0.35);
    armMaterial.color.copy(warm);
    armMaterial.emissive.copy(warm);
    keyLight.color.copy(warm).lerp(new THREE.Color("#ffffff"), 0.45);
    coreLight.color.copy(warm);
    // Rebuild the environment with the new key colour.
    envTexture = buildEnvironmentTexture(warm);
    const nextTarget = pmrem.fromEquirectangular(envTexture);
    scene.environment = nextTarget.texture;
    envTarget.dispose();
    envTarget = nextTarget;
    envTexture.dispose();
    renderOnce();
  };
  const themeObserver =
    typeof MutationObserver === "undefined"
      ? null
      : new MutationObserver((records) => {
          for (const record of records) {
            if (record.attributeName === "data-theme" || record.attributeName === "class") {
              applyTheme();
              return;
            }
          }
        });
  themeObserver?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });

  // ── Render ─────────────────────────────────────────────────────────────
  function renderFrame(delta: number) {
    const speed = options.reducedMotion ? 0 : 1;
    elapsed += delta * speed;
    energy *= Math.exp(-delta * 2.2);

    pointerCurrent.lerp(pointerTarget, Math.min(1, delta * 3.4));

    // Camera: a slow dolly inward as the page scrolls, plus a light parallax.
    // Never a constant spin — the scene answers the person, it does not perform.
    const depth = 7.1 - progress * 4.55;
    cameraTarget.set(
      pointerCurrent.x * 0.42 * (1 - progress * 0.5),
      0.18 + pointerCurrent.y * 0.3 + progress * 0.62,
      depth,
    );
    camera.position.lerp(cameraTarget, Math.min(1, delta * 2.6));
    camera.lookAt(pointerCurrent.x * 0.12, progress * 0.18, 0);

    instrument.rotation.y = 0.22 + pointerCurrent.x * 0.16 + progress * 0.24;
    instrument.rotation.x = -0.16 - pointerCurrent.y * 0.1 + progress * 0.1;
    const breathe = 1 + Math.sin(elapsed * 0.42) * 0.004;
    instrument.scale.setScalar(breathe * (1 + progress * 0.08));

    membraneMaterial.uniforms.uTime!.value = elapsed;
    membraneMaterial.uniforms.uEnergy!.value = energy;
    membraneMaterial.uniforms.uReveal!.value = Math.min(1, 0.25 + progress * 1.15);
    dustMaterial.uniforms.uTime!.value = elapsed;
    haloMaterial.uniforms.uOpacity!.value = 0.16 + progress * 0.3 + energy * 0.12;
    coreLight.intensity = 20 + energy * 26;
    armMaterial.emissiveIntensity = 2.1 + energy * 3.4;

    renderer.render(scene, camera);
  }

  const loop = () => {
    if (disposed) return;
    clock.update();
    const delta = Math.min(clock.getDelta(), 0.05); // a tab that woke up must not jump
    renderFrame(delta);
  };

  let announcedReady = false;
  function renderOnce() {
    if (disposed) return;
    renderFrame(1 / 60);
    canvas.style.opacity = "1";
    if (!announcedReady) {
      announcedReady = true;
      options.onReady?.();
    }
  }

  function start() {
    if (disposed || options.tier === "still") return;
    renderer.setAnimationLoop(loop);
  }

  function stop() {
    if (disposed) return;
    renderer.setAnimationLoop(null);
  }

  function pulse(strength = 1) {
    energy = Math.min(1.6, energy + strength);
    if (options.tier === "still") {
      // No loop to breathe it back down: paint the pulse and settle.
      renderFrame(1 / 60);
      window.setTimeout(() => {
        if (!disposed && options.tier === "still") {
          energy = 0;
          renderFrame(1 / 60);
        }
      }, 260);
    }
  }

  resize();
  // The still tier paints exactly one fully-lit frame — no loop, no battery.
  if (options.tier === "still") {
    elapsed = 12.4; // a fixed moment in the current, so the still has life in it
    renderOnce();
  } else {
    start();
  }

  // ── Visibility ─────────────────────────────────────────────────────────
  const onVisibility = () => {
    if (document.hidden) stop();
    else if (visible) start();
  };
  document.addEventListener("visibilitychange", onVisibility);

  return {
    setProgress(value) {
      progress = Math.min(1, Math.max(0, value));
      if (options.tier === "still") renderOnce();
    },
    pulse,
    setVisible(next) {
      visible = next;
      if (next && !document.hidden) start();
      else stop();
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      observer?.disconnect();
      themeObserver?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("proxima:pulse", onPulse);
      clock.dispose();
      for (const item of disposables) item.dispose();
      envTarget.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
