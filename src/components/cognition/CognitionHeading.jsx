"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * CognitionHeading — the minimal header: a small brain glyph followed by the
 * "Thinking..." label. Monospace, compact, no controls, no elapsed-time
 * readout. This is the only place the waiting state is announced visually.
 */
import { CognitionGlyph } from "./CognitionGlyph";

export function CognitionHeading({ label = "Thinking...", className = "" }) {
  return (
    <div className={`cognition-heading ${className}`.trim()}>
      <CognitionGlyph className="cognition-heading__icon" />
      <span className="cognition-heading__label">{label}</span>
    </div>
  );
}

export default CognitionHeading;
