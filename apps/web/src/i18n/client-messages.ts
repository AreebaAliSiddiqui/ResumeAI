import type { Messages } from 'next-intl';

import { messages } from './server-messages';

type Namespace = keyof Messages;

/** What client components outside of the workspace use. Kept small, as every public page holds it. */
const PUBLIC = [
  'AuthLayout',
  'ConnectExtension',
  'LandingNav',
  'LegalLegalHomeLink',
  'LibAuthErrors',
  'LibNotificationsApi',
  'LibResumesApi',
  'OauthButtons',
  'OfflineOfflineLibrary',
  'OtpInput',
  'PageError',
  'PageForgotPassword',
  'PageResetPassword',
  'PageSignIn',
  'PageSignUp',
  'PageTwoFactor',
  'PageVerifyEmail',
  'ThemeToggle',
  'TurnstileWidget',
  'UiLabels',
  'UnsubscribeForm',
] as const satisfies Namespace[];

const HELP = [
  'HelpHelpCentre',
  'LibHelp',
  'ThemeToggle',
  'UiLabels',
] as const satisfies Namespace[];

/** Used by server components and emails only. The workspace gets everything else. */
const SERVER_ONLY =
  /^(Emails|Legal(Privacy|Terms)|LibEmail|LibSharedResume|Landing|Hero|Page$|Page(?!AppJobs$|AppResumes$|AppSettings$))/;

function pick(names: readonly Namespace[]): Partial<Messages> {
  return Object.fromEntries(names.map((name) => [name, messages[name]]));
}

const workspace = (Object.keys(messages) as Namespace[]).filter((name) => !SERVER_ONLY.test(name));
/** Only sent once the page has checked the role. */
const ADMIN_ONLY = /^(Admin|LibAdmin$)/;

export const clientMessages = {
  public: pick(PUBLIC),
  help: pick(HELP),
  workspace: pick(workspace.filter((name) => !ADMIN_ONLY.test(name))),
  admin: pick(workspace),
};
