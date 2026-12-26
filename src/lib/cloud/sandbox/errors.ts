/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
export class SandboxOperationError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "SandboxOperationError";
  }
}

export class WorkspaceWriteConflictError extends Error {
  constructor(path: string) {
    super(`Write conflict for ${path}. Read the current file and provide its expected SHA-256 before overwriting.`);
    this.name = "WorkspaceWriteConflictError";
  }
}

export class SandboxProofError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SandboxProofError";
  }
}
