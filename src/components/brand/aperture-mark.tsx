/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { APERTURE, finLengthAt } from "@/components/three/aperture-profile";

/**
 * The aperture as a mark: the same instrument the hero renders in WebGL, drawn
 * as a small SVG. It is used where a 3D scene would be wasteful (the empty
 * chat, loading states) so the product's signature appears without a canvas.
 *
 * Pure server-rendered SVG: no client JavaScript, no image request.
 */
export function ApertureMark({ size = 56, className }: { size?: number; className?: string }) {
  // Detail follows the size: 44 fins at 100px+ would collapse into a grey ring
  // at 56px, so the count drops with the radius and the hairlines thicken just
  // enough to survive a 1x display.
  const count = Math.max(16, Math.min(44, Math.round(size / 2.2)));
  const hair = Math.max(0.35, (0.72 * 100) / size);
  const fins = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const length = 3 + finLengthAt(angle, i * (44 / count)) * 11;
    const inner = 40.5;
    return {
      key: i,
      x1: 50 + Math.cos(angle) * inner,
      y1: 50 + Math.sin(angle) * inner,
      x2: 50 + Math.cos(angle) * (inner + length),
      y2: 50 + Math.sin(angle) * (inner + length),
      warmth: (Math.sin(angle) + 1) / 2,
    };
  });

  const start = APERTURE.arm.start;
  const end = start + APERTURE.arm.length;
  const point = (angle: number, radius: number) => [
    50 + Math.cos(angle) * radius,
    50 + Math.sin(angle) * radius,
  ];
  const [sx, sy] = point(start, 38);
  const [ex, ey] = point(end, 38);

  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <g stroke="currentColor" strokeWidth={hair} strokeLinecap="round">
        {fins.map((fin) => (
          <line
            key={fin.key}
            x1={fin.x1}
            y1={fin.y1}
            x2={fin.x2}
            y2={fin.y2}
            opacity={0.3 + fin.warmth * 0.6}
          />
        ))}
      </g>
      <circle cx="50" cy="50" r="40.6" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth={hair * 0.8} />
      <circle
        cx="50"
        cy="50"
        r="35.5"
        fill="none"
        stroke="currentColor"
        strokeOpacity="0.22"
        strokeWidth={hair * 0.7}
        strokeDasharray="0.8 3.2"
      />
      <path
        d={`M ${sx} ${sy} A 38 38 0 0 1 ${ex} ${ey}`}
        fill="none"
        stroke="var(--accent)"
        strokeOpacity="0.9"
        strokeWidth={hair * 1.7}
        strokeLinecap="round"
      />
      <circle cx={ex} cy={ey} r={Math.max(1.2, hair * 1.9)} fill="var(--accent)" />
    </svg>
  );
}
