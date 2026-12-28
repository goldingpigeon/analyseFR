import { useMemo, useState } from 'react';
import { CARTE, CarteFrance, DepRanking, type Dep } from './CarteFrance';
import { Composer, type ChatState } from './Chat';
import { LegalLinks } from './LegalPages';
import { Icon, type IconName } from './Icon';
import { fmtInt, plural } from '../lib/fr';
import { pickGreeting } from '../lib/greetings';
import { PLANS, usePlan } from '../lib/plan';

const quand = (iso: string) => {
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
};

/** Accueil après connexion : question directe, carte de France, actions et conversations récentes. */
export function Home({ prenom, chat, onChat, onWorkspace, onSample }: { prenom: string; chat: ChatState; onChat: () => void; onWorkspace: () => void; onSample: () => void }) {
  const { plan, status } = usePlan();
  const [dep, setDep] = useState<string | null>(null);
  const greeting = useMemo(() => pickGreeting(prenom), [prenom]);
  const annee = CARTE.depuis.slice(0, 4);

  const fill = (text: string) => {
    chat.setDraft(text);
    const t = document.getElementById('message');
    t?.focus({ preventScroll: true });
    t?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const askDep = (d: Dep) => fill(`Les permis du département ${d.code} (${d.nom}) depuis le 1er janvier ${annee}`);
  const send = () => {
    chat.startNew();
    chat.autoSend.current = true;
    onChat();
  };

  const actions: { icon: IconName; title: string; text: string; run: () => void }[] = [
    { icon: 'map', title: 'Récupérer les permis d’une commune', text: 'Depuis la base officielle, en Excel', run: () => fill('Les permis de Millau (12145) depuis janvier, en Excel') },
    { icon: 'table', title: 'Filtrer mes fichiers', text: 'CSV ou Excel, lus sur votre appareil', run: onWorkspace },
    { icon: 'file', title: 'Rédiger un courrier', text: 'Prospection, devis, relance, en PDF ou Word', run: () => fill('Rédige un courrier pour proposer mes services à un promoteur') },
    { icon: 'search', title: 'Essayer avec un exemple', text: '20 permis fictifs pour découvrir l’outil', run: onSample },
  ];
  const limit = PLANS[plan].messages;

  return (
    <main className="mx-auto w-full max-w-[90rem] px-4 pb-16 sm:px-6">
      <section className="grid items-center gap-x-12 gap-y-8 pt-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:pt-6">
        <div>
          <h1 className="title text-4xl sm:text-5xl">{greeting.pieces.map((p) => p.text).join('')}</h1>
          <p className="mt-4 max-w-lg text-pretty text-muted">
            {fmtInt(CARTE.total)} permis créant des logements ont été autorisés en France métropolitaine depuis janvier {annee}. Demandez ceux de votre territoire, ou choisissez un département sur la carte.
          </p>
          <div className="mt-7">
            <Composer chat={chat} onSend={send} placeholder="Une commune, un département, une question…" />
          </div>
          {plan !== 'max' && !status.setupMissing && (
            <p className="mt-3 text-xs text-muted">
              {plural(Math.max(0, limit - status.used_today), 'message restant', 'messages restants')} aujourd’hui sur {limit}
            </p>
          )}
        </div>
        <figure>
          <CarteFrance active={dep} onHover={setDep} onSelect={askDep} className="mx-auto w-full max-w-[44rem]" />
          <figcaption className="mt-2 text-center text-xs text-muted">Hauteur : permis créant des logements, janvier à octobre {annee}. Source : Sitadel, édition de {CARTE.edition}.</figcaption>
        </figure>
      </section>

      <div className="mt-12 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-3">
        <section aria-labelledby="h-actions" className="card min-w-0 p-2">
          <h2 id="h-actions" className="px-3 pt-3 pb-2 font-display text-lg font-medium text-white">Commencer</h2>
          <ul>
            {actions.map((a) => (
              <li key={a.title}>
                <button type="button" onClick={a.run} className="group flex w-full cursor-pointer items-center gap-3.5 rounded-lg px-3 py-2.5 text-left hover:bg-accent/10">
                  <Icon name={a.icon} className="size-5 text-accent" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-white">{a.title}</span>
                    <span className="block text-xs text-muted">{a.text}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="h-recents" className="card flex min-w-0 flex-col p-2">
          <div className="flex items-center justify-between px-3 pt-3 pb-2">
            <h2 id="h-recents" className="font-display text-lg font-medium text-white">Reprendre</h2>
            {chat.list.length > 5 && (
              <button type="button" onClick={onChat} className="cursor-pointer text-sm text-accent hover:text-white">
                Tout voir
              </button>
            )}
          </div>
          {chat.list.length ? (
            <ul>
              {chat.list.slice(0, 5).map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    disabled={chat.busy}
                    onClick={() => {
                      chat.open(c.id);
                      onChat();
                    }}
                    className="flex w-full cursor-pointer items-baseline gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-fg hover:bg-accent/10 disabled:opacity-50"
                  >
                    <span className="min-w-0 flex-1 truncate">{c.title}</span>
                    <span className="text-xs text-muted">{quand(c.updated_at)}</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 text-sm leading-6 text-muted">{chat.historyError ?? 'Vos conversations apparaîtront ici après votre première question.'}</p>
          )}
        </section>

        <section aria-labelledby="h-deps" className="card min-w-0 p-2">
          <h2 id="h-deps" className="px-3 pt-3 pb-2 font-display text-lg font-medium text-white">Départements les plus actifs</h2>
          <DepRanking count={5} active={dep} onHover={setDep} onSelect={askDep} />
        </section>
      </div>
      <footer className="mt-12 border-t border-line pt-6 text-xs text-muted">
        <LegalLinks />
      </footer>
    </main>
  );
}
