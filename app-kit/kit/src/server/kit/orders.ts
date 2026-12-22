/**
 * Gitupcms app kit. Do not edit: the publish check compares these files with the originals.
 *
 * Orders for anything that can be sold: `item` is a key your app chooses ("course:excel", "font:grotesk", "slot:2027-01-04T10:00").
 * An order becomes "paid" only after iyzico itself confirms the payment, never because of what the browser says.
 */
import { db } from "./env";
import { initialize, refund, retrieve } from "./iyzico";
import type { User } from "./auth";

export type Order = {
  id: string; user_id: string; item: string; title: string; amount: number; currency: string;
  status: "pending" | "paid" | "failed" | "refunded"; provider: "iyzico" | "manual";
  token: string | null; payment_id: string | null; transaction_id: string | null; created_at: number; paid_at: number | null; stock: number | null;
};

/** A started payment keeps a limited item for this long. */
const HOLD = 30 * 60_000;
/** Orders that use up one of a limited item: paid ones, and payments started in the last half hour. */
const TAKES = "(status = 'paid' OR (status = 'pending' AND created_at > ?))";

/**
 * Starts a payment and returns iyzico's address. `amount` is in kuruş (₺49,90 = 4990): read it from the database, never from the request.
 * `stock`: how many of this item exist (1 for an appointment or a single piece). Returns null when they are all taken; the
 * check and the order are one statement, so two buyers at the same moment can't both get the last one.
 */
export const checkout = async (o: { user: User; item: string; title: string; amount: number; buyerName: string; request: Request; stock?: number }): Promise<string | null> => {
  if (!Number.isSafeInteger(o.amount) || o.amount <= 0) throw new Error("The order amount must be a positive whole number of kuruş.");
  const id = crypto.randomUUID();
  if (o.stock !== undefined && !(Number.isSafeInteger(o.stock) && o.stock >= 0)) throw new Error("The stock must be a whole number.");
  const now = Date.now();
  const stock = o.stock ?? null;
  // The buyer's own unfinished payment doesn't count: they may start again.
  const placed = await db
    .prepare(
      `INSERT INTO gc_order (id, user_id, item, title, amount, currency, status, provider, created_at, stock)
       SELECT ?, ?, ?, ?, ?, 'TRY', 'pending', 'iyzico', ?, ?
       WHERE ? IS NULL OR (SELECT COUNT(*) FROM gc_order WHERE item = ? AND ${TAKES} AND NOT (status = 'pending' AND user_id = ?)) < ?`,
    )
    .bind(id, o.user.id, o.item, o.title, o.amount, now, stock, stock, o.item, now - HOLD, o.user.id, stock)
    .run();
  if (!placed.meta.changes) return null;
  // Sign-in only knows the e-mail; the owner's lists show the name given here.
  await db.prepare(`UPDATE "user" SET "name" = ? WHERE "id" = ? AND ("name" = '' OR "name" = "email")`).bind(o.buyerName.slice(0, 100), o.user.id).run();
  const url = new URL(o.request.url);
  const form = await initialize({
    id, item: o.item, title: o.title, amount: o.amount, user: o.user, buyerName: o.buyerName,
    ip: o.request.headers.get("cf-connecting-ip") ?? "127.0.0.1", callbackUrl: `${url.origin}/odeme/donus`,
  });
  await db.prepare("UPDATE gc_order SET token = ? WHERE id = ?").bind(form.token, id).run();
  return form.paymentPageUrl;
};

/** Asks iyzico about the payment behind `token` and settles its order. Safe to call twice. */
export const confirm = async (token: string): Promise<Order | null> => {
  const order = token ? await db.prepare("SELECT * FROM gc_order WHERE token = ?").bind(token).first<Order>() : null;
  // A failed order is asked again: the buyer may have retried with another card on the same iyzico page.
  if (!order || order.status === "paid" || order.status === "refunded") return order;
  const payment = await retrieve(token, order.id);
  if (payment.state === "waiting") return order;
  const ok = payment.state === "paid" && payment.basketId === order.id && payment.amount === order.amount && payment.currency === order.currency;
  // A payment finished after its half hour, for something sold meanwhile: the money goes straight back.
  const settled = await db
    .prepare("UPDATE gc_order SET status = ?, payment_id = ?, transaction_id = ?, paid_at = ? WHERE id = ? AND status IN ('pending', 'failed') AND (? = 0 OR stock IS NULL OR (SELECT COUNT(*) FROM gc_order o WHERE o.item = gc_order.item AND o.status = 'paid') < stock)")
    .bind(ok ? "paid" : "failed", payment.paymentId, payment.transactionId, ok ? Date.now() : null, order.id, ok ? 1 : 0)
    .run();
  if (ok && !settled.meta.changes) {
    const claimed = await db.prepare("UPDATE gc_order SET status = 'refunded', payment_id = ?, transaction_id = ? WHERE id = ? AND status IN ('pending', 'failed')").bind(payment.paymentId, payment.transactionId, order.id).run();
    if (claimed.meta.changes) await refund(payment.transactionId!, order.amount, order.id, "127.0.0.1");
  }
  return db.prepare("SELECT * FROM gc_order WHERE id = ?").bind(order.id).first<Order>();
};

export const hasPaid = async (userId: string, item: string) =>
  Boolean(await db.prepare("SELECT 1 AS yes FROM gc_order WHERE user_id = ? AND item = ? AND status = 'paid'").bind(userId, item).first());

/** The keys of limited items that can't be bought now, for those starting with `prefix` ("slot:"): show them as full. */
export const takenItems = async (prefix: string) =>
  new Set(
    (
      await db
        .prepare(`SELECT item FROM gc_order WHERE substr(item, 1, length(?)) = ? AND stock IS NOT NULL AND ${TAKES} GROUP BY item HAVING COUNT(*) >= MAX(stock)`)
        .bind(prefix, prefix, Date.now() - HOLD)
        .all<{ item: string }>()
    ).results.map((r) => r.item),
  );

/** The owner gives access without a payment. */
export const grant = async (userId: string, item: string, title: string) => {
  if (await hasPaid(userId, item)) return;
  const now = Date.now();
  await db
    .prepare("INSERT INTO gc_order (id, user_id, item, title, amount, currency, status, provider, created_at, paid_at) VALUES (?, ?, ?, ?, 0, 'TRY', 'paid', 'manual', ?, ?)")
    .bind(crypto.randomUUID(), userId, item, title, now, now)
    .run();
};

/** Pays the money back (iyzico) or takes a manual grant back; access ends with it. */
export const refundOrder = async (id: string, request: Request) => {
  // Claimed first, so two clicks can't refund twice.
  const claimed = await db.prepare("UPDATE gc_order SET status = 'refunded' WHERE id = ? AND status = 'paid'").bind(id).run();
  if (!claimed.meta.changes) return false;
  const order = (await db.prepare("SELECT * FROM gc_order WHERE id = ?").bind(id).first<Order>())!;
  if (order.provider === "manual") return true;
  try {
    await refund(order.transaction_id!, order.amount, order.id, request.headers.get("cf-connecting-ip") ?? "127.0.0.1");
  } catch (e) {
    await db.prepare("UPDATE gc_order SET status = 'paid' WHERE id = ?").bind(id).run();
    throw e;
  }
  return true;
};
