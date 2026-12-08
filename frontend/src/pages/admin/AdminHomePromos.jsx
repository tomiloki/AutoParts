import React, { useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';

import {
  createAdminHomePromo,
  deleteAdminHomePromo,
  updateAdminHomePromo,
} from '../../services/adminService';
import { CATEGORY_IMAGE_SLUGS } from '../../utils/categoryImages';
import { AdminPageHeader } from './AdminLayout';
import { useConfirm } from './ConfirmDialog';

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

export default function AdminHomePromos() {
  const [dialog, confirm] = useConfirm();
  const { products, promos, run } = useOutletContext();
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

  return (
    <>
      {dialog}
      <AdminPageHeader
        title="Portada"
        description={`Las tarjetas bajo el banner de la portada. Se muestran las ${PROMO_SLOTS} primeras activas, en orden: úsalas para una oferta, una marca, una liquidación o una temporada. Si eliges un producto, la tarjeta muestra su precio vigente y lleva a su ficha; el enlace se usa si no hay producto o si se agota.`}
        actions={<Link to="/" className="btn-secondary">Ver portada</Link>}
      />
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
    </>
  );
}
