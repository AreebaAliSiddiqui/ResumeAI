'use client';

import { useTranslations } from 'next-intl';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@resumeai/ui';
import { User } from 'lucide-react';
import Link from 'next/link';

import { authClient } from '@/lib/auth-client';
import { clearOfflineResumes } from '@/lib/offline-resumes';

import { useInstallApp } from './offline/install-app';

export function getInitial(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || 'T';
}

async function handleSignOut() {
  await clearOfflineResumes();
  await authClient.signOut();
  // A full load drops any cached data that belongs to the signed-out user.
  window.location.assign('/sign-in');
}

export function UserMenu() {
  const t = useTranslations('UserMenu');
  const { data } = authClient.useSession();
  const user = data?.user;
  const install = useInstallApp();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t('openUserMenu')}
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[var(--radius-full)] bg-[var(--color-primary)] text-xs font-semibold text-[var(--color-primary-foreground)] transition-opacity hover:opacity-90"
        >
          {user ? getInitial(user.name) : <User className="h-4 w-4" aria-hidden="true" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="max-w-60 truncate">
          {user ? user.email : t('notSignedIn')}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {user ? (
          <DropdownMenuItem asChild>
            <Link href="/app/settings">{t('accountSettings')}</Link>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem asChild>
            <Link href="/sign-in">{t('signIn')}</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href="/app/help">{t('helpCentre')}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={user ? '/app/privacy' : '/privacy'}>{t('privacyPolicy')}</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={user ? '/app/terms' : '/terms'}>{t('termsOfService')}</Link>
        </DropdownMenuItem>
        {install ? <DropdownMenuItem onSelect={install}>{t('installApp')}</DropdownMenuItem> : null}
        {user ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void handleSignOut()}>
              {t('signOut')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
