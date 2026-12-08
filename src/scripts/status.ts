import { STATUS_LABEL, type OrderStatus, type RemoteOrder } from './auth';

// Clases literales para que Tailwind las detecte.
export const STATUS_CLASS: Record<OrderStatus, string> = {
  recibido: 'bg-azul-suave text-azul-texto',
  cotizado: 'bg-amarillo-suave text-amarillo-texto',
  aprobado: 'bg-verde-suave text-verde-texto',
  programado: 'bg-lila text-morado-oscuro',
  entregado: 'bg-slate-100 text-slate-700',
  cancelado: 'bg-coral-suave text-coral-texto',
};

export function renderStatus(status: OrderStatus) {
  const span = document.createElement('span');
  span.className = `rounded-full px-2.5 py-0.5 text-[0.72rem] font-bold ${STATUS_CLASS[status]}`;
  span.textContent = STATUS_LABEL[status];
  return span;
}

const dateFmt = new Intl.DateTimeFormat('es-VE', { day: 'numeric', month: 'short', year: 'numeric' });

/** Fila de una solicitud en la cuenta del cliente. */
export function renderOrderRow(o: RemoteOrder, variantLabel: (v: Record<string, string>) => string) {
  const li = document.createElement('li');
  li.className = 'flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-5 py-4 sm:px-6';
  const units = o.items.reduce((n, i) => n + i.qty, 0);
  const summary = o.items
    .slice(0, 2)
    .map((i) => {
      const v = variantLabel(i.variant);
      return `${i.qty} × ${i.title}${v ? ` (${v})` : ''}`;
    })
    .join(', ');
  const rest = o.items.length > 2 ? ` y ${o.items.length - 2} más` : '';
  const head = document.createElement('div');
  head.className = 'flex flex-wrap items-center gap-3';
  const code = document.createElement('strong');
  code.className = 'font-mono text-[0.9rem] text-morado';
  code.textContent = o.code;
  head.append(code, renderStatus(o.status));
  const date = document.createElement('span');
  date.className = 'text-[0.82rem] text-slate-500';
  date.textContent = `${dateFmt.format(new Date(o.created_at))} · ${units} ${units === 1 ? 'unidad' : 'unidades'}`;
  const detail = document.createElement('p');
  detail.className = 'w-full text-[0.86rem] text-slate-600';
  detail.textContent = summary + rest;
  li.append(head, date, detail);
  return li;
}
