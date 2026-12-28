import { useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { firstName, signOut, supabase, updatePassword } from '../lib/auth';
import { hasOpenSubscription, openPortal, PLANS, subscriptionLine, usePlan } from '../lib/plan';
import { setPrefs, usePrefs } from '../lib/prefs';
import { deleteAllConversations, exportAllConversations } from '../lib/history';
import { saveBlob } from '../lib/export';
import { Icon } from './Icon';
import { WithdrawalSection } from './Withdrawal';
import { CloseButton, Modal } from './Modal';

export type Tab = 'general' | 'compte' | 'abonnement' | 'donnees';
const TABS: { id: Tab; label: string }[] = [
  { id: 'general', label: 'Général' },
  { id: 'compte', label: 'Compte' },
  { id: 'abonnement', label: 'Abonnement' },
  { id: 'donnees', label: 'Données' },
];

/** Page « Paramètres », inspirée de Claude : navigation à gauche, sections à droite. */
export function SettingsModal({
  open,
  session,
  initialTab = 'general',
  onClose,
  onOpenPricing,
  onSignedOut,
  onConversationsCleared,
}: {
  open: boolean;
  session: Session;
  initialTab?: Tab;
  onClose: () => void;
  onOpenPricing: () => void;
  onSignedOut: () => void;
  onConversationsCleared: () => void;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  return (
    <Modal open={open} onClose={onClose} labelledBy="settings-title" className="flex min-h-[34rem] max-w-4xl flex-col overflow-hidden sm:flex-row">
      <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-line p-2 sm:w-52 sm:flex-col sm:border-r sm:border-b-0 sm:p-4" aria-label="Sections">
        <h2 id="settings-title" className="sr-only px-3 pt-1 pb-4 font-display text-lg font-medium text-white sm:not-sr-only sm:!px-3 sm:!pb-3">
          Paramètres
        </h2>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`shrink-0 cursor-pointer rounded-lg px-2.5 py-2 text-left sm:px-3 text-sm transition ${tab === t.id ? 'bg-white/10 text-white' : 'text-muted hover:bg-white/5 hover:text-white'}`}
          >
            {t.label}
          </button>
        ))}
      </nav>
      <div className="relative min-w-0 flex-1 px-5 pt-6 pb-2 sm:px-8 sm:pt-7">
        <div className="absolute top-3 right-3 sm:top-5 sm:right-5">
          <CloseButton onClick={onClose} label="Fermer les paramètres" />
        </div>
        {tab === 'general' && <General session={session} />}
        {tab === 'compte' && <Compte session={session} onSignedOut={onSignedOut} />}
        {tab === 'abonnement' && <Abonnement nom={firstName(session)} onOpenPricing={onOpenPricing} />}
        {tab === 'donnees' && <Donnees onCleared={onConversationsCleared} />}
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------ Éléments communs */

function Section({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <div className="border-b border-line py-6 pr-0 first:pt-0 last:border-b-0">
      <h3 className="text-base font-medium text-white">{title}</h3>
      {desc && <p className="mt-1 text-sm text-muted">{desc}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

function Toggle({ label, desc, value, onChange }: { label: string; desc?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 py-2">
      <span>
        <span className="block text-sm text-white">{label}</span>
        {desc && <span className="block text-xs text-muted">{desc}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={value}
        onClick={() => onChange(!value)}
        className={`relative h-6 w-11 cursor-pointer shrink-0 rounded-full transition-colors ${value ? 'bg-accent' : 'bg-white/20'}`}
      >
        <span className={`absolute top-0.5 size-5 rounded-full transition-all ${value ? 'left-[1.375rem] bg-ink' : 'left-0.5 bg-white'}`} />
      </button>
    </label>
  );
}

const Saved = ({ text }: { text: string | null }) =>
  text ? (
    <span role="status" className="text-sm text-muted">
      {text}
    </span>
  ) : null;

/* ------------------------------------------------------------ Général */

function General({ session }: { session: Session }) {
  const meta = session.user.user_metadata as { prenom?: string; instructions?: string };
  const [prenom, setPrenom] = useState(meta.prenom ?? firstName(session));
  const [instructions, setInstructions] = useState(meta.instructions ?? '');
  const [saved, setSaved] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const prefs = usePrefs();

  const save = async () => {
    if (!supabase) return;
    setBusy(true);
    setSaved(null);
    const { error } = await supabase.auth.updateUser({ data: { prenom: prenom.trim(), instructions: instructions.trim().slice(0, 2000) } });
    setBusy(false);
    setSaved(error ? `Erreur : ${error.message}` : 'Enregistré ✓');
  };

  return (
    <div>
      <Section title="Profil" desc="Le prénom par lequel l’assistant vous appelle et vous accueille.">
        <label className="block text-sm text-muted">
          Prénom
          <input className="field mt-2 max-w-sm" value={prenom} maxLength={40} onChange={(e) => setPrenom(e.target.value)} />
        </label>
      </Section>
      <Section title="Instructions personnelles" desc="Ce que l’assistant doit savoir sur vous ou sur la façon de répondre. Elles s’appliquent à toutes vos conversations.">
        <textarea
          className="field min-h-32 resize-y text-sm"
          maxLength={2000}
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder={'Ex. : Je suis coordonnateur SPS à Millau. Vouvoie-moi. Réponds de façon courte, avec un tableau quand c’est possible.'}
          aria-label="Instructions personnelles"
        />
        <p className="mt-1 text-right text-[11px] text-muted">{instructions.length} / 2000</p>
      </Section>
      <div className="flex items-center gap-3 border-b border-line py-6">
        <button type="button" onClick={save} disabled={busy} className="btn btn-primary">
          {busy ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        <Saved text={saved} />
      </div>
      <div className="pt-6">
      <Section title="Affichage" desc="Préférences enregistrées sur cet appareil.">
        <Toggle label="Effet machine à écrire" desc="Les réponses s’affichent lettre par lettre." value={prefs.typewriter} onChange={(v) => setPrefs({ typewriter: v })} />
        <Toggle label="Grand texte" desc="Agrandit le texte des conversations." value={prefs.textSize === 'large'} onChange={(v) => setPrefs({ textSize: v ? 'large' : 'normal' })} />
        <Toggle
          label="Entrée pour envoyer"
          desc={prefs.enterSends ? 'Entrée envoie, Maj + Entrée va à la ligne.' : 'Ctrl + Entrée (⌘ + Entrée sur Mac) envoie, Entrée va à la ligne.'}
          value={prefs.enterSends}
          onChange={(v) => setPrefs({ enterSends: v })}
        />
      </Section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ Compte */

function Compte({ session, onSignedOut }: { session: Session; onSignedOut: () => void }) {
  const app = session.user.app_metadata as { provider?: string; providers?: string[] };
  const providers = app.providers?.length ? app.providers : [app.provider ?? 'email']; // les deux si Google a été ajouté à un compte e-mail
  const hasPassword = providers.includes('email');
  const [pw, setPw] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [confirm, setConfirm] = useState('');
  const [delMsg, setDelMsg] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const changePw = async () => {
    setPwMsg(null);
    try {
      await updatePassword(pw);
      setPw('');
      setPwMsg('Mot de passe modifié ✓');
    } catch (e) {
      setPwMsg((e as Error).message);
    }
  };

  const remove = async () => {
    setDelMsg(null);
    setDeleting(true);
    try {
      const { data } = await supabase!.auth.getSession();
      const r = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/delete-account`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY ?? '' },
        body: JSON.stringify({ confirm: 'SUPPRIMER' }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? `Erreur ${r.status}`);
      await signOut();
      onSignedOut();
    } catch (e) {
      setDelMsg((e as Error).message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div>
      <Section title="Adresse e-mail">
        <p className="text-sm text-white">{session.user.email}</p>
        <p className="mt-1 text-xs text-muted">Connexion par {[hasPassword && 'e-mail et mot de passe', providers.includes('google') && 'Google'].filter(Boolean).join(' ou ')}.</p>
      </Section>
      {hasPassword && (
        <Section title="Mot de passe" desc="6 caractères minimum.">
          <div className="flex max-w-md flex-wrap gap-2">
            <input className="field min-w-0 flex-1" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Nouveau mot de passe" aria-label="Nouveau mot de passe" />
            <button type="button" onClick={changePw} disabled={pw.length < 6} className="btn btn-ghost">
              Modifier
            </button>
          </div>
          <div className="mt-2">
            <Saved text={pwMsg} />
          </div>
        </Section>
      )}
      <Section title="Se déconnecter" desc="Sur cet appareil.">
        <button
          type="button"
          onClick={async () => {
            await signOut();
            onSignedOut();
          }}
          className="btn btn-ghost"
        >
          Se déconnecter
        </button>
      </Section>
      <Section title="Supprimer le compte" desc="Supprime définitivement votre compte et toutes vos conversations. Cette action est irréversible.">
        <label className="block text-xs text-muted">
          Tapez SUPPRIMER pour confirmer
          <input className="field mt-2 max-w-xs" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Confirmation de suppression" />
        </label>
        <button
          type="button"
          onClick={remove}
          disabled={confirm !== 'SUPPRIMER' || deleting}
          className="mt-3 btn btn-danger"
        >
          {deleting ? 'Suppression…' : 'Supprimer définitivement mon compte'}
        </button>
        {delMsg && <p role="alert" className="alert mt-3">{delMsg}</p>}
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------ Abonnement */

function Abonnement({ nom, onOpenPricing }: { nom: string; onOpenPricing: () => void }) {
  const { status, plan, refresh } = usePlan();
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    refresh();
  }, [refresh]);
  const limit = PLANS[plan].messages;
  const used = Math.min(status.used_today, limit);
  const pct = plan === 'max' ? 0 : Math.min(100, Math.round((100 * used) / limit));
  return (
    <div>
      <Section title="Votre formule">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-display text-2xl font-medium text-white">{PLANS[plan].name}</span>
          <span className="text-sm text-muted">
            {subscriptionLine(status)}
          </span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" onClick={onOpenPricing} className="btn btn-primary">
            {plan === 'max' ? 'Voir les formules' : 'Changer de formule'}
          </button>
          {hasOpenSubscription(status) && (
            <button
              type="button"
              onClick={async () => {
                const r = await openPortal();
                if (r.url) window.location.href = r.url;
                else setMsg(r.code === 'not_configured' ? 'Les paiements en ligne arrivent bientôt.' : r.error ?? 'Impossible d’ouvrir l’espace client.');
              }}
              className="btn btn-ghost"
            >
              Résilier votre contrat, factures
            </button>
          )}
        </div>
        {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
      </Section>
      <WithdrawalSection nom={nom} />
      <Section title="Utilisation aujourd’hui" desc="Le compteur repart à zéro chaque jour à minuit (heure de Paris).">
        <p className="text-sm text-white">
          {used} message{used > 1 ? 's' : ''} {plan === 'max' ? '(illimité)' : `sur ${limit}`}
        </p>
        {plan !== 'max' && (
          <div className="mt-2 h-2 max-w-md overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${pct}%` }} />
          </div>
        )}
      </Section>
    </div>
  );
}

/* ------------------------------------------------------------ Données */

function Donnees({ onCleared }: { onCleared: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState<'export' | 'delete' | null>(null);
  const [confirm, setConfirm] = useState(false);

  const exportAll = async () => {
    setBusy('export');
    setMsg(null);
    try {
      const convs = await exportAllConversations();
      const md = convs
        .map(
          (c) =>
            `# ${c.title}\n_${new Date(c.updated_at).toLocaleString('fr-FR')}_\n\n` +
            c.messages.map((m) => `**${m.role === 'user' ? 'Vous' : 'Assistant'} :**\n\n${m.text}`).join('\n\n---\n\n'),
        )
        .join('\n\n\n');
      saveBlob(new Blob(['\uFEFF', md || 'Aucune conversation.'], { type: 'text/markdown;charset=utf-8' }), `mes-conversations_${new Date().toISOString().slice(0, 10)}.md`);
      setMsg(`${convs.length} conversation${convs.length > 1 ? 's' : ''} exportée${convs.length > 1 ? 's' : ''} ✓`);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const clearAll = async () => {
    setBusy('delete');
    setMsg(null);
    try {
      await deleteAllConversations();
      setConfirm(false);
      onCleared();
      setMsg('Toutes les conversations ont été supprimées ✓');
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div>
      <Section title="Exporter mes conversations" desc="Télécharge toutes vos conversations dans un fichier texte (Markdown), lisible partout.">
        <button type="button" onClick={exportAll} disabled={!!busy} className="btn btn-ghost">
          {busy === 'export' ? 'Export…' : 'Exporter'}
        </button>
      </Section>
      <Section title="Supprimer toutes les conversations" desc="Efface définitivement tout votre historique. Votre compte est conservé.">
        {!confirm ? (
          <button type="button" onClick={() => setConfirm(true)} className="btn btn-danger">
            Supprimer tout l’historique
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-white">Sûr ?</span>
            <button type="button" onClick={clearAll} disabled={!!busy} className="btn btn-danger">
              {busy === 'delete' ? 'Suppression…' : 'Oui, tout supprimer'}
            </button>
            <button type="button" onClick={() => setConfirm(false)} className="btn btn-quiet">
              Annuler
            </button>
          </div>
        )}
      </Section>
      <Section title="Vos fichiers" desc="Les fichiers de permis que vous analysez restent sur votre appareil : ils ne sont jamais enregistrés sur nos serveurs. Seuls vos messages et les totaux calculés sont conservés dans l’historique.">
        <div className="flex items-center gap-2 text-xs text-muted">
          <Icon name="lock" /> Traitement local
        </div>
      </Section>
      {msg && <p role="status" className="text-sm text-white">{msg}</p>}
    </div>
  );
}
