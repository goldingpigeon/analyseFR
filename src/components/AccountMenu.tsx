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

/**
 * Bouton du compte (avatar, prénom, formule) et son menu.
 * `variant="sidebar"` : bas du panneau latéral, menu qui s'ouvre vers le haut (comme Claude).
 */
export function AccountMenu({ variant, ...a }: AccountActions & { variant: 'sidebar' | 'header' }) {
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
      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-sm text-white transition hover:bg-white/10"
    >
      {label}
      {extra && <span className="text-xs text-mist">{extra}</span>}
    </button>
  );

  const sidebar = variant === 'sidebar';
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Compte de ${a.prenom || a.email}`}
        className={
          sidebar
            ? 'flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition hover:bg-white/[0.06]'
            : 'flex items-center gap-3 rounded-full border border-white/15 py-1 pr-4 pl-1 text-sm text-white transition hover:border-white/40'
        }
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-white font-semibold text-black">{initiale}</span>
        {sidebar ? (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-white">{a.prenom || a.email}</span>
            <span className="block text-xs text-mist">{PLANS[plan].name}</span>
          </span>
        ) : (
          <>
            <span className="max-w-[10rem] truncate">{a.prenom || a.email}</span>
            <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${plan === 'free' ? 'border border-white/20 text-mist' : 'bg-white text-black'}`}>
              {PLANS[plan].name}
            </span>
          </>
        )}
        {sidebar && (
          <svg viewBox="0 0 20 20" className={`size-4 shrink-0 text-mist transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
            <path d="M5 12l5-5 5 5" />
          </svg>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: sidebar ? 6 : -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: sidebar ? 6 : -6 }}
            transition={{ duration: 0.15 }}
            className={`absolute z-30 w-64 rounded-2xl border border-white/15 bg-[#121212] p-2 shadow-2xl ${sidebar ? 'bottom-full left-0 mb-2 w-full min-w-60' : 'right-0 mt-2'}`}
          >
            <p className="truncate px-3 py-2 text-xs text-mist">{a.email}</p>
            {item('Paramètres', a.onOpenSettings)}
            {item('Mon abonnement', a.onOpenPricing, PLANS[plan].name)}
            {status.is_admin && item('Administration', a.onOpenAdmin)}
            <div className="my-1 h-px bg-white/10" />
            {item('Se déconnecter', a.onSignOut)}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
