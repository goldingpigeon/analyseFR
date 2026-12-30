-- Droits du serveur (paiements Stripe, suppression de compte) sur la table des abonnements.
-- Certains projets Supabase ne les donnent pas automatiquement : « permission denied for table subscriptions ».
-- À exécuter une fois dans Supabase → SQL Editor. Peut être relancé sans risque.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.subscriptions to service_role;

notify pgrst, 'reload schema';
