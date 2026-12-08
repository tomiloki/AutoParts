import React, { useMemo } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';

import { deleteAdminProduct } from '../../services/adminService';
import { AdminPageHeader } from './AdminLayout';
import AdminPagination, { paginate } from './AdminPagination';
import { LOW_STOCK, categoryIdFor, formatCLP } from './useAdminData';

const normalize = (text) =>
  String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '');

export default function AdminProducts() {
  const { categories, products, run } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const query = params.get('q') || '';
  const category = params.get('categoria') || '';
  const stock = params.get('stock') || '';
  const onSale = params.get('oferta') === '1';
  const page = Number(params.get('pagina')) || 1;

  const setFilter = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    // Cambiar un filtro vuelve a la primera página.
    if (key !== 'pagina') next.delete('pagina');
    setParams(next, { replace: true });
  };

  const filtered = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return products.filter((product) => {
      if (category && String(categoryIdFor(product)) !== category) return false;
      if (stock === 'bajo' && product.quantity > LOW_STOCK) return false;
      if (stock === 'agotado' && product.quantity > 0) return false;
      if (onSale && product.sale_price == null) return false;
      const haystack = normalize(`${product.name} ${product.sku} ${product.brand} ${product.internal_code}`);
      return words.every((word) => haystack.includes(word));
    });
  }, [products, query, category, stock, onSale]);

  const hasFilters = Boolean(query || category || stock || onSale);
  const pageData = paginate(filtered, page);
  const goToPage = (next) => {
    setFilter('pagina', next > 1 ? String(next) : '');
    window.scrollTo({ top: 0 });
  };

  const remove = (product) => {
    if (!window.confirm(`¿Eliminar el producto "${product.name}"? Esta acción no se puede deshacer.`)) return;
    run(() => deleteAdminProduct(product.id), {
      success: 'Producto eliminado',
      error: 'No fue posible eliminar el producto.',
    });
  };

  return (
    <>
      <AdminPageHeader
        title="Productos"
        description={`${products.length} productos en el catálogo.`}
        actions={(
          <Link to="/admin/productos/nuevo" className="btn-primary admin-btn-icon" data-testid="admin-new-product">
            <Plus size={16} aria-hidden="true" /> Nuevo producto
          </Link>
        )}
      />

      <section className="admin-card">
        <div className="admin-filters" role="search" aria-label="Filtrar productos">
          <label className="admin-search">
            <Search size={16} aria-hidden="true" />
            <span className="visually-hidden">Buscar productos</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setFilter('q', event.target.value)}
              placeholder="Buscar por nombre, SKU o marca"
            />
          </label>
          <label className="admin-filter">
            <span className="visually-hidden">Categoría</span>
            <select value={category} onChange={(event) => setFilter('categoria', event.target.value)}>
              <option value="">Todas las categorías</option>
              {categories.map((item) => (
                <option key={item.id} value={item.id}>{item.name}</option>
              ))}
            </select>
          </label>
          <label className="admin-filter">
            <span className="visually-hidden">Stock</span>
            <select value={stock} onChange={(event) => setFilter('stock', event.target.value)}>
              <option value="">Todo el stock</option>
              <option value="bajo">Stock bajo ({LOW_STOCK} o menos)</option>
              <option value="agotado">Agotados</option>
            </select>
          </label>
          <label className="admin-check">
            <input type="checkbox" checked={onSale} onChange={(event) => setFilter('oferta', event.target.checked ? '1' : '')} />
            Solo en oferta
          </label>
        </div>

        <p className="admin-count" aria-live="polite">
          {hasFilters ? `${filtered.length} de ${products.length} productos` : `${products.length} productos`}
          {pageData.pages > 1 && ` · mostrando ${pageData.from}–${pageData.to}`}
        </p>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th>Categoría</th>
                <th className="num">Precio</th>
                <th className="num">Stock</th>
                <th><span className="visually-hidden">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={5}>Ningún producto coincide con los filtros.</td></tr>
              )}
              {pageData.items.map((product) => (
                <tr key={product.id} data-testid={`admin-product-${product.id}`}>
                  <td>
                    <span className="admin-cell-title">{product.name}</span>
                    <span className="admin-cell-meta">{product.sku} · {product.brand}</span>
                  </td>
                  <td>{product.category?.name || '-'}</td>
                  <td className="num">
                    {product.sale_price != null ? (
                      <>
                        <span className="admin-price-old">{formatCLP(product.price)}</span>
                        <span className="admin-sale-price">{formatCLP(product.sale_price)}</span>
                      </>
                    ) : (
                      formatCLP(product.price)
                    )}
                  </td>
                  <td className="num">
                    <span className={product.quantity === 0 ? 'admin-stock is-out' : product.quantity <= LOW_STOCK ? 'admin-stock is-low' : 'admin-stock'}>
                      {product.quantity}
                    </span>
                  </td>
                  <td>
                    <div className="table-actions">
                      <Link to={`/admin/productos/${product.id}`} className="btn-secondary btn-mini">Editar</Link>
                      <button type="button" className="btn-ghost btn-mini" onClick={() => remove(product)}>
                        Eliminar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <AdminPagination current={pageData.current} pages={pageData.pages} onChange={goToPage} label="Páginas de productos" />
      </section>
    </>
  );
}
