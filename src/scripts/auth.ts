/**
 * Cuentas de cliente y equipo interno, sobre Supabase (Auth + Postgres con RLS).
 *
 * Roles (columna profiles.role):
 *  - usuario: su perfil y sus solicitudes.
 *  - soporte: además ve a todos los clientes y gestiona el estado de las solicitudes.
 *  - admin:   además asigna roles y elimina solicitudes.
 * Los permisos los aplica la base de datos; la interfaz solo oculta lo que no corresponde.
 *
 * `auth.current()` es síncrono: lee una copia del perfil guardada en el navegador para
 * pintar la navbar sin cargar el cliente de Supabase. Las páginas privadas llaman a
 * `auth.refresh()`, que valida la sesión contra el servidor.
 */
import { supabase } from './supabase';
import type { CartItem } from './cart';
import { url } from '../data/url';

export type Role = 'admin' | 'soporte' | 'usuario';
export type Perfil = 'Médico / Cirujano' | 'Institución de salud' | 'Paciente o familiar';
export type OrderStatus = 'recibido' | 'cotizado' | 'aprobado' | 'programado' | 'entregado' | 'cancelado';

export const ROLE_LABEL: Record<Role, string> = { admin: 'Administrador', soporte: 'Soporte', usuario: 'Cliente' };
export const STATUS_LABEL: Record<OrderStatus, string> = {
  recibido: 'Recibida',
  cotizado: 'Cotizada',
  aprobado: 'Aprobada',
  programado: 'Programada',
  entregado: 'Entregada',
  cancelado: 'Cancelada',
};

export interface Account {
  id: string;
  email: string;
  nombre: string;
  doc: string;
  telefono: string;
  perfil: Perfil;
  institucion?: string | null;
  ciudad?: string | null;
  role: Role;
  created_at: string;
}

export interface RemoteOrder {
  id: string;
  code: string;
  user_id: string | null;
  customer: Record<string, string>;
  items: CartItem[];
  status: OrderStatus;
  notas_internas: string | null;
  created_at: string;
  updated_at: string;
}

export type SignUpData = Pick<Account, 'nombre' | 'email' | 'doc' | 'telefono' | 'perfil' | 'institucion' | 'ciudad'>;
export type ProfilePatch = Partial<Pick<Account, 'nombre' | 'doc' | 'telefono' | 'perfil' | 'institucion' | 'ciudad'>>;

export type AuthErrorCode =
  | 'invalid-credentials'
  | 'email-not-confirmed'
  | 'email-in-use'
  | 'weak-password'
  | 'rate-limit'
  | 'email-disabled'
  | 'same-password'
  | 'not-signed-in'
  | 'forbidden'
  | 'unavailable';

const MESSAGES: Record<AuthErrorCode, string> = {
  'invalid-credentials': 'Correo o contraseña incorrectos.',
  'email-not-confirmed': 'Aún no confirmas tu correo. Abre el enlace que te enviamos al registrarte.',
  'email-in-use': 'Ya existe una cuenta con ese correo. Ingresa o recupera tu contraseña.',
  'weak-password': 'La contraseña es muy débil o aparece en filtraciones conocidas. Elige otra.',
  'rate-limit': 'Demasiados intentos seguidos. Espera unos minutos y vuelve a intentar.',
  'email-disabled': 'Por ahora no podemos enviar correos de confirmación. Escríbenos por WhatsApp y activamos tu cuenta.',
  'same-password': 'La contraseña nueva debe ser distinta de la actual.',
  'not-signed-in': 'Tu sesión expiró. Vuelve a ingresar.',
  forbidden: 'No tienes permiso para esta acción.',
  unavailable: 'No pudimos conectar. Revisa tu conexión e intenta de nuevo.',
};

export class AuthError extends Error {
  constructor(public code: AuthErrorCode) {
    super(MESSAGES[code]);
  }
}

/** Traduce errores de Supabase (Auth y PostgREST) a mensajes para el cliente. */
function fail(err: { code?: string; status?: number; message?: string } | null): never {
  const code = err?.code ?? '';
  const map: Record<string, AuthErrorCode> = {
    invalid_credentials: 'invalid-credentials',
    email_not_confirmed: 'email-not-confirmed',
    user_already_exists: 'email-in-use',
    email_exists: 'email-in-use',
    weak_password: 'weak-password',
    over_email_send_rate_limit: 'rate-limit',
    over_request_rate_limit: 'rate-limit',
    email_address_not_authorized: 'email-disabled',
    same_password: 'same-password',
    reauthentication_needed: 'not-signed-in',
    '42501': 'forbidden',
    PGRST301: 'not-signed-in',
  };
  if (map[code]) throw new AuthError(map[code]);
  if (err?.status === 429) throw new AuthError('rate-limit');
  if (err?.status === 401) throw new AuthError('not-signed-in');
  throw new AuthError('unavailable');
}

// --- Contraseñas -------------------------------------------------------------
export const PASSWORD_MIN = 8;
export function passwordScore(pw: string) {
  let score = 0;
  if (pw.length >= PASSWORD_MIN) score++;
  if (/[a-zA-Z]/.test(pw) && /\d/.test(pw)) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (pw.length >= 12 || /[^a-zA-Z0-9]/.test(pw)) score++;
  return score; // 0..4
}
export function passwordProblem(pw: string) {
  if (pw.length < PASSWORD_MIN) return `La contraseña debe tener al menos ${PASSWORD_MIN} caracteres.`;
  if (!/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return 'La contraseña debe combinar letras y números.';
  return '';
}

// --- Copia local del perfil -------------------------------------------------
const CACHE_KEY = 'implanmed:account:v1';

function readCache(): Account | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    return raw ? (JSON.parse(raw) as Account) : null;
  } catch {
    return null;
  }
}

function setCache(account: Account | null) {
  try {
    if (account) localStorage.setItem(CACHE_KEY, JSON.stringify(account));
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    /* almacenamiento bloqueado: la navbar simplemente no muestra la sesión */
  }
  window.dispatchEvent(new CustomEvent('auth:change', { detail: account }));
}

const absolute = (path: string) => new URL(url(path), location.origin).href;
const PROFILE_COLUMNS = 'id, email, nombre, doc, telefono, perfil, institucion, ciudad, role, created_at';

async function loadProfile(userId: string) {
  const sb = await supabase();
  const { data, error } = await sb.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).single();
  if (error) fail(error);
  setCache(data as Account);
  return data as Account;
}

async function requireUserId() {
  const sb = await supabase();
  const { data } = await sb.auth.getUser();
  if (!data.user) {
    setCache(null);
    throw new AuthError('not-signed-in');
  }
  return data.user.id;
}

export const auth = {
  current: readCache,

  /** Valida la sesión con el servidor y actualiza la copia local. */
  async refresh(): Promise<Account | null> {
    const sb = await supabase();
    const { data, error } = await sb.auth.getUser();
    if (error || !data.user) {
      setCache(null);
      return null;
    }
    return loadProfile(data.user.id);
  },

  /** Devuelve la cuenta si quedó con sesión, o null si debe confirmar el correo. */
  async signUp(data: SignUpData, password: string): Promise<Account | null> {
    const sb = await supabase();
    const { data: res, error } = await sb.auth.signUp({
      email: data.email.trim().toLowerCase(),
      password,
      options: {
        emailRedirectTo: absolute('/cuenta?bienvenida=1'),
        data: { ...data, email: undefined },
      },
    });
    if (error) fail(error);
    if (!res.session || !res.user) return null;
    return loadProfile(res.user.id);
  },

  async signIn(email: string, password: string): Promise<Account> {
    const sb = await supabase();
    const { data, error } = await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    if (error) fail(error);
    return loadProfile(data.user.id);
  },

  async signOut() {
    const sb = await supabase();
    await sb.auth.signOut();
    setCache(null);
  },

  /** Envía el enlace de recuperación. No revela si el correo existe. */
  async requestReset(email: string) {
    const sb = await supabase();
    const { error } = await sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: absolute('/cuenta/nueva-clave'),
    });
    if (error) fail(error);
  },

  async resendConfirmation(email: string) {
    const sb = await supabase();
    const { error } = await sb.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: absolute('/cuenta?bienvenida=1') },
    });
    if (error) fail(error);
  },

  async updatePassword(password: string) {
    const sb = await supabase();
    const { error } = await sb.auth.updateUser({ password });
    if (error) fail(error);
  },

  async updateProfile(patch: ProfilePatch): Promise<Account> {
    const id = await requireUserId();
    const sb = await supabase();
    const { error } = await sb.from('profiles').update(patch).eq('id', id);
    if (error) fail(error);
    return loadProfile(id);
  },

  async myOrders(): Promise<RemoteOrder[]> {
    const id = await requireUserId();
    const sb = await supabase();
    const { data, error } = await sb
      .from('orders')
      .select('*')
      .eq('user_id', id)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) fail(error);
    return data as RemoteOrder[];
  },

  async createOrder(order: { code: string; customer: Record<string, string>; items: CartItem[] }) {
    const sb = await supabase();
    const { error } = await sb.from('orders').insert(order);
    if (error) fail(error);
  },
};

/** Funciones del equipo interno. La base rechaza a quien no tenga el rol. */
export const staff = {
  async orders(status?: OrderStatus): Promise<(RemoteOrder & { profile: Pick<Account, 'nombre' | 'email'> | null })[]> {
    const sb = await supabase();
    let q = sb
      .from('orders')
      .select('*, profile:profiles(nombre, email)')
      .order('created_at', { ascending: false })
      .limit(200);
    if (status) q = q.eq('status', status);
    const { data, error } = await q;
    if (error) fail(error);
    return data as never;
  },

  async updateOrder(id: string, patch: { status?: OrderStatus; notas_internas?: string | null }) {
    const sb = await supabase();
    const { error } = await sb.from('orders').update(patch).eq('id', id);
    if (error) fail(error);
  },

  async deleteOrder(id: string) {
    const sb = await supabase();
    const { error } = await sb.from('orders').delete().eq('id', id);
    if (error) fail(error);
  },

  async users(): Promise<Account[]> {
    const sb = await supabase();
    const { data, error } = await sb.from('profiles').select(PROFILE_COLUMNS).order('created_at', { ascending: false });
    if (error) fail(error);
    return data as Account[];
  },

  async setRole(userId: string, role: Role) {
    const sb = await supabase();
    const { error } = await sb.rpc('set_user_role', { target: userId, new_role: role });
    if (error) fail(error);
  },
};

export const isStaff = (a: Account | null) => a?.role === 'admin' || a?.role === 'soporte';

/** Destino seguro tras ingresar: solo rutas internas del sitio. */
export function nextPath(fallback: string) {
  const next = new URLSearchParams(location.search).get('next') ?? '';
  return next.startsWith('/') && !next.startsWith('//') ? next : fallback;
}

export function initials(nombre: string) {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

// La sesión puede cambiar en otra pestaña: mantener la navbar al día.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === CACHE_KEY) window.dispatchEvent(new CustomEvent('auth:change', { detail: readCache() }));
  });
}
