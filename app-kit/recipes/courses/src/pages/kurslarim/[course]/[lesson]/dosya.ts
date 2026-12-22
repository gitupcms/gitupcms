import type { APIRoute } from "astro";
import { lessonOf } from "@/server/app/courses";
import { files } from "@/server/kit/env";
export const prerender = false;
export const GET: APIRoute = async ({ params }) => {
  const lesson = await lessonOf(params.course!, params.lesson!);
  const file = lesson?.file_key ? await files?.get(lesson.file_key) : null;
  if (!file) return new Response("Dosya bulunamadı", { status: 404 });
  return new Response(file.body, {
    headers: { "content-type": "application/octet-stream", "content-length": String(file.size), "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(lesson!.file_name ?? "ders")}` },
  });
};
