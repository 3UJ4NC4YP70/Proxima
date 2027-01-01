/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ─── PROXIMA STARFIELD ──────────────────────────────────────────────────────
 *
 * A second three.js layer for the landing page: a fixed field of stars behind
 * the whole page, so the product's namesake — the nearest star — is present
 * everywhere, not only in the hero's aperture.
 *
 * It is deliberately the *opposite* of the aperture: the aperture is a
 * machined instrument you look at, the starfield is atmosphere you look
 * through. One Points draw call, no geometry, no lights, no shaders beyond a
 * tiny vertex/fragment pair, and it never competes with the aperture for
 * attention (the aperture is opaque-ish and in front; the stars are faint and
 * behind everything).
 *
 * Engineering contract (mirrors aperture-scene.ts):
 *   · Vanilla Three.js, no React in the loop. Mounted from a client component
 *     through a dynamic import, so `three` never enters a server render.
 *   · One owner of the render loop. The loop stops when the tab is hidden and
 *     on disposal.
 *   · Everything it allocates, it disposes.
 *   · Three quality tiers. The `still` tier paints a single frame and never
 *     starts a loop (phones, reduced motion).
 *   · Colours are read from the active theme's CSS variables and re-read on
 *     theme change.
 *   · If WebGL is unavailable, the caller keeps its CSS fallback. The page
 *     never depends on this canvas.
 */

import * as THREE from "three";

export type StarfieldTier = "high" | "medium" | "still";

export type StarfieldController = {
  /** 0 = page at rest, 1 = scrolled a full page. Used for a slow drift. */
  setProgress: (value: number) => void;
  /** Suspends/resumes the render loop (tab visibility / off-screen). */
  setVisible: (visible: boolean) => void;
  /** Releases every GPU resource and listener. */
  dispose: () => void;
};

type StarfieldOptions = {
  tier: StarfieldTier;
  reducedMotion: boolean;
  /** Called once the first frame is on screen and the canvas has faded in. */
  onReady?: () => void;
  onFail?: (reason: string) => void;
};

type TierConfig = {
  stars: number;
  maxPixelRatio: number;
  drift: number;
};

const TIERS: Record<StarfieldTier, TierConfig> = {
  high: { stars: 620, maxPixelRatio: 1.5, drift: 1 },
  medium: { stars: 360, maxPixelRatio: 1.25, drift: 1 },
  still: { stars: 300, maxPixelRatio: 1, drift: 0 },
};

/** Deterministic 0–1 hash so the sky is identical on every visit. */
function hash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

function readThemeColor(name: string, fallback: string): THREE.Color {
  if (typeof window === "undefined") return new THREE.Color(fallback);
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  if (!raw) return new THREE.Color(fallback);
  try {
    const probe = document.createElement("span");
    probe.style.color = raw;
    if (!probe.style.color) return new THREE.Color(fallback);
    document.body.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    probe.remove();
    const channel = resolved.match(/[\d.]+/g);
    if (!channel || channel.length < 3) return new THREE.Color(fallback);
    const toLinear = (v: number) => Math.pow(Number(v) / 255, 2.2);
    return new THREE.Color(toLinear(Number(channel[0])), toLinear(Number(channel[1])), toLinear(Number(channel[2])));
  } catch {
    return new THREE.Color(fallback);
  }
}

const STAR_VERTEX = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uDrift;
  varying float vFade;
  varying float vTwinkle;
  void main() {
    vec3 p = position;
    // A slow, layered drift: the sky barely moves, but it is never static.
    p.x += sin(uTime * 0.02 + aPhase * 1.7) * 0.5 * uDrift;
    p.y += cos(uTime * 0.017 + aPhase * 2.3) * 0.5 * uDrift;
    p.z += sin(uTime * 0.012 + aPhase) * 0.3 * uDrift;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = aSize * uPixelRatio * (320.0 / max(-mv.z, 0.35));
    vFade = smoothstep(14.0, 3.0, -mv.z);
    vTwinkle = 0.6 + 0.4 * sin(uTime * 0.9 + aPhase * 6.2831);
  }
`;

const STAR_FRAGMENT = /* glsl */ `
  precision mediump float;
  uniform vec3 uColour;
  uniform float uOpacity;
  varying float vFade;
  varying float vTwinkle;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float mask = smoothstep(0.5, 0.05, length(d));
    if (mask <= 0.001) discard;
    gl_FragColor = vec4(uColour, mask * vFade * vTwinkle * uOpacity);
  }
`;

/**
 * Mounts the starfield. Returns `null` when WebGL cannot be created — the
 * caller then keeps its CSS composition.
 */
export function mountStarfield(container: HTMLElement, options: StarfieldOptions): StarfieldController | null {
  const config = TIERS[options.tier];

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: false,
      alpha: true,
      powerPreference: "default",
      failIfMajorPerformanceCaveat: false,
    });
  } catch (error) {
    options.onFail?.(error instanceof Error ? error.message : "WebGL unavailable");
    return null;
  }

  const canvas = renderer.domElement;
  renderer.setClearColor(0x000000, 0);
  canvas.style.cssText = "display:block;width:100%;height:100%;opacity:0;transition:opacity 1100ms cubic-bezier(0.16,1,0.3,1)";
  canvas.setAttribute("aria-hidden", "true");
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  // A wide, shallow camera: the field is a backdrop, not a diorama.
  const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 60);
  camera.position.set(0, 0, 9);

  // ── Palette (re-read on theme change) ───────────────────────────────────
  let warm = readThemeColor("--accent", "#e8894f");
  let cool = readThemeColor("--light-rim", "#7f93b0").lerp(new THREE.Color("#8fa6c9"), 0.5);

  // ── The field: one Points, one draw call ───────────────────────────────
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(config.stars * 3);
  const sizes = new Float32Array(config.stars);
  const phases = new Float32Array(config.stars);
  for (let i = 0; i < config.stars; i += 1) {
    const angle = hash(i * 2.3) * Math.PI * 2;
    const radius = 4 + hash(i * 4.1) * 9;
    positions[i * 3] = Math.cos(angle) * radius;
    positions[i * 3 + 1] = (hash(i * 6.7) - 0.5) * 7;
    positions[i * 3 + 2] = -8 + hash(i * 8.9) * 6;
    sizes[i] = 0.01 + hash(i * 1.7) * 0.03;
    phases[i] = hash(i * 9.7) * Math.PI * 2;
  }
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  const material = new THREE.ShaderMaterial({
    vertexShader: STAR_VERTEX,
    fragmentShader: STAR_FRAGMENT,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 },
      uDrift: { value: config.drift },
      uColour: { value: warm.clone().lerp(cool, 0.4) },
      uOpacity: { value: 0.34 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(geometry, material);
  scene.add(stars);

  const disposables: { dispose: () => void }[] = [geometry, material, stars];

  // ── State ──────────────────────────────────────────────────────────────
  let progress = 0;
  let elapsed = 0;
  let visible = true;
  let disposed = false;
  const clock = new THREE.Timer();
  clock.connect(document);

  // ── Sizing ─────────────────────────────────────────────────────────────
  const resize = () => {
    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width === 0 || height === 0) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, config.maxPixelRatio);
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    material.uniforms.uPixelRatio!.value = pixelRatio;
    renderOnce();
  };

  const observer =
    typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => resize());
  observer?.observe(container);

  // ── Theme changes re-colour the sky ───────────────────────────────────
  const applyTheme = () => {
    warm = readThemeColor("--accent", "#e8894f");
    cool = readThemeColor("--light-rim", "#7f93b0").lerp(new THREE.Color("#8fa6c9"), 0.5);
    material.uniforms.uColour!.value.copy(warm).lerp(cool, 0.4);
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

    // A slow parallax drift with scroll, plus a gentle rotation of the field.
    const drift = progress * 1.6;
    stars.rotation.z = drift * 0.05;
    stars.position.y = drift * 0.5;

    material.uniforms.uTime!.value = elapsed;
    renderer.render(scene, camera);
  }

  const loop = () => {
    if (disposed) return;
    clock.update();
    const delta = Math.min(clock.getDelta(), 0.05);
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

  resize();
  if (options.tier === "still") {
    elapsed = 12.4; // a fixed moment in the sky, so the still has life in it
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
      clock.dispose();
      for (const item of disposables) item.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
