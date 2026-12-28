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

/** Compte, en haut à droite : initiale et menu. */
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
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Compte de ${a.prenom || a.email}`}
        className="grid size-9 cursor-pointer place-items-center rounded-lg border border-line bg-raised font-display text-sm font-medium text-white transition hover:border-accent/50"
      >
        {initiale}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.12 }}
            className="absolute right-0 z-30 mt-2 w-64 rounded-xl border border-line bg-raised p-1.5 shadow-2xl"
          >
            <div className="px-3 py-2">
              <p className="truncate text-sm text-white">{a.prenom || a.email}</p>
              <p className="truncate text-xs text-muted">{a.email}</p>
            </div>
            <div className="mx-3 my-1 h-px bg-line" />
            {item('Paramètres', a.onOpenSettings)}
            {item('Mon abonnement', a.onOpenPricing, PLANS[plan].name)}
            {status.is_admin && item('Administration', a.onOpenAdmin)}
            <div className="mx-3 my-1 h-px bg-line" />
            {item('Se déconnecter', a.onSignOut)}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
