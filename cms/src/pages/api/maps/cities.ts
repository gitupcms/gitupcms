import type { APIRoute } from "astro";
import { json } from "@/lib/api";
import { findCities } from "@/lib/maps";

/** Cities for the Where box: ?q= */
export const GET: APIRoute = ({ url }) => json(() => findCities(url.searchParams.get("q") ?? ""));
