import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

// Ventana de confirmación propia, en vez del confirm() del navegador. Con `typeToConfirm` hay que
// escribir esa palabra para habilitar el botón: se usa en lo que no se puede deshacer fácilmente.
export function ConfirmDialog({ title, message, confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger, typeToConfirm, onConfirm, onCancel }) {
  const id = useId();
  const dialogRef = useRef(null);
  const [typed, setTyped] = useState('');
  const ready = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.toLowerCase();

  useEffect(() => {
    const previous = document.activeElement;
    const dialog = dialogRef.current;
    // Parte en el campo a escribir o en Cancelar: Enter nunca confirma algo destructivo sin querer.
    (dialog.querySelector('input') || dialog.querySelector('[data-cancel]'))?.focus();
    const { overflow } = document.body.style;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, []);

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onCancel();
      return;
    }
    if (event.key !== 'Tab') return;
    // El foco da vueltas dentro de la ventana mientras está abierta.
    const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const submit = (event) => {
    event.preventDefault();
    if (ready) onConfirm();
  };

  return createPortal(
    <div className="admin-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onCancel()}>
      <form
        ref={dialogRef}
        className="admin-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-message`}
        onKeyDown={onKeyDown}
        onSubmit={submit}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        <div id={`${id}-message`} className="admin-modal-message">{message}</div>
        {typeToConfirm && (
          <label className="admin-field admin-modal-type">
            <span>
              Escribe <strong>{typeToConfirm}</strong> para confirmar
            </span>
            <input
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
          </label>
        )}
        <div className="admin-modal-actions">
          <button type="button" className="btn-secondary" onClick={onCancel} data-cancel>
            {cancelLabel}
          </button>
          <button type="submit" className={danger ? 'btn-primary admin-btn-destroy' : 'btn-primary'} disabled={!ready}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

// const [dialog, confirm] = useConfirm(); … if (!(await confirm({ title, message }))) return;
export function useConfirm() {
  const [request, setRequest] = useState(null);

  const confirm = useCallback((options) => new Promise((resolve) => setRequest({ ...options, resolve })), []);

  const close = (result) => {
    request.resolve(result);
    setRequest(null);
  };

  const { resolve, ...options } = request || {};
  const dialog = request ? <ConfirmDialog {...options} onConfirm={() => close(true)} onCancel={() => close(false)} /> : null;
  return [dialog, confirm];
}
