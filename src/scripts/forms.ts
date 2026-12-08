/** Valida con la API nativa y muestra el primer error junto al botón de envío. */
export function validateForm(form: HTMLFormElement) {
  const box = form.querySelector<HTMLElement>('[data-form-error]');
  form.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  const invalid = [...form.querySelectorAll<HTMLInputElement>('input, select, textarea')].filter(
    (el) => !el.checkValidity(),
  );
  if (invalid.length === 0) {
    if (box) box.hidden = true;
    return true;
  }
  invalid.forEach((el) => el.setAttribute('aria-invalid', 'true'));
  const first = invalid[0];
  const label = form.querySelector(`label[for="${first.id}"]`)?.textContent?.replace('*', '').trim() ?? 'Un campo';
  const msg = first.validity.valueMissing
    ? `Falta completar: ${label}.`
    : first.validity.customError
      ? first.validationMessage
      : first.validity.typeMismatch && first.type === 'email'
        ? 'Escribe un correo válido, por ejemplo nombre@dominio.com.'
        : `Revisa el campo: ${label}.`;
  if (box) {
    box.textContent = msg;
    box.hidden = false;
  }
  first.focus();
  return false;
}

/** Muestra un error que no viene de un campo (p. ej. la respuesta del servidor). */
export function showFormError(form: HTMLFormElement, message: string) {
  const box = form.querySelector<HTMLElement>('[data-form-error]');
  if (!box) return;
  box.textContent = message;
  box.hidden = false;
}

/** Desactiva el botón de envío mientras se espera una respuesta. */
export function setBusy(form: HTMLFormElement, busy: boolean, busyText = 'Procesando...') {
  const btn = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  if (!btn) return;
  if (busy) {
    btn.dataset.label = btn.innerHTML;
    btn.textContent = busyText;
  } else if (btn.dataset.label) {
    btn.innerHTML = btn.dataset.label;
  }
  btn.disabled = busy;
  btn.setAttribute('aria-busy', String(busy));
  form.setAttribute('aria-busy', String(busy));
}
