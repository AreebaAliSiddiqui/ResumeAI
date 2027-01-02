'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';

export interface Confirmation {
  title: string;
  description: string;
  action: string;
  run: () => Promise<void>;
}

/** Asks before something is lost, and stays open with the reason when it fails. */
export function ConfirmDialog({
  confirmation,
  onClose,
}: {
  confirmation: Confirmation | null;
  onClose: () => void;
}): React.ReactElement {
  const t = useTranslations('ApplicationsConfirmDialog');
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleConfirm(): Promise<void> {
    if (!confirmation) return;
    setPending(true);
    setError(null);
    try {
      await confirmation.run();
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t('somethingWentWrongPleaseTryAgain'));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog
      open={confirmation !== null}
      onOpenChange={(open) => {
        if (open || pending) return;
        setError(null);
        onClose();
      }}
    >
      <DialogContent>
        <DialogHeader className="pr-8 [overflow-wrap:anywhere]">
          <DialogTitle>{confirmation?.title}</DialogTitle>
          <DialogDescription>{confirmation?.description}</DialogDescription>
        </DialogHeader>
        {error ? (
          <div className="mt-4">
            <FormMessage tone="error">{error}</FormMessage>
          </div>
        ) : null}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => {
              setError(null);
              onClose();
            }}
          >
            {t('cancel')}
          </Button>
          <Button variant="destructive" loading={pending} onClick={() => void handleConfirm()}>
            {confirmation?.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
