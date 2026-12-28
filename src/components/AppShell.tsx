import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ChatState } from './Chat';
import type { AccountActions } from './AccountMenu';
import { Sidebar, type Page } from './Sidebar';
import { Icon } from './Icon';
import { usePlan } from '../lib/plan';

/** Cadre de l'application connectée : panneau latéral, barre du haut, page (chat ou espace de travail). */
export function AppShell({
  chat,
  account,
  page,
  onNavigate,
  children,
}: {
  chat: ChatState;
  account: AccountActions;
  page: Page;
  onNavigate: (p: Page) => void;
  children: ReactNode;
}) {
  const { plan } = usePlan();
  const [sideOpen, setSideOpen] = useState(true); // ordinateur : panneau visible
  const [drawer, setDrawer] = useState(false); // téléphone : panneau en tiroir
  const nav = { chat, account, page, onNavigate };

  return (
    <div className="flex min-h-dvh text-fg">
      <AnimatePresence initial={false}>
        {sideOpen && (
          <motion.aside
            key="side"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 272, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="sticky top-0 hidden h-dvh shrink-0 overflow-hidden border-r border-white/10 lg:block"
          >
            <div className="h-full w-[271px]">
              <Sidebar {...nav} onClose={(why) => why === 'button' && setSideOpen(false)} />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {drawer && (
          <motion.div className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-y-0 left-0 w-[86%] max-w-80 border-r border-white/10 bg-panel"
            >
              <Sidebar {...nav} onClose={() => setDrawer(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-1 bg-ink px-3 sm:px-4">
          <button type="button" onClick={() => setDrawer(true)} aria-label="Ouvrir le panneau" className="btn-icon lg:!hidden">
            <Icon name="menu" className="size-5" />
          </button>
          {!sideOpen && (
            <button type="button" onClick={() => setSideOpen(true)} aria-label="Afficher le panneau" title="Afficher le panneau" className="btn-icon !hidden lg:!grid">
              <Icon name="panel" className="size-[1.15rem]" />
            </button>
          )}
          {page === 'workspace' ? (
            <h1 className="px-2 font-display text-lg font-medium whitespace-nowrap text-white">Espace de travail</h1>
          ) : (
            <span className={`px-2 font-display text-lg font-semibold tracking-tight text-white ${sideOpen ? 'lg:hidden' : ''}`}>analyseFR</span>
          )}
          <div className="ml-auto flex items-center gap-1">
            {plan === 'free' && (
              <button type="button" onClick={account.onOpenPricing} className="btn btn-sm text-accent hover:bg-accent/10">
                <Icon name="sparkle" className="size-4 fill-current" /> <span className="max-sm:sr-only">Passer à l’offre supérieure</span>
              </button>
            )}
            {(chat.messages.length > 0 || page === 'workspace') && (
              <button
                type="button"
                disabled={chat.busy}
                onClick={() => {
                  chat.startNew();
                  onNavigate('chat');
                }}
                aria-label="Démarrer un nouveau chat"
                title="Nouveau chat"
                className="btn-icon disabled:opacity-40 lg:!hidden"
              >
                <Icon name="compose" className="size-5" />
              </button>
            )}
          </div>
        </header>
        {children}
      </div>
    </div>
  );
}
