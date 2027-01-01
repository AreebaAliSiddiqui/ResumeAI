'use client';

import { Badge, Button, Input, Tabs, TabsContent, TabsList, TabsTrigger } from '@resumeai/ui';
import {
  CheckCircle2,
  CircleOff,
  Download,
  KeyRound,
  Link2,
  Monitor,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState, type FormEvent } from 'react';

import { DeleteAccountModal } from '@/components/delete-account-modal';
import { FormMessage } from '@/components/form-message';
import { ExtensionConnections } from '@/components/extension-connections';
import { LinkedSignIns, type LinkedAccount } from '@/components/linked-sign-ins';
import { NotificationSettings } from '@/components/notification-settings';
import { TwoFactorManageModal } from '@/components/two-factor-manage-modal';
import { TwoFactorSetupModal } from '@/components/two-factor-setup-modal';
import { getInitial } from '@/components/user-menu';
import { authClient } from '@/lib/auth-client';
import { describeDevice, describeIpAddress } from '@/lib/device';

const SETTINGS_TABS = [
  'profile',
  'linked',
  'password',
  '2fa',
  'sessions',
  'notifications',
  'export',
];

interface SessionRow {
  id: string;
  token: string;
  device: string;
  ipAddress: string;
  lastActive: string;
  current: boolean;
}

interface Message {
  tone: 'error' | 'success';
  text: string;
}

async function requestAccountApi(path: string, init: RequestInit): Promise<void> {
  const response = await fetch(`/api/account${path}`, init);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { message?: string } | null;
    throw new Error(body?.message ?? 'Something went wrong. Please try again.');
  }
}

function StatusMessage({ message }: { message: Message | null }) {
  return message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null;
}

function AccountSettingsContent() {
  const requestedTab = useSearchParams().get('tab') ?? '';
  const activeTab = SETTINGS_TABS.includes(requestedTab) ? requestedTab : 'profile';
  const { data: sessionData, refetch } = authClient.useSession();
  const user = sessionData?.user;
  const userName = user?.name;
  const sessionToken = sessionData?.session.token;
  const twoFactorEnabled = Boolean(user?.twoFactorEnabled);

  const [fullName, setFullName] = useState('');
  const [profileMessage, setProfileMessage] = useState<Message | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState<Message | null>(null);
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [accounts, setAccounts] = useState<LinkedAccount[] | null>(null);
  const [exportMessage, setExportMessage] = useState<Message | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [setupOpen, setSetupOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const hasPassword = accounts?.some((account) => account.providerId === 'credential') ?? true;

  // Depends on the name only: session refetches must not discard unsaved typing.
  useEffect(() => {
    setFullName(userName ?? '');
  }, [userName]);

  const loadSessions = useCallback(async () => {
    const res = await authClient.listSessions();
    if (res.error) {
      setSessionsError(res.error.message || 'Unable to load your sessions.');
      return;
    }
    setSessionsError(null);
    setSessions(
      res.data
        .map((item) => ({
          id: item.id,
          token: item.token,
          device: describeDevice(item.userAgent),
          ipAddress: describeIpAddress(item.ipAddress),
          lastActive: new Date(item.updatedAt).toLocaleString(),
          current: item.token === sessionToken,
        }))
        .sort((a, b) => Number(b.current) - Number(a.current)),
    );
  }, [sessionToken]);

  const loadAccounts = useCallback(async () => {
    const res = await authClient.listAccounts();
    if (res.data) {
      setAccounts(res.data.map(({ id, providerId }) => ({ id, providerId })));
    }
  }, []);

  useEffect(() => {
    if (sessionToken) {
      void loadSessions();
      void loadAccounts();
    }
  }, [sessionToken, loadSessions, loadAccounts]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    const name = fullName.trim();
    if (!name) {
      setProfileMessage({ tone: 'error', text: 'Enter your name.' });
      return;
    }
    setProfileMessage(null);
    setPending('profile');
    const res = await authClient.updateUser({ name });
    setPending(null);
    setProfileMessage(
      res.error
        ? { tone: 'error', text: res.error.message || 'Failed to update profile.' }
        : { tone: 'success', text: 'Profile updated.' },
    );
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordMessage(null);
    setPending('password');
    const res = await authClient.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: true,
    });
    setPending(null);
    if (res.error) {
      setPasswordMessage({
        tone: 'error',
        text: res.error.message || 'Unable to change password.',
      });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setPasswordMessage({
      tone: 'success',
      text: 'Password updated. Your other devices and the Firefox extension were signed out.',
    });
    void refetch();
  }

  async function handleRevokeSession(target: SessionRow) {
    setSessionsError(null);
    setPending(target.id);
    const res = await authClient.revokeSession({ token: target.token });
    setPending(null);
    if (res.error) {
      setSessionsError(res.error.message || 'Unable to revoke that session.');
      return;
    }
    await loadSessions();
  }

  async function handleExportData() {
    setExportMessage(null);
    setPending('export');
    try {
      await requestAccountApi('/export', { method: 'POST' });
      setExportMessage({
        tone: 'success',
        text: 'Export started. We will email you a download link when it is ready.',
      });
    } catch (error) {
      setExportMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Unable to request an export.',
      });
    } finally {
      setPending(null);
    }
  }

  async function handleConfirmDelete() {
    await requestAccountApi('', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirmation: 'DELETE' }),
    });
    // The account is gone; this only clears the browser's cookies.
    await authClient.signOut().catch(() => undefined);
    window.location.assign('/');
  }

  function openTwoFactor() {
    if (twoFactorEnabled) {
      setManageOpen(true);
    } else {
      setSetupOpen(true);
    }
  }

  const displayName = user?.name ?? '';
  const displayEmail = user?.email ?? '';

  return (
    <>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            Account Settings
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            Manage your account, security, and preferences.
          </p>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={(tab) => {
            // Updates the address without asking the server for the page again.
            window.history.replaceState(null, '', `/app/settings?tab=${tab}`);
          }}
          className="w-full"
        >
          <TabsList className="flex h-auto flex-wrap justify-start gap-1">
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="linked">Linked Sign-Ins</TabsTrigger>
            <TabsTrigger value="password">Change Password</TabsTrigger>
            <TabsTrigger value="2fa">2FA</TabsTrigger>
            <TabsTrigger value="sessions">Active Sessions</TabsTrigger>
            <TabsTrigger value="notifications">Notifications</TabsTrigger>
            <TabsTrigger value="export">Export My Data</TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="mt-6 space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex items-center gap-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)] text-lg font-semibold text-[var(--color-primary-foreground)]">
                  {getInitial(displayName)}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[var(--color-text)]">{displayName}</p>
                  <p className="truncate text-sm text-[var(--color-text-secondary)]">
                    {displayEmail}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
                <div>
                  <p className="text-sm font-semibold text-[var(--color-text)]">2FA Status</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
                    {twoFactorEnabled ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--color-success)]" />
                    ) : (
                      <CircleOff className="h-4 w-4 shrink-0" />
                    )}
                    {twoFactorEnabled
                      ? 'Two-factor authentication is enabled'
                      : 'Two-factor authentication is off'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant={twoFactorEnabled ? 'outline' : 'primary'}
                  size="sm"
                  className="shrink-0"
                  disabled={!hasPassword}
                  onClick={() => {
                    openTwoFactor();
                  }}
                >
                  {twoFactorEnabled ? 'Manage' : 'Enable 2FA'}
                </Button>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleSaveProfile(e)}
              className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6"
            >
              <h2 className="text-base font-semibold">Profile Details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="settings-name" className="mb-1.5 block text-xs font-medium">
                    Full Name
                  </label>
                  <Input
                    id="settings-name"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                    }}
                    placeholder="Your name"
                    autoComplete="name"
                    maxLength={255}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="settings-email" className="mb-1.5 block text-xs font-medium">
                    Email
                  </label>
                  <Input id="settings-email" value={displayEmail} disabled />
                </div>
              </div>
              <StatusMessage message={profileMessage} />
              <Button type="submit" size="sm" loading={pending === 'profile'}>
                Save Profile
              </Button>
            </form>

            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-semibold text-[var(--color-danger)]">
                    Danger Zone
                  </h2>
                  <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                    Permanently remove your account, sessions, and all uploaded files.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => {
                    setDeleteModalOpen(true);
                  }}
                  className="shrink-0 gap-1.5"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Account
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="linked" className="mt-6">
            <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[var(--color-primary)]" />
                <h2 className="text-base font-semibold">Linked Sign-Ins</h2>
              </div>
              <p className="text-sm text-[var(--color-text-secondary)]">
                Connect Google or GitHub to sign in faster. Matching verified emails are linked
                automatically.
              </p>
              <LinkedSignIns accounts={accounts} onChange={loadAccounts} />
            </div>
          </TabsContent>

          <TabsContent value="password" className="mt-6">
            <form
              onSubmit={(e) => void handleChangePassword(e)}
              className="max-w-lg space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[var(--color-primary)]" />
                <h2 className="text-base font-semibold">Change Password</h2>
              </div>
              {hasPassword ? null : (
                <p className="text-sm text-[var(--color-text-secondary)]">
                  You sign in without a password.{' '}
                  <Link
                    href="/forgot-password"
                    className="font-medium text-[var(--color-primary)] underline"
                  >
                    Email yourself a link to set one
                  </Link>
                  .
                </p>
              )}
              <div>
                <label htmlFor="current-pw" className="mb-1.5 block text-xs font-medium">
                  Current Password
                </label>
                <Input
                  id="current-pw"
                  type="password"
                  autoComplete="current-password"
                  required
                  disabled={!hasPassword}
                  value={currentPassword}
                  onChange={(e) => {
                    setCurrentPassword(e.target.value);
                  }}
                />
              </div>
              <div>
                <label htmlFor="new-pw" className="mb-1.5 block text-xs font-medium">
                  New Password
                </label>
                <Input
                  id="new-pw"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  required
                  disabled={!hasPassword}
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                  }}
                />
              </div>
              <StatusMessage message={passwordMessage} />
              <Button
                type="submit"
                size="sm"
                loading={pending === 'password'}
                disabled={!hasPassword}
              >
                Update Password
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="2fa" className="mt-6">
            <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--color-primary)]" />
                  <div>
                    <h2 className="text-base font-semibold">Two-Factor Authentication</h2>
                    <p className="text-xs text-[var(--color-text-secondary)]">
                      Protect your account with a TOTP authenticator app and backup codes.
                    </p>
                  </div>
                </div>
                <Badge variant={twoFactorEnabled ? 'success' : 'default'}>
                  {twoFactorEnabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>
              {hasPassword ? null : (
                <p className="text-sm text-[var(--color-text-secondary)]">
                  2FA protects password sign-in. Set a password first, from the Change Password tab.
                </p>
              )}
              <Button
                type="button"
                size="sm"
                disabled={!hasPassword}
                onClick={() => {
                  openTwoFactor();
                }}
              >
                {twoFactorEnabled ? 'Manage 2FA' : 'Set up 2FA'}
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="sessions" className="mt-6">
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="mb-4 flex items-center gap-2">
                <Monitor className="h-4 w-4 text-[var(--color-primary)]" />
                <h2 className="text-base font-semibold">Active Sessions</h2>
              </div>
              {sessionsError ? <FormMessage tone="error">{sessionsError}</FormMessage> : null}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] text-xs text-[var(--color-text-secondary)]">
                      <th className="py-2 pr-4 font-medium">Device</th>
                      <th className="hidden py-2 pr-4 font-medium sm:table-cell">IP Address</th>
                      <th className="py-2 pr-4 font-medium">Last Active</th>
                      <th className="py-2 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions === null || sessions.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-4 text-xs text-[var(--color-text-secondary)]">
                          {sessions === null ? 'Loading sessions...' : 'No active sessions found.'}
                        </td>
                      </tr>
                    ) : (
                      sessions.map((s) => (
                        <tr key={s.id} className="border-b border-[var(--color-border)]/60">
                          <td className="py-3 pr-4 font-medium">{s.device}</td>
                          <td className="hidden sm:table-cell py-3 pr-4 text-[var(--color-text-secondary)]">
                            {s.ipAddress}
                          </td>
                          <td className="py-3 pr-4 text-[var(--color-text-secondary)]">
                            {s.lastActive}
                          </td>
                          <td className="py-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={s.current}
                              loading={pending === s.id}
                              onClick={() => void handleRevokeSession(s)}
                            >
                              {s.current ? 'Current' : 'Revoke'}
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <ExtensionConnections />
          </TabsContent>

          <TabsContent value="notifications" className="mt-6">
            <NotificationSettings />
          </TabsContent>

          <TabsContent value="export" className="mt-6">
            <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4 text-[var(--color-primary)]" />
                <h2 className="text-base font-semibold">Export My Data</h2>
              </div>
              <p className="text-sm text-[var(--color-text-secondary)]">
                Get a ZIP archive of your profile, uploaded files, sessions, and account activity.
                We email a download link that works for 24 hours.
              </p>
              <StatusMessage message={exportMessage} />
              <Button
                type="button"
                size="sm"
                loading={pending === 'export'}
                onClick={() => void handleExportData()}
              >
                Request Data Export ZIP
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <TwoFactorSetupModal
        open={setupOpen}
        onOpenChange={setSetupOpen}
        onEnabled={() => {
          void refetch();
        }}
      />
      <TwoFactorManageModal
        open={manageOpen}
        onOpenChange={setManageOpen}
        onDisabled={() => {
          void refetch();
        }}
      />
      <DeleteAccountModal
        open={deleteModalOpen}
        onOpenChange={setDeleteModalOpen}
        onConfirmDelete={handleConfirmDelete}
      />
    </>
  );
}

export default function AccountSettingsPage() {
  return (
    <Suspense>
      <AccountSettingsContent />
    </Suspense>
  );
}
