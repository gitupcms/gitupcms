/**
 * Embedded players and maps in the editor's preview. Its page runs without scripts, and so does every frame in it:
 * YouTube then shows "An error occurred", though the site itself is fine. The preview gets a still picture instead.
 */
const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The id of a YouTube video in any of its addresses (watch, youtu.be, shorts, embed, live). */
export const youtubeId = (address: string): string | null => {
  let url: URL;
  try {
    url = new URL(address, "https://x.invalid");
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www|m|music)\./, "");
  const id = host === "youtu.be" ? url.pathname.slice(1) : host === "youtube.com" || host === "youtube-nocookie.com" ? (url.searchParams.get("v") ?? /^\/(?:embed|shorts|live|v)\/([^/]+)/.exec(url.pathname)?.[1]) : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
};

/** What stands in for the frame: the video's cover with a play sign, or the site's name. Null for a frame of the site itself. */
export const stillEmbed = (src: string, pageHost: string, note: string): string | null => {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || url.host === pageHost) return null;
  const id = youtubeId(src);
  return `<!doctype html><style>html,body{height:100%;margin:0}body{display:grid;place-items:center;background:#18181b;color:#fff;font:13px system-ui;text-align:center;overflow:hidden}img{position:fixed;inset:0;width:100%;height:100%;object-fit:cover}p{position:fixed;inset:auto 0 0;margin:0;padding:8px;background:#000a}i{position:relative;display:grid;place-items:center;width:56px;height:56px;border-radius:50%;background:#000a;font:22px system-ui}</style>${id ? `<img src="https://i.ytimg.com/vi/${id}/hqdefault.jpg" alt=""><i>&#9654;&#xFE0E;</i>` : `<b>${escape(url.hostname.replace(/^www\./, ""))}</b>`}<p>${escape(note)}</p>`;
};
