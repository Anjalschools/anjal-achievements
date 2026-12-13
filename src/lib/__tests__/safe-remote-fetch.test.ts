import { EventEmitter } from "events";
import { Readable } from "stream";
import { beforeEach, describe, expect, it, vi } from "vitest";

const hops = vi.hoisted(() => ({ urls: [] as string[], location: "" }));

vi.mock("https", () => ({
  default: {
    request: (url: URL, _opts: unknown, onResponse: (res: unknown) => void) => {
      hops.urls.push(url.href);
      const req = Object.assign(new EventEmitter(), {
        setTimeout: () => undefined,
        end: () =>
          onResponse(Object.assign(Readable.from(["x"]), { statusCode: 302, headers: { location: hops.location } })),
      });
      return req;
    },
  },
}));

import { isPublicIpAddress, safeRemoteGet } from "@/lib/security/safe-remote-fetch";

describe("safeRemoteGet", () => {
  beforeEach(() => {
    hops.urls = [];
  });

  it.each(["127.0.0.1", "10.1.2.3", "172.31.0.1", "192.168.1.1", "169.254.169.254", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "64:ff9b::7f00:1"])(
    "treats %s as non-public",
    (ip) => expect(isPublicIpAddress(ip)).toBe(false)
  );

  it("treats public addresses as public", () => {
    expect(isPublicIpAddress("93.184.216.34")).toBe(true);
    expect(isPublicIpAddress("2606:4700::1111")).toBe(true);
  });

  it.each(["file:///etc/passwd", "data:text/plain,a", "http://[::1]/", "http://2130706433/", "https://u:p@example.com/", "https://example.com:6379/"])(
    "refuses %s before connecting",
    async (url) => {
      await expect(safeRemoteGet(url)).rejects.toThrow();
      expect(hops.urls).toEqual([]);
    }
  );

  it("checks every redirect target", async () => {
    hops.location = "http://169.254.169.254/latest/meta-data/";
    await expect(safeRemoteGet("https://example.com/a")).rejects.toThrow("BLOCKED_ADDRESS");
    expect(hops.urls).toEqual(["https://example.com/a"]);
  });

  it("stops redirect loops", async () => {
    hops.location = "https://example.com/a";
    await expect(safeRemoteGet("https://example.com/a")).rejects.toThrow("TOO_MANY_REDIRECTS");
  });
});

describe("DNS answers", () => {
  it("refuses a name that resolves to a private address", async () => {
    // localhost resolves locally, so no network is needed; http is not mocked here.
    await expect(safeRemoteGet("http://localhost/")).rejects.toThrow("BLOCKED_ADDRESS");
  });
});
