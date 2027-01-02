'use client';

import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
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
import { clearOfflineResumes } from '@/lib/offline-resumes';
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
    throw new Error(body?.message ?? translate('PageAppSettings.somethingWentWrongPleaseTryAgain'));
  }
}

function StatusMessage({ message }: { message: Message | null }) {
  return message ? <FormMessage tone={message.tone}>{message.text}</FormMessage> : null;
}

function AccountSettingsContent() {
  const t = useTranslations('PageAppSettings');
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
      setSessionsError(res.error.message || t('unableToLoadYourSessions'));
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
      setProfileMessage({ tone: 'error', text: t('enterYourName') });
      return;
    }
    setProfileMessage(null);
    setPending('profile');
    const res = await authClient.updateUser({ name });
    setPending(null);
    setProfileMessage(
      res.error
        ? { tone: 'error', text: res.error.message || t('failedToUpdateProfile') }
        : { tone: 'success', text: t('profileUpdated') },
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
        text: res.error.message || t('unableToChangePassword'),
      });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setPasswordMessage({
      tone: 'success',
      text: t('passwordUpdatedYourOtherDevicesAnd'),
    });
    void refetch();
  }

  async function handleRevokeSession(target: SessionRow) {
    setSessionsError(null);
    setPending(target.id);
    const res = await authClient.revokeSession({ token: target.token });
    setPending(null);
    if (res.error) {
      setSessionsError(res.error.message || t('unableToRevokeThatSession'));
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
        text: t('exportStartedWeWillEmailYou'),
      });
    } catch (error) {
      setExportMessage({
        tone: 'error',
        text: error instanceof Error ? error.message : t('unableToRequestAnExport'),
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
    await clearOfflineResumes();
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
            {t('accountSettings')}
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-secondary)]">
            {t('manageYourAccountSecurityAndPreferences')}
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
            <TabsTrigger value="profile">{t('profile')}</TabsTrigger>
            <TabsTrigger value="linked">{t('linkedSignIns')}</TabsTrigger>
            <TabsTrigger value="password">{t('changePassword')}</TabsTrigger>
            <TabsTrigger value="2fa">{t('n2fa')}</TabsTrigger>
            <TabsTrigger value="sessions">{t('activeSessions')}</TabsTrigger>
            <TabsTrigger value="notifications">{t('notifications')}</TabsTrigger>
            <TabsTrigger value="export">{t('exportMyData')}</TabsTrigger>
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
                  <p className="text-sm font-semibold text-[var(--color-text)]">
                    {t('n2faStatus')}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--color-text-secondary)]">
                    {twoFactorEnabled ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--color-success)]" />
                    ) : (
                      <CircleOff className="h-4 w-4 shrink-0" />
                    )}
                    {twoFactorEnabled
                      ? t('twoFactorAuthenticationIsEnabled')
                      : t('twoFactorAuthenticationIsOff')}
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
                  {twoFactorEnabled ? t('manage') : t('enable2fa')}
                </Button>
              </div>
            </div>

            <form
              onSubmit={(e) => void handleSaveProfile(e)}
              className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6"
            >
              <h2 className="text-base font-semibold">{t('profileDetails')}</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="settings-name" className="mb-1.5 block text-xs font-medium">
                    {t('fullName')}
                  </label>
                  <Input
                    id="settings-name"
                    value={fullName}
                    onChange={(e) => {
                      setFullName(e.target.value);
                    }}
                    placeholder={t('yourName')}
                    autoComplete="name"
                    maxLength={255}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="settings-email" className="mb-1.5 block text-xs font-medium">
                    {t('email')}
                  </label>
                  <Input id="settings-email" value={displayEmail} disabled />
                </div>
              </div>
              <StatusMessage message={profileMessage} />
              <Button type="submit" size="sm" loading={pending === 'profile'}>
                {t('saveProfile')}
              </Button>
            </form>

            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
                <div>
                  <h2 className="text-base font-semibold text-[var(--color-danger)]">
                    {t('dangerZone')}
                  </h2>
                  <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
                    {t('permanentlyRemoveYourAccountSessionsAnd')}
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
                  {t('deleteAccount')}
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="linked" className="mt-6">
            <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[var(--color-primary)]" />
                <h2 className="text-base font-semibold">{t('linkedSignIns')}</h2>
              </div>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('connectGoogleOrGithubToSign')}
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
                <h2 className="text-base font-semibold">{t('changePassword')}</h2>
              </div>
              {hasPassword ? null : (
                <p className="text-sm text-[var(--color-text-secondary)]">
                  {t.rich('youSignInWithoutAPassword', {
                    link: (chunks) => (
                      <Link
                        href="/forgot-password"
                        className="font-medium text-[var(--color-primary)] underline"
                      >
                        {chunks}
                      </Link>
                    ),
                  })}
                </p>
              )}
              <div>
                <label htmlFor="current-pw" className="mb-1.5 block text-xs font-medium">
                  {t('currentPassword')}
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
                  {t('newPassword')}
                </label>
                <Input
                  id="new-pw"
                  type="password"
                  autoComplete="new-password"
                  placeholder={t('atLeast8Characters')}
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
                {t('updatePassword')}
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="2fa" className="mt-6">
            <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--color-primary)]" />
                  <div>
                    <h2 className="text-base font-semibold">{t('twoFactorAuthentication')}</h2>
                    <p className="text-xs text-[var(--color-text-secondary)]">
                      {t('protectYourAccountWithATotp')}
                    </p>
                  </div>
                </div>
                <Badge variant={twoFactorEnabled ? 'success' : 'default'}>
                  {twoFactorEnabled ? t('enabled') : t('disabled')}
                </Badge>
              </div>
              {hasPassword ? null : (
                <p className="text-sm text-[var(--color-text-secondary)]">
                  {t('n2faProtectsPasswordSignInSet')}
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
                {twoFactorEnabled ? t('manage2fa') : t('setUp2fa')}
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="sessions" className="mt-6">
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="mb-4 flex items-center gap-2">
                <Monitor className="h-4 w-4 text-[var(--color-primary)]" />
                <h2 className="text-base font-semibold">{t('activeSessions')}</h2>
              </div>
              {sessionsError ? <FormMessage tone="error">{sessionsError}</FormMessage> : null}
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] text-xs text-[var(--color-text-secondary)]">
                      <th className="py-2 pr-4 font-medium">{t('device')}</th>
                      <th className="hidden py-2 pr-4 font-medium sm:table-cell">
                        {t('ipAddress')}
                      </th>
                      <th className="py-2 pr-4 font-medium">{t('lastActive')}</th>
                      <th className="py-2 text-right font-medium">{t('action')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions === null || sessions.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-4 text-xs text-[var(--color-text-secondary)]">
                          {sessions === null ? t('loadingSessions') : t('noActiveSessionsFound')}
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
                              {s.current ? t('current') : t('revoke')}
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
                <h2 className="text-base font-semibold">{t('exportMyData')}</h2>
              </div>
              <p className="text-sm text-[var(--color-text-secondary)]">
                {t('getAZipArchiveOfYour')}
              </p>
              <StatusMessage message={exportMessage} />
              <Button
                type="button"
                size="sm"
                loading={pending === 'export'}
                onClick={() => void handleExportData()}
              >
                {t('requestDataExportZip')}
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
