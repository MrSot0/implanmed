/**
 * Sesión del área privada. El layout y cada página importan `session`: es la misma
 * promesa, así que la sesión se valida una sola vez por carga de página.
 * Si no hay sesión (o el rol no alcanza), redirige y la promesa nunca se resuelve.
 */
import { auth, isStaff, type Account } from './auth';
import { url } from '../data/url';

const never = new Promise<never>(() => {});

async function init(): Promise<Account> {
  const root = document.querySelector<HTMLElement>('[data-app-root]');
  const me = await auth.refresh().catch(() => null);
  if (!me) {
    location.replace(`${url('/cuenta/ingresar')}?next=${encodeURIComponent(location.pathname + location.search)}`);
    return never;
  }
  if (root?.dataset.staffOnly === 'true' && !isStaff(me)) {
    location.replace(url('/cuenta'));
    return never;
  }
  return me;
}

export const session = init();
