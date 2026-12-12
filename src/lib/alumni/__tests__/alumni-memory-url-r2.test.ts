import { afterEach, describe, expect, it } from "vitest";
import { isAllowedAlumniMemoryImageUrl } from "../alumni-memory-url";

const prev = process.env.R2_PUBLIC_BASE_URL;
afterEach(() => {
  if (prev === undefined) delete process.env.R2_PUBLIC_BASE_URL;
  else process.env.R2_PUBLIC_BASE_URL = prev;
});

describe("isAllowedAlumniMemoryImageUrl", () => {
  it("keeps accepting legacy Cloudinary urls", () => {
    expect(isAllowedAlumniMemoryImageUrl("https://res.cloudinary.com/x/image/upload/a.jpg")).toBe(true);
  });
  it("accepts the configured R2 host only", () => {
    process.env.R2_PUBLIC_BASE_URL = "https://files.example.test";
    expect(isAllowedAlumniMemoryImageUrl("https://files.example.test/achievements/images/a.jpg")).toBe(true);
    expect(isAllowedAlumniMemoryImageUrl("https://evil.example.test/a.jpg")).toBe(false);
  });
  it("rejects R2 urls when no R2 host is configured, and non-https", () => {
    delete process.env.R2_PUBLIC_BASE_URL;
    delete process.env.NEXT_PUBLIC_R2_PUBLIC_BASE_URL;
    expect(isAllowedAlumniMemoryImageUrl("https://files.example.test/a.jpg")).toBe(false);
    expect(isAllowedAlumniMemoryImageUrl("http://res.cloudinary.com/a.jpg")).toBe(false);
  });
});
