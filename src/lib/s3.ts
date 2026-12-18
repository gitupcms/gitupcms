/**
 * Minimal S3 API client (AWS S3, Cloudflare R2, S3-compatible) for media
 * libraries: list and upload. Signs requests with AWS Signature V4.
 */

import { createHash, createHmac } from "node:crypto";
import { HttpError } from "./github.ts";

export type Bucket = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string };

const sha256 = (data: string | Buffer) => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, data: string) => createHmac("sha256", key).update(data).digest();
// RFC 3986 encoding, as SigV4 wants it; `/` stays in object keys.
const encode = (s: string, slash = false) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(slash ? /%2F/g : /$^/, "/");

/** A signed request (path-style URL: endpoint/bucket/key). `now` is for tests. */
export const signedRequest = (b: Bucket, method: string, key: string, query: Record<string, string>, body: Buffer | null, headers: Record<string, string> = {}, now = new Date()) => {
  const url = new URL(b.endpoint);
  // Path-style (endpoint/bucket/key); an empty bucket means the endpoint is the bucket's own host.
  const path = `${b.bucket ? `/${b.bucket}` : ""}/${encode(key, true)}`;
  const qs = Object.keys(query).sort().map((k) => `${encode(k)}=${encode(query[k])}`).join("&");
  const date = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = date.slice(0, 8);
  const payload = body ? sha256(body) : sha256("");
  const all: Record<string, string> = { ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])), host: url.host, "x-amz-content-sha256": payload, "x-amz-date": date };
  const names = Object.keys(all).sort();
  const canonical = [method, path, qs, ...names.map((n) => `${n}:${all[n].trim()}`), "", names.join(";"), payload].join("\n");
  const scope = `${day}/${b.region}/s3/aws4_request`;
  const toSign = ["AWS4-HMAC-SHA256", date, scope, sha256(canonical)].join("\n");
  const key4 = hmac(hmac(hmac(hmac(`AWS4${b.secretAccessKey}`, day), b.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", key4).update(toSign).digest("hex");
  delete all.host;
  return {
    url: `${url.origin}${path}${qs ? `?${qs}` : ""}`,
    init: { method, body: body ? new Uint8Array(body) : undefined, headers: { ...all, authorization: `AWS4-HMAC-SHA256 Credential=${b.accessKeyId}/${scope}, SignedHeaders=${names.join(";")}, Signature=${signature}` } },
  };
};

const send = async (b: Bucket, method: string, key: string, query: Record<string, string>, body: Buffer | null, headers?: Record<string, string>) => {
  const { url, init } = signedRequest(b, method, key, query, body, headers);
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) });
  const text = await res.text();
  if (!res.ok) throw new HttpError(`Storage error (${res.status}): ${text.match(/<Message>([^<]*)<\/Message>/)?.[1] ?? res.statusText}`, res.status === 404 ? 404 : 502);
  return text;
};

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

const tag = (xml: string, name: string) => xml.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1];

/** Objects under a prefix, newest first. shortcut: stops at 20 pages (20,000 objects), add search-by-prefix when libraries grow past that. */
export const listObjects = async (b: Bucket, prefix: string) => {
  const objects: { key: string; size: number; modified: string | null }[] = [];
  let token: string | undefined;
  for (let page = 0; page < 20; page++) {
    // An empty prefix is left out: R2 signs `prefix=` differently and answers 403.
    const query: Record<string, string> = { "list-type": "2", "max-keys": "1000" };
    if (prefix) query.prefix = `${prefix}/`;
    if (token) query["continuation-token"] = token;
    const xml = await send(b, "GET", "", query, null);
    for (const [, c] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) objects.push({ key: unescape(tag(c, "Key") ?? ""), size: Number(tag(c, "Size") ?? 0), modified: tag(c, "LastModified") ?? null });
    token = tag(xml, "IsTruncated") === "true" ? unescape(tag(xml, "NextContinuationToken") ?? "") : undefined;
    if (!token) break;
  }
  return objects.filter((o) => o.key && !o.key.endsWith("/")).sort((a, b) => String(b.modified).localeCompare(String(a.modified)));
};

export const putObject = (b: Bucket, key: string, body: Buffer, contentType: string) => send(b, "PUT", key, {}, body, { "content-type": contentType || "application/octet-stream" });
