import en from '@/messages/en.json';

import { defaultLocale } from './locales';
import { setMessages } from './translate';

// Importing this file makes `translate` work in server components, route handlers and emails.
setMessages(defaultLocale, en);

export { en as messages };
