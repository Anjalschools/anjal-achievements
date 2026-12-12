/** Detects the real image type from file bytes (never trust the client-declared MIME). */
export type SniffedImage = { mime: "image/jpeg" | "image/png" | "image/webp" | "image/gif"; ext: ".jpg" | ".png" | ".webp" | ".gif" };

export const sniffImageType = (buf: Uint8Array): SniffedImage | null => {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: "image/jpeg", ext: ".jpg" };
  }
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    return { mime: "image/png", ext: ".png" };
  }
  if (buf.length >= 6) {
    const head = String.fromCharCode(...buf.subarray(0, 6));
    if (head === "GIF87a" || head === "GIF89a") return { mime: "image/gif", ext: ".gif" };
  }
  if (buf.length >= 12) {
    const riff = String.fromCharCode(...buf.subarray(0, 4));
    const webp = String.fromCharCode(...buf.subarray(8, 12));
    if (riff === "RIFF" && webp === "WEBP") return { mime: "image/webp", ext: ".webp" };
  }
  return null;
};
