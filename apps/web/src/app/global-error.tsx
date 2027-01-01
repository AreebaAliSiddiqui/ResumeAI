'use client';

import * as React from 'react';
import { RefreshCw } from 'lucide-react';
import { BrandLogo, Button } from '@resumeai/ui';
import { RobotIllustration } from '@/components/illustrations';
import messages from '@/messages/en.json';

// This page replaces the root layout, so there is no message provider. Only this part is bundled.
const text = messages.GlobalError;

export default function GlobalError({ reset }: { reset: () => void }): React.ReactElement {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F5F3EB] text-[#202820] antialiased">
        <div className="flex min-h-screen flex-col">
          <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-4 sm:px-6">
            <BrandLogo tone="dark" />
          </header>
          <main
            id="main-content"
            className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center gap-10 px-4 py-12 md:flex-row md:justify-between"
          >
            <div className="max-w-md text-center md:text-left">
              <p className="text-7xl font-extrabold tracking-tight text-[#164534] sm:text-8xl">
                500
              </p>
              <h1 className="mt-2 text-3xl font-bold">{text.title}</h1>
              <p className="mt-2 text-sm text-[#5F685F] sm:text-base">{text.text}</p>
              <div className="mt-8 flex flex-wrap items-center justify-center gap-3 md:justify-start">
                <Button type="button" onClick={reset}>
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {text.tryAgain}
                </Button>
                <Button asChild variant="outline">
                  <a href="/">{text.goHome}</a>
                </Button>
              </div>
            </div>
            <div className="w-60 sm:w-72">
              <RobotIllustration mood="sad" className="h-auto w-full" />
            </div>
          </main>
        </div>
      </body>
    </html>
  );
}
