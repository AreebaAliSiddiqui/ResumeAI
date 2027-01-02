import { getRequestConfig } from 'next-intl/server';

import { defaultLocale } from './locales';
import { messages } from './server-messages';

// There is one language so far, so nothing is read from the request and pages can stay static.
export default getRequestConfig(() =>
  Promise.resolve({ locale: defaultLocale, messages, timeZone: 'UTC' }),
);
