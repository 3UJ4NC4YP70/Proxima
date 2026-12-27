/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

/**
 * Structured logging for server code: one JSON object per line, with a
 * timestamp, level, event name and flat fields. Safe by construction —
 * fields whose names look secret-bearing (token, secret, password,
 * authorization, api key, cookie) are redacted before anything reaches
 * stdout, and callers must still never pass conversation content,
 * prompts or credentials. This replaces ad-hoc `console.warn("… " + x)`
 * strings so failures are greppable by event and filterable by
 * correlation id in production logs.
 */

export type LogLevel = "info" | "warn" | "error";
export type LogFields = Record<string, string | number | boolean | null | undefined>;

const SECRET_KEY = /(token|secret|password|passwd|authorization|api[_-]?key|cookie|credential)/i;

function redact(fields: LogFields): LogFields {
  const safe: LogFields = {};
  for (const [key, value] of Object.entries(fields)) {
    safe[key] = SECRET_KEY.test(key) ? "[redacted]" : value;
  }
  return safe;
}

export function logEvent(level: LogLevel, event: string, fields: LogFields = {}): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...redact(fields) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}
