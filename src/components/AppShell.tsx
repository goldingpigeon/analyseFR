import type { ReactNode } from 'react';
import { AccountMenu, type AccountActions } from './AccountMenu';
import { Logo } from './Logo';
import { usePlan } from '../lib/plan';

export type Page = 'home' | 'chat' | 'workspace';
const TABS: { id: Page; label: string; short?: string }[] = [
  { id: 'home', label: 'Accueil' },
  { id: 'chat', label: 'Assistant' },
  { id: 'workspace', label: 'Espace de travail', short: 'Espace' },
];

/** Cadre de l'application connectée : navigation en haut, page en dessous. */
export function AppShell({ account, page, busy, onNavigate, children }: { account: AccountActions; page: Page; busy: boolean; onNavigate: (p: Page) => void; children: ReactNode }) {
  const { plan } = usePlan();
  return (
    <div className="flex min-h-dvh flex-col text-fg">
      <header className="sticky top-0 z-30 border-b border-line bg-ink">
        <div className="mx-auto flex h-16 max-w-[90rem] items-center gap-3 px-4 sm:px-6 md:gap-8">
          <Logo compact />
          <nav aria-label="Pages" className="flex h-full gap-0.5 md:gap-2">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onNavigate(t.id)}
                aria-label={t.label}
                aria-current={page === t.id ? 'page' : undefined}
                className={`relative flex h-full cursor-pointer items-center gap-2 px-2 text-sm whitespace-nowrap transition-colors md:px-3 ${page === t.id ? 'text-white' : 'text-muted hover:text-white'}`}
              >
                <span className={t.short ? 'max-md:hidden' : ''}>{t.label}</span>
                {t.short && <span className="md:hidden">{t.short}</span>}
                {t.id === 'chat' && busy && page !== 'chat' && <span className="size-1.5 animate-pulse rounded-full bg-accent" title="Réponse en cours" />}
                {page === t.id && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-action md:inset-x-3" />}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            {plan === 'free' && (
              <button type="button" onClick={account.onOpenPricing} className="btn btn-ghost btn-sm max-md:!hidden">
                Passer à Pro
              </button>
            )}
            <AccountMenu {...account} />
          </div>
        </div>
      </header>
      {children}
    </div>
  );
}
