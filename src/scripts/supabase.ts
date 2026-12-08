import type { SupabaseClient } from '@supabase/supabase-js';

// Valores públicos por diseño: la clave "publishable" solo permite lo que las
// políticas RLS de la base autorizan. Se pueden sobrescribir con variables de entorno.
const SUPABASE_URL = import.meta.env.PUBLIC_SUPABASE_URL || 'https://fxwboosshoobtizsgijk.supabase.co';
const SUPABASE_KEY = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_62Y1wot4RDcx5bCm5libXQ_wiR-SIdL';

let client: Promise<SupabaseClient> | null = null;

/** El cliente se carga bajo demanda para no sumar peso a las páginas que no lo usan. */
export function supabase() {
  client ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    }),
  );
  return client;
}
