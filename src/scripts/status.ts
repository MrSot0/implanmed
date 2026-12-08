import { STATUS_LABEL, type OrderStatus } from './auth';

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
