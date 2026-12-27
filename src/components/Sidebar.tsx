import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { ChatState } from './Chat';
import { Icon } from './Icon';
import { AccountMenu, type AccountActions } from './AccountMenu';

/** Regroupe les conversations par ancienneté, comme dans les applications de chat. */
function groupOf(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.floor((today.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
  if (days <= 0) return "Aujourd'hui";
  if (days === 1) return 'Hier';
  if (days < 7) return '7 derniers jours';
  if (days < 30) return '30 derniers jours';
  return 'Plus ancien';
}

export function Sidebar({ chat, onClose, account }: { chat: ChatState; onClose?: () => void; account?: AccountActions }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  // Entrée, Échap et la perte du focus se suivent : une seule de ces actions doit compter.
  const renaming = useRef(false);
  const startRename = (id: string, title: string) => {
    renaming.current = true;
    setDraft(title);
    setEditing(id);
  };
  const endRename = (id: string, save: boolean) => {
    if (!renaming.current) return;
    renaming.current = false;
    if (save && draft.trim()) chat.rename(id, draft);
    setEditing(null);
  };
  const groups: [string, typeof chat.list][] = [];
  for (const c of chat.list) {
    const g = groupOf(c.updated_at);
    const last = groups[groups.length - 1];
    if (last && last[0] === g) last[1].push(c);
    else groups.push([g, [c]]);
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-2 p-3">
        <button
          type="button"
          disabled={chat.busy}
          onClick={() => {
            chat.startNew();
            onClose?.();
          }}
          className="btn btn-ghost flex-1 !justify-start"
        >
          <Icon name="plus" /> Nouvelle conversation
        </button>
        {onClose && (
          <button type="button" onClick={onClose} aria-label="Fermer l'historique" className="btn-icon">
            <Icon name="close" />
          </button>
        )}
      </div>

      <nav aria-label="Conversations enregistrées" className="scroll-thin min-h-0 flex-1 overflow-y-auto px-2 pb-4">
        {chat.historyError ? (
          <div className="m-2 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-xs leading-5 text-muted">
            {chat.historyError}
            {chat.historyMissing && <p className="mt-2 text-white/80">Exécutez le script SQL fourni dans Supabase pour activer l'historique.</p>}
            <button type="button" onClick={chat.refresh} className="mt-2 block text-white underline decoration-white/30 underline-offset-4">
              Réessayer
            </button>
          </div>
        ) : chat.listLoading && !chat.list.length ? (
          <p className="px-3 py-2 text-xs text-muted">Chargement…</p>
        ) : !chat.list.length ? (
          <p className="px-3 py-2 text-xs leading-5 text-muted">Vos conversations apparaîtront ici. Elles sont enregistrées sur votre compte.</p>
        ) : (
          groups.map(([label, items]) => (
            <div key={label} className="mb-3">
              <p className="px-3 pt-3 pb-1.5 text-xs font-medium text-muted">{label}</p>
              <ul>
                <AnimatePresence initial={false}>
                  {items.map((c) => {
                    const active = c.id === chat.convId;
                    return (
                      <motion.li
                        key={c.id}
                        layout
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, height: 0, transition: { duration: 0.18 } }}
                        className={`group relative rounded-lg ${active ? 'bg-white/[0.09]' : 'hover:bg-white/[0.05]'}`}
                      >
                        {editing === c.id ? (
                          <form
                            className="flex items-center gap-1 px-1.5 py-1"
                            onSubmit={(e) => {
                              e.preventDefault();
                              endRename(c.id, true);
                            }}
                          >
                            <input
                              autoFocus
                              value={draft}
                              maxLength={120}
                              onChange={(e) => setDraft(e.target.value)}
                              onBlur={() => endRename(c.id, true)}
                              onKeyDown={(e) => e.key === 'Escape' && endRename(c.id, false)}
                              aria-label="Nouveau nom de la conversation"
                              className="min-w-0 flex-1 rounded-lg border border-white/30 bg-black/60 px-2 py-1.5 text-sm text-white outline-none focus:border-white/70"
                            />
                          </form>
                        ) : confirm === c.id ? (
                          <div className="flex items-center gap-2 px-3 py-2 text-xs">
                            <span className="flex-1 text-white">Supprimer ?</span>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirm(null);
                                chat.remove(c.id);
                              }}
                              className="rounded-lg border border-danger/40 px-2 py-1 font-medium text-danger hover:bg-danger/10"
                            >
                              Supprimer
                            </button>
                            <button type="button" onClick={() => setConfirm(null)} className="rounded-lg px-2 py-1 text-muted hover:text-white">
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              disabled={chat.busy}
                              onClick={() => {
                                chat.open(c.id);
                                onClose?.();
                              }}
                              title={c.title}
                              aria-current={active ? 'true' : undefined}
                              onDoubleClick={() => startRename(c.id, c.title)}
                              className={`block w-full truncate rounded-lg py-2 pr-16 pl-3 text-left text-sm transition-colors disabled:opacity-50 ${active ? 'text-white' : 'text-muted group-hover:text-white'}`}
                            >
                              {c.title}
                            </button>
                            <button
                              type="button"
                              onClick={() => startRename(c.id, c.title)}
                              aria-label={`Renommer « ${c.title} »`}
                              title="Renommer"
                              className="absolute top-1/2 right-9 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted opacity-100 transition hover:bg-white/10 hover:text-white sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                            >
                              <Icon name="edit" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirm(c.id)}
                              disabled={chat.busy}
                              aria-label={`Supprimer « ${c.title} »`}
                              title="Supprimer"
                              className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted opacity-100 transition hover:bg-white/10 hover:text-red-300 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"
                            >
                              <Icon name="trash" />
                            </button>
                          </>
                        )}
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </div>
          ))
        )}
      </nav>
      {account && (
        <div className="border-t border-white/10 p-2">
          <AccountMenu
            variant="sidebar"
            {...account}
            onOpenSettings={() => {
              onClose?.();
              account.onOpenSettings();
            }}
          />
        </div>
      )}
    </div>
  );
}
