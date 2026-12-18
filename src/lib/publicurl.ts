/** Preview URLs are set by users (a saved URL, the repo's website, astro.config `site`): the server only fetches public ones. */
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { HttpError } from "./github.ts";
import type { Key } from "./i18n.ts";

// Addresses a preview URL may not point the server at: its own machine, the private network, cloud metadata (169.254.169.254).
const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) PRIVATE.addSubnet(net, bits, "ipv6");

export const isPrivateAddress = (ip: string) => {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  const v4 = mapped ?? (isIP(ip) === 4 ? ip : null);
  return v4 ? PRIVATE.check(v4, "ipv4") : PRIVATE.check(ip, "ipv6");
};

/** A CMS run on this machine (BETTER_AUTH_URL on localhost) may preview `astro dev` on localhost; a hosted one may not. */
const localCms = () => /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(process.env.BETTER_AUTH_URL || "http://localhost:4321").hostname);

/**
 * Throws unless `url` (a saved preview URL, the repo's website or astro.config `site`: all set by users) resolves to
 * public addresses only. The server's own managed `astro dev` is not passed through here.
 * shortcut: checked before the request, so a DNS answer that changes in between (rebinding) isn't caught; pin the address if that matters.
 */
export const assertPublicUrl = async (url: string, t: (key: Key) => string, allowLocal = localCms()) => {
  if (allowLocal) return;
  const host = new URL(url).hostname.replace(/^\[|\]$/g, "");
  const addresses = isIP(host) ? [host] : await lookup(host, { all: true }).then((all) => all.map((a) => a.address), () => []);
  if (!addresses.length || addresses.some(isPrivateAddress)) throw new HttpError(t("visual.err.privateUrl"), 400);
};
