/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Project .zip upload limits. Shared by the browser (friendly warnings before
 * uploading), the API route (hard rules) and the parser. No dependencies, so
 * importing this anywhere stays cheap.
 */
export const PROJECT_ZIP_LIMITS = {
  /** Biggest .zip the browser will send (the agent workspace holds text files). */
  maxZipBytes: 6 * 1024 * 1024, // 6 MB
  /** Base64 length that fits `maxZipBytes` (4/3 of the bytes, plus slack). */
  dataBase64Max: 8_100_000,
  /** Text files synced into the agent workspace from one zip. */
  maxFiles: 300,
  /** Biggest single text file kept from the zip (matches the workspace file cap). */
  maxFileBytes: 1024 * 1024, // 1 MB
  /** Total uncompressed text kept from one zip. */
  maxTotalBytes: 10 * 1024 * 1024, // 10 MB
} as const;
