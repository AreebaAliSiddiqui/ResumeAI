import * as React from 'react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@resumeai/ui';

import { STATUS_LABELS } from '@/lib/applications';
import { APPLICATION_STATUSES, type ApplicationStatus } from '@/lib/applications-api';

export function StatusSelect({
  value,
  label,
  disabled = false,
  className,
  onChange,
}: {
  value: ApplicationStatus;
  label: string;
  disabled?: boolean;
  className?: string;
  onChange: (status: ApplicationStatus) => void;
}): React.ReactElement {
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        onChange(next as ApplicationStatus);
      }}
    >
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {APPLICATION_STATUSES.map((status) => (
          <SelectItem key={status} value={status}>
            {STATUS_LABELS[status]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
