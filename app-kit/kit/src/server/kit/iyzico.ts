/**
 * Gitupcms app kit. Do not edit: the publish check compares these files with the originals.
 * iyzico Checkout Form (https://docs.iyzico.com/en/payment-methods/checkoutform): the card is entered on iyzico's own page.
 */
import { env, hmac, need, same } from "./env";
import type { User } from "./auth";

const money = (kurus: number) => (kurus / 100).toFixed(2);
/** iyzico signs prices without trailing zeros: 50.00 -> 50, 10.50 -> 10.5. */
const plain = (price: unknown) => String(parseFloat(String(price)));

const call = async (path: string, body: object, signed: (r: any) => unknown[]) => {
  const secret = need("IYZICO_SECRET_KEY");
  const random = crypto.randomUUID();
  const text = JSON.stringify(body);
  const signature = await hmac(secret, random + path + text);
  const res = await fetch((env.IYZICO_URL || "https://sandbox-api.iyzipay.com") + path, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-iyzi-rnd": random,
      authorization: `IYZWSv2 ${btoa(`apiKey:${need("IYZICO_API_KEY")}&randomKey:${random}&signature:${signature}`)}`,
    },
    body: text,
  });
  const answer: any = await res.json().catch(() => null);
  if (answer?.status !== "success") throw new Error(`iyzico: ${answer?.errorMessage ?? res.status}`);
  if (!same(String(answer.signature ?? ""), await hmac(secret, signed(answer).map((v) => v ?? "").join(":")))) throw new Error("iyzico: the answer's signature is wrong.");
  return answer;
};

export const initialize = async (o: { id: string; item: string; title: string; amount: number; user: User; buyerName: string; ip: string; callbackUrl: string }) => {
  const [name, ...rest] = o.buyerName.trim().split(/\s+/);
  const contact = `${name} ${rest.join(" ") || name}`;
  const address = { contactName: contact, city: "Istanbul", country: "Turkey", address: "Dijital teslimat" };
  const r = await call(
    "/payment/iyzipos/checkoutform/initialize/auth/ecom",
    {
      locale: "tr", conversationId: o.id, basketId: o.id, price: money(o.amount), paidPrice: money(o.amount), currency: "TRY", paymentGroup: "PRODUCT", callbackUrl: o.callbackUrl,
      // iyzico asks for an identity number; its documented placeholder is used when the shop does not collect one.
      buyer: { id: o.user.id, name, surname: rest.join(" ") || name, identityNumber: "11111111111", email: o.user.email, registrationAddress: address.address, city: address.city, country: address.country, ip: o.ip },
      billingAddress: address,
      basketItems: [{ id: o.item.slice(0, 100), name: o.title.slice(0, 200), category1: "Dijital", itemType: "VIRTUAL", price: money(o.amount) }],
    },
    (a) => [a.conversationId, a.token],
  );
  return { token: String(r.token), paymentPageUrl: String(r.paymentPageUrl) };
};

export const retrieve = async (token: string, conversationId: string) => {
  const r = await call("/payment/iyzipos/checkoutform/auth/ecom/detail", { locale: "tr", conversationId, token }, (a) =>
    [a.paymentStatus, a.paymentId, a.currency, a.basketId, a.conversationId, plain(a.paidPrice), plain(a.price), a.token]);
  // fraudStatus 0 is under review at iyzico: nothing is delivered until it is 1.
  const review = r.paymentStatus === "SUCCESS" && Number(r.fraudStatus) === 0;
  const waiting = review || ["INIT_THREEDS", "CALLBACK_THREEDS", "INIT_BANK_TRANSFER", "INIT_CREDIT", "PENDING_CREDIT"].includes(r.paymentStatus);
  return {
    state: waiting ? ("waiting" as const) : r.paymentStatus === "SUCCESS" && Number(r.fraudStatus) === 1 ? ("paid" as const) : ("failed" as const),
    basketId: String(r.basketId ?? ""),
    amount: Math.round(parseFloat(r.price) * 100),
    currency: String(r.currency ?? ""),
    paymentId: r.paymentId ? String(r.paymentId) : null,
    transactionId: r.itemTransactions?.[0]?.paymentTransactionId ? String(r.itemTransactions[0].paymentTransactionId) : null,
  };
};

export const refund = (transactionId: string, amount: number, conversationId: string, ip: string) =>
  call("/payment/refund", { locale: "tr", conversationId, paymentTransactionId: transactionId, price: money(amount), currency: "TRY", ip }, (a) => [a.paymentId, plain(a.price), a.currency, a.conversationId]);
