/**
 * Which files a student request may newly attach to an achievement: only objects that the
 * student uploaded through /api/uploads/{attachment,image}. Entries already on the record are
 * not checked, so legacy Cloudinary, data-URL and pre-owner-segment files keep working.
 */
import type { AchievementAttachmentObject } from "@/lib/achievement-attachments";
import { findStoredAttachment } from "@/lib/achievement-attachments";
import { isAllowedAttachmentMime } from "@/lib/uploads/attachment-mime";

export const FOREIGN_UPLOAD_ERROR = "Attachments and images must be uploaded through the application";

/** Returns the object key when `url` is this user's own upload of the given kind, else null. */
const ownUploadKey = (url: string, userId: string, kinds: "attachments|images" | "images"): string | null => {
  const base = (process.env.R2_PUBLIC_BASE_URL || "").trim().replace(/\/+$/, "");
  if (!base || !url.startsWith(`${base}/`) || !/^[a-f0-9]{24}$/i.test(userId)) return null;
  const key = url.slice(base.length + 1);
  const shape = new RegExp(
    `^achievements/(?:${kinds})/u-${userId.toLowerCase()}/\\d{4}/\\d{2}/[a-f0-9]{32}\\.[a-z0-9._-]{1,24}$`
  );
  return shape.test(key) ? key : null;
};

/**
 * Checks attachments that are not already on the record and rewrites their trusted fields.
 * Returns null if any of them is not this user's own upload.
 */
export const acceptStudentAttachments = (
  attachments: AchievementAttachmentObject[],
  stored: unknown,
  userId: string
): AchievementAttachmentObject[] | null => {
  const out: AchievementAttachmentObject[] = [];
  for (const item of attachments) {
    if (findStoredAttachment(item, stored)) {
      out.push(item);
      continue;
    }
    const key = ownUploadKey(item.url, userId, "attachments|images");
    if (!key || (item.key && item.key !== key)) return null;
    out.push({
      ...item,
      key,
      provider: "r2",
      mimeType: isAllowedAttachmentMime(item.mimeType) ? item.mimeType : "application/octet-stream",
    });
  }
  return out;
};

/** A cover image is published like evidence, so a new value must also be the student's own upload. */
export const isAcceptableStudentImage = (
  image: string,
  existing: { image?: unknown; attachments?: unknown },
  userId: string
): boolean => {
  if (!image || image === String(existing.image || "").trim()) return true;
  if (findStoredAttachment({ url: image, mimeType: "", name: "" }, existing.attachments)) return true;
  return ownUploadKey(image, userId, "images") !== null;
};
