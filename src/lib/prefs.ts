import { useEffect, useState } from 'react';

/** Préférences d'affichage, enregistrées dans ce navigateur. */
export interface Prefs {
  typewriter: boolean; // effet machine à écrire
  textSize: 'normal' | 'large';
  enterSends: boolean; // Entrée envoie (sinon Ctrl/⌘ + Entrée)
}

const KEY = 'preferences-v1';
const DEFAULTS: Prefs = { typewriter: true, textSize: 'normal', enterSends: true };

function read(): Prefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return DEFAULTS;
  }
}

let current = read();
const listeners = new Set<(p: Prefs) => void>();

function apply(p: Prefs) {
  document.documentElement.dataset.textSize = p.textSize;
}
apply(current);

export function setPrefs(patch: Partial<Prefs>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* navigation privée : préférence gardée pour cette visite seulement */
  }
  apply(current);
  listeners.forEach((l) => l(current));
}

export function usePrefs(): Prefs {
  const [p, setP] = useState(current);
  useEffect(() => {
    listeners.add(setP);
    return () => {
      listeners.delete(setP);
    };
  }, []);
  return p;
}
