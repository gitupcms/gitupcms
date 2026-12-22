import { db } from "@/server/kit/env";

export type Course = { slug: string; title: string; summary: string; description: string; price: number; published: number };
export type Lesson = { course: string; number: number; title: string; body: string; video: string | null; file_key: string | null; file_name: string | null };

export const tl = (kurus: number) => new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY", minimumFractionDigits: kurus % 100 ? 2 : 0 }).format(kurus / 100);
export const day = (ms: number | null) => (ms ? new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeZone: "Europe/Istanbul" }).format(ms) : "");
/** "499,90" or "499.90" -> 49990; null when it is not a price. */
export const kurus = (text: string) => (/^\d{1,7}([.,]\d{1,2})?$/.test(text.trim()) ? Math.round(parseFloat(text.trim().replace(",", ".")) * 100) || null : null);
export const slugOf = (text: string) =>
  text.toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

export const publishedCourses = async () => (await db.prepare("SELECT * FROM course WHERE published = 1 ORDER BY created_at DESC").all<Course>()).results;
export const courseOf = (slug: string) => db.prepare("SELECT * FROM course WHERE slug = ?").bind(slug).first<Course>();
export const lessonsOf = async (slug: string) => (await db.prepare("SELECT * FROM lesson WHERE course = ? ORDER BY number").bind(slug).all<Lesson>()).results;
export const lessonOf = (slug: string, number: string) => db.prepare("SELECT * FROM lesson WHERE course = ? AND number = ?").bind(slug, Number(number) || 0).first<Lesson>();
export const doneOf = async (userId: string, slug: string) =>
  new Set((await db.prepare("SELECT lesson FROM lesson_done WHERE user_id = ? AND course = ?").bind(userId, slug).all<{ lesson: number }>()).results.map((r) => r.lesson));

/** Only YouTube and Vimeo players are shown in lessons. */
export const embedOf = (video: string | null) => {
  const youtube = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/.exec(video ?? "")?.[1];
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube}`;
  const vimeo = /vimeo\.com\/(?:video\/)?(\d+)/.exec(video ?? "")?.[1];
  return vimeo ? `https://player.vimeo.com/video/${vimeo}` : null;
};

export type Student = { order_id: string; email: string; name: string; item: string; title: string; amount: number; provider: string; paid_at: number; done: number; lessons: number };
/** Everyone with access to a course now, newest first. */
export const students = async (search = "", course = "") =>
  (
    await db
      .prepare(
        `SELECT o.id AS order_id, u.email, u.name, o.item, o.title, o.amount, o.provider, o.paid_at,
           (SELECT COUNT(*) FROM lesson_done d WHERE d.user_id = o.user_id AND 'course:' || d.course = o.item) AS done,
           (SELECT COUNT(*) FROM lesson l WHERE 'course:' || l.course = o.item) AS lessons
         FROM gc_order o JOIN "user" u ON u.id = o.user_id
         WHERE o.status = 'paid' AND o.item LIKE 'course:%' AND (?1 = '' OR instr(lower(u.email || ' ' || u.name), lower(?1)) > 0) AND (?2 = '' OR o.item = 'course:' || ?2)
         ORDER BY o.paid_at DESC`,
      )
      .bind(search, course)
      .all<Student>()
  ).results;
