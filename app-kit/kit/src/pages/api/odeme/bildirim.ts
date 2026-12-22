/** Gitupcms app kit. Do not edit: the publish check compares these files with the originals. */
import type { APIRoute } from "astro";
import { confirm } from "@/server/kit/orders";

export const prerender = false;
/** iyzico's webhook: covers a buyer who closes the tab before coming back. Only the token is read; iyzico is asked for the result. */
export const POST: APIRoute = async ({ request }) => {
  const body: any = await request.json().catch(() => null);
  await confirm(typeof body?.token === "string" ? body.token : "");
  return new Response("ok");
};
