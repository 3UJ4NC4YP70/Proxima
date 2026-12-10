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

export class SandboxProofError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SandboxProofError";
  }
}
