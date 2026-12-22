/** Gitupcms app kit. Do not edit: the publish check compares these files with the originals. */
import type { APIRoute } from "astro";
import { confirm } from "@/server/kit/orders";

export const prerender = false;
/** The buyer comes back from iyzico's page with a token; /odeme/sonuc/ (the app's own page) shows the result. */
export const POST: APIRoute = async ({ request, redirect }) => {
  const token = (await request.formData().catch(() => null))?.get("token");
  const order = await confirm(typeof token === "string" ? token : "");
  return redirect(order ? `/odeme/sonuc/?siparis=${order.id}` : "/", 303);
};
