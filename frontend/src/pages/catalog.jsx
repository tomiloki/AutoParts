import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';

import CatalogResults from '../components/CatalogResults';
import CategorySidebar from '../components/CategorySidebar';
import { useAuth } from '../context/authContext';
import { usePaginatedProducts } from '../hooks/usePaginatedProducts';
import { getCategories } from '../services/categoryService';
import '../styles/catalog.css';

function buildSearchParams({ q, category, offers }) {
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (category) params.set('category', category);
  if (offers) params.set('ofertas', '1');
  return params.toString();
}

export default function Catalog() {
  const [categories, setCategories] = useState([]);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { isLoggedIn, role } = useAuth();
  const hasWholesalePrices = isLoggedIn && (role === 'distributor' || role === 'admin');

  const query = searchParams.get('q') || '';
  const categoryId = searchParams.get('category') || '';
  const offers = searchParams.get('ofertas') === '1';

  const filters = useMemo(
    () => ({ q: query, category: categoryId, ...(offers ? { on_sale: 1 } : {}) }),
    [query, categoryId, offers],
  );
  const paginated = usePaginatedProducts(filters);

  useEffect(() => {
    getCategories().then(setCategories).catch(() => setCategories([]));
  }, []);

  const goTo = (next) => {
    const qs = buildSearchParams(next);
    navigate(qs ? `/catalog?${qs}` : '/catalog');
  };

  const activeCategory = categories.find((category) => category.id.toString() === categoryId);
  const title = activeCategory?.name || (offers ? 'Ofertas' : 'Todos los productos');

  return (
    <main className="page-shell catalog-page fade-in-up">
      <nav className="breadcrumb" aria-label="Ruta de navegación">
        <Link to="/">Inicio</Link>
        <span aria-hidden="true">/</span>
        {activeCategory ? <Link to="/catalog">Catálogo</Link> : <span>Catálogo</span>}
        {activeCategory && (
          <>
            <span aria-hidden="true">/</span>
            <span>{activeCategory.name}</span>
          </>
        )}
      </nav>

      {hasWholesalePrices && (
        <div className="b2b-notice" data-testid="catalog-b2b-notice">
          <strong>Precios de distribuidor.</strong> Ves precios netos con descuento mayorista; el IVA se suma al pagar.
        </div>
      )}

      <div className="catalog-layout">
        <CategorySidebar
          categories={categories}
          selected={categoryId}
          onSelect={(category) => goTo({ q: query, category, offers })}
        />

        <section className="catalog-main" aria-labelledby="catalog-title">
          <header className="catalog-header">
            <div>
              <h1 id="catalog-title">{title}</h1>
              {query && (
                <p className="catalog-query">
                  Resultados para <strong>“{query}”</strong>
                  <button type="button" className="chip-clear" onClick={() => goTo({ q: '', category: categoryId, offers })}>
                    <X size={14} aria-hidden="true" /> Quitar búsqueda
                  </button>
                </p>
              )}
              {offers && (activeCategory || query) && (
                <p className="catalog-query">
                  Solo productos en oferta
                  <button type="button" className="chip-clear" onClick={() => goTo({ q: query, category: categoryId })}>
                    <X size={14} aria-hidden="true" /> Ver todos
                  </button>
                </p>
              )}
            </div>
            <p className="catalog-count" aria-live="polite">
              {paginated.loading ? 'Cargando…' : `${paginated.count} ${paginated.count === 1 ? 'producto' : 'productos'}`}
            </p>
          </header>

          <CatalogResults {...paginated} emptyText="No hay productos para este filtro. Prueba con otra categoría o búsqueda." />
        </section>
      </div>
    </main>
  );
}
