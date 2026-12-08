/**
 * Cuentas de cliente.
 *
 * El sitio todavía no tiene backend. Toda la interfaz habla con `auth`, que
 * cumple el contrato `AuthProvider`. Hoy `auth` es un proveedor de
 * demostración que guarda las cuentas solo en este navegador. Para pasar a
 * producción se implementa `AuthProvider` contra la API real (Supabase,
 * Firebase, un backend propio...) y se cambia la línea `export const auth`.
 * Ninguna página necesita tocarse.
 */

export type Perfil = 'Médico / Cirujano' | 'Institución de salud' | 'Paciente o familiar';

export interface Account {
  id: string;
  nombre: string;
  email: string;
  doc: string;
  telefono: string;
  perfil: Perfil;
  institucion?: string;
  ciudad?: string;
  createdAt: string;
}

export type SignUpData = Omit<Account, 'id' | 'createdAt'>;
export type ProfilePatch = Partial<Omit<Account, 'id' | 'email' | 'createdAt'>>;

export interface AuthProvider {
  /** 'demo' muestra el aviso de que las cuentas no salen del navegador. */
  readonly mode: 'demo' | 'remote';
  current(): Account | null;
  signUp(data: SignUpData, password: string): Promise<Account>;
  signIn(email: string, password: string, remember: boolean): Promise<Account>;
  signOut(): Promise<void>;
  /** Envía el enlace de recuperación. No revela si el correo existe. */
  requestReset(email: string): Promise<void>;
  updateProfile(patch: ProfilePatch): Promise<Account>;
}

export type AuthErrorCode = 'invalid-credentials' | 'email-in-use' | 'not-signed-in' | 'unavailable';

const MESSAGES: Record<AuthErrorCode, string> = {
  'invalid-credentials': 'Correo o contraseña incorrectos.',
  'email-in-use': 'Ya existe una cuenta con ese correo. Ingresa o recupera tu contraseña.',
  'not-signed-in': 'Tu sesión expiró. Vuelve a ingresar.',
  unavailable: 'No pudimos conectar. Intenta de nuevo en unos minutos.',
};

export class AuthError extends Error {
  constructor(public code: AuthErrorCode) {
    super(MESSAGES[code]);
  }
}

/** Reglas mínimas de contraseña, compartidas por registro y validación. */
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

function emit() {
  window.dispatchEvent(new CustomEvent('auth:change', { detail: auth.current() }));
}

// ---------------------------------------------------------------------------
// Proveedor de demostración (solo este navegador)
// ---------------------------------------------------------------------------

const ACCOUNTS_KEY = 'implanmed:demo-accounts:v1';
const SESSION_KEY = 'implanmed:session:v1';

interface StoredAccount extends Account {
  salt: string;
  hash: string;
}

function readJSON<T>(store: Storage, key: string, fallback: T): T {
  try {
    const raw = store.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(store: Storage, key: string, value: unknown) {
  try {
    store.setItem(key, JSON.stringify(value));
  } catch {
    throw new AuthError('unavailable');
  }
}

async function hash(password: string, salt: string) {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const normalize = (email: string) => email.trim().toLowerCase();
const publicPart = ({ salt: _s, hash: _h, ...account }: StoredAccount): Account => account;

const demoProvider: AuthProvider = {
  mode: 'demo',

  current() {
    const id =
      readJSON<string | null>(sessionStorage, SESSION_KEY, null) ??
      readJSON<string | null>(localStorage, SESSION_KEY, null);
    if (!id) return null;
    const found = readJSON<StoredAccount[]>(localStorage, ACCOUNTS_KEY, []).find((a) => a.id === id);
    return found ? publicPart(found) : null;
  },

  async signUp(data, password) {
    const accounts = readJSON<StoredAccount[]>(localStorage, ACCOUNTS_KEY, []);
    const email = normalize(data.email);
    if (accounts.some((a) => a.email === email)) throw new AuthError('email-in-use');
    const salt = crypto.randomUUID();
    const account: StoredAccount = {
      ...data,
      email,
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      salt,
      hash: await hash(password, salt),
    };
    writeJSON(localStorage, ACCOUNTS_KEY, [...accounts, account]);
    writeJSON(sessionStorage, SESSION_KEY, account.id);
    emit();
    return publicPart(account);
  },

  async signIn(email, password, remember) {
    const found = readJSON<StoredAccount[]>(localStorage, ACCOUNTS_KEY, []).find(
      (a) => a.email === normalize(email),
    );
    if (!found || (await hash(password, found.salt)) !== found.hash) throw new AuthError('invalid-credentials');
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    writeJSON(remember ? localStorage : sessionStorage, SESSION_KEY, found.id);
    emit();
    return publicPart(found);
  },

  async signOut() {
    sessionStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    emit();
  },

  async requestReset() {
    // Sin backend no hay correo que enviar; la página explica el modo demo.
  },

  async updateProfile(patch) {
    const me = this.current();
    if (!me) throw new AuthError('not-signed-in');
    const accounts = readJSON<StoredAccount[]>(localStorage, ACCOUNTS_KEY, []);
    const i = accounts.findIndex((a) => a.id === me.id);
    accounts[i] = { ...accounts[i], ...patch };
    writeJSON(localStorage, ACCOUNTS_KEY, accounts);
    emit();
    return publicPart(accounts[i]);
  },
};

export const auth: AuthProvider = demoProvider;

/** Destino seguro tras ingresar: solo rutas internas del sitio. */
export function nextPath(fallback: string) {
  const next = new URLSearchParams(location.search).get('next') ?? '';
  return next.startsWith('/') && !next.startsWith('//') ? next : fallback;
}

/** Iniciales para el avatar de la navbar. */
export function initials(nombre: string) {
  return nombre
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');
}

// El módulo también se importa al compilar (constantes de contraseña): solo escuchar en el navegador.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === SESSION_KEY || e.key === ACCOUNTS_KEY) emit();
  });
}
