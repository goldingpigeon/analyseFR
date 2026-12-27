import { useEffect, useState } from 'react';
import { authEnabled, googleEnabled, resetPassword, signIn, signInWithGoogle, signUp, updatePassword } from '../lib/auth';

import { CloseButton, Modal } from './Modal';

export type AuthMode = 'connexion' | 'inscription' | 'oubli' | 'nouveau';

const TITLES: Record<AuthMode, string> = {
  connexion: 'Connexion',
  inscription: 'Créer un compte',
  oubli: 'Mot de passe oublié',
  nouveau: 'Nouveau mot de passe',
};

export function AuthDialog({
  open,
  mode: initialMode,
  onClose,
  onDone,
  initialError = null,
}: {
  /** Erreur à afficher dès l'ouverture (ex. retour de Google en échec). */
  initialError?: string | null;
  open: boolean;
  mode: AuthMode;
  onClose: () => void;
  /** Appelé après une connexion ou un changement de mot de passe réussi. */
  onDone: () => void;
}) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [prenom, setPrenom] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [info, setInfo] = useState<string | null>(null);

  const withGoogle = async () => {
    setError(null);
    setInfo(null);
    if (!authEnabled) {
      setInfo("La connexion n'est pas encore activée sur ce site. Vous pouvez utiliser l'espace de travail sans compte.");
      return;
    }
    setBusy(true);
    try {
      // seule une réponse claire « désactivé » arrête ici ; si la vérification échoue, on tente quand même
      if ((await googleEnabled()) === false) {
        setInfo("La connexion avec Google n'est pas encore activée sur ce site. Utilisez votre adresse e-mail.");
        setBusy(false);
        return;
      }
      await signInWithGoogle(); // la page part vers Google
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  // bouton « Précédent » depuis Google : la page revient telle quelle, on la débloque
  useEffect(() => {
    const back = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    window.addEventListener('pageshow', back);
    return () => window.removeEventListener('pageshow', back);
  }, []);

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setError(initialError);
      setInfo(null);
      setPassword('');
    }
  }, [open, initialMode, initialError]);

  const switchTo = (m: AuthMode) => {
    setMode(m);
    setError(null);
    setInfo(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!authEnabled) {
      setInfo("La connexion n'est pas encore activée sur ce site. Vous pouvez utiliser l'espace de travail sans compte.");
      return;
    }
    setBusy(true);
    try {
      if (mode === 'connexion') {
        await signIn(email.trim(), password);
        onDone();
      } else if (mode === 'inscription') {
        const mustConfirm = await signUp(prenom, email.trim(), password);
        if (mustConfirm) {
          setInfo(`Presque fini ! Un e-mail de confirmation a été envoyé à ${email.trim()}. Cliquez sur le lien qu'il contient pour activer votre compte.`);
          setPassword('');
        } else onDone();
      } else if (mode === 'oubli') {
        await resetPassword(email.trim());
        setInfo(`Si un compte existe pour ${email.trim()}, vous allez recevoir un e-mail avec un lien pour choisir un nouveau mot de passe.`);
      } else {
        await updatePassword(password);
        onDone();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const title = TITLES[mode];
  const submitLabel =
    mode === 'connexion' ? 'Se connecter' : mode === 'inscription' ? 'Créer mon compte' : mode === 'oubli' ? 'Envoyer le lien' : 'Enregistrer';

  return (
    <Modal open={open} onClose={onClose} labelledBy="auth-title" dismissible={mode !== 'nouveau'} className="max-w-[26rem] p-6 sm:p-8">
      <div className="mb-6 flex items-center justify-between">
        <h2 id="auth-title" className="font-display text-2xl font-medium text-white">
          {title}
        </h2>
        {mode !== 'nouveau' && <CloseButton onClick={onClose} label="Fermer la fenêtre de connexion" />}
      </div>

      {(mode === 'connexion' || mode === 'inscription') && (
        <div className="segmented mb-5 !flex" role="tablist">
          {(['connexion', 'inscription'] as AuthMode[]).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => switchTo(m)}
            >
              {m === 'connexion' ? 'Se connecter' : 'Créer un compte'}
            </button>
          ))}
        </div>
      )}

      {(mode === 'connexion' || mode === 'inscription') && (
        <>
          <button
            type="button"
            onClick={withGoogle}
            disabled={busy}
            className="btn w-full bg-white text-[#1f1f1f] hover:bg-white/90"
          >
            <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
              <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
              <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
              <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
              <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
            </svg>
            Continuer avec Google
          </button>
          <div className="my-5 flex items-center gap-3 text-xs text-muted">
            <span className="h-px flex-1 bg-white/10" />
            ou avec votre e-mail
            <span className="h-px flex-1 bg-white/10" />
          </div>
        </>
      )}

      <form className="space-y-4" onSubmit={submit}>
        {mode === 'inscription' && (
          <label className="block text-sm text-muted">
            Prénom
            <input className="field mt-2" autoComplete="given-name" placeholder="Votre prénom" required value={prenom} onChange={(e) => setPrenom(e.target.value)} />
          </label>
        )}
        {mode !== 'nouveau' && (
          <label className="block text-sm text-muted">
            Adresse e-mail
            <input className="field mt-2" type="email" autoComplete="email" placeholder="vous@exemple.fr" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        {mode !== 'oubli' && (
          <label className="block text-sm text-muted">
            <span className="flex items-center justify-between">
              {mode === 'nouveau' ? 'Nouveau mot de passe' : 'Mot de passe'}
              {mode === 'connexion' && (
                <button type="button" className="text-xs text-muted underline decoration-white/30 underline-offset-4 hover:text-white" onClick={() => switchTo('oubli')}>
                  Mot de passe oublié ?
                </button>
              )}
            </span>
            <input
              className="field mt-2"
              type="password"
              autoComplete={mode === 'connexion' ? 'current-password' : 'new-password'}
              placeholder={mode === 'connexion' ? 'Votre mot de passe' : '6 caractères minimum'}
              minLength={mode === 'connexion' ? undefined : 6}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}

        {error && <p role="alert" className="alert">{error}</p>}
        {info && <p role="status" className="note">{info}</p>}

        <button
          type="submit"
          disabled={busy}
          className="btn btn-primary w-full"
        >
          {busy ? 'Un instant…' : submitLabel}
        </button>
        {mode === 'oubli' && (
          <button type="button" className="btn btn-quiet w-full" onClick={() => switchTo('connexion')}>
            Retour à la connexion
          </button>
        )}
      </form>
      {mode !== 'nouveau' && (
        <p className="mt-5 text-center text-xs leading-5 text-muted">
          Aucun compte n'est nécessaire pour utiliser l'espace de travail. Vos fichiers ne quittent jamais votre appareil.
        </p>
      )}
    </Modal>
  );
}
