/**
 * Private object storage helpers (no server-only import: pure and unit-testable).
 * Private files live in a separate, non-public R2 bucket (env R2_PRIVATE_BUCKET_NAME).
 * Key shape: private/{ownerUserId}/{yyyy}/{mm}/{random}{ext}
 */
import { randomBytes } from "crypto";

export const PRIVATE_KEY_PREFIX = "private/";
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const KEY_RE = /^private\/([a-f0-9]{24})\/\d{4}\/\d{2}\/[a-f0-9]{32}\.[a-z0-9]{1,6}$/i;

export const getPrivateBucketName = (): string | null => {
  const v = (process.env.R2_PRIVATE_BUCKET_NAME || "").trim();
  return v || null;
};

export const isPrivateStorageConfigured = (): boolean => getPrivateBucketName() !== null;

export const buildPrivateFileKey = (ownerUserId: string, originalName: string, now = new Date()): string => {
  if (!OBJECT_ID.test(ownerUserId)) throw new Error("invalid owner id");
  const m = /\.([a-z0-9]{1,6})$/i.exec((originalName || "").trim());
  const ext = m ? m[1].toLowerCase() : "bin";
  const yyyy = String(now.getUTCFullYear());
  const mm = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `${PRIVATE_KEY_PREFIX}${ownerUserId.toLowerCase()}/${yyyy}/${mm}/${randomBytes(16).toString("hex")}.${ext}`;
};

export const parsePrivateFileKey = (key: string): { ownerUserId: string } | null => {
  const m = KEY_RE.exec((key || "").trim());
  return m ? { ownerUserId: m[1].toLowerCase() } : null;
};

/** Roles that may open any private file (owner can always open their own). */
export const PRIVATE_FILE_STAFF_ROLES = ["admin", "supervisor", "schoolAdmin"] as const;

export const canAccessPrivateFile = (
  viewer: { id: string; role?: string | null },
  key: string
): boolean => {
  const parsed = parsePrivateFileKey(key);
  if (!parsed) return false;
  if (String(viewer.id).toLowerCase() === parsed.ownerUserId) return true;
  return (PRIVATE_FILE_STAFF_ROLES as readonly string[]).includes(String(viewer.role || ""));
};

/** App-relative URL that serves a private key through the authorized proxy. */
export const privateFileAppUrl = (key: string): string =>
  `/api/files/private?key=${encodeURIComponent(key)}`;
