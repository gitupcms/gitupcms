/** Pure helpers of the instant preview renderer (instant/renderer.ts): package exports, globs, routes, compiler workarounds. */
const CONDITIONS = ["astro", "browser", "import", "module", "default"];
export const STYLE_CONDITIONS = ["style", "import", "default"];
/** package.json `exports` (or module/main) target for `sub` ("" = the package root). */
export const exportTarget = (json: any, sub: string, conditions = CONDITIONS): string | null => {
  const key = sub ? `./${sub}` : ".";
  let map = json.exports;
  if (map == null) return sub ? `./${sub}` : json.module ?? json.main ?? "./index.js";
  if (typeof map === "string" || Array.isArray(map) || !Object.keys(map).some((k) => k.startsWith("."))) map = { ".": map };
  let target = map[key];
  let star = "";
  if (target === undefined)
    for (const [k, v] of Object.entries(map)) {
      const [a, b] = k.split("*");
      if (b !== undefined && key.startsWith(a) && key.endsWith(b) && key.length >= a.length + b.length) {
        target = v;
        star = key.slice(a.length, key.length - b.length);
        break;
      }
    }
  const pick = (t: any): string | null =>
    typeof t === "string" ? t : Array.isArray(t) ? pick(t[0]) : t && typeof t === "object" ? pick(Object.entries(t).find(([c]) => conditions.includes(c))?.[1]) : null;
  return pick(target)?.replaceAll("*", star) ?? null;
};

export const globMatcher = (patterns: string[]) => {
  const esc = (c: string) => c.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
  const toRe = (glob: string) => {
    let re = "";
    for (let i = 0; i < glob.length; i++) {
      const c = glob[i];
      if (c === "*" && glob[i + 1] === "*") glob[i + 2] === "/" ? ((re += "(?:.*/)?"), (i += 2)) : ((re += ".*"), i++);
      else if (c === "*") re += "[^/]*";
      else if (c === "?") re += "[^/]";
      else if (c === "{" && glob.indexOf("}", i) > i) {
        const end = glob.indexOf("}", i);
        re += `(?:${glob.slice(i + 1, end).split(",").map(esc).join("|")})`;
        i = end;
      } else re += esc(c);
    }
    return new RegExp(`^${re}$`);
  };
  const yes = patterns.filter((p) => !p.startsWith("!")).map(toRe);
  const no = patterns.filter((p) => p.startsWith("!")).map((p) => toRe(p.slice(1)));
  return (path: string) => yes.some((r) => r.test(path)) && !no.some((r) => r.test(path));
};

/**
 * The Go compiler copies expressions inside raw-text elements (`<textarea>{value ?? <slot />}</textarea>`) as is,
 * so the JSX `<slot />` reaches sucrase and fails; Astro's Rust compiler compiles it. The slot's rendered text works the same there.
 */
export const rawTextSlots = (text: string) =>
  text.replace(/(<textarea\b[^>]*>)([\s\S]*?)(<\/textarea>)/g, (_, open, body, close) => open + body.replace(/<slot\s*\/>/g, 'Astro.slots.render("default")') + close);

/**
 * The Go compiler hoists `export const getStaticPaths = () => expr` together with the rest of the frontmatter
 * (Astro's own Rust compiler doesn't): an arrow with a `{ return }` body is hoisted correctly, so expression bodies get one.
 */
export const braceArrowExports = (text: string) => {
  const fm = text.match(/^(\s*---\r?\n)([\s\S]*?)(\r?\n---)/);
  if (!fm) return text;
  let body = fm[2];
  const head = /^export\s+const\s+[\w$]+\s*=\s*(?:async\s+)?(?:\([^)]*\)|[\w$]+)\s*=>\s*/gm;
  for (let m; (m = head.exec(body)); ) {
    const from = m.index + m[0].length;
    if (body[from] === "{") continue;
    // The expression ends at a `;` or a line starting a new statement, outside brackets and strings.
    let depth = 0;
    let to = from;
    for (let quote = ""; to < body.length; to++) {
      const c = body[to];
      if (quote) {
        if (c === "\\") to++;
        else if (c === quote) quote = "";
      } else if (`'"\``.includes(c)) quote = c;
      else if ("([{".includes(c)) depth++;
      else if (")]}".includes(c)) depth--;
      else if (!depth && c === ";") break;
      else if (!depth && c === "\n" && /^\s*(const|let|var|export|import|function|async\s+function|class|if|for|while|return|await|try|type|interface)\b/.test(body.slice(to + 1))) break;
    }
    body = `${body.slice(0, from)}{ return (${body.slice(from, to).trimEnd()}) }${body.slice(to)}`;
  }
  return fm[1] + body + fm[3] + text.slice(fm[0].length);
};

/** What an `import.meta.glob` call asks for: `query` ("?raw") goes to every file it matches. */
export const globOptions = (opts: string) => ({
  eager: /\beager\s*:\s*true/.test(opts),
  pick: opts.match(/\bimport\s*:\s*['"]([\w$]+)['"]/)?.[1],
  query: (opts.match(/\bquery\s*:\s*['"]\??([\w=&-]+)['"]/) ?? opts.match(/\bas\s*:\s*['"](raw|url)['"]/))?.[1].replace(/^/, "?") ?? "",
});

export type Route = { file: string; re: RegExp; names: string[]; score: number };
export const pageRoutes = (paths: string[]): Route[] =>
  paths
    .filter((p) => /^src\/pages\/.+\.astro$/.test(p) && !/\/_/.test(p.slice("src/pages".length)))
    .map((file) => {
      const segs = file.slice("src/pages/".length).replace(/\.astro$/, "").split("/").filter((s, i, a) => !(s === "index" && i === a.length - 1));
      const names: string[] = [];
      let score = 0;
      const re = segs
        .map((s) => {
          const rest = s.match(/^\[\.\.\.(.+)\]$/);
          if (rest) return names.push(rest[1]), (score += 100), "(?:/(.*))?";
          return s.replace(/\[([^\]]+)\]|[.*+?^${}()|\\]/g, (m, p) => (p ? (names.push(p), (score += 10), "([^/]+)") : `\\${m}`)).replace(/^/, "/");
        })
        .join("");
      return { file, re: new RegExp(`^${re}/?$`), names, score: score - segs.length };
    })
    .sort((a, b) => a.score - b.score);

/** The repo's source as it is after a commit that wrote `contents` (texts) and `saved` (every path, images too). */
export const afterCommit = <S extends { files: Record<string, string>; paths: string[] }>(source: S, contents: Record<string, string>, saved: string[]): S => ({
  ...source,
  files: { ...source.files, ...contents },
  paths: [...new Set([...source.paths, ...saved])],
});
