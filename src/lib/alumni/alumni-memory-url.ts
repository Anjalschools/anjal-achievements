/** Hosts configured for our R2 public bucket (read at call time from env). */
const r2PublicHosts = (): string[] => {
  const out: string[] = [];
  for (const v of [process.env.R2_PUBLIC_BASE_URL, process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL]) {
    const t = (v || "").trim();
    if (!t) continue;
    try {
      out.push(new URL(t).hostname.toLowerCase());
    } catch {
      /* ignore malformed env */
    }
  }
  return out;
};

/** Accept only HTTPS image URLs from our image hosts (R2 public bucket, legacy Cloudinary). */
export const isAllowedAlumniMemoryImageUrl = (raw: string): boolean => {
  const s = (raw || "").trim();
  if (!s.startsWith("https://")) return false;
  try {
    const u = new URL(s);
    const host = u.hostname.toLowerCase();
    if (host === "res.cloudinary.com" || host.endsWith(".res.cloudinary.com")) return true;
    return r2PublicHosts().includes(host);
  } catch {
    return false;
  }
};
