import { useRef, useState, type ReactNode } from 'react';
import type { ChatState } from './Chat';
import { Icon, type IconName } from './Icon';
import { AccountMenu, type AccountActions } from './AccountMenu';

export type Page = 'chat' | 'workspace';

/** Compare sans tenir compte des accents ni des majuscules. */
const fold = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const ROW = 'flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors disabled:cursor-default disabled:opacity-50';

function NavRow({ icon, active, disabled, onClick, children }: { icon: IconName; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" disabled={disabled} onClick={onClick} aria-current={active ? 'page' : undefined} className={`${ROW} ${active ? 'bg-raised text-white' : 'text-fg hover:bg-white/[0.08]'}`}>
      <Icon name={icon} className="size-[1.15rem]" /> <span className="truncate">{children}</span>
    </button>
  );
}

export function Sidebar({
  chat,
  account,
  page,
  onNavigate,
  onClose,
}: {
  chat: ChatState;
  account: AccountActions;
  page: Page;
  onNavigate: (p: Page) => void;
  /** Replie le panneau (ordinateur) ou ferme le tiroir (téléphone). */
  onClose: (reason: 'button' | 'choice') => void;
}) {
  const [search, setSearch] = useState<string | null>(null); // null = champ masqué
  const go = (p: Page) => {
    onNavigate(p);
    onClose('choice');
  };
  const wanted = fold(search ?? '');
  const list = wanted ? chat.list.filter((c) => fold(c.title).includes(wanted)) : chat.list;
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

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center gap-0.5 pr-2 pl-5">
        <span className="flex-1 font-display text-lg font-semibold tracking-tight text-white">analyseFR</span>
        <button
          type="button"
          onClick={() => setSearch((v) => (v === null ? '' : null))}
          aria-label="Rechercher une conversation"
          aria-expanded={search !== null}
          title="Rechercher"
          className="btn-icon"
        >
          <Icon name="search" className="size-[1.15rem]" />
        </button>
        <button type="button" onClick={() => onClose('button')} aria-label="Masquer le panneau" title="Masquer le panneau" className="btn-icon">
          <Icon name="panel" className="size-[1.15rem]" />
        </button>
      </div>

      <div className="space-y-0.5 px-2 pt-1">
        <NavRow
          icon="compose"
          active={page === 'chat' && !chat.messages.length}
          disabled={chat.busy}
          onClick={() => {
            chat.startNew();
            go('chat');
          }}
        >
          Nouveau chat
        </NavRow>
        {page === 'workspace' && chat.messages.length > 0 && (
          <NavRow icon="chat" onClick={() => go('chat')}>
            Conversation en cours
          </NavRow>
        )}
        <NavRow icon="table" active={page === 'workspace'} onClick={() => go('workspace')}>
          Espace de travail
        </NavRow>
      </div>
      {search !== null && (
        <div className="px-3 pt-3">
          <input
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.key === 'Escape' && setSearch(null)}
            placeholder="Rechercher dans vos chats"
            aria-label="Rechercher dans vos conversations"
            className="field !rounded-full !py-1.5 !text-sm"
          />
        </div>
      )}
      <h2 className="px-5 pt-6 pb-1.5 text-sm font-medium text-muted">Récents</h2>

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
          <p className="px-3 py-2 text-xs leading-5 text-muted">Vos conversations apparaîtront ici.</p>
        ) : !list.length ? (
          <p className="px-3 py-2 text-xs text-muted">Aucune conversation trouvée.</p>
        ) : (
              <ul>
                  {list.map((c) => {
                    const active = page === 'chat' && c.id === chat.convId;
                    return (
                      <li
                        key={c.id}
                        className={`group relative rounded-xl ${active ? 'bg-raised' : 'hover:bg-white/[0.08]'}`}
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
                                go('chat');
                              }}
                              title={c.title}
                              aria-current={active ? 'true' : undefined}
                              onDoubleClick={() => startRename(c.id, c.title)}
                              className={`block w-full cursor-pointer truncate rounded-xl py-2 pl-3 text-left text-sm text-fg disabled:opacity-50 group-hover:pr-16 ${active ? 'pr-16' : 'pr-3'}`}
                            >
                              {c.title}
                            </button>
                            <button
                              type="button"
                              onClick={() => startRename(c.id, c.title)}
                              aria-label={`Renommer « ${c.title} »`}
                              title="Renommer"
                              className={`absolute top-1/2 right-9 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted transition hover:bg-white/10 hover:text-white ${active ? '' : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus:pointer-events-auto focus:opacity-100'}`}
                            >
                              <Icon name="edit" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirm(c.id)}
                              disabled={chat.busy}
                              aria-label={`Supprimer « ${c.title} »`}
                              title="Supprimer"
                              className={`absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 place-items-center rounded-lg text-muted transition hover:bg-white/10 hover:text-danger ${active ? '' : 'pointer-events-none opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 focus:pointer-events-auto focus:opacity-100'}`}
                            >
                              <Icon name="trash" />
                            </button>
                          </>
                        )}
                      </li>
                    );
                  })}
              </ul>
        )}
      </nav>
      <div className="p-2">
        <AccountMenu
          {...account}
          onOpenSettings={() => {
            onClose('choice');
            account.onOpenSettings();
          }}
          onOpenPricing={() => {
            onClose('choice');
            account.onOpenPricing();
          }}
        />
      </div>
    </div>
  );
}
