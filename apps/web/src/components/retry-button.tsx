'use client';

import * as React from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@resumeai/ui';

export function RetryButton({ label = 'Try Again' }: { label?: string }): React.ReactElement {
  return (
    <Button
      type="button"
      onClick={() => {
        window.location.reload();
      }}
    >
      <RefreshCw className="h-4 w-4" aria-hidden="true" />
      {label}
    </Button>
  );
}
