import '@/i18n/server-messages';
import { translate } from '@/i18n/translate';
import { render } from '@react-email/components';
import nodemailer from 'nodemailer';

import { AccountDeletedEmail } from '@/emails/account-deleted-email';
import { DataExportEmail } from '@/emails/data-export-email';
import { MagicLinkEmail } from '@/emails/magic-link-email';
import { PasswordResetEmail } from '@/emails/password-reset-email';
import { VerificationEmail } from '@/emails/verification-email';

export interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
}

function createSmtpTransport() {
  const host = process.env.SMTP_HOST || 'smtp-relay.brevo.com';
  const port = Number(process.env.SMTP_PORT || '587');
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASSWORD;

  if (!user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: process.env.NODE_ENV === 'production' && port !== 465,
    auth: { user, pass },
  });
}

export async function sendTransactionalEmail({
  to,
  subject,
  html,
}: SendMailOptions): Promise<boolean> {
  const transport = createSmtpTransport();
  if (!transport) {
    if (process.env.NODE_ENV === 'production') {
      // eslint-disable-next-line local/no-hardcoded-ui-text -- for operators
      throw new Error('SMTP_USER and SMTP_PASSWORD must be set to send email.');
    }
    const link = /<a[^>]*href="([^"]+)"/.exec(html)?.[1]?.replaceAll('&amp;', '&');
    console.warn(`[email] SMTP is not configured. Skipped "${subject}"${link ? `: ${link}` : ''}`);
    return false;
  }
  const from = process.env.EMAIL_FROM || 'noreply@tailor.example.com';
  await transport.sendMail({
    from,
    to,
    subject,
    html,
  });
  return true;
}

export async function sendVerificationEmail(to: string, code: string) {
  const html = await render(VerificationEmail({ code }));
  return sendTransactionalEmail({
    to,
    subject: translate('LibEmail.codeIsYourTailorVerificationCode', { code }),
    html,
  });
}

export async function sendMagicLinkEmail(to: string, magicUrl: string) {
  const html = await render(MagicLinkEmail({ magicUrl }));
  return sendTransactionalEmail({
    to,
    subject: translate('LibEmail.yourTailorMagicSignInLink'),
    html,
  });
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  const html = await render(PasswordResetEmail({ resetUrl }));
  return sendTransactionalEmail({
    to,
    subject: translate('LibEmail.resetYourTailorPassword'),
    html,
  });
}

export async function sendDataExportEmail(to: string, downloadUrl: string) {
  const html = await render(DataExportEmail({ downloadUrl }));
  return sendTransactionalEmail({
    to,
    subject: translate('LibEmail.yourTailorDataExportIsReady'),
    html,
  });
}

export async function sendAccountDeletedEmail(to: string) {
  const html = await render(AccountDeletedEmail());
  return sendTransactionalEmail({
    to,
    subject: translate('LibEmail.yourTailorAccountHasBeenDeleted'),
    html,
  });
}
