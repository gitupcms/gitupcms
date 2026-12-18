import { useEffect, useMemo, useState } from "react";
import {
  Braces,
  ChevronDown,
  ChevronRight,
  File,
  FileCode,
  FileCog,
  FileImage,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  Palette,
  Search,
  type LucideIcon,
} from "lucide-react";
import { inputClass } from "@/components/ui/island";
import { t } from "@/lib/i18n-react";

type Node = { name: string; path: string; children?: Node[] };

/** Colored icons per file type, like a code editor's file tree. */
const ICONS: [RegExp, LucideIcon, string][] = [
  [/\.astro$/, FileCode, "text-orange-500"],
  [/\.(tsx|jsx)$/, FileCode, "text-cyan-500"],
  [/\.(ts|mts|cts)$/, FileCode, "text-blue-500"],
  [/\.(js|mjs|cjs)$/, FileCode, "text-yellow-500"],
  [/\.(vue|svelte)$/, FileCode, "text-emerald-500"],
  [/\.(json|jsonc)$/, Braces, "text-amber-500"],
  [/\.(md|mdx|mdoc|txt)$/, FileText, "text-sky-500"],
  [/\.(css|scss|sass|less)$/, Palette, "text-pink-500"],
  [/\.(png|jpe?g|gif|webp|avif|svg|ico)$/, FileImage, "text-green-500"],
  [/\.(ya?ml|toml|env.*|lock)$|^\.|config\./, FileCog, "text-violet-400"],
  [/\.html?$/, FileCode, "text-red-500"],
];
export const fileIcon = (name: string): [LucideIcon, string] => {
  const hit = ICONS.find(([re]) => re.test(name));
  return hit ? [hit[1], hit[2]] : [File, "text-muted-foreground"];
};

const buildTree = (paths: string[]) => {
  const root: Node = { name: "", path: "", children: [] };
  for (const path of paths) {
    let dir = root;
    path.split("/").forEach((name, i, parts) => {
      const sub = parts.slice(0, i + 1).join("/");
      if (i === parts.length - 1) return dir.children!.push({ name, path: sub });
      let next = dir.children!.find((c) => c.children && c.name === name);
      if (!next) dir.children!.push((next = { name, path: sub, children: [] }));
      dir = next;
    });
  }
  const sort = (n: Node) => {
    n.children?.sort((a, b) => Number(!a.children) - Number(!b.children) || a.name.localeCompare(b.name));
    n.children?.forEach(sort);
  };
  sort(root);
  return root.children!;
};

type Props = { api: string; files: string[]; path: string | null; onOpen: (path: string) => void };

/** Read-only view of the repo: a file tree and the selected file, highlighted. */
export default function CodeView({ api, files, path, onOpen }: Props) {
  const tree = useMemo(() => buildTree(files), [files]);
  const [open, setOpen] = useState<Set<string>>(() => new Set(path ? path.split("/").slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join("/")) : ["src"]));
  const [query, setQuery] = useState("");
  const [file, setFile] = useState<{ path: string; html: string | null; size: number; lines?: number; error?: string } | null>(null);

  useEffect(() => {
    if (!path) return;
    // Unfold the folders down to the opened file.
    setOpen((o) => new Set([...o, ...path.split("/").slice(0, -1).map((_, i, a) => a.slice(0, i + 1).join("/"))]));
    let live = true;
    setFile(null);
    fetch(`${api}/visual/file?path=${encodeURIComponent(path)}`)
      .then((r) => r.json())
      .then((j) => live && setFile(j.data ?? { path, html: null, size: 0, error: j.error }))
      .catch((e) => live && setFile({ path, html: null, size: 0, error: e.message }));
    return () => {
      live = false;
    };
  }, [api, path]);

  const toggle = (p: string) => setOpen((o) => (o.has(p) ? new Set([...o].filter((x) => x !== p)) : new Set([...o, p])));
  const matches = query.trim() ? files.filter((f) => f.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 200) : null;

  const row = (n: Node, depth: number) => {
    const isDir = !!n.children;
    const expanded = open.has(n.path);
    const [Icon, color] = isDir ? [expanded ? FolderOpen : Folder, "text-amber-400"] : fileIcon(n.name);
    return (
      <li key={n.path}>
        <button
          type="button"
          onClick={() => (isDir ? toggle(n.path) : onOpen(n.path))}
          aria-expanded={isDir ? expanded : undefined}
          className={`flex w-full min-w-0 items-center gap-1.5 py-1 pr-2 text-left text-sm ${n.path === path ? "bg-blue-500/10 text-blue-500" : "hover:bg-muted"}`}
          style={{ paddingLeft: `${8 + depth * 14}px` }}
        >
          {isDir ? expanded ? <ChevronDown className="size-3.5 shrink-0 opacity-60" /> : <ChevronRight className="size-3.5 shrink-0 opacity-60" /> : <span className="w-3.5 shrink-0" />}
          <Icon className={`size-4 shrink-0 ${color}`} />
          <span className="truncate">{n.name}</span>
        </button>
        {isDir && expanded && <ul>{n.children!.map((c) => row(c, depth + 1))}</ul>}
      </li>
    );
  };

  return (
    <div className="flex min-h-0 flex-1">
      <nav aria-label={t("visual.files")} className="flex w-64 shrink-0 flex-col border-r">
        <label className="relative border-b p-2">
          <Search className="text-muted-foreground absolute top-1/2 left-4 size-3.5 -translate-y-1/2" />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("visual.searchFiles")} aria-label={t("visual.searchFiles")} className={`${inputClass} h-8 pl-7 text-xs`} />
        </label>
        <ul className="min-h-0 flex-1 overflow-auto py-1">
          {matches && !matches.length && <li className="text-muted-foreground px-3 py-1 text-xs">{t("visual.noFileMatch")}</li>}
          {matches
            ? matches.map((f) => {
                const [Icon, color] = fileIcon(f.split("/").pop()!);
                return (
                  <li key={f}>
                    <button type="button" onClick={() => onOpen(f)} className={`flex w-full min-w-0 items-center gap-1.5 px-3 py-1 text-left text-xs ${f === path ? "text-blue-500" : "hover:bg-muted"}`}>
                      <Icon className={`size-4 shrink-0 ${color}`} />
                      <span className="truncate">{f}</span>
                    </button>
                  </li>
                );
              })
            : tree.map((n) => row(n, 0))}
        </ul>
      </nav>
      <section className="flex min-w-0 flex-1 flex-col">
        {path && (
          <div className="flex items-center gap-2 border-b px-4 py-2 text-sm">
            {(() => {
              const [Icon, color] = fileIcon(path.split("/").pop()!);
              return <Icon className={`size-4 ${color}`} />;
            })()}
            <span className="truncate font-mono text-xs">{path}</span>
            {file?.lines && <span className="text-muted-foreground ml-auto text-xs">{t("visual.lines", { n: file.lines })}</span>}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-auto">
          {!path ? (
            <p className="text-muted-foreground p-6 text-sm">{t("visual.pickFile")}</p>
          ) : !file ? (
            <Loader2 className="text-muted-foreground m-6 size-5 animate-spin" />
          ) : file.error ? (
            <p className="text-destructive p-6 text-sm">{file.error}</p>
          ) : file.html ? (
            <div className="code-view text-[13px] leading-5" dangerouslySetInnerHTML={{ __html: file.html }} />
          ) : /\.(png|jpe?g|gif|webp|avif|svg|ico)$/i.test(path) ? (
            <p className="text-muted-foreground p-6 text-sm">{t("visual.imageFile", { kb: Math.round(file.size / 1024) })}</p>
          ) : (
            <p className="text-muted-foreground p-6 text-sm">{t("visual.tooLarge", { kb: Math.round(file.size / 1024) })}</p>
          )}
        </div>
      </section>
    </div>
  );
}
