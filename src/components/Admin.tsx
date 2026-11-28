import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { supabase } from '../lib/auth';
import { PLANS, usePlan } from '../lib/plan';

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
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        >
          <motion.section
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-title"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="w-full max-w-2xl rounded-3xl border border-white/15 bg-[#0d0d0d] p-6 sm:p-8"
          >
            <div className="mb-6 flex items-start justify-between">
              <div>
                <p className="text-xs tracking-[0.18em] text-mist uppercase">Administration</p>
                <h2 id="admin-title" className="mt-2 font-display text-3xl text-white">
                  Abonnements offerts
                </h2>
                <p className="mt-2 text-sm text-mist">
                  La personne obtient la formule dès qu’elle se connecte avec cette adresse (Google ou e-mail), sans payer.
                </p>
              </div>
              <button type="button" onClick={onClose} aria-label="Fermer" className="rounded-full border border-white/15 px-3 py-1.5 text-mist hover:text-white">
                ✕
              </button>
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
                    className={`rounded-full border px-4 text-sm transition ${plan === p ? 'border-white bg-white text-black' : 'border-white/20 text-mist hover:text-white'}`}
                  >
                    {PLANS[p].name}
                  </button>
                ))}
              </div>
              <input className="field" placeholder="Note (facultatif) : ex. Papa" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
              <button type="submit" disabled={busy} className="rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-black transition hover:bg-white/85 disabled:opacity-60">
                {busy ? 'Ajout…' : 'Offrir'}
              </button>
            </form>
            {error && <p role="alert" className="mt-3 text-sm text-red-200">{error}</p>}

            <ul className="mt-6 divide-y divide-white/10 rounded-2xl border border-white/10">
              {gifts.length === 0 && <li className="px-4 py-4 text-sm text-mist">Aucun abonnement offert pour l’instant.</li>}
              {gifts.map((g) => (
                <li key={g.email} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-white">{g.email}</p>
                    <p className="text-xs text-mist">{g.note ?? '—'}</p>
                  </div>
                  <span className="rounded-full border border-white/20 px-2.5 py-1 text-xs text-white">{PLANS[g.plan].name}</span>
                  <button type="button" onClick={() => remove(g.email)} className="rounded-lg px-2 py-1 text-xs text-mist hover:bg-white/10 hover:text-red-300">
                    Retirer
                  </button>
                </li>
              ))}
            </ul>
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
