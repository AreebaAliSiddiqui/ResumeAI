'use client';

import * as React from 'react';
import { usePathname } from 'next/navigation';
import { translate } from '@/i18n/translate';
import { useTranslations } from 'next-intl';
import { useMutation } from '@tanstack/react-query';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Textarea,
  cn,
} from '@resumeai/ui';

import { FormMessage } from '@/components/form-message';
import { sendFeedback, type FeedbackCategory } from '@/lib/onboarding-api';

const MAX_LENGTH = 4000;
const CATEGORIES: { value: FeedbackCategory; label: string }[] = [
  {
    value: 'bug',
    get label() {
      return translate('OnboardingFeedbackDialog.problem');
    },
  },
  {
    value: 'idea',
    get label() {
      return translate('OnboardingFeedbackDialog.idea');
    },
  },
  {
    value: 'question',
    get label() {
      return translate('OnboardingFeedbackDialog.question');
    },
  },
  {
    value: 'other',
    get label() {
      return translate('OnboardingFeedbackDialog.other');
    },
  },
];

export function FeedbackDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}): React.ReactElement {
  const t = useTranslations('OnboardingFeedbackDialog');
  const pathname = usePathname();
  const [category, setCategory] = React.useState<FeedbackCategory>('bug');
  const [message, setMessage] = React.useState('');
  const send = useMutation({
    mutationFn: sendFeedback,
    onSuccess: () => {
      setMessage('');
    },
  });
  const text = message.trim();

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (send.isPending) return;
        // A text that was not sent stays for the next time.
        if (!next) send.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader className="pr-8">
          <DialogTitle>{t('sendFeedback')}</DialogTitle>
          <DialogDescription>{t('itIsSentWithYourEmail')}</DialogDescription>
        </DialogHeader>
        {send.isSuccess ? (
          <div className="mt-4 space-y-4">
            <FormMessage tone="success">{t('thankYouYourFeedbackWasSent')}</FormMessage>
            <DialogFooter>
              <Button
                autoFocus
                onClick={() => {
                  send.reset();
                  onOpenChange(false);
                }}
              >
                {t('done')}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            className="mt-4 space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (text) send.mutate({ category, message: text, page: pathname });
            }}
          >
            <fieldset>
              <legend className="text-sm font-medium text-[var(--color-text)]">
                {t('whatIsItAbout')}
              </legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {CATEGORIES.map((item) => (
                  <label
                    key={item.value}
                    className={cn(
                      'cursor-pointer rounded-[var(--radius-full)] border px-3 py-1.5 text-sm text-[var(--color-text)] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[var(--color-focus-ring)]',
                      category === item.value
                        ? 'border-[var(--color-primary)] bg-[var(--color-sage-soft)] font-medium'
                        : 'border-[var(--color-border-strong)]',
                    )}
                  >
                    <input
                      type="radio"
                      name="feedback-category"
                      className="sr-only"
                      checked={category === item.value}
                      onChange={() => {
                        setCategory(item.value);
                      }}
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <label
                htmlFor="feedback-message"
                className="text-sm font-medium text-[var(--color-text)]"
              >
                {t('yourMessage')}
              </label>
              <Textarea
                id="feedback-message"
                className="mt-2"
                rows={5}
                required
                maxLength={MAX_LENGTH}
                value={message}
                onChange={(event) => {
                  setMessage(event.target.value);
                }}
              />
            </div>
            {send.isError ? <FormMessage tone="error">{send.error.message}</FormMessage> : null}
            <DialogFooter>
              <Button type="submit" disabled={!text} loading={send.isPending}>
                {t('send')}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
