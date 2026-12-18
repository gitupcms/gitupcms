import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { button, inputClass } from "@/components/ui/island";
import { Select } from "@/components/ui/select/react";
import { COUNTRY_CODES, MAX_PLACES, defaultAreaType, geoPagesBody, levelsFor, placeExamples, splitPlaces } from "@/lib/areas";
import { t, type Key } from "@/lib/i18n-react";

type GeoState = { code: string; name: string };

const regionName = (code: string) => {
  if (code === "OTHER") return t("home.geoCountryOther");
  try {
    return new Intl.DisplayNames([document.documentElement.lang || "en"], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
};

// A country's states, or one state's cities, from /api/geo: one request per list per page load, as on /sites (v: bump with places.ts).
const geoCache = new Map<string, Promise<(GeoState | string)[]>>();
const geoList = (country: string, state?: string) => {
  const query = new URLSearchParams({ country, ...(state ? { state } : {}), v: "5" }).toString();
  if (!geoCache.has(query))
    geoCache.set(
      query,
      fetch(`/api/geo?${query}`)
        .then(async (res) => {
          const body = await res.json().catch(() => ({ error: t("members.unexpected") }));
          if (!res.ok) throw new Error(body.error);
          return body.data;
        })
        .catch((e) => (geoCache.delete(query), Promise.reject(e))),
    );
  return geoCache.get(query)!;
};

/**
 * The location pages card (the /sites dialog's "Location pages" step), for the chat and for adding pages to a
 * built site later. `found`: the business's country (what switching on starts from); `near`: its address, whose
 * state starts added on a city level. `optional`: an on/off checkbox first (the chat); else always on.
 */
export function useGeoPages({ found, near: at, optional = true }: { found: string; near: string; optional?: boolean }) {
  const [on, setOn] = useState(!optional);
  const [country, setCountry] = useState(found);
  const [areaType, setAreaType] = useState(defaultAreaType(found));
  const [parent, setParent] = useState("");
  const [typed, setTyped] = useState("");
  // /api/geo lists by "TR" (its states) or "TR/34" (that state's cities): undefined while loading, null when it failed.
  const [lists, setLists] = useState<Record<string, (GeoState | string)[] | null | undefined>>({});
  // The names picked in each list, and the states added on a city level (one country's at a time).
  const [picks, setPicks] = useState<Record<string, string[]>>({});
  const [added, setAdded] = useState<{ country: string; codes: string[] } | null>(null);

  // The country's own levels, its lists from /api/geo when it has them, else typed places.
  const levels = levelsFor(country);
  const index = levels.findIndex((l) => l.key === areaType);
  const data = levels[index]?.data;
  const parentKey = index > 0 ? levels[index - 1].labelKey : null;
  const statesList = lists[country] as GeoState[] | null | undefined;
  const mode = country === "OTHER" || !data ? "text" : statesList === undefined ? "loading" : statesList?.length ? "list" : "text";
  // The state the business is in, by its address (İstanbul in "Kadıköy, İstanbul"), starts added.
  const businessAt = at.toLocaleLowerCase();
  const near = (name: string) => businessAt.includes(name.toLocaleLowerCase());
  const stateCodes = data !== "city" ? [] : added?.country === country ? added.codes : (statesList ?? []).filter((st) => near(st.name)).slice(0, 1).map((st) => st.code);
  const groups = stateCodes.map((code) => {
    const key = `${country}/${code}`;
    return { code, key, parent: statesList?.find((st) => st.code === code)?.name ?? code, list: lists[key] as string[] | null | undefined, names: picks[key] ?? [] };
  });
  const wanted = on && country !== "OTHER" && data ? [country, ...groups.map((g) => g.key)] : [];
  useEffect(() => {
    for (const key of wanted) {
      if (key in lists) continue;
      setLists((l) => ({ ...l, [key]: undefined }));
      const [c, state] = key.split("/");
      geoList(c, state).then(
        (list) => {
          setLists((l) => ({ ...l, [key]: list }));
          // A big list starts unchecked: the owner picks from it (as on /sites).
          const names = list.map((x) => (typeof x === "string" ? x : x.name));
          setPicks((p) => (key in p ? p : { ...p, [key]: names.length <= MAX_PLACES ? names : [] }));
        },
        () => setLists((l) => ({ ...l, [key]: null })),
      );
    }
  }, [wanted.join()]);
  const stateNames = (statesList ?? []).map((st) => st.name);
  const body = geoPagesBody(country, areaType, mode !== "list" ? splitPlaces(typed) : data === "state" ? (picks[country] ?? []) : groups, mode === "text" && parentKey ? parent : "");
  const total = data === "state" ? stateNames.length : groups.reduce((n, g) => n + (g.list?.length ?? 0), 0);
  const busy = mode === "loading" || (mode === "list" && groups.some((g) => g.list === undefined));
  const over = mode === "list" && body.places.length > MAX_PLACES;
  const ready = !on || (!busy && !over && body.places.length > 0);

  const pickCountry = (value: string) => (setCountry(value), setAreaType(defaultAreaType(value)), setParent(""));
  // Picks keep the list's order; `names` turn on or off.
  const pickPlaces = (key: string, list: string[], names: string[], turn: boolean) => setPicks((p) => ({ ...p, [key]: list.filter((n) => (names.includes(n) ? turn : (p[key] ?? []).includes(n))) }));
  // Switching on starts from the business's country.
  const toggle = (value: boolean) => {
    setOn(value);
    if (value) pickCountry(found);
  };

  const few = (list: string[]) => (list.length > 6 ? t("maps.namesMore", { names: list.slice(0, 6).join(", "), n: list.length - 6 }) : list.join(", "));
  const summary = !on
    ? t("maps.geoNo")
    : mode === "list" && data === "city"
      ? groups.filter((g) => g.names.length).map((g) => `${g.parent} — ${few(g.names)}`).join("; ")
      : (body.parent ? `${body.parent} — ` : "") + few(body.places as string[]);

  const field = "flex flex-col gap-1.5 text-sm font-medium";
  const countries = COUNTRY_CODES.map((c) => ({ value: c, label: c === "OTHER" ? regionName(c) : `${regionName(c)} (${c})`, icon: c === "OTHER" ? undefined : <img src={`/flags/${c.toLowerCase()}.svg`} alt="" loading="lazy" className="h-3 w-4 shrink-0 rounded-[2px] object-cover" /> })).sort((x, y) => +(x.value === "OTHER") - +(y.value === "OTHER") || x.label.localeCompare(y.label, document.documentElement.lang || undefined));
  const every = (key: string, list: string[], picked: string[]) => (
    <button type="button" className="font-normal underline-offset-4 hover:underline" onClick={() => pickPlaces(key, list, list, picked.length !== list.length)}>
      {picked.length === list.length ? t("home.geoSelectNone") : t("home.geoSelectAll")}
    </button>
  );
  const checks = (key: string, list: string[], picked: string[], className: string) => (
    <div className={`grid gap-x-4 gap-y-1.5 overflow-y-auto p-3 sm:grid-cols-2 md:grid-cols-3 ${className}`}>
      {list.map((name) => (
        <label key={name} className="flex min-w-0 cursor-pointer items-center gap-2 text-sm font-normal">
          <input type="checkbox" checked={picked.includes(name)} onChange={(e) => pickPlaces(key, list, [name], e.target.checked)} className="accent-primary size-4 shrink-0" />
          <span className="truncate" title={name}>
            {name}
          </span>
        </label>
      ))}
    </div>
  );
  const settings = (
    <div className="flex flex-col gap-4 rounded-xl border p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className={field}>
          <label htmlFor="chat-geo-country">{t("home.geoCountry")}</label>
          <Select id="chat-geo-country" value={country} onChange={pickCountry} options={countries} className="w-full" />
        </div>
        <div className={field}>
          <label htmlFor="chat-geo-area">{t("home.geoAreaType")}</label>
          <Select id="chat-geo-area" value={areaType} onChange={(v) => (setAreaType(v), setParent(""))} options={levels.map((l) => ({ value: l.key, label: t(l.labelKey as Key) }))} className="w-full" />
        </div>
      </div>
      {mode === "loading" && <span className="text-muted-foreground text-xs">{t("home.geoLoading")}</span>}
      {mode === "list" && data === "city" && (
        <div className={field}>
          <label htmlFor="chat-geo-state">{t(levels[0].labelKey as Key)}</label>
          <Select
            id="chat-geo-state"
            value=""
            placeholder={t("home.geoAddState")}
            onChange={(code) => setAdded({ country, codes: [...stateCodes, code] })}
            options={(statesList ?? []).filter((st) => !stateCodes.includes(st.code)).map((st) => ({ value: st.code, label: st.name }))}
            className="w-full"
          />
        </div>
      )}
      {mode === "list" && (
        <div className={field}>
          <div className="flex items-center justify-between gap-2">
            <span>{t("home.step.geo.sub")}</span>
            <span className="text-muted-foreground flex items-center gap-3 text-xs font-normal">
              <span className="tabular-nums">{t("home.geoSelected", { n: body.places.length, total })}</span>
              {data === "state" && every(country, stateNames, picks[country] ?? [])}
            </span>
          </div>
          {data === "state"
            ? checks(country, stateNames, picks[country] ?? [], "max-h-56 rounded-lg border")
            : groups.map((g) => (
                <div key={g.code} className="rounded-lg border">
                  <div className="flex items-center gap-2 py-1 ps-3 pe-1">
                    <span className="truncate">{g.parent}</span>
                    {g.list?.length ? (
                      <span className="text-muted-foreground text-xs font-normal tabular-nums">
                        {g.names.length} / {g.list.length}
                      </span>
                    ) : null}
                    <span className="ms-auto flex items-center gap-2 text-xs">
                      {g.list?.length ? every(g.key, g.list, g.names) : null}
                      <button
                        type="button"
                        className={button("ghost", "icon") + " text-destructive"}
                        aria-label={t("home.geoRemoveState", { name: g.parent })}
                        title={t("home.geoRemoveState", { name: g.parent })}
                        onClick={() => setAdded({ country, codes: stateCodes.filter((c) => c !== g.code) })}
                      >
                        <Trash2 />
                      </button>
                    </span>
                  </div>
                  {g.list?.length ? (
                    checks(g.key, g.list, g.names, "max-h-40 border-t")
                  ) : g.list === undefined || g.list === null ? (
                    <span className={`block border-t px-3 py-2 text-xs font-normal ${g.list === null ? "text-destructive" : "text-muted-foreground"}`}>{g.list === null ? t("home.geoGroupFailed") : t("home.geoLoading")}</span>
                  ) : null}
                </div>
              ))}
          {over && <span className="text-destructive text-xs font-normal">{t("home.geoTooMany", { max: String(MAX_PLACES) })}</span>}
        </div>
      )}
      {mode === "text" && (
        <>
          {statesList === null && <span className="text-muted-foreground text-xs">{t("home.geoLoadFailed")}</span>}
          {parentKey && (
            <div className={field}>
              <label htmlFor="chat-geo-parent">{t("home.geoParentFor", { area: t(parentKey as Key) })}</label>
              <input id="chat-geo-parent" className={inputClass + " h-9"} maxLength={80} value={parent} onChange={(e) => setParent(e.target.value)} />
            </div>
          )}
          <div className={field}>
            <label htmlFor="chat-geo-places">{t("home.geoPlaces")}</label>
            <textarea id="chat-geo-places" rows={3} className={inputClass + " min-h-20 py-2"} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={placeExamples(country, areaType).join("\n")} />
            <span className="text-muted-foreground text-xs font-normal">{t("home.geoPlacesHint")}</span>
          </div>
        </>
      )}
      {!busy && !body.places.length && <span className="text-destructive text-xs">{t("home.geoPlacesRequired")}</span>}
    </div>
  );
  const fields = !optional ? (
    settings
  ) : (
    <div className="flex flex-col gap-3">
      <label className="flex items-start gap-3 text-sm">
        <input type="checkbox" className="accent-primary mt-0.5 size-4" checked={on} onChange={(e) => toggle(e.target.checked)} />
        <span className="flex flex-col gap-0.5">
          <span className="font-medium">{t("home.geoPages")}</span>
          <span className="text-muted-foreground text-xs">{t("home.geoPagesHint")}</span>
        </span>
      </label>
      {on && settings}
    </div>
  );
  return { on, reset: () => setOn(false), body, ready, summary, fields };
}
