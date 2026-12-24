'use client';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from '@resumeai/ui';
import { AlertTriangle } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';

import { FormMessage } from '@/components/form-message';

interface DeleteAccountModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirmDelete: () => Promise<void>;
}

export function DeleteAccountModal({
  open,
  onOpenChange,
  onConfirmDelete,
}: DeleteAccountModalProps) {
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmation('');
      setError(null);
    }
  }, [open]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (confirmation !== 'DELETE') {
      setError('Type DELETE to confirm account deletion.');
      return;
    }
    setError(null);
    setDeleting(true);
    try {
      await onConfirmDelete();
      onOpenChange(false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Failed to delete account. Please try again.',
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[420px]">
        <DialogHeader className="mb-4 items-center text-center">
          <div className="mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--color-warning-soft)] text-[var(--color-warning)]">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <DialogTitle>Delete Account</DialogTitle>
          <DialogDescription>
            This action is irreversible. All your data will be permanently deleted.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label htmlFor="delete-confirm-input" className="mb-1.5 block text-xs font-medium">
              Type <span className="font-mono font-semibold">DELETE</span> to confirm:
            </label>
            <Input
              id="delete-confirm-input"
              type="text"
              placeholder="DELETE"
              autoComplete="off"
              value={confirmation}
              onChange={(e) => {
                setConfirmation(e.target.value);
              }}
              className="font-mono"
            />
          </div>

          {error ? <FormMessage tone="error">{error}</FormMessage> : null}

          <Button
            type="submit"
            variant="destructive"
            disabled={deleting || confirmation !== 'DELETE'}
            className="w-full justify-center"
          >
            {deleting ? 'Deleting Account...' : 'Delete Account'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
