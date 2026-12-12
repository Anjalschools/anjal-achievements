import { describe, expect, it } from "vitest";
import { sniffImageType } from "../image-sniff";

const bytes = (...n: number[]) => Uint8Array.from(n);
const ascii = (s: string) => Uint8Array.from(Array.from(s).map((c) => c.charCodeAt(0)));

describe("sniffImageType", () => {
  it("detects jpeg, png, gif, webp", () => {
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe("image/jpeg");
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))?.mime).toBe("image/png");
    expect(sniffImageType(ascii("GIF89a\x01\x00"))?.mime).toBe("image/gif");
    expect(sniffImageType(ascii("RIFF\x00\x00\x00\x00WEBPVP8 "))?.mime).toBe("image/webp");
  });
  it("rejects html, svg, text and empty content even if declared as image", () => {
    expect(sniffImageType(ascii("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffImageType(ascii("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});
