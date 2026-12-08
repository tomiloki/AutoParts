import React from 'react';

export default function LoadMore({ shown, total, hasMore, loading, onLoadMore, noun = 'productos' }) {
  if (!total) return null;

  return (
    <div className="load-more" data-testid="load-more">
      <p className="load-more-count">Mostrando {shown} de {total} {noun}</p>
      {hasMore && (
        <button
          type="button"
          className="btn-secondary"
          onClick={onLoadMore}
          disabled={loading}
          data-testid="load-more-btn"
        >
          {loading ? 'Cargando...' : `Ver más ${noun}`}
        </button>
      )}
    </div>
  );
}
