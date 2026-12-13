/** File types accepted as achievement evidence, shared by the upload route and the write/read paths. */

const OFFICE_MIMES = new Set([
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

const SAFE_IMAGE_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif"]);

export const isAllowedAttachmentMime = (mime: string): boolean => {
  const m = mime.trim().toLowerCase();
  if (!m) return false;
  if (m === "application/pdf" || m === "application/x-pdf") return true;
  if (SAFE_IMAGE_MIMES.has(m)) return true;
  if (m === "text/plain" || m === "text/csv") return true;
  return OFFICE_MIMES.has(m);
};

/** Types a browser can render on our origin without running anything. */
export const isInlineSafeMime = (mime: string): boolean => {
  const m = mime.split(";")[0].trim().toLowerCase();
  return m === "application/pdf" || m === "application/x-pdf" || m === "text/plain" || SAFE_IMAGE_MIMES.has(m);
};
