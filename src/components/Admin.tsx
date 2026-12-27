import { useEffect, useState } from 'react';
import { supabase } from '../lib/auth';
import { PLANS, usePlan } from '../lib/plan';
import { CloseButton, Modal } from './Modal';

interface Gift {
  email: string;
  plan: 'pro' | 'max';
  note: string | null;
  created_at: string;
}

/** Page d'administration (Tamim) : offrir Pro ou Max à une adresse e-mail. */
export function AdminModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { refresh } = usePlan();
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState<'pro' | 'max'>('pro');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    if (!supabase) return;
    const { data, error: e } = await supabase.from('gifts').select('email, plan, note, created_at').order('created_at', { ascending: false });
    if (e) setError(`Liste indisponible : ${e.message}`);
    else setGifts((data as Gift[]) ?? []);
  };
  useEffect(() => {
    if (open) {
      setError(null);
      load();
    }
  }, [open]);

  const add = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const mail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return setError('Adresse e-mail invalide.');
    setBusy(true);
    setError(null);
    const { error: e } = await supabase!.from('gifts').upsert({ email: mail, plan, note: note.trim() || null });
    setBusy(false);
    if (e) return setError(`Impossible d’enregistrer : ${e.message}`);
    setEmail('');
    setNote('');
    await load();
    refresh();
  };

  const remove = async (mail: string) => {
    const { error: e } = await supabase!.from('gifts').delete().eq('email', mail);
    if (e) setError(`Impossible de retirer : ${e.message}`);
    await load();
    refresh();
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy="admin-title" className="max-w-2xl p-5 sm:p-8">
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h2 id="admin-title" className="font-display text-2xl font-medium text-white">Abonnements offerts</h2>
          <p className="mt-1.5 text-sm text-muted">La personne obtient la formule dès qu’elle se connecte avec cette adresse (Google ou e-mail), sans payer.</p>
        </div>
        <CloseButton onClick={onClose} />
      </div>
      <form onSubmit={add} className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <input className="field" type="email" placeholder="adresse@exemple.fr" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Adresse e-mail" required />
        <div className="flex gap-2">
          {(['pro', 'max'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPlan(p)}
              aria-pressed={plan === p}
              className="chip"
            >
              {PLANS[p].name}
            </button>
          ))}
        </div>
        <input className="field" placeholder="Note (facultatif) : ex. Papa" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
        <button type="submit" disabled={busy} className="btn btn-primary">
          {busy ? 'Ajout…' : 'Offrir'}
        </button>
      </form>
      {error && <p role="alert" className="alert mt-3">{error}</p>}

      <ul className="mt-6 divide-y divide-white/10 rounded-2xl border border-white/10">
        {gifts.length === 0 && <li className="px-4 py-4 text-sm text-muted">Aucun abonnement offert pour l’instant.</li>}
        {gifts.map((g) => (
          <li key={g.email} className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm text-white">{g.email}</p>
              <p className="text-xs text-muted">{g.note ?? '—'}</p>
            </div>
            <span className="rounded-lg border border-white/20 px-2.5 py-1 text-xs text-white">{PLANS[g.plan].name}</span>
            <button type="button" onClick={() => remove(g.email)} className="btn btn-quiet btn-sm">
              Retirer
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
