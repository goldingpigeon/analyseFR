/**
 * Identité de l'éditeur, affichée dans les pages légales.
 * null = information manquante : elle s'affiche « à compléter » dans la page concernée.
 */
export const EDITEUR: Record<'nom' | 'siret' | 'adresse' | 'telephone' | 'email' | 'mediateur' | 'mediateurSite' | 'ia' | 'regionDonnees', string | null> = {
  nom: null, // « Prénom Nom, entrepreneur individuel (EI) »
  siret: null,
  adresse: null,
  telephone: null,
  email: null,
  mediateur: null, // nom et adresse postale du médiateur de la consommation
  mediateurSite: null, // https://…
  ia: 'Google (Gemini)',
  regionDonnees: null, // région du projet Supabase, ex. « Irlande (Union européenne) »
};
/**
 * Tant qu'une information manque, les pages légales, leurs liens et la case des CGV restent cachés.
 * Pour les relire avant : VITE_APERCU_LEGAL=1 npm run dev
 */
export const LEGAL_PRET = Object.values(EDITEUR).every(Boolean) || !!import.meta.env.VITE_APERCU_LEGAL;
/** Franchise en base de TVA (micro-entreprise sous les seuils) ; false si la TVA est facturée. */
export const FRANCHISE_TVA = true;
/** Date des textes, enregistrée avec chaque abonnement. À changer à chaque modification des CGV. */
export const VERSION_CGV = '2026-12-29';
