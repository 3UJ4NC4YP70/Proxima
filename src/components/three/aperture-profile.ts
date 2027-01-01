/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * The fin profile of the Proxima aperture, in one place.
 *
 * Both the WebGL instrument and the CSS/SVG fallback read from this file, so the
 * still composition is the same object as the live one — an aperture that has
 * been photographed rather than a different ornament.
 */

/** Deterministic 0–1 hash (same constant time function as the scene). */
export function profileHash(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

/**
 * Length of the fin at a given angle (radians), 0–1 domain.
 * Two harmonics plus a little machined variance: legible, never symmetrical.
 */
export function finLengthAt(angle: number, index: number): number {
  return (
    0.34 +
    0.2 * Math.sin(angle * 3 + 0.7) +
    0.11 * Math.sin(angle * 7 - 1.3) +
    0.16 * profileHash(index * 3.7)
  );
}

export const APERTURE = {
  /** Inner radius of the iris, in scene units and in the SVG's 200-unit box. */
  radius: 2.32,
  /** How many fins the still composition draws. */
  fallbackFins: 132,
  /** The accent arc, in radians, and where it starts. */
  arm: { start: Math.PI * 0.32, length: Math.PI * 0.34 },
} as const;
