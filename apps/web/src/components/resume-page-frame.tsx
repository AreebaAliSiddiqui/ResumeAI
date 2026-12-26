'use client';

import * as React from 'react';

import { estimatePageCount, type ResumePreview } from '@/lib/resumes-api';

const PX_PER_MM = 96 / 25.4;

interface ResumePageFrameProps {
  html: string;
  title: string;
  geometry: Pick<ResumePreview, 'page_width_mm' | 'page_height_mm' | 'margin_mm'>;
  /** Shows only the first page, as a picture that cannot be focused. */
  thumbnail?: boolean;
  onPageCount?: (pages: number) => void;
}

/**
 * Shows a rendered resume page scaled to the available width.
 *
 * The page is the same HTML the PDF is printed from. Its sandbox blocks scripts, and
 * "allow-same-origin" only lets us measure its height and load its fonts.
 */
export function ResumePageFrame({
  html,
  title,
  geometry,
  thumbnail = false,
  onPageCount,
}: ResumePageFrameProps): React.ReactElement {
  const container = React.useRef<HTMLDivElement>(null);
  const frame = React.useRef<HTMLIFrameElement>(null);
  const pageWidth = geometry.page_width_mm * PX_PER_MM;
  const pageHeight = geometry.page_height_mm * PX_PER_MM;
  const [scale, setScale] = React.useState(0);
  const [contentHeight, setContentHeight] = React.useState(pageHeight);

  React.useEffect(() => {
    const element = container.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setScale(Math.min(1, entry.contentRect.width / pageWidth));
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [pageWidth]);

  async function measure(): Promise<void> {
    const page = frame.current?.contentDocument;
    const main = page?.querySelector('main');
    if (!page || !main || thumbnail) return;
    await page.fonts.ready;
    // A newer preview may have replaced this page while its fonts were loading.
    if (frame.current?.contentDocument !== page) return;
    const top = main.getBoundingClientRect().top;
    const bottom = main.lastElementChild?.getBoundingClientRect().bottom ?? top;
    const margin = geometry.margin_mm * PX_PER_MM;
    setContentHeight(Math.max(pageHeight, main.getBoundingClientRect().height));
    onPageCount?.(estimatePageCount(bottom - top - margin, geometry));
  }

  const height = thumbnail ? pageHeight : contentHeight;
  return (
    <div
      ref={container}
      className="w-full overflow-hidden bg-white"
      style={{ height: height * scale }}
    >
      <iframe
        ref={frame}
        title={title}
        srcDoc={html}
        sandbox="allow-same-origin"
        tabIndex={thumbnail ? -1 : undefined}
        aria-hidden={thumbnail || undefined}
        className="block origin-top-left border-0"
        style={{
          width: pageWidth,
          height,
          transform: `scale(${String(scale)})`,
          pointerEvents: thumbnail ? 'none' : undefined,
        }}
        onLoad={() => {
          void measure();
        }}
      />
    </div>
  );
}
