import { useLocale } from 'next-intl';
import { useMemo } from 'react';

/** The languages that resumes and letters can be written in. The server has the same list. */
export const OUTPUT_LANGUAGES = ['en', 'de', 'es', 'fr', 'it', 'nl', 'pt'] as const;

export type OutputLanguage = (typeof OUTPUT_LANGUAGES)[number];
/** "auto" keeps the language of the resume. */
export type TailorLanguage = 'auto' | OutputLanguage;

/** Language choices, named in the language of the interface. */
export function useLanguageOptions(): { value: OutputLanguage; label: string }[] {
  const locale = useLocale();
  return useMemo(() => {
    const names = new Intl.DisplayNames([locale], { type: 'language' });
    return OUTPUT_LANGUAGES.map((value) => ({ value, label: names.of(value) ?? value }));
  }, [locale]);
}
