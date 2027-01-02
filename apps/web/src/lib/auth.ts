import { betterAuth } from 'better-auth';
import { createAuthMiddleware, isAPIError } from 'better-auth/api';
import { nextCookies } from 'better-auth/next-js';
import { emailOTP, jwt, magicLink, twoFactor } from 'better-auth/plugins';
import { Pool } from 'pg';

import { sendMagicLinkEmail, sendPasswordResetEmail, sendVerificationEmail } from '@/lib/email';

declare global {
  var __resumeaiAuthPool: Pool | undefined;
}

function getPgPool(): Pool | undefined {
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    return undefined;
  }
  const connectionString = rawUrl.replace('postgresql+psycopg://', 'postgresql://');
  if (!globalThis.__resumeaiAuthPool) {
    globalThis.__resumeaiAuthPool = new Pool({ connectionString });
  }
  return globalThis.__resumeaiAuthPool;
}

const pool = getPgPool();

const LOCAL_DEV_SECRET = 'local-dev-secret-change-in-production-32chars';
const MAX_USER_AGENT_LENGTH = 512;

function getAuthSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (secret) {
    return secret;
  }
  // `next build` evaluates this module without runtime secrets. A running production server
  // must never fall back to a public secret: anyone could forge session cookies with it.
  const isBuild = process.env.NEXT_PHASE === 'phase-production-build';
  if (process.env.NODE_ENV === 'production' && !isBuild) {
    // eslint-disable-next-line local/no-hardcoded-ui-text -- for operators
    throw new Error('BETTER_AUTH_SECRET must be set in production.');
  }
  return LOCAL_DEV_SECRET;
}

/** The extension has its own tokens, which outlive the sessions of the user. */
async function disconnectExtensions(userId: string): Promise<void> {
  await pool?.query('DELETE FROM extension_tokens WHERE user_id = $1', [userId]);
}

export const auth = betterAuth({
  appName: 'Tailor',
  baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:3000',
  secret: getAuthSecret(),
  ...(pool ? { database: pool } : {}),
  advanced: {
    database: {
      generateId: () => crypto.randomUUID(),
    },
  },
  user: {
    ...(pool ? { modelName: 'users' } : {}),
    fields: {
      emailVerified: 'email_verified',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
    additionalFields: {
      role: {
        type: 'string',
        required: false,
        defaultValue: 'user',
        // Never accept a role from the client: sign-up would let anyone become an admin.
        input: false,
      },
    },
  },
  session: {
    ...(pool ? { modelName: 'sessions' } : {}),
    fields: {
      userId: 'user_id',
      expiresAt: 'expires_at',
      ipAddress: 'ip_address',
      userAgent: 'user_agent',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  account: {
    ...(pool ? { modelName: 'accounts' } : {}),
    fields: {
      userId: 'user_id',
      accountId: 'account_id',
      providerId: 'provider_id',
      accessToken: 'access_token',
      refreshToken: 'refresh_token',
      idToken: 'id_token',
      accessTokenExpiresAt: 'access_token_expires_at',
      refreshTokenExpiresAt: 'refresh_token_expires_at',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
    accountLinking: {
      enabled: true,
      trustedProviders: ['google', 'github'],
    },
  },
  verification: {
    ...(pool ? { modelName: 'verifications' } : {}),
    fields: {
      expiresAt: 'expires_at',
      createdAt: 'created_at',
      updatedAt: 'updated_at',
    },
  },
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    async onPasswordReset({ user }) {
      await disconnectExtensions(user.id);
    },
    async sendResetPassword({ user, url }) {
      await sendPasswordResetEmail(user.email, url);
    },
  },
  hooks: {
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== '/change-password' || isAPIError(ctx.context.returned)) return;
      const user = ctx.context.session?.user;
      if (user) await disconnectExtensions(user.id);
    }),
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    autoSignInAfterVerification: true,
  },
  socialProviders: {
    ...(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: process.env.GOOGLE_CLIENT_ID,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET,
          },
        }
      : {}),
    ...(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET
      ? {
          github: {
            clientId: process.env.GITHUB_CLIENT_ID,
            clientSecret: process.env.GITHUB_CLIENT_SECRET,
          },
        }
      : {}),
  },
  databaseHooks: {
    session: {
      create: {
        // The column holds 512 characters; a longer header would otherwise fail the sign-in.
        before: (session) =>
          Promise.resolve({
            data: {
              ...session,
              userAgent: session.userAgent?.slice(0, MAX_USER_AGENT_LENGTH) ?? null,
            },
          }),
      },
    },
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
    // Read on every page, by the API or before each API call. Once limited, signed-in users would
    // look signed out.
    customRules: { '/get-session': false, '/jwks': false, '/token': false },
  },
  // Codes only verify an email address. The plugin's passwordless sign-in and reset endpoints
  // would skip Turnstile and two-factor authentication.
  disabledPaths: [
    '/sign-in/email-otp',
    '/forget-password/email-otp',
    '/email-otp/request-password-reset',
    '/email-otp/reset-password',
    '/email-otp/request-email-change',
    '/email-otp/change-email',
  ],
  plugins: [
    emailOTP({
      overrideDefaultEmailVerification: true,
      otpLength: 6,
      expiresIn: 600,
      allowedAttempts: 5,
      storeOTP: 'encrypted',
      rateLimit: { window: 60, max: 5 },
      async sendVerificationOTP({ email, otp, type }) {
        if (type === 'email-verification') {
          await sendVerificationEmail(email, otp);
        }
      },
    }),
    magicLink({
      expiresIn: 600,
      async sendMagicLink({ email, url }) {
        await sendMagicLinkEmail(email, url);
      },
    }),
    twoFactor({
      issuer: 'Tailor',
      schema: {
        twoFactor: {
          ...(pool ? { modelName: 'two_factors' } : {}),
          fields: {
            userId: 'user_id',
            backupCodes: 'backup_codes',
            failedVerificationCount: 'failed_verification_count',
            lockedUntil: 'locked_until',
          },
        },
        user: {
          fields: {
            twoFactorEnabled: 'two_factor_enabled',
          },
        },
      },
    }),
    jwt({
      schema: {
        jwks: {
          fields: {
            publicKey: 'public_key',
            privateKey: 'private_key',
            createdAt: 'created_at',
            expiresAt: 'expires_at',
          },
        },
      },
    }),
    nextCookies(),
  ],
});
