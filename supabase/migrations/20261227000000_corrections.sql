-- Corrections des abonnements. À exécuter une fois APRÈS 20261129000000_abonnements.sql :
-- Supabase → SQL Editor → coller → Run. Peut être relancé sans risque.

-- 1. Résiliation programmée (« se termine le… » au lieu de « renouvelé le… »)
alter table public.subscriptions add column if not exists cancel_at_period_end boolean not null default false;
create index if not exists subscriptions_customer_idx on public.subscriptions (stripe_customer_id);

-- 2. Sécurité : un utilisateur connecté pouvait demander la formule de n'importe quelle adresse e-mail.
--    my_status() et l'assistant (clé service) continuent de fonctionner.
revoke execute on function public.effective_plan(uuid, text) from public, anon, authenticated;
grant execute on function public.effective_plan(uuid, text) to service_role;
grant execute on function public.use_message(uuid) to service_role;

-- 3. Rend un message non abouti (IA indisponible, limite atteinte). Réservé à l'assistant.
create or replace function public.refund_message(uid uuid) returns void
language sql volatile security definer set search_path = public as $$
  update public.usage_daily set messages = greatest(0, messages - 1)
  where user_id = uid and day = (now() at time zone 'Europe/Paris')::date;
$$;
revoke execute on function public.refund_message(uuid) from public, anon, authenticated;
grant execute on function public.refund_message(uuid) to service_role;

-- 4. État pour le site, avec la résiliation programmée
create or replace function public.my_status() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'plan', public.effective_plan(auth.uid(), auth.jwt() ->> 'email'),
    'gift', (select plan from public.gifts where email = lower(coalesce(auth.jwt() ->> 'email', ''))),
    'subscription', (select json_build_object('plan', plan, 'status', status, 'current_period_end', current_period_end,
                                              'cancel_at_period_end', cancel_at_period_end)
                       from public.subscriptions where user_id = auth.uid()),
    'used_today', coalesce((select messages from public.usage_daily
                              where user_id = auth.uid() and day = (now() at time zone 'Europe/Paris')::date), 0),
    'is_admin', public.is_admin()
  );
$$;
revoke execute on function public.my_status() from public, anon;
grant execute on function public.my_status() to authenticated;

notify pgrst, 'reload schema';
