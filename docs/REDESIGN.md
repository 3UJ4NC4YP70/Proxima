# PROXIMA — the redesign, in detail

This file is the engineering record for the interface redesign (the "master
directive"). It documents what exists in the code now, why each choice was made,
and what was verified — as opposed to what is merely intended.

Everything here is implemented in this repository. No mockups.

---

## 1. The identity, stated plainly

PROXIMA is an instrument, not a chatbot. The interface is built from the material
vocabulary of measuring equipment: plates, hairlines, tick rails, engraved
metadata and exactly one coloured index mark. Nothing glows, nothing floats, and
nothing is a pill.

| Layer | Decision |
| --- | --- |
| Surface | Warm bone `#f6f4f0` (light) / graphite `#0a0b0e` (dark); four materials: `plate`, `raised`, `well`, `glass` (the last used only where translucency is functional: dialog scrims, one sticky header). |
| Accent | One copper `#a8431b` light / `#e8894f` dark. It marks the live signal and the aperture's index arm — nowhere else. |
| Type | Montserrat 450 for UI (variable, preloaded), JetBrains Mono for all metadata at 10–11px with `0.16em` tracking, Instrument Serif for display headlines only. |
| Radii | 3 / 6 / 10 / 18px. Buttons are 6px, cards 10px, panels 18px. No 24px+ rounding anywhere. |
| Motion | One easing curve, `cubic-bezier(0.16, 1, 0.3, 1)`. Entrances 0.4–0.7s, interaction feedback 0.15–0.25s. |
| Density | Every page is a single measured column (`measure` = 46rem in the chat, 62rem on marketing pages) with hairline dividers instead of card grids. |

Theme coverage is unchanged: all 16 palettes still drive the same CSS variables,
and `palettes.test.ts` still enforces ≥7:1 body contrast and ≥4.5:1 for muted,
subtle and accent text in every palette.

### Typography is a system, not a mood

* `display` — Instrument Serif, `leading-[0.94…1.06]`, used once per page for the
  single most important sentence.
* `measure` — 10.5px mono, uppercase-ish, `0.16em` tracking, ever-present
  metadata (counts, coordinates, versions, section numbers). This is the voice
  that makes the product recognisable without the logo.
* Body copy is Montserrat 450 at 14.5–15px / 1.7 and is never centred except in
  the 404 and error states.

---

## 2. The centrepiece: the Proxima Aperture

`src/components/three/aperture-scene.ts` (vanilla Three.js, r188) renders a
mechanical iris of **instanced fins**, not a sphere, orb, brain or particle
cloud:

* **Fins** — one `InstancedMesh` of 132 blades whose length comes from
  `finLengthAt(angle, index)` in `aperture-profile.ts` (two harmonics plus a
  deterministic hash). Warm key light from the upper left, cool rim from the
  lower right.
* **Membrane** — a `ShaderMaterial` disc membrane between the fins and the core:
  a thin filament shader with a fresnel edge, an engraved tick ring sampled in
  the fragment shader, and a `uPulse` uniform that decays over ~1s.
* **Index arm** — one copper arc (`var(--accent)`), the only coloured element in
  the scene. It advances with scroll progress.
* **Halo + dust** — a single wide `Points` field with per-particle depth and
  ≤1.2px sizing; no additive bloom, no post-processing pass.
* **Lighting** — one key `DirectionalLight`, one rim, one low `HemisphereLight`,
  no env map (nothing to download) and no shadows (nothing to occlude).

### It degrades into the same object

`aperture-profile.ts` is shared. `brand/aperture-mark.tsx` and the hero's
`ApertureStatic` draw the *same* fin profile as server-rendered SVG, so the mark
used in the chat, the login page and the fallback is visibly the same instrument
— a photograph of it rather than a different ornament. Fin count and hairline
width scale with size so it stays legible at 40px.

### Interaction

* Pointer position tilts the assembly by ±4° (lerped, clamped).
* Hero scroll progress (`gsap/ScrollTrigger`, `scrub: true`) opens the iris and
  advances the index arm. Lenis keeps native scroll authoritative, so
  ScrollTrigger reads the same scroll value as a plain page: there is exactly
  one scroll system, and no hijacking.
* Clicking any `[data-aperture-pulse]` element (the primary CTA) fires a pulse
  through the membrane via a delegated listener.

---

## 3. Performance

Measured on this machine with `node scripts/check-bundle.mjs` after
`npm run build`, compared against a build of the base commit (`adcbb07`) measured
the same way in the same tree:

| Route | Before | After | Budget |
| --- | --- | --- | --- |
| `/` | 217.3 KB | **217.3 KB** | 220 KB |
| `/app` | 147.5 KB | **147.5 KB** | 260 KB |
| `/settings` | 193.2 KB | **193.3 KB** | 200 KB |
| `/skills` | 228.4 KB | **228.5 KB** | 180 KB (over — pre-existing, see §8) |

First-load JavaScript is unchanged within 0.1 KB on every route: the redesign
moved weight out of the critical path rather than into it.

How that is achieved:

* `three` (≈138 KB gzip, one lazy chunk) is imported dynamically inside
  `aperture-stage.tsx`, after an `IntersectionObserver` + `requestIdleCallback`
  gate. Nothing of it is in the first-load bundle.
* `gsap` + `ScrollTrigger` (≈58 KB gzip combined, lazy chunks) are imported in
  the same deferred step, and only for desktop-class tiers.
* **Reduced motion and phone-class devices never fetch the 3D runtime at all** —
  `tier === "still"` returns before the dynamic import, and the server-rendered
  drawing is what they keep.
* Quality tiers: `high` (desktop, >4 cores, DPR capped at 2), `medium`
  (low-core desktop, DPR 1.35, fewer dust particles, no clock-driven tick
  shimmer), `still` (no WebGL).
* The render loop pauses via `IntersectionObserver` when the hero leaves the
  viewport, and on `visibilitychange`. `Timer` is connected to `document` so
  frame deltas do not jump after a tab switch.
* Full disposal on unmount: geometries, materials, shader programs, the
  instanced mesh, `renderer.dispose()`, `forceContextLoss()`, RAF handles,
  ResizeObserver and every listener. A `webglcontextlost` handler falls back to
  the drawing instead of leaving a black rectangle.
* The old landing-page effects that cost real frames are gone: no velocity blur,
  no custom cursor, no `backdrop-filter` on cards, no gradient mesh, no
  magnetic transform on every mousemove. `scroll-fx.tsx` is now a single
  `scaleX` transform on a 1px element.

---

## 4. What changed, page by page

**Landing (`/`)** — rebuilt as a document: asymmetric hero (statement on a
7-column measure, instrument cropped by the right edge), then four numbered
sections with hairline rules and real content — *01 Capabilities* (a ledger of
six jobs the product actually does), *02 Protocol* (how a request travels,
stated in plain language), *03 Live demo* (a real, lazy-mounted demo with
starter prompts wired to the same composer code), *04 FAQ*, then a quiet footer.
No three-column feature grid, no floating icons, no invented statistics or
testimonials — every number on the page is read from `lib/site.ts`.

**Chat (`/app`)** — one measure (46rem) for messages, composer, skeletons and
empty state. Sidebar restyled as a structural rail (no glass, no glow). Message
list uses hairline separation and a 15px accent rail per turn instead of
avatars and bubbles; user turns are the only inverted plate. Composer is a
single plate with an engraved toolbar (`composer-shell` / `composer-light`).
Thinking is shown as a hairline signal with the word *working*, not a bouncing
ellipsis. Code blocks are recessed `well` surfaces with a mono caption rail;
shell blocks keep the real terminal treatment. Empty state is a composition,
not a centred paragraph: aperture mark, one display sentence, three real
starters that send on click (and on Enter).

**Auth (`/login`, `/welcome`)** — two-panel statement layout; the sign-in panel
is a `raised` plate with provider buttons that are unmistakably themselves
(GitHub stays dark, Google stays white). Errors are inline plates, never toasts.

**Settings (`/settings`, `/settings/memory`)** — underline section navigation
instead of pills, `plate` sections, mono eyebrows, display `h1`. All toggles,
fields and destructive flows unchanged.

**Studio (`/studio`), Skills (`/skills`), Admin (`/admin*`), legal, 404 and
error boundaries** — same material language, display headings, no glow. Admin
tables keep their density and their hairlines.

**Theme system** — unchanged architecture (prepaint script, localStorage,
`data-scene`), with the palette catalogue re-tuned for the new materials. All 16
palettes still pass the contrast tests.

---

## 5. Motion

* **Motion (Framer)** for component-level state transitions already in the app.
* **GSAP + ScrollTrigger** for the hero dolly only — one `ScrollTrigger.create()`,
  `scrub: true`, no pins, no scroll-jacking, killed on unmount.
* **Lenis** kept for smooth scrolling on non-media themes only, as before; it
  moves the real scroll position, so ScrollTrigger, `useScroll` and anchor links
  all agree.
* Reveals are CSS `data-reveal` transitions driven by one IntersectionObserver,
  with a no-JS and reduced-motion path that shows everything immediately.

---

## 6. Accessibility

* Landmarks and a skip link on every page; `h1` → `h2` order maintained.
* The canvas is `aria-hidden` and `pointer-events-none`; **no function is
  reachable only through the 3D layer**. The pulse is a bonus on a real link.
* Visible focus everywhere (`:focus-visible` ring, 2px, offset 2px), never
  removed.
* Every interactive surface is ≥44×44px (`tap` utility, `pointer-fine:size-8`
  for mouse-only affordances).
* Reduced motion: the still tier, CSS `motion-reduce` variants and an
  immediately-revealed page.
* Contrast: enforced by tests over every palette.
* Code blocks, tables and metadata keep real semantics; the new decorations are
  `aria-hidden` divs.

---

## 7. Skills installed

Selected (not bulk-copied) from the two researched repositories, into
`.agents/skills/`, with entries recorded in `skills-lock.json`:

* `cesartevisual/threejs-skills` @ `5cfa516` — `threejs-scene`, `-geometry`,
  `-materials`, `-lighting`, `-shaders`, `-particles`, `-animation`,
  `-interaction`, `-performance`, `-accessibility`, `-deployment`, `-debugging`.
* `CloudAI-X/threejs-skills` @ `9dd1234` — `threejs-textures` (the one subject
  the first set treats thinly: colour spaces and render targets).

Deliberately **not** installed: R3F/drei, WebXR, physics, audio, game, GLB
asset-pipeline and exporter skills — none of them apply to this codebase, and
each would add conflicting instructions. The pre-existing project skills
(`frontend-design`, `premium-glass-ui`, `motion-framer`,
`vercel-react-best-practices`, `vercel-react-view-transitions`,
`web-design-guidelines`, `find-skills`) are untouched.

---

## 8. Verification — what was actually run

| Check | Command | Result |
| --- | --- | --- |
| Lint | `npm run lint` | **0 errors**, 3 warnings — all three pre-existing in `scripts/*.mjs` |
| Types | `npm run typecheck` (`tsc --noEmit`) | **clean** |
| Tests (full) | `npx vitest run` | 1085 passed, **2 failed** — both pre-existing (verified failing on the base commit too: `stream-runner.test.ts` "does not turn private reasoning…", `chat-api.test.ts` `/api/skills`) |
| Tests (touched) | `npx vitest run src/components src/lib/theme src/app` | **231/231 pass**, including new suites for the aperture profile, the SVG mark and the empty state |
| Build | `npm run build` | **success**, all routes compiled |
| Bundle budget | `npm run check:bundle` | `/` 217.3/220, `/app` 147.5/260, `/settings` 193.3/200 — same as the base commit. `/skills` 228.5/180 is over, and was already 228.4/180 before any change (its chunk is the icon library, verified by inspecting the route's chunks) |
| SSR | `npm start` + `curl` | `/`, `/login`, `/privacy`, `/terms` return 200 with the display `h1` in the HTML; `/app` correctly redirects to sign-in without a session |

### Limitation, stated honestly

No real-browser screenshots were taken. This sandbox has no Chromium and the
only network hosts reachable are package registries, so neither a Playwright
download nor a headless capture was possible. The verification above is
compilation, typed API contracts, DOM-level component tests and server-rendered
HTML inspection — not a pixel review. The known-risky visual items are listed
in the hand-off notes at the end of the redesign message.

---

## 9. Where the code lives

```
src/components/three/aperture-scene.ts     # the WebGL instrument (vanilla three)
src/components/three/aperture-profile.ts    # shared fin profile (scene + SVG)
src/components/brand/aperture-mark.tsx      # SSR SVG mark, size-aware
src/components/landing/{hero,skills,how-it-works,live-demo,faq}.tsx
src/components/landing/aperture-stage.tsx   # static drawing → lazy WebGL handover
src/components/landing/{scroll-fx,landing-effects,lazy-mount}.tsx
src/components/chat/{sidebar,chat-header,composer,message-item,message-list,empty-state}.tsx
src/app/globals.css                        # tokens, materials, type, utilities
src/app/{page,login,error,not-found}.tsx   # page compositions
.agents/skills/threejs-*                   # the installed 3D skills
skills-lock.json                           # sources + hashes
```
