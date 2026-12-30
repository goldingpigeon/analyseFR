# Permis de construire — explorateur local

**tamim k. · 2026 edition**

Application web d'une seule page pour filtrer les fichiers officiels
« Liste des permis de construire et autres autorisations d'urbanisme »
(data.gouv.fr / DiDo) par période, et obtenir pour chaque permis le **code commune (INSEE)**
et la **date d'autorisation**.

Tout se passe dans votre navigateur : **aucun fichier n'est envoyé sur internet**.

## Fonctionnalités

- Glisser-déposer d'un ou plusieurs fichiers **CSV** ou **Excel (.xlsx)** : logements,
  locaux non résidentiels, permis d'aménager, permis de démolir. Chaque ligne garde le
  nom du fichier d'origine.
- Fichiers énormes acceptés (jusqu'à ~1 Go) : le CSV est lu **par tranches de 8 Mo**
  dans un Web Worker, jamais en entier en mémoire. L'interface ne se fige pas.
- Séparateur point-virgule, virgule ou tabulation ; encodage UTF-8 ou Latin-1 ;
  dates au format `AAAA-MM-JJ` ou `JJ/MM/AAAA` (et dates Excel).
- Détection automatique des colonnes (`COMM`, `DATE_REELLE_AUTORISATION`, `DEP`,
  `NUM_DAU`, `DENOM_DEM`, `SIREN_DEM`, `NB_LGT_TOT_CREES`, `SURF_HAB_CREEE`…).
  Si elles ne sont pas reconnues, des menus permettent de les choisir.
  Quand `COMM` ne contient que 3 chiffres, le code INSEE est recomposé avec `DEP`.
- Filtres : période (Du / Au + raccourcis), codes communes, département.
- Résultats : cartes de synthèse, vue « Par commune », tri par colonne, tableau virtualisé
  (fluide même avec des centaines de milliers de lignes).
- **Exporter pour Excel** : vrai fichier `.xlsx` (codes communes et SIREN gardent leurs zéros).
  Au-delà de 100 000 lignes, l'export passe en CSV, qui s'ouvre aussi dans Excel en français.

## Installation

Il faut [Node.js](https://nodejs.org) 22.12.0 ou plus récent.

```bash
npm install
```

## Lancer en développement

```bash
npm run dev
```

Puis ouvrez l'adresse affichée (en général http://localhost:5173).

Pour tester sans télécharger les vrais fichiers, cliquez sur
**« Essayer avec un exemple »** : il charge `public/exemple-permis.csv`
(20 permis fictifs).

## Construire la version finale

```bash
npm run build
```

Le site prêt à publier est créé dans le dossier `dist/`. Pour le tester localement :

```bash
npm run preview
```

Le contenu de `dist/` peut être hébergé sur n'importe quel hébergeur de fichiers statiques
(Netlify, GitHub Pages, un simple serveur web…).

## Comptes utilisateurs (facultatif)

La connexion utilise [Supabase](https://supabase.com) (gratuit). Sans configuration, le site
fonctionne normalement et le bouton « Se connecter » indique que la connexion n'est pas activée.

1. Créez un projet sur supabase.com.
2. **Authentication → URL Configuration** : *Site URL* =
   `https://goldingpigeon.github.io/analyseFR/` (ajoutez-la aussi dans *Redirect URLs*).
3. **Project Settings → API** : copiez la *Project URL* et la clé *anon public*.
4. Dans GitHub : **Settings → Secrets and variables → Actions → onglet Variables**, créez
   `SUPABASE_URL` et `SUPABASE_ANON_KEY`, puis relancez le workflow « Publier sur GitHub Pages ».

En local, mettez-les dans un fichier `.env.local` :

```
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=votre-cle-anon
```

Seuls le prénom et l'adresse e-mail sont enregistrés chez Supabase. Les fichiers analysés
ne quittent jamais l'appareil.

## Assistant IA (Google Gemini, ou Mistral AI)

Une fois connecté, la zone « Quoi de neuf ? » est un chat. On peut y joindre n'importe quel fichier :

- **CSV / Excel de permis** : analysés sur l'appareil par l'application ; seuls des totaux
  (par commune, mois, département, type) sont envoyés à l'IA. Aucun nom, SIREN ni n° de permis.
- **PDF, images, audio, vidéo** (15 Mo max) et **fichiers texte** : envoyés au service d'IA.
- Les résultats affichés dans l'espace de travail servent aussi de contexte.

Installation (une seule fois) :

1. Créez une clé gratuite sur https://aistudio.google.com/apikey (ou une clé Mistral).
2. Déploiement automatique : créez un jeton sur https://supabase.com/dashboard/account/tokens et
   ajoutez-le dans GitHub (**Settings → Secrets and variables → Actions → Secrets**) sous le nom
   `SUPABASE_ACCESS_TOKEN`. Le workflow « Déployer la fonction assistant » envoie ensuite
   `supabase/functions/assistant` dans Supabase à chaque modification.
3. Supabase → **Edge Functions → Secrets** : ajoutez `GEMINI_API_KEY` (gratuit) ou `MISTRAL_API_KEY`
   (utilisée en priorité si elle existe). `AI_MODEL` permet de forcer un modèle.

La clé reste dans Supabase ; seuls les utilisateurs connectés peuvent appeler l'assistant.

## Historique des conversations et connexion Google

- **Historique** : exécutez une fois `supabase/migrations/20261128000000_conversations.sql` dans
  Supabase → **SQL Editor**. Chaque utilisateur ne voit que ses propres conversations.
  Les pièces jointes (images, PDF) ne sont pas conservées, seulement leur nom.
- **Mise à jour de décembre 2026** : après les scripts `conversations` et `abonnements` (voir plus
  bas), exécutez `supabase/migrations/20261227000000_corrections.sql`. Il protège la formule des
  autres utilisateurs, affiche la date de fin d'un abonnement résilié et rend le message décompté
  quand l'assistant échoue. Il peut être relancé sans risque.

- **Paiements** : exécutez aussi `supabase/migrations/20261228000000_droits_paiements.sql`, qui autorise le serveur à
  enregistrer les abonnements. Sans lui, le paiement affiche « permission denied for table subscriptions ».

### Activer « Continuer avec Google »

1. [Google Cloud](https://console.cloud.google.com) → **API et services → Écran de consentement
   OAuth** : type « Externe », nom de l'application, votre e-mail, puis **publiez l'application**
   (en mode test, seuls les comptes que vous listez peuvent se connecter).
2. **Identifiants → Créer → ID client OAuth → Application Web** :
   - Origine JavaScript autorisée : `https://goldingpigeon.github.io`
   - URI de redirection autorisé : `https://<projet>.supabase.co/auth/v1/callback`
3. Supabase → **Authentication → Sign In / Providers → Google** : activez, puis collez l'ID client
   et le code secret.
4. Supabase → **Authentication → URL Configuration** : *Site URL* et *Redirect URLs* contiennent
   `https://goldingpigeon.github.io/analyseFR/` (et `http://localhost:5173/` pour le développement).

Le site détecte seul si Google est activé ; rien à changer dans le code.

## Abonnements (Gratuit / Pro / Max)

| | Gratuit | Pro (5 €/mois) | Max (15 €/mois) |
|---|---|---|---|
| Messages à l'assistant | 10 / jour | 100 / jour | illimités (1 000 / jour) |
| Récupération automatique des permis | — | par commune | communes et départements |
| Téléchargements Excel / PDF / Word depuis le chat | — | ✓ | ✓ |

1. Supabase → **SQL Editor** : exécutez `supabase/migrations/20261129000000_abonnements.sql`,
   puis la ligne indiquée tout en bas pour vous déclarer administrateur (avec votre adresse).
2. Menu du compte → **Administration** : offrez Pro ou Max à une adresse e-mail.
3. Paiements (Stripe) :
   - Stripe → Développeurs → Clés API : copiez la **clé secrète** du mode test (`sk_test_…`).
   - GitHub → **Settings → Secrets and variables → Actions → Secrets** : ajoutez-la sous le nom `STRIPE_SECRET_KEY`.
   - GitHub → **Actions → Configurer Stripe → Run workflow**. Il crée les produits Pro (5 €) et Max (15 €), les
     notifications et l'espace client, puis enregistre les secrets dans Supabase.
   - Essai sur le site : carte `4242 4242 4242 4242`, une date future et n'importe quel code.
   - Passage en réel : activez votre compte Stripe, remplacez `STRIPE_SECRET_KEY` par la clé `sk_live_…`, relancez le workflow.
   Tant que ces secrets manquent, les boutons « Choisir Pro / Max » indiquent « bientôt disponible ».

## Où trouver les fichiers

Sur data.gouv.fr, cherchez « Liste des permis de construire et autres autorisations
d'urbanisme » (données publiées via DiDo, ministère de la Transition écologique).
Téléchargez les fichiers CSV qui vous intéressent puis déposez-les dans l'application.

## Ce que l'assistant sait calculer

Il dispose d'outils exécutés par le serveur (`supabase/functions/assistant/outils.ts`) : communes (rayon, population, superficie,
altitude, intercommunalité), distances, statistiques officielles de permis, calculs exacts, dates et Wikipédia. Rien à configurer.
La liste des communes se met à jour une fois par an avec `scripts/communes.mjs`.

## Pages légales

Mentions légales, CGV, confidentialité et résiliation : `?page=mentions`, `?page=cgv`, `?page=confidentialite`, `?page=resilier`.
L'identité du vendeur se remplit dans `src/lib/editeur.ts` (ce qui manque s'affiche « à compléter »). À chaque changement des
CGV, modifiez `VERSION_CGV` : la version acceptée est enregistrée avec l'abonnement.

La rétractation (14 jours) rembourse tout et arrête l'abonnement automatiquement (`supabase/functions/stripe-retractation`).
Activez dans Stripe l'envoi des e-mails de paiement et de remboursement aux clients.

## Carte de France

La carte en relief lit `src/lib/carte.json` : nombre de permis créant des logements par département depuis
janvier 2026 (Sitadel, édition de novembre 2026). Contours : IGN Admin Express, via
[france-geojson](https://github.com/gregoiredavid/france-geojson). Ces chiffres sont fixes : ils changent quand on met le fichier à jour.

## Technique

Vite · React · TypeScript · Tailwind CSS · Framer Motion · PapaParse · SheetJS ·
@tanstack/react-virtual. Lecture et filtrage dans un Web Worker
(`src/worker/parser.worker.ts`).

Les animations respectent le réglage système « réduire les animations ».
