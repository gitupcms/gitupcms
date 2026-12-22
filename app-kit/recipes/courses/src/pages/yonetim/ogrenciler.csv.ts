import type { APIRoute } from "astro";
import { day, students } from "@/server/app/courses";
export const prerender = false;
/** Quoted; a leading = + - @ would run as a formula in Excel. */
const cell = (v: string | number) => `"${String(v).replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`;
export const GET: APIRoute = async ({ url }) => {
  const list = await students(url.searchParams.get("q") ?? "", url.searchParams.get("kurs") ?? "");
  const rows = [["Ad", "E-posta", "Kurs", "Tarih", "Ödenen (TL)", "Biten ders", "Toplam ders"], ...list.map((s) => [s.name, s.email, s.title, day(s.paid_at), (s.amount / 100).toFixed(2).replace(".", ","), s.done, s.lessons])];
  // The BOM and ";" make a Turkish Excel open it correctly.
  return new Response("\ufeff" + rows.map((r) => r.map(cell).join(";")).join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="ogrenciler.csv"' } });
};
