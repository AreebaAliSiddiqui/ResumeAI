'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useMutation } from '@tanstack/react-query';
import { Button, type ButtonProps } from '@resumeai/ui';

import { createSampleResume } from '@/lib/onboarding-api';

export function SampleResumeButton({
  variant = 'outline',
  size,
}: Pick<ButtonProps, 'variant' | 'size'>): React.ReactElement {
  const t = useTranslations('OnboardingSampleResumeButton');
  const router = useRouter();
  const create = useMutation({
    mutationFn: createSampleResume,
    onSuccess: (resume) => {
      router.push(`/app/resumes/${resume.id}`);
    },
  });
  return (
    <div>
      <Button
        variant={variant}
        {...(size ? { size } : {})}
        // The editor takes a moment to open, and a second click would add a second resume.
        disabled={create.isSuccess}
        loading={create.isPending}
        onClick={() => {
          create.mutate();
        }}
      >
        {t('tryASampleResume')}
      </Button>
      {create.isError ? (
        <p role="alert" className="mt-1.5 text-xs text-[var(--color-danger)]">
          {t('couldNotAddTheSampleResume')}
        </p>
      ) : null}
    </div>
  );
}
