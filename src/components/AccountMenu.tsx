import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { PLANS, usePlan } from '../lib/plan';
import { Icon } from './Icon';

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
      className="flex w-full cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-left text-sm text-white transition hover:bg-white/10"
    >
      {label}
      {extra && <span className="text-xs text-muted">{extra}</span>}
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
            ? 'flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left transition hover:bg-white/[0.06]'
            : 'flex cursor-pointer items-center gap-1.5 rounded-lg p-0.5 pr-1.5 transition hover:bg-white/8'
        }
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/12 text-sm font-semibold text-white">{initiale}</span>
        {sidebar ? (
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm text-white">{a.prenom || a.email}</span>
            <span className="block text-xs text-muted">{PLANS[plan].name}</span>
          </span>
        ) : (
          <Icon name="chevronDown" className={`size-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
        )}
        {sidebar && (
          <Icon name="chevronUp" className={`size-4 text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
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
            className={`absolute z-30 w-64 rounded-xl border border-white/12 bg-raised p-2 shadow-2xl ${sidebar ? 'bottom-full left-0 mb-2 w-full min-w-60' : 'right-0 mt-2'}`}
          >
            <p className="truncate px-3 py-2 text-xs text-muted">{a.email}</p>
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
