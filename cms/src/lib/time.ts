const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["day", 86400], ["hour", 3600], ["minute", 60]];

/** "3 hours ago" for an ISO string, Date or unix seconds. */
export const timeAgo = (date: string | number | Date | null | undefined) => {
  if (date == null || date === "") return "";
  const ms = typeof date === "number" ? date * 1000 : new Date(date).getTime();
  const seconds = (ms - Date.now()) / 1000;
  const [unit, size] = UNITS.find(([, s]) => Math.abs(seconds) >= s) ?? ["second", 1];
  return rtf.format(Math.round(seconds / size), unit);
};
