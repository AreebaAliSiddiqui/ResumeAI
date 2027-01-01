/** The languages of the interface. `docs/i18n.md` describes how to add one. */
export const locales = ['en'] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = 'en';
