/**
 * The QR page sends the props of its client components to every visitor's browser. The internal
 * certificate UUID (or, for legacy rows, the Mongo _id) is a lookup key and must stay on the server;
 * only the printed display id may be passed on.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const TOKEN = "a1".repeat(24);
const UUID = "11111111-2222-4333-8444-555555555555";
const OBJECT_ID = "64b0000000000000000000aa";
const USER_ID = "64b0000000000000000000bb";

const db = vi.hoisted(() => ({ row: null as Record<string, unknown> | null }));

vi.mock("@/lib/mongodb", () => ({ default: vi.fn(async () => undefined) }));
vi.mock("@/models/Achievement", () => ({
  default: {
    findOne: () => {
      const q = { select: () => q, lean: async () => db.row };
      return q;
    },
  },
}));
vi.mock("@/models/User", () => ({
  default: {
    findById: () => ({
      select: () => ({ lean: async () => ({ _id: USER_ID, fullNameAr: "طالب تجريبي", email: "private@example.test" }) }),
    }),
  },
}));

import VerifyCertificatePage from "../[token]/page";

const baseRow = () => ({
  _id: OBJECT_ID,
  userId: USER_ID,
  status: "approved",
  certificateIssued: true,
  certificateIssuedAt: new Date("2026-01-01"),
  certificateId: UUID,
  certificateVerificationToken: TOKEN,
  certificateSupersededTokens: [],
  certificateVersion: 1,
  nameAr: "إنجاز",
  achievementYear: 2026,
});

/** Everything the page hands to its children, i.e. what a browser would receive as props. */
const render = async () => {
  const tree = await VerifyCertificatePage({ params: { token: TOKEN } });
  return { props: JSON.stringify(tree), html: renderToStaticMarkup(tree) };
};

beforeEach(() => {
  db.row = baseRow();
});

describe("QR page does not expose internal identifiers", () => {
  it("passes no UUID, Mongo id or user id to the browser, and still shows the printed id", async () => {
    const { props, html } = await render();
    for (const secret of [UUID, OBJECT_ID, USER_ID]) {
      expect(props).not.toContain(secret);
      expect(html).not.toContain(secret);
    }
    expect(html).toContain("CERT-2026-111111");
    expect(html).not.toContain("CERT-2026-CERT");
    expect(html).not.toContain("private@example.test");
  });

  it("does not fall back to the Mongo _id for legacy rows without a certificateId", async () => {
    delete (db.row as Record<string, unknown>).certificateId;
    const { props, html } = await render();
    expect(props).not.toContain(OBJECT_ID);
    expect(html).not.toContain(OBJECT_ID);
  });

  it("still carries the verification token (the QR link itself)", async () => {
    const { props } = await render();
    expect(props).toContain(`/verify/certificate/${TOKEN}`);
  });
});
