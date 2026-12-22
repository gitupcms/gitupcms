import { useState } from "react";
import { Loader2 } from "lucide-react";
import { button, inputClass } from "@/components/ui/island";
import { t, type Key } from "@/lib/i18n-react";

const FIELDS: { name: string; label: Key; secret: boolean }[] = [
  { name: "IYZICO_API_KEY", label: "app.apiKey", secret: true },
  { name: "IYZICO_SECRET_KEY", label: "app.secretKey", secret: true },
  { name: "RESEND_API_KEY", label: "app.mailKey", secret: true },
  { name: "MAIL_FROM", label: "app.mailFrom", secret: false },
];

/** The payment and e-mail keys of the site's app. `hints`: what is saved, never the key itself. */
export default function AppKeys({ api, hints: initial, urls }: { api: string; hints: Record<string, string>; urls: string[] }) {
  const [hints, setHints] = useState(initial);
  const [values, setValues] = useState<Record<string, string>>({ IYZICO_URL: initial.IYZICO_URL ?? urls[0], MAIL_FROM: initial.MAIL_FROM ?? "" });
  const [state, setState] = useState<{ busy?: boolean; text?: string; error?: boolean }>({});
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setState({ busy: true });
    const res = await fetch(`${api}/visual/app`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ secrets: values }) });
    const { data, error } = await res.json().catch(() => ({ error: t("visual.unexpected") }));
    if (!res.ok) return setState({ text: error, error: true });
    setHints((h) => ({ ...h, ...Object.fromEntries(FIELDS.filter((f) => values[f.name]).map((f) => [f.name, f.secret ? `••••${values[f.name].slice(-4)}` : values[f.name]])) }));
    setValues((v) => ({ IYZICO_URL: v.IYZICO_URL, MAIL_FROM: v.MAIL_FROM }));
    setState({ text: t(data.live ? "app.saved" : "app.savedLater") });
  };
  return (
    <form onSubmit={save} className="grid max-w-xl gap-5" autoComplete="off">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">{t("app.mode")}</legend>
        {urls.map((url, i) => (
          <label key={url} className="flex items-center gap-2 text-sm">
            <input type="radio" name="mode" checked={values.IYZICO_URL === url} onChange={() => setValues({ ...values, IYZICO_URL: url })} /> {t(i ? "app.live" : "app.sandbox")}
          </label>
        ))}
      </fieldset>
      {FIELDS.map((f) => (
        <label key={f.name} className="grid gap-1.5 text-sm font-medium">
          {t(f.label)}
          <input className={`${inputClass} h-9 font-normal`} type={f.secret ? "password" : "text"} autoComplete="new-password" value={values[f.name] ?? ""} onChange={(e) => setValues({ ...values, [f.name]: e.target.value })} />
          {f.secret && hints[f.name] && <span className="text-muted-foreground text-xs font-normal">{t("app.keep", { hint: hints[f.name] })}</span>}
        </label>
      ))}
      <div className="flex items-center gap-3">
        <button className={button("primary")} disabled={state.busy}>{state.busy && <Loader2 className="animate-spin" />} {t("app.save")}</button>
        <span role="status" className={`text-sm ${state.error ? "text-destructive" : "text-muted-foreground"}`}>{state.text}</span>
      </div>
    </form>
  );
}
