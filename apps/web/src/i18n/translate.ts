import { createTranslator, type Messages } from 'next-intl';

import { defaultLocale, type Locale } from './locales';

function build(locale: Locale, messages: Messages) {
  return createTranslator({ locale, messages });
}

let current: { locale: Locale; messages: Messages; translate: ReturnType<typeof build> } | null =
  null;

/** Makes the messages of the page known to `translate`. Later calls add to earlier ones. */
export function setMessages(locale: Locale, messages: Partial<Messages>): void {
  const merged = {
    ...(current?.locale === locale ? current.messages : {}),
    ...messages,
  } as Messages;
  current = { locale, messages: merged, translate: build(locale, merged) };
}

/**
 * Translates outside of components: in helpers, error messages, emails and constants. Components use
 * `useTranslations`. A constant has to call this from a getter, as messages are set after its module
 * is loaded.
 */
export const translate = ((...args: Parameters<ReturnType<typeof build>>) => {
  current ??= {
    locale: defaultLocale,
    messages: {} as Messages,
    translate: build(defaultLocale, {} as Messages),
  };
  return current.translate(...args);
}) as ReturnType<typeof build>;
