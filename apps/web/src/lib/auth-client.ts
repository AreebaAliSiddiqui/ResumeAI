'use client';

import { emailOTPClient, magicLinkClient, twoFactorClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';

/** Decides what is shown. Access is checked on the server. */
export function isAdmin(user: object | undefined): boolean {
  return user !== undefined && 'role' in user && user.role === 'admin';
}

// Without a baseURL it calls the address of the page, as one image serves every environment.
export const authClient = createAuthClient({
  plugins: [emailOTPClient(), magicLinkClient(), twoFactorClient()],
});
