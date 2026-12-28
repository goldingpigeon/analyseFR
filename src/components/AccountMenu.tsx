import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PLANS, usePlan } from '../lib/plan';

export interface AccountActions {
  prenom: string;
  email: string;
  onOpenSettings: () => void;
  onOpenPricing: () => void;
  onOpenAdmin: () => void;
  onSignOut: () => void;
}

/** Bas du panneau latéral : compte (avatar, prénom, formule), son menu et le passage à Pro. */
export function AccountMenu(a: AccountActions) {
  const { plan, status } = usePlan();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const initiale = (a.prenom || a.email || '?').trim()[0]?.toUpperCase() ?? '?';

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    window.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  const item = (label: string, onClick: () => void, extra?: string) => (
    <button
      type="button"
      role="menuitem"
      onClick={() => {
        setOpen(false);
        onClick();
      }}
      className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-white transition hover:bg-white/10"
    >
      {label}
      {extra && <span className="text-xs text-muted">{extra}</span>}
    </button>
  );

  return (
    <div ref={ref} className="relative flex items-center gap-2">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Compte de ${a.prenom || a.email}`}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/[0.08]"
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-action text-sm font-medium text-white">{initiale}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-white">{a.prenom || a.email}</span>
          <span className="block text-xs text-muted">{PLANS[plan].name}</span>
        </span>
      </button>
      {plan === 'free' && (
        <button type="button" onClick={a.onOpenPricing} className="btn btn-ghost btn-sm shrink-0 bg-raised">
          Passer à Pro
        </button>
      )}
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            transition={{ duration: 0.12 }}
            className="absolute bottom-full left-0 z-30 mb-2 w-full min-w-60 rounded-2xl border border-white/10 bg-[#262626] p-1.5 shadow-2xl"
          >
            <p className="truncate px-3 py-2 text-xs text-muted">{a.email}</p>
            {item('Paramètres', a.onOpenSettings)}
            {item('Mon abonnement', a.onOpenPricing, PLANS[plan].name)}
            {status.is_admin && item('Administration', a.onOpenAdmin)}
            <div className="mx-3 my-1 h-px bg-white/10" />
            {item('Se déconnecter', a.onSignOut)}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
