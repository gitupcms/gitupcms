/**
 * Display locations for a theme without a `menuLocations` collection: the theme reads fixed keys of
 * the menu file (header, footer…), so the CMS copies the menu picked for a location into its key.
 */
export type Menus = Record<string, unknown[]>;
export type Locations = Record<string, { menu: string }>;

/** A locations file's content; anything else becomes no locations. */
export const toLocations = (v: unknown): Locations =>
  Object.fromEntries(Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {}).map(([k, x]: [string, any]) => [k, { menu: typeof x?.menu === "string" ? x.menu : "" }]));

/** A location key that shows another menu (or nothing) holds a copy written by the CMS, not a menu of its own. */
export const isMirror = (locs: Locations, key: string) => key in locs && locs[key].menu !== key;

/**
 * `menus` with every mirrored location key refilled from its menu. A language without that menu keeps the
 * location's links as they are, so the theme doesn't lose its header there.
 */
export const materialize = (menus: Menus, locs: Locations): Menus => ({
  ...menus,
  ...Object.fromEntries(
    Object.entries(locs)
      .filter(([key]) => isMirror(locs, key))
      .map(([key, { menu }]) => [key, !menu ? [] : menu in menus ? structuredClone(menus[menu]) : (menus[key] ?? [])]),
  ),
});

/**
 * Applies new locations to every language's menus. A location that showed its own menu ("header" in header)
 * and now shows another keeps that menu under a new key ("header-menu"), so no links are lost.
 */
export const relocate = (files: Menus[], before: Locations, after: Locations) => {
  const locs: Locations = structuredClone(after);
  let out = files.map((m) => ({ ...m }));
  for (const key of Object.keys(after)) {
    const wasOwn = before[key] ? before[key].menu === key : out.some((m) => key in m);
    if (!wasOwn || !isMirror(after, key) || !out.some((m) => m[key]?.length)) continue;
    let moved = `${key}-menu`;
    for (let n = 2; out.some((m) => moved in m) || moved in locs; n++) moved = `${key}-menu-${n}`;
    out = out.map((m) => (key in m ? { ...m, [moved]: m[key] } : m));
    for (const l of Object.values(locs)) if (l.menu === key) l.menu = moved;
  }
  const bad = Object.entries(locs).find(([, l]) => l.menu && isMirror(locs, l.menu));
  if (bad) throw new Error(`"${bad[0]}" can't show "${bad[1].menu}": that location shows another menu.`);
  return { files: out.map((m) => materialize(m, locs)), locs };
};
