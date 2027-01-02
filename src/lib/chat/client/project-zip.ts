/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { PROJECT_ZIP_LIMITS } from "@/lib/project-zip/limits";
import { api } from "./api";

/**
 * Project .zip handling for Agent mode, on the browser side.
 *
 * The zip bytes are sent (base64) to /api/agent/project-zip, which unzips
 * them into the person's agent workspace. This module only prepares the
 * upload and turns the workspace's current files back into a downloadable
 * .zip after the agent has edited them.
 */

export type AgentProjectDraft = {
  name: string;
  fileCount: number;
  status: "uploading" | "ready";
};

/** Chunked base64 so multi-MB zips don't blow the call stack via spread. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

export function projectZipFileProblem(file: Pick<File, "name" | "size">): string | null {
  if (!/\.zip$/i.test(file.name)) return "isn't a .zip file";
  if (file.size === 0) return "is empty";
  if (file.size > PROJECT_ZIP_LIMITS.maxZipBytes) {
    return `is ${(file.size / (1024 * 1024)).toFixed(1)} MB (max ${PROJECT_ZIP_LIMITS.maxZipBytes / (1024 * 1024)} MB)`;
  }
  return null;
}

/** Unzips server-side into the agent workspace. Throws a friendly Error. */
export async function uploadProjectZip(file: File): Promise<{ name: string; fileCount: number; skippedCount: number }> {
  const problem = projectZipFileProblem(file);
  if (problem) throw new Error(`“${file.name}” ${problem}.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = await api.uploadProjectZip(file.name, bytesToBase64(bytes));
  return { name: result.name, fileCount: result.fileCount, skippedCount: result.skippedCount };
}

/** Downloads the agent workspace's current project files as a .zip. */
export async function downloadAgentProjectZip(archiveName: string): Promise<void> {
  const { files } = await api.downloadAgentProject();
  if (files.length === 0) throw new Error("No project files in the agent workspace yet.");
  const { downloadFilesAsZip } = await import("./zip");
  downloadFilesAsZip(files, archiveName);
}
