import { Icon } from './Icon';
import { Quark } from './Quark';

/** Barre du haut de l'espace de travail. */
export function Header({ onHome, homeLabel, onSignIn }: { onHome?: () => void; homeLabel: string; onSignIn?: () => void }) {
  return (
    <header className="sticky top-0 z-20 border-b border-white/8 bg-ink/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-2 px-4 sm:gap-3 sm:px-6">
        <Quark active={false} size={26} />
        <h1 className="font-display text-base whitespace-nowrap max-sm:text-[15px] font-medium text-white">Espace de travail</h1>
        <div className="ml-auto flex items-center gap-2">
          {onSignIn && (
            <button type="button" onClick={onSignIn} className="btn btn-quiet btn-sm whitespace-nowrap max-sm:px-2">
              Se connecter
            </button>
          )}
          {onHome && (
            <button type="button" onClick={onHome} className="btn btn-ghost btn-sm">
              <Icon name="arrowLeft" /> <span className="max-[400px]:sr-only">{homeLabel}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
