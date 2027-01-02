import { render as renderPlain, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';

import { I18nProvider } from '@/i18n/provider';
import { messages } from '@/i18n/server-messages';

/** Renders a component with the English messages around it. */
export function render(ui: ReactElement): RenderResult {
  return renderPlain(ui, {
    wrapper: ({ children }) => (
      <I18nProvider locale="en" messages={messages}>
        {children}
      </I18nProvider>
    ),
  });
}
