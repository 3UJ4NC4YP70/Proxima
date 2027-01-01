"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * CognitionGlyph — the small brain mark used by the Thinking header. A
 * self-contained inline SVG so the viewport has no icon-library dependency and
 * scales crisply at the 15px size the header uses.
 */
export function CognitionGlyph({ className = "", size = 15, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={`cognition-glyph ${className}`.trim()}
      {...props}
    >
      <path
        d="M12 4.5a3.2 3.2 0 0 0-3.18 2.73A3.2 3.2 0 0 0 5.6 11.2a3.2 3.2 0 0 0 .34 3.9A3.2 3.2 0 0 0 8.8 19a3.2 3.2 0 0 0 3.2 1.5 3.2 3.2 0 0 0 3.2-1.5 3.2 3.2 0 0 0 2.86-3.3A3.2 3.2 0 0 0 18.4 11.2a3.2 3.2 0 0 0-3.22-3.97A3.2 3.2 0 0 0 12 4.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M9.2 10.4h1.7M13.1 10.4h1.7M9.6 13.6h4.8"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

export default CognitionGlyph;
