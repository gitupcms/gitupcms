import { useEffect, useState } from "react";
import { countryForLocale } from "@/lib/areas";
import { t, type Key } from "@/lib/i18n-react";
import { guessField, type ManualBusiness } from "@/lib/place";
import { limitQuestion, type ClarifyingQuestion, type QuestionAnswer } from "@/lib/questionnaire";
import { type AllSuggestions } from "@/lib/suggestions";

// Your own business, one question card each: the ManualBusiness key it fills and the AI suggestions it offers.
export type OwnStage = "ownField" | "ownName" | "ownAbout" | "ownPhone" | "ownEmail" | "ownAddress";
export const OWN: Record<OwnStage, { key: keyof ManualBusiness; tips?: "fields" | "names" | "descriptions"; required?: boolean }> = {
  ownField: { key: "field", tips: "fields", required: true },
  ownName: { key: "name", tips: "names", required: true },
  ownAbout: { key: "description", tips: "descriptions" },
  ownPhone: { key: "phone" },
  ownEmail: { key: "email" },
  ownAddress: { key: "address" },
};
export const isOwn = (s: string): s is OwnStage => s in OWN;

/** The business's country as the admin's browser tells it: the browser's region, unless it speaks another language than the admin (an English browser in Turkey): then the admin's. */
export const adminRegion = () => {
  const [navLang, navRegion] = navigator.language.split("-");
  return navLang === document.documentElement.lang ? navRegion || countryForLocale(navigator.language) : countryForLocale(document.documentElement.lang);
};

/**
 * The own-business cards (field, name, description, phone, email, address) and their AI suggestions: every list in
 * one call for what the business does (`first`, the chat's message, else the field typed into the first card), so each
 * card is ready when it opens. Only a field of your own (not the guess, not one suggested) asks once more, for it.
 */
export function useOwnBusiness({ first, enabled, lang }: { first: string; enabled: boolean; lang: string }) {
  const [business, setBusiness] = useState<ManualBusiness>({});
  const [packs, setPacks] = useState<Record<string, { all: AllSuggestions | null; subServices?: Record<string, string[]>; busy: boolean }>>({});
  const basePack = guessField(first) || first;
  const packFor = business.field && business.field !== basePack && !packs[basePack]?.all?.fields.includes(business.field) ? business.field : basePack;
  const pack = packs[packFor];
  useEffect(() => {
    if (!enabled || !packFor.trim() || packs[packFor]) return;
    const key = packFor;
    setPacks((c) => ({ ...c, [key]: { all: null, busy: true } }));
    fetch("/api/maps/services", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: "all", name: key, lang }) })
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error);
        return body.data;
      })
      .then(
        (r) => setPacks((c) => ({ ...c, [key]: { all: r.all ?? null, subServices: r.subServices ?? {}, busy: false } })),
        () => setPacks((c) => ({ ...c, [key]: { all: null, busy: false } })),
      );
  }, [enabled, packFor]);
  // The field card offers the message's suggestions; the others the current field's. Descriptions get the chosen name.
  const ownTip = (s: OwnStage) => {
    const p = s === "ownField" ? packs[basePack] : pack;
    const kind = OWN[s].tips;
    if (!kind) return undefined;
    const list = p?.all?.[kind] ?? [];
    return { busy: p ? p.busy : Boolean(first.trim()), list: kind === "descriptions" ? list.map((d) => d.replaceAll("{name}", business.name ?? "")) : list };
  };
  // The services card's suggestions, from the same pack.
  const servicesTip = { busy: pack ? pack.busy : Boolean(first.trim()), list: pack?.all?.services ?? [] };
  // ...and the sub-services card's, per suggested service.
  const subsTip = { busy: pack ? pack.busy : Boolean(first.trim()), map: pack?.subServices ?? {} };
  const ownQuestion = (s: OwnStage): ClarifyingQuestion => {
    const { key, tips: kind, required } = OWN[s];
    const tip = ownTip(s);
    const current = String(business[key] ?? "");
    // The message itself says what the business does: that one first, then what was already answered (kept on Back), then the AI's.
    const options = [...new Set([...(s === "ownField" && guessField(first) ? [guessField(first)] : []), ...(current ? [current] : []), ...(tip?.list ?? [])])];
    return limitQuestion(
      {
        question: t(`maps.${s}Q` as Key),
        why: kind && tip?.busy ? t("maps.ownSuggesting") : t(`maps.${s}Why` as Key),
        placeholder: t(`maps.${s}Placeholder` as Key),
        options: options.map((label, i) => ({ label, recommended: s === "ownField" && i === 0, selected: label === current || (!current && s === "ownField" && i === 0) })),
        required,
      },
      kind === "descriptions" ? 3 : 5,
    );
  };
  /** Keeps a card's answer; null when a required card was left empty. */
  const answerOwn = (s: OwnStage, a: QuestionAnswer) => {
    const value = (a.custom.trim() || a.selected[0] || "").trim();
    if (OWN[s].required && !value) return null;
    setBusiness((b) => ({ ...b, [OWN[s].key]: value }));
    return value;
  };
  return { business, ownTip, servicesTip, subsTip, ownQuestion, answerOwn };
}
