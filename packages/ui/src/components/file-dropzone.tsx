import * as React from 'react';
import { UploadCloud, FileText, AlertCircle, Loader2 } from 'lucide-react';
import { cn } from '../lib/utils';
import { useUiLabels } from './ui-labels';

export interface FileDropzoneProps {
  accept?: string;
  maxSizeBytes?: number;
  disabled?: boolean;
  loading?: boolean;
  error?: string | undefined;
  fileName?: string | undefined;
  onFileSelect?: (file: File) => void;
  className?: string;
}

export function FileDropzone({
  accept = '.pdf,.docx',
  maxSizeBytes = 10 * 1024 * 1024,
  disabled = false,
  loading = false,
  error,
  fileName,
  onFileSelect,
  className,
}: FileDropzoneProps): React.ReactElement {
  const labels = useUiLabels();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const errorId = React.useId();
  const [dragging, setDragging] = React.useState(false);

  const handleFiles = (files: FileList | null): void => {
    const file = files?.[0];
    if (!file || disabled || loading) return;
    onFileSelect?.(file);
  };

  const maxMb = Math.round(maxSizeBytes / (1024 * 1024));

  return (
    <div className="w-full">
      <input
        ref={inputRef}
        type="file"
        // The visible button below opens this input, so it must not be a second tab stop.
        tabIndex={-1}
        aria-hidden="true"
        accept={accept}
        disabled={disabled || loading}
        className="sr-only"
        onChange={(e) => {
          handleFiles(e.target.files);
          // Lets the same file be chosen again, for example after an error.
          e.target.value = '';
        }}
      />
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-describedby={error ? errorId : undefined}
        aria-disabled={disabled || loading || undefined}
        onClick={() => {
          if (!disabled && !loading) inputRef.current?.click();
        }}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !disabled && !loading) {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled && !loading) setDragging(true);
        }}
        onDragLeave={() => {
          setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          handleFiles(e.dataTransfer.files);
        }}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center rounded-[var(--radius-lg)] border-2 border-dashed px-6 py-10 text-center',
          'transition-[background-color,border-color] duration-[var(--duration-fast)]',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-focus-ring)]',
          error
            ? 'border-[var(--color-danger)] bg-[var(--color-danger-soft)]/50'
            : dragging
              ? 'border-[var(--color-primary)] bg-[var(--color-sage-soft)]/60'
              : 'border-[var(--color-border-strong)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-2)]',
          disabled ? 'cursor-not-allowed opacity-55' : '',
          className,
        )}
      >
        <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-sage-soft)] text-[var(--color-primary)]">
          {loading ? (
            <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
          ) : error ? (
            <AlertCircle className="h-6 w-6 text-[var(--color-danger)]" aria-hidden="true" />
          ) : fileName ? (
            <FileText className="h-6 w-6" aria-hidden="true" />
          ) : (
            <UploadCloud className="h-6 w-6" aria-hidden="true" />
          )}
        </div>
        <p className="max-w-full text-sm font-medium break-words text-[var(--color-text)]">
          {loading ? labels.uploading : fileName ? fileName : labels.dropFile}
        </p>
        <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
          {fileName && !loading ? `${labels.clickToReplace} ` : ''}
          {labels.fileLimit(maxMb)}
        </p>
      </div>
      {error ? (
        <p
          id={errorId}
          role="alert"
          className="mt-2 text-xs font-medium text-[var(--color-danger)]"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
