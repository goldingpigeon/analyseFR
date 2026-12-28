import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChatPanel, type AnalyzeTabular, type ChatState } from './Chat';
import { Sidebar } from './Sidebar';
import { Icon } from './Icon';
import { Quark } from './Quark';
import { AccountMenu } from './AccountMenu';
import { pickGreeting } from '../lib/greetings';
import type { OfficialQuery } from '../lib/officiel';

/** Accueil après connexion : historique à gauche, message d'accueil varié et chat. */
export function HomeGreeting({
  prenom,
  email,
  onOpenWorkspace,
  chat,
  analyzeTabular,
  workspaceContext,
  onOpenFiles,
  onSample,
  onPreset,
  onSignOut,
  onOpenPricing,
  onOpenAdmin,
  onOpenSettings,
}: {
  prenom: string;
  email: string;
  onOpenWorkspace: () => void;
  chat: ChatState;
  analyzeTabular: AnalyzeTabular;
  workspaceContext: string | null;
  onOpenFiles: (files: File[], query?: OfficialQuery) => void;
  onSample: () => void;
  onPreset: (id: string) => void;
  onSignOut: () => void;
  onOpenPricing: () => void;
  onOpenAdmin: () => void;
  onOpenSettings: () => void;
}) {
  const account = { prenom, email, onOpenSettings, onOpenPricing, onOpenAdmin, onSignOut };
  const [sideOpen, setSideOpen] = useState(true); // ordinateur : panneau visible
  const [drawer, setDrawer] = useState(false); // téléphone : panneau en tiroir
  // nouvelle phrase d'accueil à chaque nouvelle conversation
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const greeting = useMemo(() => pickGreeting(prenom), [chat.epoch, prenom]);
  const greetKey = chat.epoch;
  const chatting = chat.messages.length > 0;

  /** Exemples : remplissent le champ, l'utilisateur relit puis envoie. */
  const ideas = [
    'Les permis de Millau (12145) depuis janvier, en Excel',
    'Quelles communes de l’Aveyron créent le plus de logements ?',
    'Rédige un courrier pour proposer mes services à un promoteur',
  ];
  const shortcuts: { label: string; action: () => void }[] = [
    { label: '30 derniers jours', action: () => onPreset('30j') },
    { label: 'Depuis le 1er janvier', action: () => onPreset('ytd') },
    { label: '12 derniers mois', action: () => onPreset('12m') },
    { label: 'Fichier d’exemple', action: onSample },
  ];

  return (
    <div className="flex min-h-dvh text-fg">
      {/* Historique — ordinateur */}
      <AnimatePresence initial={false}>
        {sideOpen && (
          <motion.aside
            key="side"
            initial={{ width: 0, opacity: 0 }}
            animate={{ width: 288, opacity: 1 }}
            exit={{ width: 0, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            className="sticky top-0 hidden h-dvh shrink-0 overflow-hidden border-r border-white/10 bg-panel lg:block"
          >
            <div className="h-full w-72">
              <Sidebar chat={chat} account={account} />
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Historique — téléphone */}
      <AnimatePresence>
        {drawer && (
          <motion.div className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 380, damping: 38 }}
              className="absolute inset-y-0 left-0 w-[86%] max-w-80 border-r border-white/10 bg-panel"
            >
              <Sidebar chat={chat} account={account} onClose={() => setDrawer(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1 flex-col px-4 sm:px-8">
        <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col">
          <header className="flex items-center justify-between gap-3 py-3.5">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setDrawer(true)}
                aria-label="Ouvrir l'historique"
                className="btn-icon lg:!hidden"
              >
                <Icon name="menu" className="size-5" />
              </button>
              <button
                type="button"
                onClick={() => setSideOpen((o) => !o)}
                aria-label={sideOpen ? "Masquer l'historique" : "Afficher l'historique"}
                title={sideOpen ? "Masquer l'historique" : "Afficher l'historique"}
                className="btn-icon !hidden lg:!grid"
              >
                <Icon name="menu" className="size-5" />
              </button>
              <Quark active={false} size={26} />
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onOpenWorkspace} className="btn btn-ghost btn-sm">
                <Icon name="table" /> Espace de travail
              </button>
              <div className={sideOpen ? 'lg:hidden' : ''}>
                <AccountMenu variant="header" {...account} />
              </div>
            </div>
          </header>

          <main className={`flex flex-1 flex-col items-center ${chatting ? 'pt-6' : 'justify-center pt-6 pb-20'}`}>
            <div className={`flex w-full max-w-3xl flex-col ${chatting ? 'flex-1' : ''}`}>
              <AnimatePresence mode="wait" initial={true}>
                {!chatting && (
                  <motion.div key={greetKey} exit={{ opacity: 0, y: -12, transition: { duration: 0.15 } }}>
                    <motion.h1
                      className="text-center font-display text-3xl leading-tight font-medium tracking-[-0.025em] text-balance text-white sm:text-[2.75rem]"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                    >
                      {greeting.pieces.map((p, i) =>
                        p.name ? (
                          <span key={i} className="text-accent">
                            {p.text}
                          </span>
                        ) : (
                          <span key={i}>{p.text}</span>
                        ),
                      )}
                    </motion.h1>
                  </motion.div>
                )}
              </AnimatePresence>

              <ChatPanel chat={chat} analyzeTabular={analyzeTabular} workspaceContext={workspaceContext} onOpenFiles={onOpenFiles} />

              {!chatting && (
                <div className="mt-8 grid gap-6 sm:grid-cols-2">
                  <section aria-labelledby="t-idees">
                    <h2 id="t-idees" className="px-3 text-sm font-medium text-muted">Demander à l’assistant</h2>
                    <ul className="mt-1">
                      {ideas.map((q) => (
                        <li key={q}>
                          <button
                            type="button"
                            onClick={() => {
                              chat.setDraft(q);
                              document.getElementById('message')?.focus();
                            }}
                            className="w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm leading-5 text-fg transition-colors hover:bg-white/[0.06]"
                          >
                            {q}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </section>
                  <section aria-labelledby="t-fichiers">
                    <h2 id="t-fichiers" className="px-3 text-sm font-medium text-muted">Filtrer mes propres fichiers</h2>
                    <div className="mt-3 flex flex-wrap gap-2 px-3">
                      {shortcuts.map((c) => (
                        <button key={c.label} type="button" onClick={c.action} className="chip">
                          {c.label}
                        </button>
                      ))}
                    </div>
                  </section>
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
