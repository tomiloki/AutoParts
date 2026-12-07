import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Search } from 'lucide-react';

import CatalogResults from '../components/CatalogResults';
import CategorySidebar from '../components/CategorySidebar';
import { usePaginatedProducts } from '../hooks/usePaginatedProducts';
import { getCategories } from '../services/categoryService';
import '../styles/catalog.css';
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
  const paginated = usePaginatedProducts(filters);

  return (
    <main className="page-shell catalog-page fade-in-up">
      <nav className="breadcrumb" aria-label="Ruta de navegación">
        <Link to="/">Inicio</Link>
        <span aria-hidden="true">/</span>
        <span>Canal B2B</span>
      </nav>

      <div className="b2b-notice">
        <strong>Canal mayorista.</strong> Los precios son netos con descuento de distribuidor; el IVA se suma al pagar.
      </div>

      <div className="catalog-layout">
        <CategorySidebar categories={categories} selected={selectedCategory} onSelect={setSelectedCategory} />

        <section className="catalog-main" aria-labelledby="b2b-title">
          <header className="catalog-header">
            <h1 id="b2b-title">Catálogo B2B</h1>
            <p className="catalog-count" aria-live="polite">
              {paginated.loading ? 'Cargando…' : `${paginated.count} ${paginated.count === 1 ? 'producto' : 'productos'}`}
            </p>
          </header>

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

          <CatalogResults {...paginated} emptyText="No hay resultados para este filtro." />
        </section>
      </div>
    </main>
  );
}
