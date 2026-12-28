import { Icon } from './Icon';
import { Logo } from './Logo';

/** Barre du haut de l'espace de travail, pour un visiteur sans compte. */
export function Header({ onHome, onSignIn }: { onHome?: () => void; onSignIn?: () => void }) {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-ink">
      <div className="mx-auto flex h-16 max-w-[90rem] items-center gap-2 px-4 sm:px-6">
        <Logo />
        <div className="ml-auto flex items-center gap-2">
          {onHome && (
            <button type="button" onClick={onHome} aria-label="Accueil" className="btn btn-quiet btn-sm">
              <Icon name="arrowLeft" /> <span className="max-sm:hidden">Accueil</span>
            </button>
          )}
          {onSignIn && (
            <button type="button" onClick={onSignIn} className="btn btn-ghost btn-sm">
              Se connecter
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
