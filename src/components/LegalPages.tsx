import type { ReactNode } from 'react';
import { EDITEUR, FRANCHISE_TVA, LEGAL_PRET, VERSION_CGV } from '../lib/editeur';
import { PLANS } from '../lib/plan';
import { Logo } from './Logo';

export const LEGAL = {
  mentions: 'Mentions légales',
  cgv: 'Conditions générales de vente',
  confidentialite: 'Confidentialité',
  resilier: 'Résilier ou se rétracter',
} as const;
export type LegalId = keyof typeof LEGAL;

/** Page demandée dans l'adresse (?page=cgv), ou null. */
export function legalPage(): LegalId | null {
  const p = new URLSearchParams(window.location.search).get('page');
  return LEGAL_PRET && p && Object.hasOwn(LEGAL, p) ? (p as LegalId) : null;
}

/** Liens de bas de page, présents partout sur le site. */
export function LegalLinks({ className = '' }: { className?: string }) {
  if (!LEGAL_PRET) return null;
  return (
    <nav aria-label="Informations légales" className={`flex flex-wrap gap-x-5 gap-y-2 ${className}`}>
      {(Object.keys(LEGAL) as LegalId[]).map((id) => (
        <a key={id} href={`?page=${id}`} className="hover:text-white">
          {LEGAL[id]}
        </a>
      ))}
    </nav>
  );
}

const V = ({ k }: { k: keyof typeof EDITEUR }) => (EDITEUR[k] ? <>{EDITEUR[k]}</> : <mark className="rounded bg-danger/20 px-1.5 text-danger">à compléter</mark>);
const Mail = () => (EDITEUR.email ? <a href={`mailto:${EDITEUR.email}`}>{EDITEUR.email}</a> : <V k="email" />);
const S = ({ t, children }: { t: string; children: ReactNode }) => (
  <section>
    <h2>{t}</h2>
    {children}
  </section>
);
const date = new Date(`${VERSION_CGV}T12:00:00Z`).toLocaleDateString('fr-FR', { dateStyle: 'long' });

function Mentions() {
  return (
    <>
      <S t="Éditeur du site">
        <p>
          <V k="nom" />
          <br />
          SIRET : <V k="siret" />
          <br />
          Adresse : <V k="adresse" />
          <br />
          Téléphone : <V k="telephone" />
          <br />
          E-mail : <Mail />
          <br />
          {FRANCHISE_TVA ? 'TVA non applicable, article 293 B du Code général des impôts.' : 'TVA incluse dans les prix affichés.'}
        </p>
        <p>
          Directeur de la publication : <V k="nom" />.
        </p>
      </S>
      <S t="Hébergement">
        <p>Pages du site : GitHub, Inc. (GitHub Pages), 88 Colin P. Kelly Jr. Street, San Francisco, CA 94107, États-Unis, github.com.</p>
        <p>
          Comptes, conversations et fonctions du serveur : Supabase, Inc., supabase.com. Région des données : <V k="regionDonnees" />.
        </p>
      </S>
      <S t="Données et contenus">
        <p>
          Les permis proviennent de la base Sitadel du ministère de la Transition écologique, diffusée sur data.gouv.fr. analyseFR est un service indépendant, sans lien avec le ministère. Les contours de la
          carte viennent de l’IGN (Admin Express). Les populations, superficies et positions des communes viennent de la « Liste des communes de France » (data.gouv.fr, Licence Ouverte 2.0).
        </p>
      </S>
    </>
  );
}

function Cgv() {
  return (
    <>
      <p>Version du {date}. Ces conditions s’appliquent à tout abonnement souscrit sur ce site.</p>
      <S t="1. Vendeur">
        <p>
          <V k="nom" />, SIRET <V k="siret" />, <V k="adresse" />. Contact : <Mail />, <V k="telephone" />.
        </p>
      </S>
      <S t="2. Service">
        <p>analyseFR aide à rechercher, filtrer et analyser les permis de construire publiés par l’État, avec un assistant fondé sur l’intelligence artificielle. Il s’utilise dans un navigateur récent, avec une connexion à internet et un compte.</p>
        <ul>
          <li>
            {PLANS.free.name}, 0 € : {PLANS.free.perks.join(' ; ')}.
          </li>
          <li>
            {PLANS.pro.name}, {PLANS.pro.price} € par mois : {PLANS.pro.perks.join(' ; ')}.
          </li>
          <li>
            {PLANS.max.name}, {PLANS.max.price} € par mois : {PLANS.max.perks.join(' ; ')}. L’usage raisonnable correspond à {PLANS.max.messages} messages par jour.
          </li>
        </ul>
        <p>L’abonnement est réservé aux personnes majeures.</p>
      </S>
      <S t="3. Prix et paiement">
        <p>
          Les prix sont en euros, toutes taxes comprises{FRANCHISE_TVA ? ' (TVA non applicable, article 293 B du Code général des impôts)' : ''}. Le paiement se fait par carte, sur la page sécurisée de Stripe : le vendeur
          n’a jamais accès au numéro de carte. Le premier mois est payé à la commande, puis chaque mois à la même date. Les factures sont disponibles dans l’espace client.
        </p>
      </S>
      <S t="4. Commande">
        <p>Vous choisissez une formule, acceptez ces conditions, vérifiez le montant sur la page de paiement et validez. L’abonnement commence dès la confirmation du paiement, et l’accès est ouvert aussitôt.</p>
      </S>
      <S t="5. Durée et résiliation">
        <p>
          L’abonnement est mensuel, sans engagement, et se renouvelle chaque mois jusqu’à sa résiliation. Vous pouvez le résilier à tout moment depuis la page <a href="?page=resilier">Résilier ou se rétracter</a>. Il s’arrête à la
          fin du mois déjà payé, sans frais ; ce mois n’est pas remboursé, sauf rétractation.
        </p>
        <p>En cas d’échec d’un paiement, l’accès aux fonctions payantes peut être suspendu jusqu’à la régularisation.</p>
      </S>
      <S t="6. Droit de rétractation">
        <p>
          Si vous êtes un consommateur, vous avez 14 jours à compter de la souscription pour changer d’avis, sans donner de motif. En souscrivant, vous demandez que le service commence tout de suite, avant la fin de ce délai. Le
          vendeur vous rembourse malgré cela la totalité des sommes versées.
        </p>
        <p>
          Utilisez le bouton « Renoncer au contrat ici » dans vos paramètres, accessible depuis la page <a href="?page=resilier">Résilier ou se rétracter</a>, ou écrivez à <Mail />. Le remboursement est lancé aussitôt, sur la carte
          utilisée, et au plus tard dans les 14 jours. L’abonnement s’arrête immédiatement.
        </p>
      </S>
      <S t="7. Limites du service">
        <p>
          Les données officielles sont publiées par l’État avec un délai et peuvent contenir des erreurs ou des oublis. Les réponses de l’assistant sont produites automatiquement et peuvent être inexactes : vérifiez-les avant toute
          décision. Le service ne remplace pas un conseil professionnel et peut être interrompu, par exemple pour une maintenance.
        </p>
        <p>Rien dans ces conditions ne réduit les droits que la loi vous donne.</p>
      </S>
      <S t="8. Garantie légale de conformité">
        <p>
          Le consommateur bénéficie de la garantie légale de conformité des services numériques pendant toute la durée de l’abonnement (articles L. 224-25-12 et suivants du Code de la consommation). Si le service n’est pas conforme, il
          peut demander sa mise en conformité et, à défaut, une réduction du prix ou la fin du contrat. Pour l’exercer : <Mail />.
        </p>
      </S>
      <S t="9. Changement de prix ou de conditions">
        <p>Tout changement est annoncé par e-mail au moins 30 jours avant de s’appliquer à un abonnement en cours. Vous pouvez résilier sans frais avant cette date.</p>
      </S>
      <S t="10. Réclamations et médiation">
        <p>
          Écrivez d’abord à <Mail />. Sans solution, le consommateur peut saisir gratuitement le médiateur de la consommation : <V k="mediateur" />, <V k="mediateurSite" />.
        </p>
        <p>Ces conditions sont soumises au droit français. Le consommateur peut saisir le tribunal de son domicile.</p>
      </S>
    </>
  );
}

function Confidentialite() {
  return (
    <>
      <p>Version du {date}.</p>
      <S t="Responsable">
        <p>
          <V k="nom" />, <V k="adresse" />. Pour toute question sur vos données : <Mail />.
        </p>
      </S>
      <S t="Ce qui est enregistré, et pourquoi">
        <ul>
          <li>Compte : e-mail, prénom et mode de connexion (e-mail ou Google), pour vous identifier. Base légale : le contrat.</li>
          <li>Conversations, instructions personnelles et nombre de messages par jour, pour fournir l’assistant et son historique. Base légale : le contrat.</li>
          <li>Abonnement : formule, état, dates et identifiants Stripe. Base légale : le contrat et les obligations comptables. Le numéro de carte reste chez Stripe.</li>
          <li>Journaux techniques des hébergeurs, dont l’adresse IP, pour la sécurité. Base légale : l’intérêt légitime.</li>
        </ul>
      </S>
      <S t="Vos fichiers">
        <p>Les fichiers de permis (CSV, Excel) reconnus sont lus par votre navigateur : seuls des totaux sont envoyés à l’assistant. Les autres fichiers joints (PDF, images, textes, tableaux non reconnus) sont transmis au service d’IA pour répondre, en tout ou en partie. N’envoyez pas de données sensibles.</p>
      </S>
      <S t="Qui reçoit ces données">
        <ul>
          <li>
            Supabase : comptes, conversations et serveur. Région : <V k="regionDonnees" />.
          </li>
          <li>
            Service d’intelligence artificielle : <V k="ia" />, qui reçoit vos messages, votre prénom, vos instructions et les fichiers joints concernés.
          </li>
          <li>Wikipédia et le ministère de la Transition écologique : les mots ou les communes recherchés pour vous répondre, sans rien qui vous identifie.</li>
          <li>Stripe : paiements et factures.</li>
          <li>Google : connexion, seulement si vous choisissez « Continuer avec Google ».</li>
          <li>GitHub : hébergement des pages du site.</li>
        </ul>
        <p>Certains de ces prestataires sont américains. Les transferts hors de l’Union européenne reposent sur les garanties prévues par le RGPD (décision d’adéquation ou clauses contractuelles types). Vos données ne sont ni vendues ni utilisées pour de la publicité.</p>
      </S>
      <S t="Durée de conservation">
        <ul>
          <li>Conversations : jusqu’à ce que vous les supprimiez, ou que vous supprimiez votre compte.</li>
          <li>Compte : jusqu’à sa suppression, dans Paramètres, Compte.</li>
          <li>Factures : 10 ans, comme l’exige la loi.</li>
        </ul>
      </S>
      <S t="Vos droits">
        <p>
          Vous pouvez consulter, corriger, exporter ou effacer vos données, limiter leur utilisation ou vous y opposer. L’export et la suppression se font dans les paramètres ; pour le reste, écrivez à <Mail />. Vous pouvez aussi saisir la{' '}
          <a href="https://www.cnil.fr/fr/plaintes" target="_blank" rel="noopener noreferrer">
            CNIL
          </a>
          .
        </p>
      </S>
      <S t="Cookies">
        <p>Le site n’utilise ni publicité ni mesure d’audience. Il garde seulement dans votre navigateur votre connexion et vos préférences, nécessaires à son fonctionnement.</p>
      </S>
    </>
  );
}

function Resilier() {
  const mail = (sujet: string, corps: string) => (EDITEUR.email ? `mailto:${EDITEUR.email}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}` : undefined);
  return (
    <>
      <S t="Résilier votre contrat">
        <p>À tout moment, sans frais ni motif. L’abonnement s’arrête à la fin du mois déjà payé.</p>
        <p>
          <a href="?compte=abonnement" className="btn btn-primary !no-underline">
            Résilier votre contrat
          </a>
        </p>
      </S>
      <S t="Vous avez souscrit il y a moins de 14 jours ?">
        <p>Vous pouvez aussi changer d’avis : l’abonnement s’arrête tout de suite et vous êtes remboursé en totalité.</p>
        <p>
          <a href="?compte=abonnement" className="btn btn-ghost !no-underline">
            Renoncer au contrat ici
          </a>
        </p>
      </S>
      <S t="Vous n’avez plus accès à votre compte ?">
        <p>
          Écrivez à{' '}
          {EDITEUR.email ? (
            <a href={mail('Résiliation ou rétractation', 'Nom et prénom :\nE-mail du compte :\nFormule (Pro ou Max) :\nJe souhaite : résilier / me rétracter\nDate :\n')}>{EDITEUR.email}</a>
          ) : (
            <V k="email" />
          )}{' '}
          avec votre nom, l’e-mail de votre compte et votre formule. Votre demande sera confirmée par e-mail.
        </p>
      </S>
    </>
  );
}

const PAGES: Record<LegalId, () => ReactNode> = { mentions: Mentions, cgv: Cgv, confidentialite: Confidentialite, resilier: Resilier };

export function LegalPage({ id }: { id: LegalId }) {
  const Page = PAGES[id];
  return (
    <div className="flex min-h-dvh flex-col text-fg">
      <header className="border-b border-line">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="./" aria-label="analyseFR, accueil" className="rounded-lg">
            <Logo />
          </a>
          <a href="./" className="btn btn-ghost btn-sm">
            Retour au site
          </a>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6">
        <h1 className="title text-3xl sm:text-4xl">{LEGAL[id]}</h1>
        <div className="legal mt-8">
          <Page />
        </div>
      </main>
      <footer className="border-t border-line">
        <LegalLinks className="mx-auto max-w-3xl px-4 py-6 text-sm text-muted sm:px-6" />
      </footer>
    </div>
  );
}
