import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Copy, Globe, GripVertical, IndentDecrease, IndentIncrease, Loader2, MapPin, Menu as MenuIcon, Plus, Save, Trash2, X } from "lucide-react";
import { button, inputClass, sectionLabel, tabList, tabTrigger } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import { isMirror, type Locations } from "@/lib/menulocations";
import { t } from "@/lib/i18n-react";

type Item = { label: string; href: string; children?: Item[]; [key: string]: unknown };
type MenuFile = { path: string; name: string; sha: string | null; menus: Record<string, Item[]> };
/**
 * `theme` false: the theme doesn't read the locations file, so saving it also copies each location's menu
 * into the key the theme reads (menulocations.ts). `sha` null: the file isn't in the repo yet.
 */
type Props = { api: string; files: MenuFile[]; links: string[]; locations: { path: string; theme: boolean; sha: string | null; value: Locations }; autoAdd: { sha: string | null; value: string[] } };
/** A menu as a flat list: a row is a submenu link of the nearest row above it one level up (three levels at most). */
type Depth = 0 | 1 | 2;
type Row = { item: Item; depth: Depth; id: number };
const MAX_DEPTH = 2;

let ids = 0;
const flatten = (items: Item[], depth: Depth = 0): Row[] =>
  items.flatMap(({ children, ...item }) => [{ item: item as Item, depth, id: ids++ }, ...(depth < MAX_DEPTH ? flatten(children ?? [], (depth + 1) as Depth) : [])]);
const nest = (rows: Row[]): Item[] => {
  const out: Item[] = [];
  // The last item at each level, where a deeper row goes.
  const last: Item[] = [];
  for (const { item, depth } of rows) {
    const copy = { ...item };
    const parent = depth ? last[depth - 1] : undefined;
    if (parent) parent.children = [...(parent.children ?? []), copy];
    else out.push(copy);
    last[parent ? depth : 0] = copy;
    last.length = (parent ? depth : 0) + 1;
  }
  return out;
};
/** No row deeper than one level below the row above it (the first row is top level). */
const fixDepths = (rows: Row[]) => rows.map((r, i, all) => (i === 0 ? (r.depth ? { ...r, depth: 0 as Depth } : r) : r.depth > all[i - 1].depth + 1 ? { ...r, depth: (all[i - 1].depth + 1) as Depth } : r));
/** How many rows from `i` belong to its block: the row and its submenu links. */
const blockSize = (rows: Row[], i: number) => {
  let size = 1;
  while (rows[i + size] && rows[i + size].depth > rows[i].depth) size++;
  return size;
};

const KEY = /^[A-Za-z][\w-]{0,40}$/;
/** "Footer links" -> "footer-links", the key the theme and the locations file use. */
const keyOf = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/^(?=[^a-z])/, "menu-").slice(0, 41);
const stemOf = (path: string) => path.split("/").pop()!.replace(/\.json$/, "");
/** The badge on a menu item: the theme's type, else where the link goes. */
const kindOf = (item: Item) => (typeof item.type === "string" ? titled(item.type) : /^(https?:|mailto:|tel:)/.test(item.href) ? t("menus.kind.custom") : item.href.startsWith("#") ? t("menus.kind.anchor") : t("menus.kind.page"));
const titled = (k: string) => k[0].toUpperCase() + k.slice(1).replace(/[-_]+/g, " ");
// Icon tones: moves are neutral, nesting is blue, adding is green, deleting is red.
const MOVE = `${button("ghost", "icon")} text-muted-foreground hover:text-foreground`;
const DELETE = "text-destructive hover:bg-destructive/10";
const ADD = "[&_svg]:text-emerald-500";

const post = async (url: string, body: unknown) => {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ error: t("members.unexpected") }));
  if (!res.ok) throw new Error(json.error);
  return json.data;
};

/** One-line text input with Add / Cancel, for naming a new location. */
const NameForm = ({ label, placeholder, onAdd, onCancel }: { label: string; placeholder: string; onAdd: (name: string) => void; onCancel: () => void }) => {
  const [name, setName] = useState("");
  return (
    <form className="flex items-center gap-1" onSubmit={(e) => (e.preventDefault(), onAdd(name))}>
      <input autoFocus aria-label={label} placeholder={placeholder} className={`${inputClass} h-8 w-40`} value={name} onChange={(e) => setName(e.target.value)} />
      <button type="submit" className={button("outline", "sm")}>{t("menus.create")}</button>
      <button type="button" aria-label={t("common.cancel")} className={button("ghost", "icon")} onClick={onCancel}><X /></button>
    </form>
  );
};

export default function MenusEditor({ api, files: initial, links, locations: initialLocations, autoAdd: initialAutoAdd }: Props) {
  const [files, setFiles] = useState(initial);
  const [fileIndex, setFileIndex] = useState(0);
  const file = files[fileIndex];
  // Working copy of the language's menus; the open one lives in `rows` until you switch away.
  const [work, setWork] = useState(file.menus);
  const [menu, setMenu] = useState(Object.keys(file.menus).find((k) => initialLocations.theme || !isMirror(initialLocations.value, k)) ?? "");
  const [rows, setRows] = useState(() => flatten(file.menus[menu] ?? []));
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error?: boolean; text: string } | null>(null);
  const [locSaved, setLocSaved] = useState(initialLocations);
  const [locs, setLocs] = useState<Locations>(initialLocations.value);
  const [autoAddSaved, setAutoAddSaved] = useState(initialAutoAdd);
  const [autoAdd, setAutoAdd] = useState(initialAutoAdd.value);
  // Bulk select: ids of the picked rows; null while it's off.
  const [picked, setPicked] = useState<Set<number> | null>(null);
  const [tab, setTab] = useState<"edit" | "locations">("edit");
  const [openIds, setOpenIds] = useState<Set<number>>(new Set());
  // Drag and drop: a row is draggable only while its handle is held, so text in its inputs stays selectable.
  const [grabbed, setGrabbed] = useState<number | null>(null);
  const [dragId, setDragId] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const toggleOpen = (id: number) => setOpenIds((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  // A menu missing from this language (made in another one) joins the file only once it gets links.
  const current = menu && (menu in work || rows.length) ? { ...work, [menu]: nest(rows) } : work;
  const dirty = JSON.stringify(current) !== JSON.stringify(file.menus);
  const locsDirty = JSON.stringify(locs) !== JSON.stringify(locSaved.value);
  const autoAddDirty = JSON.stringify(autoAdd) !== JSON.stringify(autoAddSaved.value);
  const virtual = !locSaved.theme;
  // Menus of every language, so a menu made in one can be filled in the others; a location's copy isn't one.
  const menuKeys = [...new Set([...files.flatMap((f) => Object.keys(f.menus)), ...Object.keys(current), ...(menu ? [menu] : [])])].filter((k) => k === menu || !virtual || !isMirror(locSaved.value, k));
  const shownAt = Object.keys(locs).filter((l) => locs[l].menu === menu);

  // The "Add menu items" panel (Astro) sends links and filters its entries by this file's language.
  useEffect(() => {
    const add = (e: Event) => setRows((r) => [...r, ...(e as CustomEvent<Item[]>).detail.map((item) => ({ item, depth: 0 as const, id: ids++ }))]);
    window.addEventListener("gitupcms:menu-add", add);
    return () => window.removeEventListener("gitupcms:menu-add", add);
  }, []);
  useEffect(() => {
    document.body.dataset.menuLocale = stemOf(file.path);
    window.dispatchEvent(new Event("gitupcms:menu-locale"));
  }, [file.path]);

  const open = (menus: Record<string, Item[]>, key: string) => {
    setWork(menus);
    setMenu(key);
    setRows(flatten(menus[key] ?? []));
  };
  const pickFile = (next: number) => {
    if (dirty && !confirm(t("menus.discard"))) return;
    setFileIndex(next);
    open(files[next].menus, menu);
    setMessage(null);
  };
  // Mirrors are menu file keys too, so the dialog refuses them as well.
  const openCreate = () => window.dispatchEvent(new CustomEvent("gitupcms:menu-create-open", { detail: { locations: Object.keys(locs).map((l) => ({ value: l, label: titled(l) })), keys: [...menuKeys, ...Object.keys(locs)] } }));
  /** From the "Create a menu" dialog (menus.astro). shortcut: the name only makes the key; upgrade when menus get titles. */
  const createMenu = ({ key, location, language }: { key: string; location: string; language: string }) => {
    if (!KEY.test(key)) return setMessage({ error: true, text: t("menus.invalidKey", { key }) });
    // "All languages": the open language's file; the others show the menu in their list and fill it when edited.
    const index = language ? files.findIndex((f) => f.path === language) : fileIndex;
    if (index !== fileIndex && dirty && !confirm(t("menus.discard"))) return;
    setFileIndex(index);
    open({ ...(index === fileIndex ? current : files[index].menus), [key]: [] }, key);
    if (location) setLocs(assign(locs, key, location));
    setPicked(null);
    setMessage({ text: t("menus.created", { key }) });
  };
  const createRef = useRef(createMenu);
  createRef.current = createMenu;
  useEffect(() => {
    const create = (e: Event) => createRef.current((e as CustomEvent).detail);
    window.addEventListener("gitupcms:menu-create", create);
    return () => window.removeEventListener("gitupcms:menu-create", create);
  }, []);
  const deleteMenu = () => {
    if (!confirm(t("menus.deleteConfirm", { menu, file: file.path }))) return;
    const { [menu]: _, ...rest } = current;
    open(rest, Object.keys(rest)[0] ?? "");
  };
  const update = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...rows];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    // The first link can't be a submenu link, nor one skip a level.
    setRows(fixDepths(next));
  };
  /** Puts a copy of the row (with its submenu links) right after it. */
  const duplicate = (i: number) => {
    const size = blockSize(rows, i);
    const copy = rows.slice(i, i + size).map((r) => ({ ...r, item: structuredClone(r.item), id: ids++ }));
    setRows([...rows.slice(0, i + size), ...copy, ...rows.slice(i + size)]);
  };
  /** Removes rows; submenu links of a removed item move up a level. */
  const removeRows = (gone: Set<number>) => {
    // Depths of the removed rows above the current one, still open.
    const removed: number[] = [];
    const next = rows.flatMap((r) => {
      while (removed.length && removed.at(-1)! >= r.depth) removed.pop();
      if (gone.has(r.id)) return removed.push(r.depth), [];
      return [{ ...r, depth: Math.max(0, r.depth - removed.length) as Depth }];
    });
    setRows(fixDepths(next));
    setPicked((p) => p && new Set([...p].filter((id) => !gone.has(id))));
  };
  /** Save menu / Save locations: everything changed (the menu file, Auto add pages, the locations) in one commit. */
  const saveAll = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await post(`${api}/menus`, {
        ...(dirty && { menus: { path: file.path, sha: file.sha, value: current } }),
        ...(autoAddDirty && { autoAdd: { sha: autoAddSaved.sha, value: autoAdd } }),
        ...(locsDirty && { locations: { sha: locSaved.sha, value: locs } }),
      });
      if (res.autoAdd) setAutoAddSaved(res.autoAdd);
      const value: Locations = res.locations?.value ?? locSaved.value;
      if (res.locations) {
        setLocSaved({ ...locSaved, ...res.locations });
        setLocs(value);
      }
      // The server may refill location keys in every language, and move a location's own menu (header -> header-menu).
      const changed = new Map<string, { sha: string; menus: Record<string, Item[]> }>(res.files.map((f: any) => [f.path, f]));
      const next = files.map((f) => (changed.has(f.path) ? { ...f, ...changed.get(f.path)! } : f));
      setFiles(next);
      const menus = next[fileIndex].menus;
      const shown = (k: string) => k in menus && (!virtual || !isMirror(value, k));
      const moved = Object.keys(menus).find((k) => k.startsWith(`${menu}-menu`) && !(k in files[fileIndex].menus));
      open(menus, moved ?? (shown(menu) ? menu : (Object.keys(menus).find(shown) ?? "")));
      setPicked(null);
      setMessage({ text: res.review ? t("pages.sentReview", { n: res.review.number }) : t("menus.savedCommit", { files: res.saved.join(", ") }) });
    } catch (e: any) {
      setMessage({ error: true, text: e.message });
    }
    setBusy(false);
  };

  const createLocation = (name: string) => {
    const key = keyOf(name);
    if (!KEY.test(key)) return setMessage({ error: true, text: t("menus.locationName") });
    if (key in locs) return setMessage({ error: true, text: t("menus.locationExists", { key }) });
    setLocs({ ...locs, [key]: { menu: "" } });
    setCreating(false);
    setMessage({ text: t(virtual ? "menus.locationAddedVirtual" : "menus.locationAdded", { key }) });
  };
  /** Shows `key` at `loc` only (a menu has one location here); "" takes it off every location. */
  const assign = (all: Locations, key: string, loc: string): Locations =>
    Object.fromEntries(Object.entries(all).map(([l, { menu: m }]) => [l, { menu: l === loc ? key : m === key ? "" : m }]));
  const pickTab = (next: "edit" | "locations") => {
    setTab(next);
    // The Astro "Add menu items" panel hides itself on the locations tab (in-data-[menu-tab=locations]).
    document.body.dataset.menuTab = next;
  };
  /** Drops the dragged row (with its submenu links) before or after row `to`. */
  const drop = (to: number) => {
    const from = rows.findIndex((r) => r.id === dragId);
    setDragId(null);
    if (from < 0 || from === to) return;
    const size = blockSize(rows, from);
    if (to > from && to < from + size) return;
    const block = rows.slice(from, from + size);
    const rest = [...rows.slice(0, from), ...rows.slice(from + size)];
    const at = to > from ? to - size + 1 : to;
    setRows(fixDepths([...rest.slice(0, at), ...block, ...rest.slice(at)]));
  };

  const locationsList = (
    <ul className="divide-y rounded-lg border">
      {Object.entries(locs).map(([key, { menu: m }]) => (
        <li key={key} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
          <MapPin className="text-muted-foreground size-4" />
          <span className="min-w-24 font-medium">{titled(key)}</span>
          <code className="text-muted-foreground text-xs">{key}</code>
          <Select aria-label={t("menus.shownAt", { name: key })} className="ml-auto w-48" options={[{ value: "", label: t("menus.noMenu") }, ...menuKeys.map((k) => ({ value: k, label: titled(k) }))]} value={m} onChange={(v) => setLocs({ ...locs, [key]: { menu: v } })} />
          <button type="button" aria-label={t("menus.deleteLocation", { name: key })} className={`${button("ghost", "icon")} ${DELETE}`} onClick={() => confirm(t(virtual ? "menus.deleteLocationVirtual" : "menus.deleteLocationTheme", { key })) && setLocs(Object.fromEntries(Object.entries(locs).filter(([k]) => k !== key)))}><Trash2 /></button>
        </li>
      ))}
      {!Object.keys(locs).length && <li className="text-muted-foreground px-3 py-4 text-center text-sm">{t("menus.noLocations")}</li>}
    </ul>
  );

  return (
    <>
      <div className="col-span-full flex flex-col gap-4">
        <div role="tablist" aria-label={t("nav.menus")} className={tabList}>
          {(["edit", "locations"] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-state={tab === id ? "active" : "inactive"} className={tabTrigger} onClick={() => pickTab(id)}>
              {id === "edit" ? t("menus.tab.edit") : t("menus.tab.locations")}
            </button>
          ))}
        </div>
        {tab === "edit" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border p-3">
          <span className="text-muted-foreground flex items-center gap-2 text-sm"><Globe className="size-4" /> {t("header.language")}</span>
          <Select aria-label={t("header.language")} className="w-48" options={files.map((f, i) => ({ value: String(i), label: f.name }))} value={String(fileIndex)} onChange={(v) => pickFile(Number(v))} />
          {(
            <>
              <span className="text-muted-foreground flex items-center gap-2 text-sm"><MenuIcon className="size-4" /> {t("menus.selectMenu")}</span>
              {menuKeys.length > 0 && <Select aria-label={t("menus.menuToEdit")} className="w-48" options={menuKeys.map((k) => ({ value: k, label: `${titled(k)} (${k})` }))} value={menu} onChange={(v) => open(current, v)} />}
              <span className="text-muted-foreground text-sm">
                {t("menus.or")}{" "}
                <button type="button" className="text-primary inline-flex items-center gap-1 font-medium hover:underline" onClick={openCreate}><Plus className="size-4" /> {t("menus.createNew")}</button>
              </span>
            </>
          )}
          <code className="text-muted-foreground ml-auto text-xs">{file.path}</code>
        </div>
        )}
        {message && <p role="alert" className={`rounded-lg border px-3 py-2 text-sm ${message.error ? "border-destructive/40 text-destructive" : "text-muted-foreground"}`}>{message.text}</p>}
      </div>

      {tab === "edit" ? (
        <section className="flex min-w-0 flex-col gap-2 lg:col-start-2 lg:row-start-3">
          <p className={sectionLabel}>{t("menus.structure")}</p>
          <div className="flex flex-col rounded-xl border">
            {menu && (
              <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
                <span className="text-muted-foreground text-xs uppercase">{t("general.name")}</span>
                <span className="font-medium">{titled(menu)}</span>
                <span className="text-muted-foreground text-xs">{t("configure.key")}: <code>{menu}</code></span>
                <span className="text-muted-foreground ml-auto flex items-center gap-1 text-xs">
                  <MapPin className="size-3.5" /> {shownAt.length ? t("menus.shownAtList", { list: shownAt.map(titled).join(", ") }) : t("menus.notShown")}
                </span>
              </div>
            )}
            <div className="flex flex-col gap-2 p-4">
              {menu && rows.length > 0 && (
                <div className="mb-1 flex flex-wrap items-center gap-3 text-sm">
                  <p className="text-muted-foreground">{t("menus.dragHint")}</p>
                  <label className="ml-auto flex items-center gap-2">
                    <input type="checkbox" className="size-4 accent-current" checked={!!picked} onChange={(e) => setPicked(e.target.checked ? new Set() : null)} /> {t("menus.bulk")}
                  </label>
                </div>
              )}
              {picked && rows.length > 0 && (
                <div className="bg-muted/40 flex flex-wrap items-center gap-3 rounded-lg px-3 py-2 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="size-4 accent-current" checked={picked.size === rows.length} onChange={(e) => setPicked(new Set(e.target.checked ? rows.map((r) => r.id) : []))} /> {t("menus.selectAll")}
                  </label>
                  <span className="text-muted-foreground">{t("menus.selected", { n: picked.size })}</span>
                  <button type="button" disabled={!picked.size} className={`${button("ghost", "sm")} ${DELETE} ml-auto`} onClick={() => removeRows(picked)}><Trash2 /> {t("menus.removeSelected")}</button>
                </div>
              )}
              <datalist id="menu-links">{links.map((l) => <option key={l} value={l} />)}</datalist>
              <ul className="flex flex-col gap-2">
                {rows.map((r, i) => (
                  <li
                    key={r.id}
                    draggable={grabbed === r.id}
                    onDragStart={(e) => (setDragId(r.id), (e.dataTransfer.effectAllowed = "move"))}
                    onDragEnd={() => (setDragId(null), setGrabbed(null), setOver(null))}
                    onDragOver={(e) => dragId !== null && (e.preventDefault(), setOver(r.id))}
                    onDrop={(e) => (e.preventDefault(), setOver(null), drop(i))}
                    className={`bg-muted/40 hover:bg-muted/60 rounded-lg transition-colors ${["", "ml-8", "ml-16"][r.depth]} ${dragId === r.id ? "opacity-50" : ""} ${over === r.id && dragId !== r.id ? "ring-primary ring-2" : ""}`}
                  >
                    <div className="flex items-center gap-2 px-2 py-2">
                      {picked && (
                        <input
                          type="checkbox"
                          aria-label={t("menus.selectName", { name: r.item.label || t("menus.linkName") })}
                          className="size-4 accent-current"
                          checked={picked.has(r.id)}
                          onChange={() => setPicked((p) => { const n = new Set(p); if (!n.delete(r.id)) n.add(r.id); return n; })}
                        />
                      )}
                      <span
                        aria-hidden="true"
                        title={t("menus.drag")}
                        className="text-muted-foreground hover:text-foreground cursor-grab touch-none p-1 active:cursor-grabbing"
                        onPointerDown={() => setGrabbed(r.id)}
                        onPointerUp={() => setGrabbed(null)}
                      >
                        <GripVertical className="size-4" />
                      </span>
                      <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium outline-none focus-visible:underline" onClick={() => toggleOpen(r.id)}>
                        {r.item.label || <span className="text-muted-foreground">{t("menus.untitled")}</span>}
                      </button>
                      <button type="button" aria-label={t("menus.duplicateName", { name: r.item.label || t("menus.linkName") })} title={t("menus.duplicate")} className={MOVE} onClick={() => duplicate(i)}>
                        <Copy />
                      </button>
                      <span className="text-muted-foreground rounded-full border px-2 py-0.5 text-xs">{kindOf(r.item)}</span>
                      <button type="button" aria-label={t(openIds.has(r.id) ? "menus.closeName" : "menus.openName", { name: r.item.label || t("menus.linkName") })} aria-expanded={openIds.has(r.id)} className={`${button("ghost", "icon")} text-muted-foreground`} onClick={() => toggleOpen(r.id)}>
                        <ChevronDown className={`transition-transform ${openIds.has(r.id) ? "rotate-180" : ""}`} />
                      </button>
                    </div>
                    {openIds.has(r.id) && (
                      <div className="flex flex-col gap-2 px-3 pb-3">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input aria-label={t("menus.label")} placeholder={t("menus.label")} className={`${inputClass} h-9`} value={r.item.label} onChange={(e) => update(i, { item: { ...r.item, label: e.target.value } })} />
                          <input aria-label={t("menus.link")} placeholder={t("menus.linkPh")} list="menu-links" className={`${inputClass} h-9`} value={r.item.href} onChange={(e) => update(i, { item: { ...r.item, href: e.target.value } })} />
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <button type="button" aria-label={t("menus.moveUp")} disabled={i === 0} className={MOVE} onClick={() => move(i, -1)}><ArrowUp /></button>
                          <button type="button" aria-label={t("menus.moveDown")} disabled={i === rows.length - 1} className={MOVE} onClick={() => move(i, 1)}><ArrowDown /></button>
                          {r.depth > 0 && (
                            <button type="button" className={`${button("ghost", "sm")} text-muted-foreground hover:text-foreground`} onClick={() => setRows(fixDepths(rows.map((x, j) => (j === i ? { ...x, depth: (x.depth - 1) as Depth } : x))))}><IndentDecrease /> {t("menus.outOfSubmenu")}</button>
                          )}
                          {r.depth < MAX_DEPTH && (
                            <button type="button" disabled={i === 0 || rows[i - 1].depth < r.depth} className={`${button("ghost", "sm")} text-muted-foreground hover:text-foreground`} onClick={() => update(i, { depth: (r.depth + 1) as Depth })}><IndentIncrease /> {t("menus.submenu")}</button>
                          )}
                          <button type="button" className={`${button("ghost", "sm")} ${DELETE} ml-auto`} onClick={() => removeRows(new Set([r.id]))}><Trash2 /> {t("configure.remove")}</button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {!rows.length && <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">{menu ? t("menus.empty") : t("menus.noMenus")}</p>}
              <button type="button" disabled={!menu} className={`${button("outline")} ${ADD} w-full`} onClick={() => { const id = ids++; setRows([...rows, { item: { label: "", href: "/" }, depth: 0, id }]); toggleOpen(id); }}>
                <Plus /> {t("menus.addLink")}
              </button>
            </div>
            {menu && (
              <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm">
                <p className="font-medium">{t("menus.settings")}</p>
                <div className="grid items-center gap-x-6 gap-y-3 sm:grid-cols-[9rem_1fr]">
                  <span className="text-muted-foreground">{t("menus.autoAdd")}</span>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="size-4 accent-current" checked={autoAdd.includes(menu)} onChange={(e) => setAutoAdd(e.target.checked ? [...autoAdd, menu] : autoAdd.filter((k) => k !== menu))} />
                    {t("menus.autoAddHint")}
                  </label>
                  <span className="text-muted-foreground">{t("menus.displayLocation")}</span>
                  <Select
                    aria-label={t("menus.displayLocation")}
                    className="w-56"
                    options={[{ value: "", label: t("menus.notAssigned") }, ...Object.keys(locs).map((l) => ({ value: l, label: titled(l) }))]}
                    value={shownAt[0] ?? ""}
                    onChange={(v) => setLocs(assign(locs, menu, v))}
                  />
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
              <button type="button" disabled={(!dirty && !locsDirty && !autoAddDirty) || busy || rows.some((r) => !r.item.label.trim() || !r.item.href.trim())} onClick={saveAll} className={button("primary")}>
                {busy ? <Loader2 className="animate-spin" /> : <Save />} {t("menus.save")}
              </button>
              {menu && <button type="button" className={`${button("ghost")} ${DELETE} ml-auto`} onClick={deleteMenu}><Trash2 /> {t("menus.delete")}</button>}
            </div>
          </div>
        </section>
      ) : (
        <section className="flex min-w-0 flex-col gap-2 lg:col-span-2 lg:row-start-3">
          <p className={sectionLabel}>{t("menus.displayLocations")}<code className="ml-2 normal-case tracking-normal">{locSaved.path}</code></p>
          <div className="flex flex-col gap-3 rounded-xl border p-4">
            <p className="text-muted-foreground text-sm">
              {virtual
                ? t("menus.locationsHelpVirtual")
                : t("menus.locationsHelp")}
            </p>
            {locationsList}
            <div className="flex flex-wrap items-center gap-2">
              {creating ? (
                <NameForm label={t("menus.newLocationName")} placeholder={t("menus.sidebar")} onAdd={createLocation} onCancel={() => setCreating(false)} />
              ) : (
                <button type="button" className={`${button("outline")} ${ADD}`} onClick={() => setCreating(true)}><Plus /> {t("menus.newLocation")}</button>
              )}
              <button type="button" disabled={!locsDirty || busy} onClick={saveAll} className={`${button("primary")} ml-auto`}>
                {busy ? <Loader2 className="animate-spin" /> : <Save />} {t("menus.saveLocations")}
              </button>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
