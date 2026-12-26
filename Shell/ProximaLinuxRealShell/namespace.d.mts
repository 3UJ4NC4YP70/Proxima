export declare const NAMESPACE_SETUP_SCRIPT: string;
export declare function buildNamespaceArgs(input: {
  root: string;
  workspace: string;
  cwd: string;
  cmd: string;
  args: readonly string[];
  /** Operator-only opt-in to shared networking; defaults to an isolated netns. */
  allowNetwork?: boolean;
}): string[];
