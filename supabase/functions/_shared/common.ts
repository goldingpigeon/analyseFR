// Outils partagés par les fonctions Supabase.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.119.2';

export const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, stripe-signature',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** Nettoie une valeur collée avec des espaces, retours à la ligne ou guillemets autour. */
export const clean = (v: string | null | undefined) =>
  (v ?? '').trim().replace(/^["'`]+|["'`]+$/g, '').replace(/[^\x21-\x7E]/g, '');

export type Plan = 'free' | 'pro' | 'max';
/** Messages à l'assistant par jour (heure de Paris). */
export const LIMITS: Record<Plan, number> = { free: 10, pro: 100, max: 1000 };

/** Utilisateur connecté (vérifié auprès de Supabase), ou null. */
export async function getUser(req: Request): Promise<{ id: string; email: string } | null> {
  const auth = (req.headers.get('Authorization') ?? '').trim();
  const url = clean(Deno.env.get('SUPABASE_URL'));
  const anon = clean(Deno.env.get('SUPABASE_ANON_KEY')) || clean(req.headers.get('apikey'));
  if (!auth.startsWith('Bearer ') || !url) return null;
  try {
    const r = await fetch(`${url}/auth/v1/user`, { headers: { Authorization: auth, apikey: anon } });
    if (!r.ok) return null;
    const u = await r.json();
    return u?.id ? { id: u.id, email: (u.email ?? '').toLowerCase() } : null;
  } catch {
    return null;
  }
}

/** Client avec la clé service (côté serveur uniquement) : contourne les règles d'accès. */
export function admin(): SupabaseClient | null {
  const url = clean(Deno.env.get('SUPABASE_URL'));
  const key = clean(Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'));
  return url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
}

/** Adresse de retour autorisée (évite les redirections vers un autre site). */
export function safeReturnUrl(raw: unknown): string {
  const fallback = clean(Deno.env.get('SITE_URL')) || 'https://goldingpigeon.github.io/analyseFR/';
  try {
    const u = new URL(String(raw ?? ''));
    const ok = u.protocol === 'https:' && (u.hostname.endsWith('.github.io') || u.hostname === new URL(fallback).hostname);
    const local = u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1');
    return ok || local ? `${u.origin}${u.pathname}` : fallback;
  } catch {
    return fallback;
  }
}
