'use client';

import * as React from 'react';
import { useTranslations } from 'next-intl';
import LinkExtension from '@tiptap/extension-link';
import StarterKit from '@tiptap/starter-kit';
import { EditorContent, useEditor } from '@tiptap/react';
import { Bold, Italic, Link2, Unlink } from 'lucide-react';

import { Button, Input } from '@resumeai/ui';

import { fromEditorHtml, toEditorHtml } from '@/lib/inline-html';

interface RichTextInlineProps {
  value: string;
  onChange: (next: string) => void;
  ariaLabel: string;
  placeholder?: string;
  className?: string;
  /** Allows more than one paragraph. Without it, Enter does nothing. */
  multiline?: boolean;
  /** Shown at the end of the toolbar. */
  toolbarEnd?: React.ReactNode;
}

/**
 * Inline rich-text editor restricted to bold, italic, and links (Tiptap).
 */
export function RichTextInline({
  value,
  onChange,
  ariaLabel,
  placeholder,
  className = '',
  multiline = false,
  toolbarEnd,
}: RichTextInlineProps): React.ReactElement {
  const t = useTranslations('RichTextInline');
  const [linkOpen, setLinkOpen] = React.useState(false);
  const [linkUrl, setLinkUrl] = React.useState('');
  const latestOnChange = React.useRef(onChange);
  latestOnChange.current = onChange;
  const separator = multiline ? '\n' : ' ';

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false,
        blockquote: false,
        codeBlock: false,
        code: false,
        bulletList: false,
        orderedList: false,
        horizontalRule: false,
        hardBreak: false,
        strike: false,
        underline: false,
        listItem: false,
        listKeymap: false,
        // Configured separately below.
        link: false,
      }),
      LinkExtension.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          class: 'underline text-[var(--color-primary)]',
        },
      }),
    ],
    content: toEditorHtml(value),
    editorProps: {
      handleKeyDown: (view, event) => !multiline && !view.composing && event.key === 'Enter',
      attributes: {
        'aria-label': ariaLabel,
        'data-placeholder': placeholder ?? t('writeHere'),
        class:
          'min-h-[2.25rem] w-full rounded-[var(--radius-sm)] border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-sm text-[var(--color-text)] focus:outline-none focus:ring-2 focus:ring-[var(--color-focus-ring)]',
      },
    },
    onUpdate: ({ editor: instance }) => {
      latestOnChange.current(fromEditorHtml(instance.getHTML(), separator));
    },
  });

  React.useEffect(() => {
    if (!editor) return;
    const current = fromEditorHtml(editor.getHTML(), separator);
    if (current !== value) {
      editor.commands.setContent(toEditorHtml(value), { emitUpdate: false });
    }
  }, [editor, value, separator]);

  function openLinkEditor(): void {
    if (!editor) return;
    const existing = editor.getAttributes('link').href as string | undefined;
    setLinkUrl(existing ?? 'https://');
    setLinkOpen((prev) => !prev);
  }

  function applyLink(e: React.FormEvent): void {
    e.preventDefault();
    if (!editor) return;
    const trimmed = linkUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href: trimmed }).run();
    }
    setLinkOpen(false);
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          aria-label={t('boldArialabel', { ariaLabel })}
          aria-pressed={editor?.isActive('bold') ?? false}
          onClick={() => editor?.chain().focus().toggleBold().run()}
          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--color-border)] text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-muted)] aria-pressed:border-[var(--color-primary)] aria-pressed:bg-[var(--color-primary)]/10 aria-pressed:text-[var(--color-primary)]"
        >
          <Bold className="h-3 w-3" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t('italicArialabel', { ariaLabel })}
          aria-pressed={editor?.isActive('italic') ?? false}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--color-border)] text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-muted)] aria-pressed:border-[var(--color-primary)] aria-pressed:bg-[var(--color-primary)]/10 aria-pressed:text-[var(--color-primary)]"
        >
          <Italic className="h-3 w-3" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label={t('linkArialabel', { ariaLabel })}
          aria-pressed={editor?.isActive('link') ?? false}
          onClick={openLinkEditor}
          className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--color-border)] text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-muted)] aria-pressed:border-[var(--color-primary)] aria-pressed:bg-[var(--color-primary)]/10 aria-pressed:text-[var(--color-primary)]"
        >
          <Link2 className="h-3 w-3" aria-hidden="true" />
        </button>
        {editor?.isActive('link') ? (
          <button
            type="button"
            aria-label={t('removeLinkArialabel', { ariaLabel })}
            onClick={() => editor.chain().focus().unsetLink().run()}
            className="inline-flex h-6 w-6 items-center justify-center rounded border border-[var(--color-border)] text-xs text-[var(--color-text-secondary)] hover:bg-[var(--color-surface-muted)]"
          >
            <Unlink className="h-3 w-3" aria-hidden="true" />
          </button>
        ) : null}
        {toolbarEnd ? <div className="ml-auto">{toolbarEnd}</div> : null}
      </div>

      {linkOpen ? (
        <form onSubmit={applyLink} className="flex items-center gap-1.5">
          <Input
            aria-label={t('linkUrl')}
            placeholder={t('httpsExampleCom')}
            value={linkUrl}
            onChange={(e) => {
              setLinkUrl(e.target.value);
            }}
            className="h-7 text-xs"
          />
          <Button type="submit" size="sm" variant="outline" className="h-7 px-2 text-xs">
            {t('apply')}
          </Button>
        </form>
      ) : null}

      <EditorContent editor={editor} />
    </div>
  );
}
