import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { extensionOf } from "@/lib/detect";
import { HttpError } from "@/lib/github";
import { endpointOf, integrationCredentials, listIntegrations } from "@/lib/integrations";
import { freePath } from "@/lib/media";
import { listObjects, putObject } from "@/lib/s3";
import { loadSite, requireEditor, type Site } from "@/lib/site";

const MAX_BYTES = 50 * 1024 * 1024;

/** A media library stored in an R2/S3 bucket of the site's workspace. */
export const bucketLibrary = (site: Site, key: unknown) => {
  const library = site.config.libraries.find((l) => l.key === key && typeof l.source === "object");
  if (!library || typeof library.source !== "object") throw new HttpError("Media library not found.", 404);
  const workspace = site.member?.workspaceId ?? site.user.id;
  const integration = listIntegrations(workspace).find((i) => i.key === (library.source as { integration: string }).integration);
  const credentials = integration && integrationCredentials(workspace, integration.key);
  if (!integration || !credentials) throw new HttpError(`The "${library.name}" storage integration was removed from the workspace.`, 404);
  return { library, bucket: { endpoint: endpointOf(integration), region: integration.region ?? "auto", bucket: library.bucket!, ...credentials } };
};

const urlOf = (base: string, prefix: string, key: string) => `${base.replace(/\/$/, "")}/${prefix ? key.slice(prefix.length + 1) : key}`;

/** ?library= -> files in the bucket with their public URLs. */
export const GET: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    const { library, bucket } = bucketLibrary(site, ctx.url.searchParams.get("library"));
    return (await listObjects(bucket, library.path)).map((o) => ({ ...o, url: urlOf(library.base, library.path, o.key) }));
  });

/** Multipart `library`, `file`: uploads; a taken name gets a suffix. */
export const POST: APIRoute = (ctx) =>
  json(async () => {
    const site = await loadSite(ctx);
    requireEditor(site);
    const form = await ctx.request.formData();
    const { library, bucket } = bucketLibrary(site, form.get("library"));
    const file = form.get("file");
    if (!(file instanceof File)) throw new HttpError("Missing file.", 400);
    const limit = library.maxSizeMb ? library.maxSizeMb * 1024 * 1024 : MAX_BYTES;
    if (file.size > limit) throw new HttpError(`File is larger than ${Math.round(limit / 1024 / 1024)} MB.`, 413);
    const name = file.name.replace(/[^\w.-]+/g, "-").replace(/^\.+/, "") || "file";
    if (library.types.length && !library.types.includes(extensionOf(name))) throw new HttpError(`Allowed file types: ${library.types.join(", ")}.`, 415);
    const taken = new Set((await listObjects(bucket, library.path)).map((o) => o.key));
    const key = freePath((k) => taken.has(k), library.path, name).replace(/^\//, "");
    await putObject(bucket, key, Buffer.from(await file.arrayBuffer()), file.type);
    return { key, url: urlOf(library.base, library.path, key) };
  });
