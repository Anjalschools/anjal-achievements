import { describe, expect, it } from "vitest";
import { applyStoredEvidenceDecisions, normalizeAttachmentsArray } from "@/lib/achievement-attachments";
import { applyDefaultPublicEvidenceVisibility } from "@/lib/achievement-public-portfolio-policy";

const URL_HIDDEN = "https://cdn.example.com/hidden.pdf";
const hidden = { url: URL_HIDDEN, name: "h.pdf", mimeType: "application/pdf", approved: false, showInPublicPortfolio: false };

const fakeDoc = (attachments: unknown[]) => {
  const data: Record<string, unknown> = { status: "approved", attachments };
  return { get: (k: string) => data[k], set: (k: string, v: unknown) => (data[k] = v) } as any;
};

describe("admin-hidden evidence survives re-saving", () => {
  it("keeps an explicit false through normalisation", () => {
    expect(normalizeAttachmentsArray([hidden])[0]).toMatchObject({ approved: false, showInPublicPortfolio: false });
  });

  it("is not published again by the approval default after a re-save", () => {
    const doc = fakeDoc(normalizeAttachmentsArray([hidden]));
    applyDefaultPublicEvidenceVisibility(doc);
    expect(doc.get("attachments")[0].showInPublicPortfolio).not.toBe(true);
  });

  it("is not published by the approval default when only approved is false", () => {
    const doc = fakeDoc([{ url: URL_HIDDEN, approved: false }]);
    applyDefaultPublicEvidenceVisibility(doc);
    expect(doc.get("attachments")[0].showInPublicPortfolio).not.toBe(true);
  });
});

describe("student requests cannot change evidence decisions", () => {
  const published = { url: "https://cdn.example.com/ok.pdf", key: "a/ok.pdf", name: "ok.pdf", mimeType: "application/pdf", approved: true, showInPublicPortfolio: true };
  const merge = (incoming: unknown[], stored: unknown[] = [hidden, published]) =>
    applyStoredEvidenceDecisions(normalizeAttachmentsArray(incoming), stored);

  it("ignores flags that try to publish hidden evidence", () => {
    expect(merge([{ ...hidden, approved: true, showInPublicPortfolio: true }])[0]).toMatchObject({ approved: false, showInPublicPortfolio: false });
  });

  it("restores decisions when the client sends plain URL strings", () => {
    const out = merge([URL_HIDDEN, published.url]);
    expect(out[0]).toMatchObject({ approved: false, showInPublicPortfolio: false, name: "h.pdf" });
    expect(out[1]).toMatchObject({ approved: true, showInPublicPortfolio: true, key: "a/ok.pdf" });
  });

  it("strips flags from files that are new to the record", () => {
    const [created] = merge([{ url: "https://cdn.example.com/new.pdf", approved: true, showInPublicPortfolio: true }], []);
    expect(created).not.toHaveProperty("approved");
    expect(created).not.toHaveProperty("showInPublicPortfolio");
  });

  it("does not let a request swap the file behind a published entry", () => {
    expect(merge([{ url: published.url, key: "private/other.pdf" }])[0].key).toBe("a/ok.pdf");
    expect(merge([{ url: "https://evil.example/x.pdf", key: "a/ok.pdf" }])[0].url).toBe(published.url);
  });

  it("stays hidden when a request mixes a hidden URL with a published key", () => {
    expect(merge([{ url: URL_HIDDEN, key: "a/ok.pdf" }])[0]).toMatchObject({ approved: false, showInPublicPortfolio: false });
  });
});
