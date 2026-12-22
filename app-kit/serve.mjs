/**
 * The front of the copy people try before publishing: the site itself, plus
 *   /__test/mails          the e-mails the site has sent (the sign-in links)
 *   /__test/pay            the test payment page iyzico is replaced with
 *   /__test/owner?to=/x/   an owner page, opened the way the Gitupcms panel opens it
 * Addresses of the inner servers are made relative, so it works behind any host name.
 */
import { createHmac } from "node:crypto";
import { createServer, request } from "node:http";

export const serve = async ({ port, origin, services, ownerSecret }) => {
  // The payment page's address goes to the browser; the site asks for it by its inner address.
  const outer = (text) => text.replaceAll(`${services.base}/pay`, "/__test/pay").replaceAll(origin, "");
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/__test/owner") {
      const to = url.searchParams.get("to") ?? "/";
      const until = Math.floor(Date.now() / 1000) + 60;
      return void res.writeHead(303, { location: /^\/(?![/\\])/.test(to) ? `${to}?gitupcms_owner=${until}.${createHmac("sha256", ownerSecret).update(`link:${until}`).digest("hex")}` : "/", "cache-control": "no-store" }).end();
    }
    const test = /^\/__test\/(pay|mails)$/.exec(url.pathname)?.[1];
    const target = new URL(test ? `${services.base}/${test}${url.search}` : origin + req.url);
    const headers = { ...req.headers, host: target.host, "accept-encoding": "identity" };
    // The proxy in front says "https": the site would then build https://localhost addresses.
    for (const name of Object.keys(headers)) if (/^(x-forwarded-|forwarded$|x-real-ip$|cf-)/.test(name)) delete headers[name];
    // The site compares Origin with its own address; a page of another site keeps its own and is refused.
    if (req.headers.origin && URL.canParse(req.headers.origin) && new URL(req.headers.origin).host === req.headers.host) headers.origin = origin;
    const up = request(target, { method: req.method, headers }, (from) => {
      const out = { ...from.headers };
      if (out.location) out.location = outer(out.location) || "/";
      if (!/text\/html/.test(out["content-type"] ?? "")) return void (res.writeHead(from.statusCode, out), from.pipe(res));
      const chunks = [];
      from.on("data", (c) => chunks.push(c)).on("end", () => {
        delete out["content-length"];
        delete out["transfer-encoding"];
        res.writeHead(from.statusCode, out).end(outer(Buffer.concat(chunks).toString()));
      });
    });
    up.on("error", () => (res.headersSent ? res.destroy() : res.writeHead(502).end("The test copy isn't answering.")));
    req.pipe(up);
  });
  // Inside the container the port is published on the host's loopback only.
  await new Promise((done, fail) => server.once("error", fail).listen(port, process.env.GITUPCMS_BIND ?? "127.0.0.1", done));
};
