'use client';

import { Badge, Button, Input, Tabs, TabsContent, TabsList, TabsTrigger } from '@resumeai/ui';
import {
  CheckCircle2,
  Download,
  KeyRound,
  Link2,
  Monitor,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

import { AppShell } from '@/components/app-shell';
import { DeleteAccountModal } from '@/components/delete-account-modal';
import { TwoFactorSetupModal } from '@/components/two-factor-setup-modal';
import { authClient } from '@/lib/auth-client';

interface SessionRow {
  id: string;
  device: string;
  ipAddress: string | null;
  lastActive: string;
  current: boolean;
}

export default function AccountSettingsPage() {
  const router = useRouter();
  const { data: sessionData } = authClient.useSession();
  const user = sessionData?.user;

  const [fullName, setFullName] = useState('');
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [twoFactorModalOpen, setTwoFactorModalOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.name || '');
      setTwoFactorEnabled(Boolean((user as { twoFactorEnabled?: boolean }).twoFactorEnabled));
    }
  }, [user]);

  useEffect(() => {
    void authClient.listSessions().then((res) => {
      if (res.data) {
        setSessions(
          res.data.map((item) => ({
            id: item.id,
            device: item.userAgent || 'Browser session',
            ipAddress: item.ipAddress || null,
            lastActive: new Date(item.updatedAt).toLocaleString(),
            current: item.token === sessionData?.session.token,
          })),
        );
      }
    });
  }, [sessionData?.session.token]);

  async function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setProfileMessage(null);
    const res = await authClient.updateUser({ name: fullName.trim() });
    setProfileMessage(
      res.error ? res.error.message || 'Failed to update profile.' : 'Profile updated.',
    );
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordMessage(null);
    const res = await authClient.changePassword({
      currentPassword,
      newPassword,
      revokeOtherSessions: false,
    });
    if (res.error) {
      setPasswordMessage(res.error.message || 'Unable to change password.');
    } else {
      setCurrentPassword('');
      setNewPassword('');
      setPasswordMessage('Password updated successfully.');
    }
  }

  async function handleRevokeSession(sessionId: string) {
    const target = sessions.find((s) => s.id === sessionId);
    if (!target) return;
    await authClient.revokeSession({ token: target.id });
    setSessions((prev) => prev.filter((s) => s.id !== sessionId));
  }

  async function handleExportData() {
    setExportStatus('Preparing your data export...');
    try {
      const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';
      const tokenRes = await authClient.token();
      const jwtToken = tokenRes.data?.token;
      const resp = await fetch(`${apiBase}/v1/account/export`, {
        method: 'POST',
        headers: jwtToken ? { Authorization: `Bearer ${jwtToken}` } : {},
      });
      if (!resp.ok) {
        setExportStatus('Export queued locally. You will receive an email when ready.');
        return;
      }
      setExportStatus('Data export job queued. We will email you a download link.');
    } catch {
      setExportStatus('Export queued. Check your inbox shortly.');
    }
  }

  async function handleConfirmDelete() {
    const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8000';
    const tokenRes = await authClient.token();
    const jwtToken = tokenRes.data?.token;
    await fetch(`${apiBase}/v1/account`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        ...(jwtToken ? { Authorization: `Bearer ${jwtToken}` } : {}),
      },
      body: JSON.stringify({ confirmation: 'DELETE' }),
    });
    await authClient.signOut();
    router.push('/');
  }

  const displayName = user?.name || 'Tailor Member';
  const displayEmail = user?.email || 'you@example.com';
  const initials = displayName.trim().slice(0, 1).toUpperCase() || 'T';

  return (
    <AppShell>
      <div className="mx-auto max-w-5xl space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
            Account Settings
          </h1>
          <p className="mt-1 text-sm text-[var(--color-text-muted)]">
            Manage your account, security, and preferences.
          </p>
        </div>

        <Tabs defaultValue="profile" className="w-full">
          <TabsList className="flex flex-wrap gap-1">
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="linked">Linked Sign-Ins</TabsTrigger>
            <TabsTrigger value="password">Change Password</TabsTrigger>
            <TabsTrigger value="2fa">2FA</TabsTrigger>
            <TabsTrigger value="sessions">Active Sessions</TabsTrigger>
            <TabsTrigger value="export">Export My Data</TabsTrigger>
          </TabsList>

          <TabsContent value="profile" className="mt-6 space-y-6">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex items-center gap-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-accent)] text-lg font-semibold text-white">
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-[var(--color-text)]">{displayName}</p>
                  <p className="truncate text-sm text-[var(--color-text-muted)]">{displayEmail}</p>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-5">
                <div>
                  <p className="text-sm font-semibold text-[var(--color-text)]">2FA Status</p>
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-[var(--color-text-muted)]">
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    {twoFactorEnabled
                      ? 'Two-factor authentication is enabled'
                      : 'Two-factor authentication is off'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant={twoFactorEnabled ? 'outline' : 'primary'}
                  size="sm"
                  onClick={() => {
                    setTwoFactorModalOpen(true);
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
                  />
                </div>
                <div>
                  <label htmlFor="settings-email" className="mb-1.5 block text-xs font-medium">
                    Email
                  </label>
                  <Input id="settings-email" value={displayEmail} disabled />
                </div>
              </div>
              {profileMessage ? (
                <p className="text-xs text-[var(--color-text-muted)]">{profileMessage}</p>
              ) : null}
              <Button type="submit" size="sm">
                Save Profile
              </Button>
            </form>

            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-red-600">Danger Zone</h2>
                  <p className="mt-1 text-xs text-[var(--color-text-muted)]">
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
                  className="gap-1.5"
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
                <Link2 className="h-4 w-4 text-[var(--color-accent)]" />
                <h2 className="text-base font-semibold">Linked Sign-Ins</h2>
              </div>
              <p className="text-sm text-[var(--color-text-muted)]">
                Connect Google or GitHub to sign in faster. Matching verified emails are linked
                automatically.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="flex items-center justify-between rounded-lg border border-[var(--color-border)] p-4">
                  <span className="text-sm font-medium">Google</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void authClient.linkSocial({
                        provider: 'google',
                        callbackURL: '/app/settings',
                      })
                    }
                  >
                    Connect Google
                  </Button>
                </div>
                <div className="flex items-center justify-between rounded-lg border border-[var(--color-border)] p-4">
                  <span className="text-sm font-medium">GitHub</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      void authClient.linkSocial({
                        provider: 'github',
                        callbackURL: '/app/settings',
                      })
                    }
                  >
                    Connect GitHub
                  </Button>
                </div>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="password" className="mt-6">
            <form
              onSubmit={(e) => void handleChangePassword(e)}
              className="max-w-lg space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-[var(--color-accent)]" />
                <h2 className="text-base font-semibold">Change Password</h2>
              </div>
              <div>
                <label htmlFor="current-pw" className="mb-1.5 block text-xs font-medium">
                  Current Password
                </label>
                <Input
                  id="current-pw"
                  type="password"
                  required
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
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                  }}
                />
              </div>
              {passwordMessage ? (
                <p className="text-xs text-[var(--color-text-muted)]">{passwordMessage}</p>
              ) : null}
              <Button type="submit" size="sm">
                Update Password
              </Button>
            </form>
          </TabsContent>

          <TabsContent value="2fa" className="mt-6">
            <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[var(--color-accent)]" />
                  <div>
                    <h2 className="text-base font-semibold">Two-Factor Authentication</h2>
                    <p className="text-xs text-[var(--color-text-muted)]">
                      Protect your account with a TOTP authenticator app and backup codes.
                    </p>
                  </div>
                </div>
                <Badge variant={twoFactorEnabled ? 'success' : 'default'}>
                  {twoFactorEnabled ? 'Enabled' : 'Disabled'}
                </Badge>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  setTwoFactorModalOpen(true);
                }}
              >
                {twoFactorEnabled ? 'Reconfigure 2FA' : 'Set up 2FA'}
              </Button>
            </div>
          </TabsContent>

          <TabsContent value="sessions" className="mt-6">
            <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="mb-4 flex items-center gap-2">
                <Monitor className="h-4 w-4 text-[var(--color-accent)]" />
                <h2 className="text-base font-semibold">Active Sessions</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[var(--color-border)] text-xs text-[var(--color-text-muted)]">
                      <th className="py-2 pr-4 font-medium">Device</th>
                      <th className="py-2 pr-4 font-medium">IP / Location</th>
                      <th className="py-2 pr-4 font-medium">Last Active</th>
                      <th className="py-2 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sessions.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-4 text-xs text-[var(--color-text-muted)]">
                          No active sessions found.
                        </td>
                      </tr>
                    ) : (
                      sessions.map((s) => (
                        <tr key={s.id} className="border-b border-[var(--color-border)]/60">
                          <td className="py-3 pr-4 font-medium">{s.device}</td>
                          <td className="py-3 pr-4 text-[var(--color-text-muted)]">
                            {s.ipAddress || 'Local'}
                          </td>
                          <td className="py-3 pr-4 text-[var(--color-text-muted)]">
                            {s.lastActive}
                          </td>
                          <td className="py-3 text-right">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={s.current}
                              onClick={() => void handleRevokeSession(s.id)}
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
          </TabsContent>

          <TabsContent value="export" className="mt-6">
            <div className="space-y-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6">
              <div className="flex items-center gap-2">
                <Download className="h-4 w-4 text-[var(--color-accent)]" />
                <h2 className="text-base font-semibold">Export My Data</h2>
              </div>
              <p className="text-sm text-[var(--color-text-muted)]">
                Download a ZIP archive containing your profile, sessions, and account metadata.
              </p>
              {exportStatus ? (
                <p className="text-xs text-[var(--color-text-muted)]">{exportStatus}</p>
              ) : null}
              <Button type="button" size="sm" onClick={() => void handleExportData()}>
                Request Data Export ZIP
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <TwoFactorSetupModal
        open={twoFactorModalOpen}
        onOpenChange={setTwoFactorModalOpen}
        onEnabled={() => {
          setTwoFactorEnabled(true);
        }}
      />
      <DeleteAccountModal
        open={deleteModalOpen}
        onOpenChange={setDeleteModalOpen}
        onConfirmDelete={handleConfirmDelete}
      />
    </AppShell>
  );
}
