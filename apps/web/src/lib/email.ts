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
    return false;
  }
  const from = process.env.EMAIL_FROM || 'codeonexain@gmail.com';
  await transport.sendMail({
    from,
    to,
    subject,
    html,
  });
  return true;
}

export async function sendVerificationEmail(to: string, verifyUrl: string, name?: string) {
  const html = await render(VerificationEmail({ verifyUrl, ...(name ? { name } : {}) }));
  return sendTransactionalEmail({
    to,
    subject: 'Verify your Tailor email address',
    html,
  });
}

export async function sendMagicLinkEmail(to: string, magicUrl: string) {
  const html = await render(MagicLinkEmail({ magicUrl }));
  return sendTransactionalEmail({
    to,
    subject: 'Your Tailor magic sign-in link',
    html,
  });
}

export async function sendPasswordResetEmail(to: string, resetUrl: string) {
  const html = await render(PasswordResetEmail({ resetUrl }));
  return sendTransactionalEmail({
    to,
    subject: 'Reset your Tailor password',
    html,
  });
}

export async function sendDataExportEmail(to: string, downloadUrl: string) {
  const html = await render(DataExportEmail({ downloadUrl }));
  return sendTransactionalEmail({
    to,
    subject: 'Your Tailor data export is ready',
    html,
  });
}

export async function sendAccountDeletedEmail(to: string) {
  const html = await render(AccountDeletedEmail());
  return sendTransactionalEmail({
    to,
    subject: 'Your Tailor account has been deleted',
    html,
  });
}
