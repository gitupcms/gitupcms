import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, Copy, Globe, GripVertical, IndentDecrease, IndentIncrease, Loader2, MapPin, Menu as MenuIcon, Plus, Save, Trash2, X } from "lucide-react";
import { button, inputClass, sectionLabel, tabList, tabTrigger } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import { isMirror, type Locations } from "@/lib/menulocations";

type Item = { label: string; href: string; children?: Item[]; [key: string]: unknown };
type MenuFile = { path: string; name: string; sha: string | null; menus: Record<string, Item[]> };
/**
 * `theme` false: the theme doesn't read the locations file, so saving it also copies each location's menu
 * into the key the theme reads (menulocations.ts). `sha` null: the file isn't in the repo yet.
 */
type Props = { api: string; files: MenuFile[]; links: string[]; locations: { path: string; theme: boolean; sha: string | null; value: Locations }; autoAdd: { sha: string | null; value: string[] } };
/** A menu as a flat list: depth 1 items are submenu links of the depth 0 item above them. */
type Row = { item: Item; depth: 0 | 1; id: number };

let ids = 0;
const flatten = (items: Item[]): Row[] =>
  items.flatMap(({ children, ...item }) => [{ item: item as Item, depth: 0 as const, id: ids++ }, ...(children ?? []).map((c) => ({ item: c, depth: 1 as const, id: ids++ }))]);
const nest = (rows: Row[]): Item[] => {
  const out: Item[] = [];
  for (const { item, depth } of rows) {
    const parent = out.at(-1);
    if (depth === 1 && parent) parent.children = [...(parent.children ?? []), item];
    else out.push({ ...item });
  }
  return out;
};

const KEY = /^[A-Za-z][\w-]{0,40}$/;
/** "Footer links" -> "footer-links", the key the theme and the locations file use. */
const keyOf = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").replace(/^(?=[^a-z])/, "menu-").slice(0, 41);
const stemOf = (path: string) => path.split("/").pop()!.replace(/\.json$/, "");
/** The badge on a menu item: the theme's type, else where the link goes. */
const kindOf = (item: Item) => (typeof item.type === "string" ? titled(item.type) : /^(https?:|mailto:|tel:)/.test(item.href) ? "Custom" : item.href.startsWith("#") ? "Anchor" : "Page");
const titled = (k: string) => k[0].toUpperCase() + k.slice(1).replace(/[-_]+/g, " ");
// Icon tones: moves are neutral, nesting is blue, adding is green, deleting is red.
const MOVE = `${button("ghost", "icon")} text-muted-foreground hover:text-foreground`;
const DELETE = "text-destructive hover:bg-destructive/10";
const ADD = "[&_svg]:text-emerald-500";

const post = async (url: string, body: unknown) => {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({ error: "Unexpected response." }));
  if (!res.ok) throw new Error(json.error);
  return json.data;
};

/** One-line text input with Add / Cancel, for naming a new location. */
const NameForm = ({ label, placeholder, onAdd, onCancel }: { label: string; placeholder: string; onAdd: (name: string) => void; onCancel: () => void }) => {
  const [name, setName] = useState("");
  return (
    <form className="flex items-center gap-1" onSubmit={(e) => (e.preventDefault(), onAdd(name))}>
      <input autoFocus aria-label={label} placeholder={placeholder} className={`${inputClass} h-8 w-40`} value={name} onChange={(e) => setName(e.target.value)} />
      <button type="submit" className={button("outline", "sm")}>Create</button>
      <button type="button" aria-label="Cancel" className={button("ghost", "icon")} onClick={onCancel}><X /></button>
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
    if (dirty && !confirm("Discard the unsaved changes to this language's menus?")) return;
    setFileIndex(next);
    open(files[next].menus, menu);
    setMessage(null);
  };
  // Mirrors are menu file keys too, so the dialog refuses them as well.
  const openCreate = () => window.dispatchEvent(new CustomEvent("gitupcms:menu-create-open", { detail: { locations: Object.keys(locs).map((l) => ({ value: l, label: titled(l) })), keys: [...menuKeys, ...Object.keys(locs)] } }));
  /** From the "Create a menu" dialog (menus.astro). shortcut: the name only makes the key; upgrade when menus get titles. */
  const createMenu = ({ key, location, language }: { key: string; location: string; language: string }) => {
    if (!KEY.test(key)) return setMessage({ error: true, text: `"${key}" is not a valid key.` });
    // "All languages": the open language's file; the others show the menu in their list and fill it when edited.
    const index = language ? files.findIndex((f) => f.path === language) : fileIndex;
    if (index !== fileIndex && dirty && !confirm("Discard the unsaved changes to this language's menus?")) return;
    setFileIndex(index);
    open({ ...(index === fileIndex ? current : files[index].menus), [key]: [] }, key);
    if (location) setLocs(assign(locs, key, location));
    setPicked(null);
    setMessage({ text: `Menu "${key}" created. Add links, then save it.` });
  };
  const createRef = useRef(createMenu);
  createRef.current = createMenu;
  useEffect(() => {
    const create = (e: Event) => createRef.current((e as CustomEvent).detail);
    window.addEventListener("gitupcms:menu-create", create);
    return () => window.removeEventListener("gitupcms:menu-create", create);
  }, []);
  const deleteMenu = () => {
    if (!confirm(`Delete the "${menu}" menu from ${file.path}? Locations that show it fall back to the default language's menu, or show nothing.`)) return;
    const { [menu]: _, ...rest } = current;
    open(rest, Object.keys(rest)[0] ?? "");
  };
  const update = (i: number, patch: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...rows];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    // The first link can't be a submenu link.
    if (next[0].depth) next[0] = { ...next[0], depth: 0 };
    setRows(next);
  };
  /** Puts a copy of the row (with its submenu links) right after it. */
  const duplicate = (i: number) => {
    let size = 1;
    if (!rows[i].depth) while (rows[i + size]?.depth) size++;
    const copy = rows.slice(i, i + size).map((r) => ({ ...r, item: structuredClone(r.item), id: ids++ }));
    setRows([...rows.slice(0, i + size), ...copy, ...rows.slice(i + size)]);
  };
  /** Removes rows; submenu links of a removed item move up a level. */
  const removeRows = (gone: Set<number>) => {
    let parentGone = false;
    const next = rows.flatMap((r) => {
      if (!r.depth) parentGone = gone.has(r.id);
      return gone.has(r.id) ? [] : [r.depth && parentGone ? { ...r, depth: 0 as const } : r];
    });
    if (next[0]?.depth) next[0] = { ...next[0], depth: 0 };
    setRows(next);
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
      setMessage({ text: res.review ? `Sent for review: pull request #${res.review.number}.` : `Saved in one commit: ${res.saved.join(", ")}.` });
    } catch (e: any) {
      setMessage({ error: true, text: e.message });
    }
    setBusy(false);
  };

  const createLocation = (name: string) => {
    const key = keyOf(name);
    if (!KEY.test(key)) return setMessage({ error: true, text: "Give the location a name, e.g. Sidebar." });
    if (key in locs) return setMessage({ error: true, text: `A location "${key}" already exists.` });
    setLocs({ ...locs, [key]: { menu: "" } });
    setCreating(false);
    setMessage({ text: virtual ? `Location "${key}" added. Save locations; the theme shows it once it reads the "${key}" menu.` : `Location "${key}" added. Save locations, then show it in the theme with menu(locale, '${key}').` });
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
    let size = 1;
    if (!rows[from].depth) while (rows[from + size]?.depth) size++;
    if (to > from && to < from + size) return;
    const block = rows.slice(from, from + size);
    const rest = [...rows.slice(0, from), ...rows.slice(from + size)];
    const at = to > from ? to - size + 1 : to;
    const next = [...rest.slice(0, at), ...block, ...rest.slice(at)];
    if (next[0].depth) next[0] = { ...next[0], depth: 0 };
    setRows(next);
  };

  const locationsList = (
    <ul className="divide-y rounded-lg border">
      {Object.entries(locs).map(([key, { menu: m }]) => (
        <li key={key} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
          <MapPin className="text-muted-foreground size-4" />
          <span className="min-w-24 font-medium">{titled(key)}</span>
          <code className="text-muted-foreground text-xs">{key}</code>
          <Select aria-label={`Menu shown at ${key}`} className="ml-auto w-48" options={[{ value: "", label: "No menu" }, ...menuKeys.map((k) => ({ value: k, label: titled(k) }))]} value={m} onChange={(v) => setLocs({ ...locs, [key]: { menu: v } })} />
          <button type="button" aria-label={`Delete location ${key}`} className={`${button("ghost", "icon")} ${DELETE}`} onClick={() => confirm(virtual ? `Delete the "${key}" location? Its links stay as the "${key}" menu.` : `Delete the "${key}" location? A theme that shows it falls back to the menu named "${key}".`) && setLocs(Object.fromEntries(Object.entries(locs).filter(([k]) => k !== key)))}><Trash2 /></button>
        </li>
      ))}
      {!Object.keys(locs).length && <li className="text-muted-foreground px-3 py-4 text-center text-sm">No locations yet.</li>}
    </ul>
  );

  return (
    <>
      <div className="col-span-full flex flex-col gap-4">
        <div role="tablist" aria-label="Menus" className={tabList}>
          {(["edit", "locations"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} data-state={tab === t ? "active" : "inactive"} className={tabTrigger} onClick={() => pickTab(t)}>
              {t === "edit" ? "Edit menus" : "Manage locations"}
            </button>
          ))}
        </div>
        {tab === "edit" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border p-3">
          <span className="text-muted-foreground flex items-center gap-2 text-sm"><Globe className="size-4" /> Language</span>
          <Select aria-label="Language" className="w-48" options={files.map((f, i) => ({ value: String(i), label: f.name }))} value={String(fileIndex)} onChange={(v) => pickFile(Number(v))} />
          {(
            <>
              <span className="text-muted-foreground flex items-center gap-2 text-sm"><MenuIcon className="size-4" /> Select a menu to edit</span>
              {menuKeys.length > 0 && <Select aria-label="Menu to edit" className="w-48" options={menuKeys.map((k) => ({ value: k, label: `${titled(k)} (${k})` }))} value={menu} onChange={(v) => open(current, v)} />}
              <span className="text-muted-foreground text-sm">
                or{" "}
                <button type="button" className="text-primary inline-flex items-center gap-1 font-medium hover:underline" onClick={openCreate}><Plus className="size-4" /> create a new menu</button>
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
          <p className={sectionLabel}>Menu structure</p>
          <div className="flex flex-col rounded-xl border">
            {menu && (
              <div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
                <span className="text-muted-foreground text-xs uppercase">Name</span>
                <span className="font-medium">{titled(menu)}</span>
                <span className="text-muted-foreground text-xs">Key: <code>{menu}</code></span>
                <span className="text-muted-foreground ml-auto flex items-center gap-1 text-xs">
                  <MapPin className="size-3.5" /> {shownAt.length ? `Shown at ${shownAt.map(titled).join(", ")}` : "Not shown anywhere yet"}
                </span>
              </div>
            )}
            <div className="flex flex-col gap-2 p-4">
              {menu && rows.length > 0 && (
                <div className="mb-1 flex flex-wrap items-center gap-3 text-sm">
                  <p className="text-muted-foreground">Drag items into your preferred order. Open the arrow for link and nesting options.</p>
                  <label className="ml-auto flex items-center gap-2">
                    <input type="checkbox" className="size-4 accent-current" checked={!!picked} onChange={(e) => setPicked(e.target.checked ? new Set() : null)} /> Bulk select
                  </label>
                </div>
              )}
              {picked && rows.length > 0 && (
                <div className="bg-muted/40 flex flex-wrap items-center gap-3 rounded-lg px-3 py-2 text-sm">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="size-4 accent-current" checked={picked.size === rows.length} onChange={(e) => setPicked(new Set(e.target.checked ? rows.map((r) => r.id) : []))} /> Select all
                  </label>
                  <span className="text-muted-foreground">{picked.size} selected</span>
                  <button type="button" disabled={!picked.size} className={`${button("ghost", "sm")} ${DELETE} ml-auto`} onClick={() => removeRows(picked)}><Trash2 /> Remove selected items</button>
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
                    className={`bg-muted/40 hover:bg-muted/60 rounded-lg transition-colors ${r.depth ? "ml-8" : ""} ${dragId === r.id ? "opacity-50" : ""} ${over === r.id && dragId !== r.id ? "ring-primary ring-2" : ""}`}
                  >
                    <div className="flex items-center gap-2 px-2 py-2">
                      {picked && (
                        <input
                          type="checkbox"
                          aria-label={`Select ${r.item.label || "link"}`}
                          className="size-4 accent-current"
                          checked={picked.has(r.id)}
                          onChange={() => setPicked((p) => { const n = new Set(p); if (!n.delete(r.id)) n.add(r.id); return n; })}
                        />
                      )}
                      <span
                        aria-hidden="true"
                        title="Drag to reorder"
                        className="text-muted-foreground hover:text-foreground cursor-grab touch-none p-1 active:cursor-grabbing"
                        onPointerDown={() => setGrabbed(r.id)}
                        onPointerUp={() => setGrabbed(null)}
                      >
                        <GripVertical className="size-4" />
                      </span>
                      <button type="button" className="min-w-0 flex-1 truncate text-left text-sm font-medium outline-none focus-visible:underline" onClick={() => toggleOpen(r.id)}>
                        {r.item.label || <span className="text-muted-foreground">Untitled link</span>}
                      </button>
                      <button type="button" aria-label={`Duplicate ${r.item.label || "link"}`} title="Duplicate" className={MOVE} onClick={() => duplicate(i)}>
                        <Copy />
                      </button>
                      <span className="text-muted-foreground rounded-full border px-2 py-0.5 text-xs">{kindOf(r.item)}</span>
                      <button type="button" aria-label={`${openIds.has(r.id) ? "Close" : "Open"} ${r.item.label || "link"}`} aria-expanded={openIds.has(r.id)} className={`${button("ghost", "icon")} text-muted-foreground`} onClick={() => toggleOpen(r.id)}>
                        <ChevronDown className={`transition-transform ${openIds.has(r.id) ? "rotate-180" : ""}`} />
                      </button>
                    </div>
                    {openIds.has(r.id) && (
                      <div className="flex flex-col gap-2 px-3 pb-3">
                        <div className="grid gap-2 sm:grid-cols-2">
                          <input aria-label="Label" placeholder="Label" className={`${inputClass} h-9`} value={r.item.label} onChange={(e) => update(i, { item: { ...r.item, label: e.target.value } })} />
                          <input aria-label="Link" placeholder="/page/ or https://…" list="menu-links" className={`${inputClass} h-9`} value={r.item.href} onChange={(e) => update(i, { item: { ...r.item, href: e.target.value } })} />
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          <button type="button" aria-label="Move up" disabled={i === 0} className={MOVE} onClick={() => move(i, -1)}><ArrowUp /></button>
                          <button type="button" aria-label="Move down" disabled={i === rows.length - 1} className={MOVE} onClick={() => move(i, 1)}><ArrowDown /></button>
                          {r.depth ? (
                            <button type="button" className={`${button("ghost", "sm")} text-muted-foreground hover:text-foreground`} onClick={() => update(i, { depth: 0 })}><IndentDecrease /> Out of submenu</button>
                          ) : (
                            <button type="button" disabled={i === 0} className={`${button("ghost", "sm")} text-muted-foreground hover:text-foreground`} onClick={() => update(i, { depth: 1 })}><IndentIncrease /> Submenu</button>
                          )}
                          <button type="button" className={`${button("ghost", "sm")} ${DELETE} ml-auto`} onClick={() => removeRows(new Set([r.id]))}><Trash2 /> Remove</button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
              {!rows.length && <p className="text-muted-foreground rounded-lg border border-dashed p-6 text-center text-sm">{menu ? "This menu is empty. Add pages and posts from the panel on the left, or a link below." : "No menus yet. Create one above."}</p>}
              <button type="button" disabled={!menu} className={`${button("outline")} ${ADD} w-full`} onClick={() => { const id = ids++; setRows([...rows, { item: { label: "", href: "/" }, depth: 0, id }]); toggleOpen(id); }}>
                <Plus /> Add link
              </button>
            </div>
            {menu && (
              <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm">
                <p className="font-medium">Menu settings</p>
                <div className="grid items-center gap-x-6 gap-y-3 sm:grid-cols-[9rem_1fr]">
                  <span className="text-muted-foreground">Auto add pages</span>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" className="size-4 accent-current" checked={autoAdd.includes(menu)} onChange={(e) => setAutoAdd(e.target.checked ? [...autoAdd, menu] : autoAdd.filter((k) => k !== menu))} />
                    Automatically add new top-level pages to this menu
                  </label>
                  <span className="text-muted-foreground">Display location</span>
                  <Select
                    aria-label="Display location"
                    className="w-56"
                    options={[{ value: "", label: "Not assigned" }, ...Object.keys(locs).map((l) => ({ value: l, label: titled(l) }))]}
                    value={shownAt[0] ?? ""}
                    onChange={(v) => setLocs(assign(locs, menu, v))}
                  />
                </div>
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 border-t px-4 py-3">
              <button type="button" disabled={(!dirty && !locsDirty && !autoAddDirty) || busy || rows.some((r) => !r.item.label.trim() || !r.item.href.trim())} onClick={saveAll} className={button("primary")}>
                {busy ? <Loader2 className="animate-spin" /> : <Save />} Save menu
              </button>
              {menu && <button type="button" className={`${button("ghost")} ${DELETE} ml-auto`} onClick={deleteMenu}><Trash2 /> Delete menu</button>}
            </div>
          </div>
        </section>
      ) : (
        <section className="flex min-w-0 flex-col gap-2 lg:col-span-2 lg:row-start-3">
          <p className={sectionLabel}>Display locations<code className="ml-2 normal-case tracking-normal">{locSaved.path}</code></p>
          <div className="flex flex-col gap-3 rounded-xl border p-4">
            <p className="text-muted-foreground text-sm">
              {virtual
                ? "The places on the page that show a menu, the same for every language. This theme reads the menu named like the place (header, footer…), so saving also copies the picked menu there in every language's file."
                : "The places on the page that show a menu, the same for every language (each language shows its own copy of the menu). A new location shows up once the theme calls menu(locale, 'name')."}
            </p>
            {locationsList}
            <div className="flex flex-wrap items-center gap-2">
              {creating ? (
                <NameForm label="New location name" placeholder="Sidebar" onAdd={createLocation} onCancel={() => setCreating(false)} />
              ) : (
                <button type="button" className={`${button("outline")} ${ADD}`} onClick={() => setCreating(true)}><Plus /> New location</button>
              )}
              <button type="button" disabled={!locsDirty || busy} onClick={saveAll} className={`${button("primary")} ml-auto`}>
                {busy ? <Loader2 className="animate-spin" /> : <Save />} Save locations
              </button>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
