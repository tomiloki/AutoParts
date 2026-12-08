import React from 'react';

import LoadMore from './LoadMore';
import ProductCard from './ProductCard';

/** Grilla de productos con estados de carga, error y vacío. Recibe lo que entrega usePaginatedProducts. */
export default function CatalogResults({
  products, count, hasMore, loading, loadingMore, error, loadMore, retry, emptyText,
}) {
  if (loading) {
    return (
      <div className="product-grid" aria-hidden="true">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="catalog-skeleton-card skeleton" />
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="state-panel error" role="status">
        <p>{error}</p>
        <button type="button" className="btn-secondary" onClick={retry}>
          Reintentar
        </button>
      </div>
    );
  }

  if (products.length === 0) {
    return <p className="state-panel">{emptyText}</p>;
  }

  return (
    <>
      <div className="product-grid" data-testid="catalog-grid">
        {products.map((product) => (
          <ProductCard key={product.id} product={product} />
        ))}
      </div>
      <LoadMore shown={products.length} total={count} hasMore={hasMore} loading={loadingMore} onLoadMore={loadMore} />
    </>
  );
}
