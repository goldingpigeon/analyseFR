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
  ia: null, // « Google (Gemini) » ou « Mistral AI »
  regionDonnees: null, // région du projet Supabase, ex. « Irlande (Union européenne) »
};
/** Franchise en base de TVA (micro-entreprise sous les seuils) ; false si la TVA est facturée. */
export const FRANCHISE_TVA = true;
/** Date des textes, enregistrée avec chaque abonnement. À changer à chaque modification des CGV. */
export const VERSION_CGV = '2026-12-29';
