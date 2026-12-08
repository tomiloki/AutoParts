import React, { useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { Search } from 'lucide-react';

import {
  createAdminHomePromo,
  deleteAdminHomePromo,
  saveAdminHomeFeatured,
  updateAdminHomePromo,
} from '../../services/adminService';
import { CATEGORY_IMAGE_SLUGS } from '../../utils/categoryImages';
import { AdminPageHeader } from './AdminLayout';
import { useConfirm } from './ConfirmDialog';
import { isVisible, normalize } from './useAdminData';

export const PROMO_KINDS = [
  ['oferta', 'Oferta'],
  ['marca', 'Marca destacada'],
  ['liquidacion', 'Liquidación'],
  ['novedad', 'Novedad'],
  ['temporada', 'Temporada'],
];

export const INITIAL_PROMO_FORM = {
  kind: 'oferta',
  title: '',
  text: '',
  cta_label: 'Ver productos',
  product_id: '',
  link: '',
  image: '',
  position: '1',
  is_active: true,
};

const PROMO_SLOTS = 3;

// La portada muestra hasta diez destacados, cinco por página en computador.
export const FEATURED_LIMIT = 10;
// Resultados que muestra el buscador de destacados; si hay más, pide escribir más.
const SEARCH_RESULTS = 8;

function photoLabel(slug) {
  const text = slug.replace(/-/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function PromoManager({
  editingPromoId,
  error,
  form,
  onCancel,
  onChange,
  onDelete,
  onEdit,
  onSubmit,
  onToggle,
  products,
  promos,
}) {
  const set = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    onChange((prev) => ({ ...prev, [field]: value }));
  };
  const sortedProducts = [...products].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const formRef = useRef(null);

  // En celular el formulario queda bajo la tabla: al editar se baja hasta él para que se note el cambio.
  const startEdit = (promo) => {
    onEdit(promo);
    const section = formRef.current;
    if (!section) return;
    const { top } = section.getBoundingClientRect();
    const offset = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-offset')) || 0;
    if (top < offset || top > window.innerHeight - 160) {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      section.scrollIntoView?.({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    }
    section.querySelector('select, input')?.focus({ preventScroll: true });
  };
  const visibleIds = new Set(promos.filter((promo) => promo.is_active).slice(0, PROMO_SLOTS).map((promo) => promo.id));

  return (
    <>
      <section className="admin-card" aria-label="Tarjetas de la portada" data-testid="admin-promos">
        <div className="table-wrap is-stacked">
          <table className="admin-promos-table">
            <thead>
              <tr>
                <th>Orden</th>
                <th>Tipo</th>
                <th>Título</th>
                <th>Destino</th>
                <th>Estado</th>
                <th><span className="visually-hidden">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {promos.length === 0 && (
                <tr>
                  <td colSpan={6}>Sin tarjetas. La portada pasa directo a las categorías.</td>
                </tr>
              )}
              {promos.map((promo) => (
                <tr key={promo.id}>
                  <td className="cell-position">
                    <span className="admin-mobile-only admin-cell-label">Orden </span>
                    {promo.position}
                  </td>
                  <td className="cell-kind">{promo.kind_label}</td>
                  <td className="cell-title">{promo.title}</td>
                  <td className="cell-target">
                    <span className="admin-mobile-only admin-cell-label">Lleva a </span>
                    {promo.product ? `${promo.product.name} (${promo.product.sku})` : promo.link}
                  </td>
                  <td className="cell-state">
                    {!promo.is_active && 'Pausada'}
                    {promo.is_active && (visibleIds.has(promo.id) ? 'En portada' : 'Activa, sin espacio')}
                  </td>
                  <td className="cell-actions">
                    <div className="table-actions">
                      <button type="button" className="btn-secondary btn-mini" onClick={() => startEdit(promo)}>
                        Editar
                      </button>
                      <button type="button" className="btn-secondary btn-mini" onClick={() => onToggle(promo)}>
                        {promo.is_active ? 'Pausar' : 'Activar'}
                      </button>
                      <button type="button" className="btn-ghost btn-mini" onClick={() => onDelete(promo)}>
                        Eliminar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section ref={formRef} className="admin-card admin-promo-form" aria-labelledby="admin-promo-form-title">
        <h2 id="admin-promo-form-title">{editingPromoId ? 'Editar tarjeta' : 'Nueva tarjeta'}</h2>
        <form onSubmit={onSubmit} className="admin-form grid-form" aria-label="Formulario de tarjeta de portada">
          <label className="admin-field">
            Tipo
            <select value={form.kind} onChange={set('kind')}>
              {PROMO_KINDS.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            Título
            <input value={form.title} onChange={set('title')} maxLength={80} placeholder="Ej.: Todo Bosch en un solo lugar" required />
          </label>
          <label className="admin-field admin-field-wide">
            Texto
            <input value={form.text} onChange={set('text')} maxLength={160} placeholder="Una línea sobre lo que se promociona" />
          </label>
          <label className="admin-field">
            Producto (opcional)
            <select value={form.product_id} onChange={set('product_id')}>
              <option value="">Sin producto</option>
              {sortedProducts.map((product) => (
                <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            Enlace
            <input value={form.link} onChange={set('link')} maxLength={200} placeholder="/catalog?q=Bosch" />
          </label>
          <label className="admin-field">
            Foto
            <select value={form.image} onChange={set('image')}>
              <option value="">La del producto</option>
              {CATEGORY_IMAGE_SLUGS.map((slug) => (
                <option key={slug} value={`/categorias/${slug}.jpg`}>{photoLabel(slug)}</option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            Texto del botón
            <input value={form.cta_label} onChange={set('cta_label')} maxLength={40} required />
          </label>
          <label className="admin-field">
            Orden
            <input type="number" min="0" value={form.position} onChange={set('position')} required />
          </label>
          <label className="admin-check">
            <input type="checkbox" checked={form.is_active} onChange={set('is_active')} />
            Activa
          </label>
          {error && <p className="admin-form-error" role="alert">{error}</p>}
          <div className="form-actions-row">
            <button className="btn-primary" type="submit">{editingPromoId ? 'Guardar tarjeta' : 'Crear tarjeta'}</button>
            {editingPromoId && (
              <button type="button" className="btn-secondary" onClick={onCancel}>Cancelar edición</button>
            )}
          </div>
        </form>
      </section>
    </>
  );
}

function featuredState(product) {
  if (!product.is_visible) return 'Oculto: no se muestra';
  if (product.quantity <= 0) return 'Agotado: no se muestra';
  return 'En portada';
}

// Lista ordenada de destacados. Cada cambio guarda la lista completa de una vez.
export function FeaturedManager({ featured, products, onSave }) {
  const [query, setQuery] = useState('');
  const ids = featured.map((product) => product.id);
  const chosen = new Set(ids);
  const full = ids.length >= FEATURED_LIMIT;
  // Busca por nombre, marca o SKU entre los productos publicados que todavía no están elegidos.
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const matches = terms.length
    ? products
      .filter((product) => !chosen.has(product.id) && isVisible(product))
      .filter((product) => {
        const text = normalize(`${product.name} ${product.brand} ${product.sku}`);
        return terms.every((term) => text.includes(term));
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
    : [];
  const shown = matches.slice(0, SEARCH_RESULTS);

  const move = (index, step) => {
    const next = [...ids];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    onSave(next);
  };

  const add = async (product) => {
    if (full) return;
    const ok = await onSave([...ids, product.id], 'Producto agregado a destacados');
    if (ok) setQuery('');
  };

  return (
    <section className="admin-card" aria-label="Productos destacados" data-testid="admin-featured">
      <div className="table-wrap is-stacked">
        <table className="admin-featured-table">
          <thead>
            <tr>
              <th>Orden</th>
              <th>Producto</th>
              <th>Estado</th>
              <th><span className="visually-hidden">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {featured.length === 0 && (
              <tr>
                <td colSpan={4}>Sin destacados elegidos. La portada muestra productos de categorías distintas.</td>
              </tr>
            )}
            {featured.map((product, index) => (
              <tr key={product.id}>
                <td className="cell-position">
                  <span className="admin-mobile-only admin-cell-label">Orden </span>
                  {index + 1}
                </td>
                <td className="cell-title">
                  {product.name} <span className="admin-featured-sku">{product.sku}</span>
                </td>
                <td className="cell-state">{featuredState(product)}</td>
                <td className="cell-actions">
                  <div className="table-actions">
                    <button
                      type="button"
                      className="btn-secondary btn-mini"
                      onClick={() => move(index, -1)}
                      disabled={index === 0}
                      aria-label={`Subir ${product.name}`}
                    >
                      Subir
                    </button>
                    <button
                      type="button"
                      className="btn-secondary btn-mini"
                      onClick={() => move(index, 1)}
                      disabled={index === featured.length - 1}
                      aria-label={`Bajar ${product.name}`}
                    >
                      Bajar
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-mini"
                      onClick={() => onSave(ids.filter((id) => id !== product.id), 'Producto quitado de destacados')}
                      aria-label={`Quitar ${product.name}`}
                    >
                      Quitar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="admin-featured-add" role="search" aria-label="Agregar producto destacado">
        <label className="admin-search">
          <Search size={16} aria-hidden="true" />
          <span className="visually-hidden">Buscar producto para destacar</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            disabled={full}
            placeholder={
              full ? `Ya hay ${FEATURED_LIMIT}: quita uno para agregar otro` : 'Busca por nombre, marca o SKU para agregar'
            }
          />
        </label>
        {terms.length > 0 && (
          <div className="admin-featured-results" aria-live="polite">
            {shown.length === 0 && <p className="admin-empty">Sin resultados entre los productos publicados que no están elegidos.</p>}
            {shown.length > 0 && (
              <ul aria-label="Resultados">
                {shown.map((product) => (
                  <li key={product.id}>
                    <span className="admin-featured-result-name">
                      {product.name} <span className="admin-featured-sku">{product.sku}</span>
                      {product.quantity <= 0 && <span className="admin-featured-soldout">Agotado</span>}
                    </span>
                    <button
                      type="button"
                      className="btn-secondary btn-mini"
                      onClick={() => add(product)}
                      aria-label={`Agregar ${product.name}`}
                    >
                      Agregar
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {matches.length > shown.length && (
              <p className="admin-empty">
                {`Y ${matches.length - shown.length} más: escribe algo más para acotar.`}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

export default function AdminHomePromos() {
  const [dialog, confirm] = useConfirm();
  const { featured, products, promos, run } = useOutletContext();
  const nextPosition = () => String(promos.length + 1);
  const [form, setForm] = useState(() => ({ ...INITIAL_PROMO_FORM, position: nextPosition() }));
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');

  const reset = (count = promos.length) => {
    setEditingId(null);
    setError('');
    setForm({ ...INITIAL_PROMO_FORM, position: String(count + 1) });
  };

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    const payload = {
      ...form,
      product_id: form.product_id === '' ? null : Number(form.product_id),
      position: Number(form.position) || 0,
    };
    const ok = await run(
      () => (editingId ? updateAdminHomePromo(editingId, payload) : createAdminHomePromo(payload)),
      { success: editingId ? 'Tarjeta actualizada' : 'Tarjeta creada', onError: setError }
    );
    if (ok) reset(editingId ? promos.length : promos.length + 1);
  };

  const edit = (promo) => {
    setEditingId(promo.id);
    setError('');
    setForm({
      kind: promo.kind,
      title: promo.title,
      text: promo.text || '',
      cta_label: promo.cta_label,
      product_id: promo.product ? String(promo.product.id) : '',
      link: promo.link || '',
      image: promo.image || '',
      position: String(promo.position),
      is_active: promo.is_active,
    });
  };

  const toggle = (promo) =>
    run(() => updateAdminHomePromo(promo.id, { is_active: !promo.is_active }), {
      success: promo.is_active ? 'Tarjeta pausada' : 'Tarjeta activada',
      error: 'No fue posible cambiar la tarjeta.',
    });

  const remove = async (promo) => {
    const confirmed = await confirm({
      title: 'Eliminar tarjeta',
      message: <p>La tarjeta <strong>{promo.title}</strong> deja de mostrarse en la portada y se borra.</p>,
      confirmLabel: 'Eliminar tarjeta',
      danger: true,
    });
    if (!confirmed) return;
    const ok = await run(() => deleteAdminHomePromo(promo.id), {
      success: 'Tarjeta eliminada',
      error: 'No fue posible eliminar la tarjeta.',
    });
    if (ok && editingId === promo.id) reset(promos.length - 1);
  };

  const saveFeatured = (productIds, success) =>
    run(() => saveAdminHomeFeatured(productIds), { success, error: 'No fue posible guardar los destacados.' });

  return (
    <>
      {dialog}
      <AdminPageHeader
        title="Portada"
        description="Lo que se ve en la portada de la tienda, además del banner y las categorías."
        actions={<Link to="/" className="btn-secondary">Ver portada</Link>}
      />
      <div className="admin-section-intro">
        <h2>Tarjetas bajo el banner</h2>
        <p>
          {`Se muestran las ${PROMO_SLOTS} primeras activas, en orden: úsalas para una oferta, una marca, una liquidación o una temporada. Si eliges un producto, la tarjeta muestra su precio vigente y lleva a su ficha; el enlace se usa si no hay producto o si se agota.`}
        </p>
      </div>
      <PromoManager
        editingPromoId={editingId}
        error={error}
        form={form}
        onCancel={() => reset()}
        onChange={setForm}
        onDelete={remove}
        onEdit={edit}
        onSubmit={submit}
        onToggle={toggle}
        products={products}
        promos={promos}
      />
      <div className="admin-section-intro">
        <h2>Productos destacados</h2>
        <p>
          {`Hasta ${FEATURED_LIMIT} productos, en este orden; en computador se ven de a cinco. Los agotados no se muestran mientras no tengan stock. Si eliges menos de ${FEATURED_LIMIT}, la portada completa el resto con productos de categorías distintas.`}
        </p>
      </div>
      <FeaturedManager featured={featured} products={products} onSave={saveFeatured} />
    </>
  );
}
