/** Optional OpenAI-compatible chat endpoint (e.g. 9router, OpenRouter, OpenAI) for "Fix with AI". */
import { HttpError } from "./github.ts";

// Picks up .env even when it changed after `astro dev` started, or under `node dist/server/entry.mjs`.
try {
  process.loadEnvFile();
} catch {}

// process.env in production, import.meta.env for .env under `astro dev`.
const env = (name: string): string | undefined => process.env[name] || import.meta.env[name] || undefined;

/** Defaults to 9router's DeepSeek Flash (OpenCode Go) at high reasoning; on as soon as a key or another endpoint is set. */
const config = () => {
  const key = env("AI_API_KEY");
  const base = env("AI_BASE_URL");
  if (!key && !base) return null;
  return { base: (base ?? "http://localhost:20128/v1").replace(/\/$/, ""), model: env("AI_MODEL") ?? "ocg/deepseek-v4.1-flash", effort: env("AI_REASONING_EFFORT") ?? "high", key };
};

export const aiEnabled = () => Boolean(config());

type Options = {
  timeoutMs?: number;
  /** Less thinking than AI_REASONING_EFFORT, for small jobs someone waits for. */
  effort?: "low";
  /** Data URLs the model can look at (OpenAI vision format). */
  images?: string[];
  /** Streamed reasoning ("thinking") and answer text, for endpoints that send them. */
  onReasoning?: (text: string) => void;
  onContent?: (text: string) => void;
};

/** One completion, streamed; the reply is trimmed of quotes and code fences. */
export const complete = async (system: string, user: string, { timeoutMs = 120_000, images = [], effort, onReasoning, onContent }: Options = {}) => {
  const c = config();
  if (!c) throw new HttpError("AI is not configured (AI_API_KEY, or AI_BASE_URL for keyless endpoints).", 501);
  const content = images.length ? [{ type: "text", text: user }, ...images.map((url) => ({ type: "image_url", image_url: { url } }))] : user;
  const res = await fetch(`${c.base}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(c.key ? { Authorization: `Bearer ${c.key}` } : {}) },
    body: JSON.stringify({ model: c.model, ...(c.effort !== "none" ? { reasoning_effort: effort ?? c.effort } : {}), stream: true, messages: [{ role: "system", content: system }, { role: "user", content }] }),
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((e) => {
    throw new HttpError(`AI request failed: ${e.message}`, 502);
  });
  if (!res.ok) {
    const json: any = await res.json().catch(() => null);
    throw new HttpError(`AI error: ${json?.error?.message ?? res.status}`, 502);
  }

  let raw = "";
  let answer = "";
  const decoder = new TextDecoder();
  try {
    for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
      raw += decoder.decode(chunk, { stream: true });
      let nl: number;
      while ((nl = raw.indexOf("\n")) >= 0) {
        const line = raw.slice(0, nl).trim();
        raw = raw.slice(nl + 1);
        if (!line.startsWith("data:") || line === "data: [DONE]") continue;
        const delta = JSON.parse(line.slice(5)).choices?.[0]?.delta ?? {};
        const thought = delta.reasoning_content ?? delta.reasoning;
        if (thought) onReasoning?.(thought);
        if (delta.content) (answer += delta.content), onContent?.(delta.content);
      }
    }
  } catch (e: any) {
    throw new HttpError(`AI request failed: ${e.message}`, 502);
  }
  // Endpoints that ignore stream: true answer with one JSON body.
  if (!answer && raw.trim().startsWith("{")) answer = String(JSON.parse(raw).choices?.[0]?.message?.content ?? "");

  const text = answer
    .replace(/^```\w*\n?|```$/g, "")
    .trim()
    .replace(/^["'“”]+|["'“”]+$/g, "")
    .trim();
  if (!text) throw new HttpError("AI returned an empty answer.", 502);
  return text;
};
