import type { IntlSignal } from "../types";
import { sha256 } from "../hash";

export async function collectIntl(pause: () => Promise<void>): Promise<IntlSignal> {
  const locales = new Set<string>();
  const parts: string[] = [];
  const steps: Array<() => [locale: string, part: string]> = [
    () => {
      const { locale } = new Intl.Collator().resolvedOptions();
      return [locale, `collator:${locale}`];
    },
    () => {
      const format = new Intl.DateTimeFormat();
      const { locale } = format.resolvedOptions();
      return [locale, `dtf:${locale}:${format.format(new Date(2024, 0, 1))}`];
    },
    () => {
      const names = new Intl.DisplayNames(["en"], { type: "region" });
      return [names.resolvedOptions().locale, `displayNames:${["US", "JP", "DE"].map((code) => names.of(code)).join()}`];
    },
    () => {
      const list = new Intl.ListFormat(["en"], { style: "long", type: "conjunction" });
      return [list.resolvedOptions().locale, `listFormat:${list.format(["Alice", "Bob", "Carol"])}`];
    },
    () => {
      const number = new Intl.NumberFormat(undefined, { notation: "compact", compactDisplay: "long" });
      return [number.resolvedOptions().locale, `numberFormat:${number.format(21_000_000)}`];
    },
    () => {
      const rules = new Intl.PluralRules();
      return [rules.resolvedOptions().locale, `pluralRules:${[0, 1, 2].map((n) => rules.select(n)).join()}`];
    },
    () => {
      const relative = new Intl.RelativeTimeFormat(["en"], { numeric: "auto" });
      return [relative.resolvedOptions().locale, `relativeTime:${relative.format(-1, "year")}`];
    },
  ];
  for (const step of steps) {
    await pause();
    try {
      const [locale, part] = step();
      locales.add(locale);
      parts.push(part);
    } catch { /* this browser lacks the formatter */ }
  }
  return { locales: [...locales], hash: await sha256(parts.join("|")) };
}
