import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { searchResult } from "@/lib/maps";

/** A search's progress, and its places once done. */
export const GET: APIRoute = ({ locals, params }) => json(() => searchResult(locals.user!.id, params.id!));
