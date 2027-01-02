'use client';

import { NextIntlClientProvider, useTranslations, type Messages } from 'next-intl';
import type { ReactElement, ReactNode } from 'react';
import { UiLabelsProvider } from '@resumeai/ui';

import type { Locale } from './locales';
import { setMessages } from './translate';

function UiLabels({ children }: { children: ReactNode }): ReactElement {
  const t = useTranslations('UiLabels');
  return (
    <UiLabelsProvider
      value={{
        closeDialog: t('closeDialog'),
        closePanel: t('closePanel'),
        dismissNotification: t('dismissNotification'),
        progressSteps: t('progressSteps'),
        uploading: t('uploading'),
        dropFile: t('dropFile'),
        clickToReplace: t('clickToReplace'),
        fileLimit: (size) => t('fileLimit', { size }),
      }}
    >
      {children}
    </UiLabelsProvider>
  );
}

/** Gives client components their messages, through hooks as well as `translate`. */
export function I18nProvider({
  locale,
  messages,
  children,
}: {
  locale: Locale;
  messages: Partial<Messages>;
  children: ReactNode;
}): ReactElement {
  // While rendering, as children already read constants that call `translate`.
  setMessages(locale, messages);
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <UiLabels>{children}</UiLabels>
    </NextIntlClientProvider>
  );
}
