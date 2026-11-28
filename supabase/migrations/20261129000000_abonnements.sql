-- Abonnements Free / Pro / Max, abonnements offerts, administrateurs et compteur de messages.
-- À exécuter une fois : Supabase → SQL Editor → coller → Run.
-- Seules les fonctions Supabase (clé service, côté serveur) modifient les abonnements et les compteurs.

-- 1. Abonnements payés (mis à jour par Stripe via la fonction « stripe-webhook »)
create table if not exists public.subscriptions (
  user_id                uuid primary key references auth.users (id) on delete cascade,
  plan                   text not null check (plan in ('pro', 'max')),
  status                 text not null,                -- active, trialing, past_due, canceled, …
  stripe_customer_id     text,
  stripe_subscription_id text,
  current_period_end     timestamptz,
  updated_at             timestamptz not null default now()
);

-- 2. Abonnements offerts (par adresse e-mail, gérés depuis la page Admin)
create table if not exists public.gifts (
  email      text primary key check (email = lower(email)),
  plan       text not null check (plan in ('pro', 'max')),
  note       text,
  created_at timestamptz not null default now()
);

-- 3. Administrateurs (à remplir à la main, voir tout en bas)
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- 4. Messages envoyés à l'assistant, par jour (heure de Paris)
create table if not exists public.usage_daily (
  user_id  uuid not null references auth.users (id) on delete cascade,
  day      date not null,
  messages integer not null default 0,
  primary key (user_id, day)
);

alter table public.subscriptions enable row level security;
alter table public.gifts enable row level security;
alter table public.admins enable row level security;
alter table public.usage_daily enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

drop policy if exists "subscriptions: lecture de la sienne" on public.subscriptions;
create policy "subscriptions: lecture de la sienne" on public.subscriptions
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "usage: lecture du sien" on public.usage_daily;
create policy "usage: lecture du sien" on public.usage_daily
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "admins: lecture de soi" on public.admins;
create policy "admins: lecture de soi" on public.admins
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists "gifts: administrateurs" on public.gifts;
create policy "gifts: administrateurs" on public.gifts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant usage on schema public to authenticated;
grant select on public.subscriptions, public.usage_daily, public.admins to authenticated;
grant select, insert, update, delete on public.gifts to authenticated;

-- Formule effective : la meilleure entre l'abonnement payé (actif) et l'abonnement offert.
create or replace function public.effective_plan(uid uuid, mail text) returns text
language sql stable security definer set search_path = public as $$
  with p as (
    select plan from public.subscriptions
      where user_id = uid
        and status in ('active', 'trialing', 'past_due')
        and (current_period_end is null or current_period_end > now() - interval '3 days')
    union all
    select plan from public.gifts where email = lower(coalesce(mail, ''))
  )
  select coalesce(
    (select plan from p order by case plan when 'max' then 2 when 'pro' then 1 else 0 end desc limit 1),
    'free'
  );
$$;

-- État pour le site : formule, origine, messages utilisés aujourd'hui, administrateur ?
create or replace function public.my_status() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'plan', public.effective_plan(auth.uid(), auth.jwt() ->> 'email'),
    'gift', (select plan from public.gifts where email = lower(coalesce(auth.jwt() ->> 'email', ''))),
    'subscription', (select json_build_object('plan', plan, 'status', status, 'current_period_end', current_period_end)
                       from public.subscriptions where user_id = auth.uid()),
    'used_today', coalesce((select messages from public.usage_daily
                              where user_id = auth.uid() and day = (now() at time zone 'Europe/Paris')::date), 0),
    'is_admin', public.is_admin()
  );
$$;
grant execute on function public.my_status() to authenticated;

-- Compte un message (appelé par l'assistant avec la clé service) et renvoie le total du jour.
create or replace function public.use_message(uid uuid) returns integer
language sql volatile security definer set search_path = public as $$
  insert into public.usage_daily (user_id, day, messages)
  values (uid, (now() at time zone 'Europe/Paris')::date, 1)
  on conflict (user_id, day) do update set messages = public.usage_daily.messages + 1
  returning messages;
$$;
revoke execute on function public.use_message(uuid) from public, anon, authenticated;
revoke execute on function public.effective_plan(uuid, text) from public, anon;
grant execute on function public.effective_plan(uuid, text) to authenticated;

notify pgrst, 'reload schema';

-- ─────────────────────────────────────────────────────────────────────────────
-- DERNIÈRE ÉTAPE (une seule fois) : devenir administrateur.
-- Remplacez l'adresse ci-dessous par la VÔTRE (celle de votre compte sur le site), puis exécutez cette ligne seule :
--
--   insert into public.admins (user_id) select id from auth.users where email = 'votre-adresse@exemple.fr';
-- ─────────────────────────────────────────────────────────────────────────────
