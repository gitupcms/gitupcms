import { test } from "node:test";
import assert from "node:assert/strict";
import { listObjects, signedRequest } from "./s3.ts";

// The examples from AWS's "Signature Version 4: Authenticating Requests (AWS4-HMAC-SHA256)" docs.
const bucket = { endpoint: "https://examplebucket.s3.amazonaws.com", region: "us-east-1", bucket: "", accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY" };
const now = new Date("2013-05-24T00:00:00Z");

test("requests are signed like AWS's examples", () => {
  const get = signedRequest(bucket, "GET", "test.txt", {}, null, { Range: "bytes=0-9" }, now);
  assert.match(get.init.headers.authorization, /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
  const list = signedRequest(bucket, "GET", "", { "max-keys": "2", prefix: "J" }, null, {}, now);
  assert.match(list.init.headers.authorization, /Signature=34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7$/);
  assert.equal(list.url, "https://examplebucket.s3.amazonaws.com/?max-keys=2&prefix=J");
});

test("listing follows continuation tokens", async (t) => {
  const pages = [
    "<ListBucketResult><IsTruncated>true</IsTruncated><NextContinuationToken>a&amp;b</NextContinuationToken><Contents><Key>m/1.png</Key><Size>1</Size><LastModified>2024-01-01</LastModified></Contents></ListBucketResult>",
    "<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>m/2.png</Key><Size>2</Size><LastModified>2024-02-01</LastModified></Contents><Contents><Key>m/</Key><Size>0</Size></Contents></ListBucketResult>",
  ];
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => (urls.push(url), new Response(pages.shift())));
  const objects = await listObjects({ ...bucket, bucket: "b" }, "m");
  assert.deepEqual(objects.map((o) => o.key), ["m/2.png", "m/1.png"]);
  assert.match(urls[1], /continuation-token=a%26b/);
});

test("listing the bucket root sends no empty prefix", async (t) => {
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => (urls.push(url), new Response("<ListBucketResult></ListBucketResult>")));
  await listObjects({ ...bucket, bucket: "b" }, "");
  assert.doesNotMatch(urls[0], /prefix/);
});
