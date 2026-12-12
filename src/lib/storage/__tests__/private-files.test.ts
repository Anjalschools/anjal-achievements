import { afterEach, describe, expect, it } from "vitest";
import {
  buildPrivateFileKey,
  canAccessPrivateFile,
  getPrivateBucketName,
  parsePrivateFileKey,
  privateFileAppUrl,
} from "../private-files";
import { resolveAttachmentDisplayUrl } from "@/lib/partnerships/attachment-display-url";

const OWNER = "a".repeat(24);
const OTHER = "b".repeat(24);
const prev = process.env.R2_PRIVATE_BUCKET_NAME;
afterEach(() => {
  if (prev === undefined) delete process.env.R2_PRIVATE_BUCKET_NAME;
  else process.env.R2_PRIVATE_BUCKET_NAME = prev;
});

describe("private files", () => {
  it("is disabled until the private bucket env is set", () => {
    delete process.env.R2_PRIVATE_BUCKET_NAME;
    expect(getPrivateBucketName()).toBeNull();
    process.env.R2_PRIVATE_BUCKET_NAME = "x-private";
    expect(getPrivateBucketName()).toBe("x-private");
  });
  it("builds keys that parse back to the owner", () => {
    const key = buildPrivateFileKey(OWNER, "consent.PDF");
    expect(key.endsWith(".pdf")).toBe(true);
    expect(parsePrivateFileKey(key)?.ownerUserId).toBe(OWNER);
  });
  it("rejects malformed owner ids and traversal-like keys", () => {
    expect(() => buildPrivateFileKey("../x", "a.pdf")).toThrow();
    expect(parsePrivateFileKey("private/../../etc/passwd")).toBeNull();
    expect(parsePrivateFileKey("achievements/attachments/2026/01/" + "a".repeat(32) + ".pdf")).toBeNull();
  });
  it("allows owner and staff, denies other students and unknown roles", () => {
    const key = buildPrivateFileKey(OWNER, "a.pdf");
    expect(canAccessPrivateFile({ id: OWNER, role: "student" }, key)).toBe(true);
    expect(canAccessPrivateFile({ id: OTHER, role: "admin" }, key)).toBe(true);
    expect(canAccessPrivateFile({ id: OTHER, role: "student" }, key)).toBe(false);
    expect(canAccessPrivateFile({ id: OTHER, role: "teacher" }, key)).toBe(false);
    expect(canAccessPrivateFile({ id: OTHER, role: undefined }, key)).toBe(false);
  });
  it("display resolver treats proxy urls as resolvable", () => {
    const url = privateFileAppUrl(buildPrivateFileKey(OWNER, "a.pdf"));
    expect(resolveAttachmentDisplayUrl(url).resolvable).toBe(true);
  });
});
