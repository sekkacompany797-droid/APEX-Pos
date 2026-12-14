import { getIntlLocale, type AppLanguage } from "./i18n.js";

export function formatDate(
  value: Date | number | string,
  language: AppLanguage,
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium" },
): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat(getIntlLocale(language), options).format(date);
}

export function formatNumber(
  value: number,
  language: AppLanguage,
  options?: Intl.NumberFormatOptions,
): string {
  return new Intl.NumberFormat(getIntlLocale(language), options).format(value);
}

export function formatCurrency(
  value: number,
  currency: string,
  language: AppLanguage,
  options?: Omit<Intl.NumberFormatOptions, "style" | "currency">,
): string {
  return new Intl.NumberFormat(getIntlLocale(language), {
    ...options,
    style: "currency",
    currency,
  }).format(value);
}

export function formatRelativeTime(
  value: number,
  unit: Intl.RelativeTimeFormatUnit,
  language: AppLanguage,
  options?: Intl.RelativeTimeFormatOptions,
): string {
  return new Intl.RelativeTimeFormat(getIntlLocale(language), options).format(value, unit);
}
