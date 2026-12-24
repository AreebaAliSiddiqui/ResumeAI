import { betterAuth } from 'better-auth';
import { nextCookies } from 'better-auth/next-js';
import { jwt, magicLink, twoFactor } from 'better-auth/plugins';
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

export const auth = betterAuth({
  appName: 'Tailor',
  baseURL: process.env.BETTER_AUTH_URL || 'http://localhost:3000',
  secret: process.env.BETTER_AUTH_SECRET || 'local-dev-secret-change-in-production-32chars',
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
    async sendResetPassword({ user, url }) {
      await sendPasswordResetEmail(user.email, url);
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    async sendVerificationEmail({ user, url }) {
      await sendVerificationEmail(user.email, url, user.name);
    },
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
  rateLimit: {
    enabled: true,
    window: 60,
    max: 30,
  },
  plugins: [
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
          },
        },
        user: {
          fields: {
            twoFactorEnabled: 'two_factor_enabled',
          },
        },
      },
    }),
    jwt(),
    nextCookies(),
  ],
});
