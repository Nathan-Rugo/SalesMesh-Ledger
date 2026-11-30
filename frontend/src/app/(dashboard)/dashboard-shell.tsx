'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { adminNav } from '@/features/admin-oversight/presentation/admin-nav';
import { agentNav } from '@/features/agent-ledger/presentation/agent-nav';
import type { Role } from '@/features/auth/domain/entities/session';
import { RoleGuard } from '@/features/auth/presentation/components/role-guard';
import { SignOutButton } from '@/features/auth/presentation/components/sign-out-button';
import { EnvironmentBanner } from '@/features/system-info/presentation/components/environment-banner';
import type { NavItem } from '@/shared/presentation/nav';
import { cn } from '@/shared/presentation/ui/cn';
import { Icon } from '@/shared/presentation/ui/icon';
import { Logo } from '@/shared/presentation/ui/logo';

/** The merchant this deployment serves: shown under the logo so every screen reads as the company's own system. */
const ORG_NAME = 'SalesMesh Distribution Ltd';

const SHELLS: Record<'agent' | 'admin', { role: Role; nav: readonly NavItem[]; label: string }> = {
  agent: { role: 'SALES_AGENT', nav: agentNav, label: 'Agent' },
  admin: { role: 'MERCHANT_ADMIN', nav: adminNav, label: 'Merchant admin' },
};

/** Neutral placeholder while the session resolves: same frame, no protected content. */
function ShellSkeleton() {
  return (
    // Same offsets as the resolved shell (mobile header ≈ 4.5rem; rail md:pl-60; main md:px-10 md:pt-10).
    <div className="min-h-dvh bg-canvas md:pl-60" role="status" aria-label="Loading your workspace">
      <div className="mx-auto flex max-w-4xl flex-col gap-4 px-4 pt-18 md:px-10 md:pt-10">
        <div className="h-8 w-48 animate-pulse rounded-lg bg-inset" />
        <div className="h-40 animate-pulse rounded-2xl bg-inset" />
        <div className="h-24 animate-pulse rounded-2xl bg-inset" />
      </div>
    </div>
  );
}

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const area = pathname.startsWith('/admin') ? 'admin' : 'agent';
  const shell = SHELLS[area];
  // The role home (first item) is active only on itself, or every sub-page would light it up too.
  const home = shell.nav[0]?.href;
  const isActive = (href: string) => pathname === href || (href !== home && pathname.startsWith(`${href}/`));

  return (
    <div data-shell={area} className="sm-backdrop min-h-dvh bg-canvas text-ink">
      <RoleGuard role={shell.role} fallback={<ShellSkeleton />}>
        <a
          href="#main"
          className="sr-only rounded-xl border border-line bg-surface px-4 py-3 font-semibold text-ink focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50"
        >
          Skip to content
        </a>
        {/* Desktop rail */}
        <nav aria-label="Main" className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-surface/60 px-3 py-5 backdrop-blur-md md:flex">
          <div className="px-3 pb-6">
            <Logo />
            <p className="mt-4 text-[15px] leading-tight font-semibold text-ink">{ORG_NAME}</p>
            <p className="mt-1 text-[13px] font-medium text-ink-muted">{shell.label}</p>
            <hr aria-hidden className="rule-dashed mt-5 mb-0" />
          </div>
          <ul className="flex flex-1 flex-col gap-1">
            {shell.nav.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  className={cn(
                    'press flex min-h-11 items-center gap-3 rounded-xl border px-3 text-[15px] font-semibold',
                    // Active = a printed slip: paper, accent edge, accent icon (never colour alone).
                    isActive(item.href)
                      ? 'sm-surface border-line bg-surface text-ink shadow-[inset_3px_0_0_var(--sm-accent),var(--sm-shadow-1)] [&_svg]:text-accent'
                      : 'border-transparent text-ink-muted hover:border-line hover:bg-surface/70 hover:text-ink'
                  )}
                >
                  <Icon name={item.icon} />
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <SignOutButton className="px-3" />
        </nav>

        {/* Mobile header */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-line bg-canvas/85 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2 backdrop-blur-md md:hidden">
          <Logo />
          <span className="rounded-full border border-line bg-surface/70 px-2.5 py-0.5 text-[13px] font-medium text-ink-muted">{shell.label}</span>
        </header>

        <div className="md:pl-60">
          <EnvironmentBanner />
          <main
            id="main"
            tabIndex={-1}
            className={cn('mx-auto px-4 pt-5 pb-[calc(env(safe-area-inset-bottom)+6rem)] md:px-10 md:pt-12 md:pb-16', area === 'admin' ? 'max-w-6xl' : 'max-w-4xl')}
          >
            {children}
          </main>
        </div>

        {/* Mobile bottom tab bar */}
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
          <ul className="mx-auto flex max-w-md items-stretch justify-around px-2">
            {shell.nav.map((item) => (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  className={cn(
                    'press relative flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl text-center text-xs leading-tight font-semibold',
                    // Active = colour plus a printed tab on top (never colour alone).
                    isActive(item.href)
                      ? 'text-link before:absolute before:top-0 before:h-[3px] before:w-8 before:rounded-b-full before:bg-accent'
                      : 'text-ink-muted hover:text-ink'
                  )}
                >
                  <Icon name={item.icon} />
                  {item.label}
                </Link>
              </li>
            ))}
            <li className="flex-1">
              <SignOutButton compact className="w-full min-h-14 flex-col justify-center gap-0.5" />
            </li>
          </ul>
        </nav>
      </RoleGuard>
    </div>
  );
}
