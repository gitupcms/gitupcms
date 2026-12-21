import type { APIRoute } from "astro";
import { createOctokit } from "@/lib/github";
import { repoAccess } from "@/lib/site";

const TYPES: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", svg: "image/svg+xml", ico: "image/x-icon", pdf: "application/pdf",
};

/** Streams a repo file so private-repo images can be previewed. */
export const GET: APIRoute = async ({ params, url, locals }) => {
  const path = url.searchParams.get("path");
  let token: string;
  try {
    token = repoAccess(locals.user, params.owner!, params.repo!).token;
  } catch {
    return new Response("Not found", { status: 404 });
  }
  if (!path) return new Response("Not found", { status: 404 });
  try {
    const read = (file: string) =>
      createOctokit(token).repos.getContent({
        owner: params.owner!, repo: params.repo!, ref: params.branch!, path: file, mediaType: { format: "raw" },
        request: { parseSuccessResponseBody: false },
      });
    // Our templates keep an image written as "/x.webp" in src/assets/site-images, not in public.
    const { data } = await read(path).catch((error) => {
      if (error?.status !== 404 || !path.startsWith("public/")) throw error;
      return read(path.replace("public/", "src/assets/site-images/"));
    });
    const type = TYPES[path.split(".").pop()!.toLowerCase()] ?? "application/octet-stream";
    return new Response(data as unknown as ReadableStream, {
      // The CSP stops scripts inside uploaded SVGs from running on our origin.
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=300", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
};
