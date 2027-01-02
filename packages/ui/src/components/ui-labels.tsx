'use client';

import * as React from 'react';

/** The words that components of this package bring along. An app passes its own translations. */
export interface UiLabels {
  closeDialog: string;
  closePanel: string;
  dismissNotification: string;
  progressSteps: string;
  uploading: string;
  dropFile: string;
  clickToReplace: string;
  /** The accepted file types and the largest size in megabytes. */
  fileLimit: (size: number) => string;
}

const ENGLISH: UiLabels = {
  closeDialog: 'Close dialog',
  closePanel: 'Close panel',
  dismissNotification: 'Dismiss notification',
  progressSteps: 'Progress steps',
  uploading: 'Uploading document...',
  dropFile: 'Drop your resume here, or click to browse',
  clickToReplace: 'Click to replace.',
  fileLimit: (size) => `PDF or DOCX up to ${String(size)} MB`,
};

const UiLabelsContext = React.createContext<UiLabels>(ENGLISH);

export const UiLabelsProvider = UiLabelsContext.Provider;

export function useUiLabels(): UiLabels {
  return React.useContext(UiLabelsContext);
}
