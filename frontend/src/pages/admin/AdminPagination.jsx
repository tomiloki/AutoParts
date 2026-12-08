import React from 'react';

export const PAGE_SIZE = 10;

export function paginate(items, page) {
  const pages = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(Math.max(1, page), pages);
  return {
    current,
    pages,
    items: items.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE),
    from: items.length === 0 ? 0 : (current - 1) * PAGE_SIZE + 1,
    to: Math.min(current * PAGE_SIZE, items.length),
  };
}

export default function AdminPagination({ current, pages, onChange, label }) {
  if (pages <= 1) return null;
  return (
    <nav className="admin-pagination" aria-label={label}>
      <button type="button" className="btn-secondary btn-mini" onClick={() => onChange(current - 1)} disabled={current === 1}>
        Anterior
      </button>
      <span aria-current="page">Página {current} de {pages}</span>
      <button type="button" className="btn-secondary btn-mini" onClick={() => onChange(current + 1)} disabled={current === pages}>
        Siguiente
      </button>
    </nav>
  );
}
