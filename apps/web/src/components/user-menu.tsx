'use client';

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

export function getInitial(name: string): string {
  return name.trim().slice(0, 1).toUpperCase() || 'T';
}

async function handleSignOut() {
  await authClient.signOut();
  // A full load drops any cached data that belongs to the signed-out user.
  window.location.assign('/sign-in');
}

export function UserMenu() {
  const { data } = authClient.useSession();
  const user = data?.user;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label="Open user menu"
          className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[var(--radius-full)] bg-[var(--color-primary)] text-xs font-semibold text-[var(--color-primary-foreground)] transition-opacity hover:opacity-90"
        >
          {user ? getInitial(user.name) : <User className="h-4 w-4" aria-hidden="true" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel className="max-w-60 truncate">
          {user ? user.email : 'Not signed in'}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {user ? (
          <DropdownMenuItem asChild>
            <Link href="/app/settings">Account Settings</Link>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem asChild>
            <Link href="/sign-in">Sign In</Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem asChild>
          <Link href="/app/help">Help centre</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={user ? '/app/privacy' : '/privacy'}>Privacy Policy</Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={user ? '/app/terms' : '/terms'}>Terms of Service</Link>
        </DropdownMenuItem>
        {user ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => void handleSignOut()}>Sign Out</DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
