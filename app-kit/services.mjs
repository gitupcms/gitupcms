/**
 * Stand-ins for iyzico and Resend, used by the preview and by check.mjs: no real money, no real e-mail, no keys.
 * They speak the same protocol (paths, request signatures, answer signatures), so the site runs its real code.
 */
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

export const KEYS = { IYZICO_API_KEY: "test-api-key", IYZICO_SECRET_KEY: "test-secret-key", RESEND_API_KEY: "test-mail-key", MAIL_FROM: "Test <test@example.com>" };
const sign = (values) => createHmac("sha256", KEYS.IYZICO_SECRET_KEY).update(values.map((v) => v ?? "").join(":")).digest("hex");
const plain = (price) => String(parseFloat(price));
const esc = (v) => String(v).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (body) => `<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Test ödeme</title><style>body{font:16px/1.5 system-ui;max-width:26rem;margin:10vh auto;padding:0 1rem}button{font:inherit;padding:.7rem 1rem;margin:.3rem .3rem 0 0;border-radius:.6rem;border:1px solid #999;cursor:pointer}</style>${body}</html>`;

export const startServices = async (port = 0) => {
  const mails = [];
  /** token -> { id, amount, callbackUrl, status, forge } */
  const payments = new Map();
  const refunds = [];
  let base = "";

  const iyzico = (path, body) => {
    if (path.includes("/initialize/")) {
      const token = randomUUID();
      payments.set(token, { id: body.basketId, conversationId: body.conversationId, amount: body.price, title: body.basketItems?.[0]?.name, callbackUrl: body.callbackUrl, status: "INIT_THREEDS" });
      return { status: "success", conversationId: body.conversationId, token, paymentPageUrl: `${base}/pay?token=${token}`, signature: sign([body.conversationId, token]) };
    }
    if (path.endsWith("/detail")) {
      const p = payments.get(body.token);
      if (!p) return { status: "failure", errorMessage: "token not found" };
      const a = { status: "success", paymentStatus: p.status, paymentId: `pay-${p.id}`, currency: "TRY", basketId: p.id, conversationId: body.conversationId, paidPrice: p.amount, price: p.amount, token: body.token, fraudStatus: 1, itemTransactions: [{ paymentTransactionId: `tx-${p.id}` }], ...p.forge };
      return { ...a, signature: p.badSignature ? "0".repeat(64) : sign([a.paymentStatus, a.paymentId, a.currency, a.basketId, a.conversationId, plain(a.paidPrice), plain(a.price), a.token]) };
    }
    if (path.endsWith("/refund")) {
      refunds.push({ transaction: body.paymentTransactionId, price: body.price });
      const a = { status: "success", paymentId: "refund", price: body.price, currency: "TRY", conversationId: body.conversationId };
      return { ...a, signature: sign([a.paymentId, plain(a.price), a.currency, a.conversationId]) };
    }
    return { status: "failure", errorMessage: `unknown address ${path}` };
  };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, base);
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString();
    const send = (body, status = 200, type = "application/json") => res.writeHead(status, { "content-type": `${type}; charset=utf-8` }).end(typeof body === "string" ? body : JSON.stringify(body));
    try {
      if (req.method === "POST" && url.pathname === "/emails") {
        if (req.headers.authorization !== `Bearer ${KEYS.RESEND_API_KEY}`) return send({ message: "bad key" }, 401);
        mails.unshift(JSON.parse(text));
        return send({ id: randomUUID() });
      }
      if (req.method === "POST" && url.pathname.startsWith("/payment/")) {
        const random = req.headers["x-iyzi-rnd"];
        const signature = createHmac("sha256", KEYS.IYZICO_SECRET_KEY).update(random + url.pathname + text).digest("hex");
        const expected = `IYZWSv2 ${Buffer.from(`apiKey:${KEYS.IYZICO_API_KEY}&randomKey:${random}&signature:${signature}`).toString("base64")}`;
        return send(req.headers.authorization === expected ? iyzico(url.pathname, JSON.parse(text)) : { status: "failure", errorMessage: "bad signature" });
      }
      if (url.pathname === "/pay") {
        const token = url.searchParams.get("token");
        const p = payments.get(token);
        if (!p) return send("not found", 404, "text/plain");
        if (req.method === "POST") {
          p.status = new URLSearchParams(text).get("card") === "good" ? "SUCCESS" : "FAILURE";
          return send(page(`<form method="post" action="${esc(p.callbackUrl)}"><input type="hidden" name="token" value="${esc(token)}"><button>Siteye dön</button></form><script>document.forms[0].submit()</script>`), 200, "text/html");
        }
        return send(page(`<h1>Test ödeme sayfası</h1><p>${esc(p.title)}<br><strong>${esc(p.amount)} TL</strong></p><p>Gerçek para çekilmez. Canlı sitede burada iyzico'nun kart sayfası açılır.</p><form method="post"><button name="card" value="good">Test kartıyla öde</button><button name="card" value="bad">Kart reddedilsin</button></form>`), 200, "text/html");
      }
      if (url.pathname === "/mails") {
        const link = (t) => esc(t).replace(/https?:\/\/\S+/g, (u) => `<a href="${u}">${u}</a>`).replace(/\n/g, "<br>");
        return send(page(`<h1>Test e-postaları</h1>${mails.map((m) => `<article><h2>${esc(m.subject)}</h2><p>${esc(m.to)}</p><p style="overflow-wrap:anywhere">${link(m.text)}</p></article>`).join("<hr>") || "<p>Henüz e-posta yok.</p>"}`), 200, "text/html");
      }
      send("not found", 404, "text/plain");
    } catch (e) {
      send(String(e), 500, "text/plain");
    }
  });
  await new Promise((done, fail) => server.once("error", fail).listen(port, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
  return { base, mails, payments, refunds, vars: { ...KEYS, RESEND_URL: base, IYZICO_URL: base }, close: () => server.close() };
};
