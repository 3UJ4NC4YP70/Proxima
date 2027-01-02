/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { ThemePalette } from "@/lib/theme/palettes";

/**
 * Shapes shared by the server (API + page) and the browser.
 * Dates are ISO strings because that's what JSON carries.
 */

/**
 * What we remember about a message attachment.
 * Text/code files keep their name + size; pictures also carry a URL so the
 * chat can show the image itself (the bytes are never sent with the message).
 */
export type AttachmentMeta = {
  name: string;
  size: number;
  language: string;
  /** Omitted for older rows; treat as "file". */
  kind?: "file" | "image" | "project-zip";
  /** /api/images/<id> — present for images. */
  url?: string;
  imageId?: string;
  width?: number;
  height?: number;
  /** Text files synced from an uploaded project .zip (project-zip kind only). */
  fileCount?: number;
  /** Generation/edit prompt when Proxima made this picture (history grounding). */
  prompt?: string;
};

export type SessionSummary = {
  id: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
};

export type ChatMessageDTO = {
  id: string;
  role: "user" | "assistant";
  content: string;
  attachments: AttachmentMeta[] | null;
  latencyMs: number | null;
  /** False when a reply was interrupted and has resumable progress saved. */
  complete: boolean;
  createdAt: string;
};

export type MessagesPage = {
  messages: ChatMessageDTO[];
  hasMore: boolean;
  nextBefore: string | null;
};

export type Profile = {
  id: string;
  name: string | null;
  email: string | null;
  image: string | null;
  displayName: string | null;
  age: number | null;
  theme: "dark" | "light" | "system";
  /** Built-in theme id ("midnight") or "custom-…". */
  themePalette: string;
  /** Themes this person created (already validated). */
  customThemes: ThemePalette[] | null;
  particles: boolean;
  /** Settings → Memory. OFF by default, and never turned on by the server. */
  memoryEnabled: boolean;
  /** True once the person has seen and accepted the consent card. */
  memoryConsented: boolean;
  /** True once the Terms of Use and Privacy Policy were accepted. */
  termsAccepted: boolean;
  termsAcceptedAt: string | null;
  termsVersion: string | null;
  onboarded: boolean;
  /**
   * Server-set flag for the SIGNED-IN account (read from the database role,
   * never from anything the browser sends). Only used to show the Admin
   * link in the sidebar — every admin API/page re-checks the role itself.
   * Optional so older test fixtures stay valid.
   */
  isAdmin?: boolean;
};

export type EngineStatus = "checking" | "online" | "waking" | "offline";
