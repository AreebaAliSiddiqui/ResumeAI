'use client';

import { Button } from '@resumeai/ui';
import * as React from 'react';

import { FormMessage } from '@/components/form-message';
import { createExtensionCode } from '@/lib/extension-api';
import { ResumeApiError } from '@/lib/resumes-api';

interface ConnectExtensionProps {
  state: string;
  challenge: string;
  email: string;
}

export function ConnectExtension({
  state,
  challenge,
  email,
}: ConnectExtensionProps): React.ReactElement {
  const [status, setStatus] = React.useState<'idle' | 'connecting' | 'connected'>('idle');
  const [error, setError] = React.useState<string | null>(null);

  async function connect(): Promise<void> {
    setStatus('connecting');
    setError(null);
    try {
      const code = await createExtensionCode(challenge);
      // The extension reads the code here. A fragment is never sent to a server.
      window.location.replace(`#${new URLSearchParams({ state, code }).toString()}`);
      setStatus('connected');
    } catch (err: unknown) {
      setError(err instanceof ResumeApiError ? err.message : 'Could not connect. Try again.');
      setStatus('idle');
    }
  }

  return (
    <div className="space-y-6 text-center">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--color-text)]">
          Connect Firefox
        </h1>
        <p className="mt-1.5 text-sm text-[var(--color-text-secondary)] [overflow-wrap:anywhere]">
          Let the Tailor extension in this browser save jobs to{' '}
          <span className="font-medium text-[var(--color-text)]">{email}</span>.
        </p>
      </div>
      <p className="text-sm text-[var(--color-text-secondary)]">
        It can only add jobs. It cannot read your resumes or saved jobs. The connection ends after 7
        days, and you can end it sooner in Settings, under Active Sessions.
      </p>
      {error ? <FormMessage tone="error">{error}</FormMessage> : null}
      {status === 'connected' ? (
        <FormMessage tone="success">
          Connected. Your job is being saved and opens here. If nothing happens, click the Tailor
          icon in the toolbar to see why.
        </FormMessage>
      ) : (
        <Button className="w-full" loading={status === 'connecting'} onClick={() => void connect()}>
          Connect Firefox
        </Button>
      )}
    </div>
  );
}
