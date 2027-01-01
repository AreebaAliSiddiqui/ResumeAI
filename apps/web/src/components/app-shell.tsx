'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  BarChart3,
  BookOpenCheck,
  Briefcase,
  CircleHelp,
  ClipboardList,
  FileText,
  Home,
  LayoutTemplate,
  Menu,
  MessageSquare,
  Moon,
  Plug,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
} from 'lucide-react';
import {
  BrandLogo,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
  TooltipProvider,
  cn,
} from '@resumeai/ui';
import { NotificationCentre } from './notification-centre';
import { AnnouncementBanner } from './onboarding/announcement-banner';
import { FeedbackDialog } from './onboarding/feedback-dialog';
import { GuidedTour } from './onboarding/guided-tour';
import { OnboardingProvider } from './onboarding/provider';
import { useTheme } from './providers';
import { ThemeToggle } from './theme-toggle';
import { getInitial, UserMenu } from './user-menu';
import { authClient, isAdmin } from '@/lib/auth-client';

const sidebarItems = [
  { href: '/app', label: 'Dashboard', icon: Home },
  { href: '/app/resumes', label: 'Resumes', icon: FileText },
  { href: '/app/jobs', label: 'Jobs', icon: Briefcase },
  { href: '/app/applications', label: 'Applications', icon: ClipboardList },
  { href: '/app/facts', label: 'Fact Bank', icon: BookOpenCheck },
  { href: '/app/tailor', label: 'Quick Tailor', icon: Sparkles },
  { href: '/app#recent', label: 'Documents', icon: FileText },
  { href: '/app#activity', label: 'Templates', icon: LayoutTemplate },
  { href: '/app#stats', label: 'Analytics', icon: BarChart3 },
  { href: '/app/settings?tab=linked', label: 'Integrations', icon: Plug },
  { href: '/app/settings', label: 'Settings', icon: Settings },
  { href: '/app/help', label: 'Help', icon: CircleHelp },
];
const adminItem = { href: '/app/admin', label: 'Admin console', icon: ShieldCheck };

/** Tracks which dashboard section is open, and points it out when it is chosen. */
function useDashboardSection(pathname: string) {
  const [hash, setHash] = React.useState('');

  React.useEffect(() => {
    const sync = (): void => {
      setHash(window.location.hash.slice(1));
    };
    sync();
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('popstate', sync);
    };
  }, [pathname]);

  React.useEffect(() => {
    const section = hash ? document.getElementById(hash) : null;
    if (!section || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const ring = '0 0 0 3px var(--color-gold)';
    section.animate([{ boxShadow: ring }, { boxShadow: ring, offset: 0.6 }, {}], 1200);
  }, [hash]);

  return { hash, visitSection: setHash };
}

function SidebarContent({
  onNavigate,
  onFeedback,
}: {
  onNavigate?: () => void;
  onFeedback: () => void;
}): React.ReactElement {
  const { theme, setTheme } = useTheme();
  const pathname = usePathname();
  const { data, isPending } = authClient.useSession();
  const user = data?.user;
  const { hash, visitSection } = useDashboardSection(pathname);
  const handleNavigate = (): void => {
    onNavigate?.();
  };

  return (
    <div className="flex h-full flex-col bg-[var(--color-sidebar-bg)] text-[var(--color-sidebar-text)]">
      <div className="flex h-16 items-center px-5">
        <Link
          href="/app"
          onClick={handleNavigate}
          className="rounded-[var(--radius-sm)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-gold)]"
        >
          <BrandLogo tone="light" />
        </Link>
      </div>

      <nav
        aria-label="Workspace navigation"
        className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-1"
      >
        {[...sidebarItems, ...(isAdmin(user) ? [adminItem] : [])].map((item) => {
          const Icon = item.icon;
          const [path, section = ''] = item.href.split('#');
          // Only the dashboard has sections. Elsewhere the hash points to something on the page.
          const isPage =
            path === '/app' ? pathname === path && hash === section : pathname === path;
          const isActive = isPage || (path !== '/app' && pathname.startsWith(`${path ?? ''}/`));
          return (
            <Link
              key={item.label}
              href={item.href}
              data-tour={item.href}
              onClick={() => {
                handleNavigate();
                visitSection(section);
              }}
              aria-current={isPage ? 'page' : isActive ? 'true' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-[var(--radius-md)] px-3.5 py-2.5 text-sm font-medium transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-gold)]',
                isActive
                  ? 'bg-[var(--color-sidebar-active)] text-[var(--color-sidebar-active-text)]'
                  : 'text-[var(--color-sidebar-text-muted)] hover:bg-[var(--color-sidebar-surface)] hover:text-[var(--color-sidebar-text)]',
              )}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        {user ? (
          <button
            type="button"
            onClick={onFeedback}
            className="flex w-full cursor-pointer items-center gap-3 rounded-[var(--radius-md)] px-3.5 py-2.5 text-sm font-medium text-[var(--color-sidebar-text-muted)] transition-colors hover:bg-[var(--color-sidebar-surface)] hover:text-[var(--color-sidebar-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-gold)]"
          >
            <MessageSquare className="h-4 w-4 shrink-0" aria-hidden="true" />
            Send feedback
          </button>
        ) : null}
      </nav>

      {/* Theme toggle inside sidebar */}
      <div className="border-t border-[var(--color-sidebar-border)] p-4">
        <div
          role="group"
          aria-label="Theme switcher"
          className="grid grid-cols-2 gap-1 rounded-[var(--radius-full)] bg-[var(--color-sidebar-surface)] p-1"
        >
          <button
            type="button"
            onClick={() => {
              setTheme('light');
            }}
            aria-pressed={theme === 'light'}
            className={cn(
              'flex cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-full)] py-1.5 text-xs font-medium transition-colors',
              theme === 'light'
                ? 'bg-[#D8B979] text-[#101A16]'
                : 'text-[var(--color-sidebar-text-muted)] hover:text-white',
            )}
          >
            <Sun className="h-3.5 w-3.5" aria-hidden="true" />
            Light
          </button>
          <button
            type="button"
            onClick={() => {
              setTheme('dark');
            }}
            aria-pressed={theme === 'dark'}
            className={cn(
              'flex cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-full)] py-1.5 text-xs font-medium transition-colors',
              theme === 'dark'
                ? 'bg-[#D8B979] text-[#101A16]'
                : 'text-[var(--color-sidebar-text-muted)] hover:text-white',
            )}
          >
            <Moon className="h-3.5 w-3.5" aria-hidden="true" />
            Dark
          </button>
        </div>

        <div className="mt-4 flex items-center gap-3 rounded-[var(--radius-md)] bg-[var(--color-sidebar-surface)] px-3 py-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--color-sidebar-active)] text-xs font-semibold text-[var(--color-gold)]">
            {user ? getInitial(user.name) : isPending ? '' : 'G'}
          </div>
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[var(--color-sidebar-text)]">
              {user?.name ?? (isPending ? 'Loading...' : 'Guest')}
            </p>
            <p className="truncate text-[11px] text-[var(--color-sidebar-text-muted)]">
              {user?.email ?? (isPending ? '' : 'Workspace preview')}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }): React.ReactElement {
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  const [feedbackOpen, setFeedbackOpen] = React.useState(false);
  const openFeedback = (): void => {
    setDrawerOpen(false);
    setFeedbackOpen(true);
  };
  const searchInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  return (
    <TooltipProvider>
      <OnboardingProvider>
        <div className="flex min-h-screen bg-[var(--color-bg)]">
          {/* Persistent dark green sidebar on desktop */}
          <aside className="hidden w-64 shrink-0 border-r border-[var(--color-sidebar-border)] lg:block">
            <div className="sticky top-0 h-screen">
              <SidebarContent onFeedback={openFeedback} />
            </div>
          </aside>

          <div className="flex min-w-0 flex-1 flex-col">
            <AnnouncementBanner />

            {/* Top Bar */}
            <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[var(--color-border)] bg-[var(--color-bg)]/90 px-4 backdrop-blur-md sm:px-6">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                {/* Mobile drawer trigger */}
                <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
                  <SheetTrigger asChild>
                    <button
                      type="button"
                      aria-label="Open sidebar navigation"
                      className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-surface)] text-[var(--color-text)] lg:hidden"
                    >
                      <Menu className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </SheetTrigger>
                  <SheetContent
                    side="left"
                    className="border-r-0 p-0 text-[var(--color-sidebar-text)]"
                  >
                    <SheetTitle className="sr-only">Workspace navigation</SheetTitle>
                    <SheetDescription className="sr-only">
                      Navigate between dashboard sections
                    </SheetDescription>
                    <SidebarContent
                      onFeedback={openFeedback}
                      onNavigate={() => {
                        setDrawerOpen(false);
                      }}
                    />
                  </SheetContent>
                </Sheet>

                {/* Search bar */}
                <div className="relative flex w-full max-w-md items-center">
                  <Search
                    className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--color-text-secondary)]"
                    aria-hidden="true"
                  />
                  <input
                    ref={searchInputRef}
                    type="search"
                    aria-label="Search documents"
                    placeholder="Search documents..."
                    className="h-10 w-full rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-surface)] pl-9 pr-14 text-sm text-[var(--color-text)] placeholder:text-[var(--color-text-secondary)] focus:border-[var(--color-focus-ring)] focus:outline-none focus:ring-2 focus:ring-[var(--color-focus-ring)]/20"
                  />
                  <kbd className="pointer-events-none absolute right-3 hidden rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--color-text-secondary)] sm:inline-block">
                    ⌘K
                  </kbd>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <ThemeToggle />
                <NotificationCentre />

                <UserMenu />
              </div>
            </header>

            <main id="main-content" className="flex-1 p-4 sm:p-6 lg:p-8">
              {children}
            </main>
          </div>
        </div>
        <GuidedTour />
        <FeedbackDialog open={feedbackOpen} onOpenChange={setFeedbackOpen} />
      </OnboardingProvider>
    </TooltipProvider>
  );
}
