import { useEffect, useState } from 'react';
import { PLANS, usePlan, withdrawal, type Withdrawal } from '../lib/plan';
import { saveBlob } from '../lib/export';

const jour = (iso: string) => new Date(iso).toLocaleDateString('fr-FR');

/** Droit de rétractation : visible dans les paramètres pendant les 14 jours qui suivent la souscription. */
export function WithdrawalSection({ nom }: { nom: string }) {
  const { refresh } = usePlan();
  const [w, setW] = useState<Withdrawal | null>(null);
  const [step, setStep] = useState<'closed' | 'form' | 'busy' | 'done'>('closed');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    withdrawal('etat').then((r) => alive && r.open && setW(r));
    return () => {
      alive = false;
    };
  }, []);
  if (!w?.plan) return null;

  const confirm = async () => {
    setStep('busy');
    setError(null);
    const r = await withdrawal('confirmer');
    if (!r.done) {
      setError(r.error ?? 'La demande n’a pas abouti. Réessayez dans un instant.');
      setStep('form');
      return;
    }
    setW({ ...w, ...r });
    setStep('done');
    refresh();
  };
  const receipt = () =>
    [
      'ACCUSÉ DE RÉCEPTION DE RÉTRACTATION',
      '',
      `Reçue le ${new Date(w.at!).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'long', timeZone: 'Europe/Paris' })}`,
      `Nom : ${nom}`,
      `E-mail : ${w.email}`,
      `Contrat : abonnement analyseFR ${PLANS[w.plan!].name}, souscrit le ${jour(w.since!)}`,
      `Référence : ${w.reference}`,
      'Déclaration : « Je renonce à ce contrat. »',
      `Remboursement lancé : ${((w.refunded ?? 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}`,
    ].join('\r\n');

  return (
    <div className="border-b border-line py-6">
      <h3 className="text-base font-medium text-white">Droit de rétractation</h3>
      {step === 'done' ? (
        <div role="status">
          <p className="mt-2 text-sm leading-6 text-fg">
            C’est fait : votre abonnement est arrêté et le remboursement de {((w.refunded ?? 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })} est lancé sur votre carte. Gardez votre accusé de réception.
          </p>
          <button type="button" className="btn btn-primary mt-3" onClick={() => saveBlob(new Blob(['\uFEFF', receipt()], { type: 'text/plain;charset=utf-8' }), 'accuse-retractation.txt')}>
            Télécharger l’accusé de réception
          </button>
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm text-muted">Jusqu’au {jour(w.until!)}, vous pouvez changer d’avis et être remboursé en totalité. L’abonnement s’arrête aussitôt.</p>
          {step === 'closed' ? (
            <button type="button" className="btn btn-ghost mt-4" onClick={() => setStep('form')}>
              Renoncer au contrat ici
            </button>
          ) : (
            <div className="note mt-4">
              <p>
                {nom}, {w.email}
                <br />
                Abonnement {PLANS[w.plan].name}, souscrit le {jour(w.since!)}
                <br />« Je renonce à ce contrat. »
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className="btn btn-danger" disabled={step === 'busy'} onClick={confirm}>
                  {step === 'busy' ? 'Enregistrement…' : 'Confirmer la rétractation'}
                </button>
                <button type="button" className="btn btn-quiet" disabled={step === 'busy'} onClick={() => setStep('closed')}>
                  Garder mon abonnement
                </button>
              </div>
            </div>
          )}
          {error && <p role="alert" className="alert mt-3">{error}</p>}
        </>
      )}
    </div>
  );
}
