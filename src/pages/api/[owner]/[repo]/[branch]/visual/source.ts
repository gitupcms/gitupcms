import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { readBlobs } from "@/lib/github";
import { loadSite } from "@/lib/site";

const MAX = 512 * 1024;
const BINARY = /\.(png|jpe?g|gif|webp|avif|svg|ico|woff2?|ttf|otf|eot|mp4|webm|mp3|pdf|zip)$/i;
const ROOT = /^(package\.json|astro\.config\.(mjs|js|ts|mts))$/;

/** What the instant preview renders in the browser: src/ text files and the root config, plus every path (globs, public/). */
export const GET: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    const blobs = site.tree.entries.filter((e) => e.type === "blob");
    const wanted = blobs.filter((e) => (e.size ?? 0) <= MAX && (e.path.startsWith("src/") ? !BINARY.test(e.path) : ROOT.test(e.path)));
    const texts = await readBlobs(site.octokit, site.owner, site.repo, wanted);
    return { sha: site.tree.sha, files: Object.fromEntries([...texts].filter(([, t]) => t != null)), paths: blobs.map((e) => e.path) };
  });
