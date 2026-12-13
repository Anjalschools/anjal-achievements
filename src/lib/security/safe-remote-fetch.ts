/**
 * Server-side GET for URLs that came from stored user data.
 * Only http(s) on default ports to public addresses; the address is checked at connect time
 * (so DNS rebinding cannot swap it) and again for every redirect.
 */
import { lookup as dnsLookup } from "dns";
import http from "http";
import https from "https";
import { BlockList, isIP, type LookupFunction } from "net";
import type { Readable } from "stream";

const MAX_REDIRECTS = 3;
const IDLE_TIMEOUT_MS = 18_000;

const blockedV4 = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const) {
  blockedV4.addSubnet(net, prefix, "ipv4");
}

// IPv6: allow global unicast only, minus ranges that embed or tunnel IPv4.
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
const blockedV6 = new BlockList();
blockedV6.addSubnet("2001::", 23, "ipv6");
blockedV6.addSubnet("2001:db8::", 32, "ipv6");
blockedV6.addSubnet("2002::", 16, "ipv6");

export const isPublicIpAddress = (address: string): boolean => {
  const family = isIP(address);
  if (family === 4) return !blockedV4.check(address, "ipv4");
  if (family === 6) return globalV6.check(address, "ipv6") && !blockedV6.check(address, "ipv6");
  return false;
};

const publicOnlyLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    if (!addresses.length || !addresses.every((a) => isPublicIpAddress(a.address))) {
      return callback(new Error("BLOCKED_ADDRESS"), "", 0);
    }
    if (options.all) return (callback as (e: null, a: typeof addresses) => void)(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

const assertAllowedUrl = (raw: string, base?: URL): URL => {
  const url = new URL(raw, base);
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("BLOCKED_PROTOCOL");
  if (url.username || url.password || url.port) throw new Error("BLOCKED_URL");
  // IP literals never reach the DNS lookup, so they are checked here.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) && !isPublicIpAddress(host)) throw new Error("BLOCKED_ADDRESS");
  return url;
};

export type SafeRemoteResponse = {
  status: number;
  stream: Readable;
  contentType?: string;
  contentLength?: number;
};

const requestOnce = (url: URL, accept: string, signal?: AbortSignal): Promise<http.IncomingMessage> =>
  new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(
      url,
      {
        method: "GET",
        lookup: publicOnlyLookup,
        signal,
        agent: false,
        headers: { Accept: accept, "Accept-Encoding": "identity" },
      },
      resolve
    );
    req.setTimeout(IDLE_TIMEOUT_MS, () => req.destroy(new Error("FETCH_TIMEOUT")));
    req.on("error", reject);
    req.end();
  });

export const safeRemoteGet = async (
  rawUrl: string,
  opts: { accept?: string; signal?: AbortSignal } = {}
): Promise<SafeRemoteResponse> => {
  let url = assertAllowedUrl(rawUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const res = await requestOnce(url, opts.accept || "*/*", opts.signal);
    const status = res.statusCode || 0;
    if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
      res.destroy();
      url = assertAllowedUrl(res.headers.location, url);
      continue;
    }
    const length = res.headers["content-length"];
    return {
      status,
      stream: res,
      contentType: res.headers["content-type"] || undefined,
      contentLength: length && /^\d+$/.test(length) ? Number(length) : undefined,
    };
  }
  throw new Error("TOO_MANY_REDIRECTS");
};
