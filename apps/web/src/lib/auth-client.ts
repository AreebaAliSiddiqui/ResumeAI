'use client';

import { emailOTPClient, magicLinkClient, twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

/** Decides what is shown. Access is checked on the server. */
export function isAdmin(user: object | undefined): boolean {
  return user !== undefined && 'role' in user && user.role === 'admin';
}

export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_APP_URL || '',
  plugins: [emailOTPClient(), magicLinkClient(), twoFactorClient()],
});
