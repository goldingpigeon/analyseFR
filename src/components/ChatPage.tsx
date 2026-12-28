import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChatPanel, type AnalyzeTabular, type ChatState } from './Chat';
import { HistoryPanel } from './History';
import { Icon } from './Icon';
import type { OfficialQuery } from '../lib/officiel';

const EXEMPLES = [
  'Les permis de Millau (12145) depuis janvier, en Excel',
  'Comment lire un numéro de permis de construire ?',
  'Rédige un courrier pour proposer mes services à un promoteur',
];

/** Page de l'assistant : conversations enregistrées à gauche, conversation en cours à droite. */
export function ChatPage(props: { chat: ChatState; analyzeTabular: AnalyzeTabular; workspaceContext: string | null; onOpenFiles: (files: File[], query?: OfficialQuery) => void }) {
  const { chat } = props;
  const [drawer, setDrawer] = useState(false); // téléphone : historique en tiroir
  const chatting = chat.messages.length > 0;
  return (
    <div className="mx-auto flex w-full max-w-[90rem] flex-1">
      <aside className="sticky top-[65px] hidden h-[calc(100dvh-65px)] w-72 shrink-0 border-r border-line lg:block">
        <HistoryPanel chat={chat} />
      </aside>
      <AnimatePresence>
        {drawer && (
          <motion.div className="fixed inset-0 z-40 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="absolute inset-0 bg-black/60" onClick={() => setDrawer(false)} />
            <motion.aside
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="absolute inset-y-0 left-0 w-[86%] max-w-80 border-r border-line bg-panel"
            >
              <HistoryPanel chat={chat} onChoose={() => setDrawer(false)} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="flex min-w-0 flex-1 flex-col px-4 sm:px-8">
        <div className="pt-3 lg:hidden">
          <button type="button" onClick={() => setDrawer(true)} className="btn btn-quiet btn-sm -ml-2">
            <Icon name="menu" /> Conversations
          </button>
        </div>
        <div className={`mx-auto flex w-full max-w-3xl flex-1 flex-col ${chatting ? 'pt-6' : 'justify-center pb-16'}`}>
          {!chatting && <h1 className="title text-3xl sm:text-4xl">Que voulez-vous savoir ?</h1>}
          <ChatPanel {...props} />
          {!chatting && (
            <>
              <ul className="mt-5">
                {EXEMPLES.map((q) => (
                  <li key={q}>
                    <button
                      type="button"
                      onClick={() => {
                        chat.setDraft(q);
                        document.getElementById('message')?.focus();
                      }}
                      className="group flex w-full cursor-pointer items-center gap-3 border-b border-line py-3 text-left text-sm text-fg hover:text-white"
                    >
                      <span className="flex-1">{q}</span>
                      <Icon name="arrowRight" className="size-4 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" />
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-5 text-xs leading-5 text-pretty text-muted">
                L’assistant peut se tromper. Les fichiers de permis (CSV, Excel) sont analysés sur votre appareil : seuls des totaux sont envoyés. Les autres fichiers joints sont transmis au
                service d’IA.
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
