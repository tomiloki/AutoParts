import React, { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';

import LoadMore from '../components/LoadMore';
import ProductCard from '../components/productCard';
import { usePaginatedProducts } from '../hooks/usePaginatedProducts';
import { getCategories } from '../services/categoryService';
import '../styles/b2bCatalog.css';

export default function B2BCatalog() {
  const [categories, setCategories] = useState([]);
  const [selectedCategory, setSelectedCategory] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    getCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  // Espera a que el usuario deje de escribir antes de consultar la API.
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const filters = useMemo(
    () => ({ channel: 'b2b', category: selectedCategory, q: debouncedSearch }),
    [selectedCategory, debouncedSearch]
  );
  const {
    products, count, hasMore, loading, loadingMore, error, loadMore, retry,
  } = usePaginatedProducts(filters);

  return (
    <section className="page-shell b2b-page fade-in-up">
      <header className="b2b-hero">
        <p className="b2b-kicker">Canal Mayorista</p>
        <h1>Catalogo B2B</h1>
        <p>Precios preferenciales para distribuidores con foco en rotacion y volumen.</p>
      </header>

      <div className="b2b-filters">
        <label className="b2b-search" htmlFor="b2b-search">
          <Search size={16} aria-hidden="true" />
          <input
            id="b2b-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar por SKU, nombre o marca"
          />
        </label>

        <select value={selectedCategory} onChange={(event) => setSelectedCategory(event.target.value)}>
          <option value="">Todas las categorias</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="b2b-grid" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="b2b-card skeleton" style={{ minHeight: '290px' }} />
          ))}
        </div>
      ) : error ? (
        <div className="state-panel error" role="status">
          <p>{error}</p>
          <button type="button" className="btn-secondary" onClick={retry}>Reintentar</button>
        </div>
      ) : products.length === 0 ? (
        <p className="state-panel">No hay resultados para este filtro.</p>
      ) : (
        <>
          <div className="b2b-grid">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          <LoadMore
            shown={products.length}
            total={count}
            hasMore={hasMore}
            loading={loadingMore}
            onLoadMore={loadMore}
          />
        </>
      )}
    </section>
  );
}

