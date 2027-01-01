"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * FadeMask — the elegant bottom gradient that gradually fades older streamed
 * content away. Decorative and excluded from the accessibility tree; it never
 * clips text harshly, only softens the transition at the edge of the viewport.
 */
export function FadeMask({ className = "" }) {
  return (
    <div className={`cognition-fade ${className}`.trim()} aria-hidden="true" />
  );
}

export default FadeMask;
