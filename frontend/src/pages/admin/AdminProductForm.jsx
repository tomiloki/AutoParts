import React, { useState } from 'react';
import { Link, Navigate, useNavigate, useOutletContext, useParams } from 'react-router-dom';

import { createAdminProduct, updateAdminProduct } from '../../services/adminService';
import { AdminPageHeader } from './AdminLayout';
import { categoryIdFor } from './useAdminData';

export const EMPTY_PRODUCT = {
  sku: '',
  brand: '',
  internal_code: '',
  name: '',
  category_id: '',
  price: '',
  sale_price: '',
  quantity: '',
  description: '',
};

function formFromProduct(product) {
  return {
    sku: product.sku,
    brand: product.brand,
    internal_code: product.internal_code,
    name: product.name,
    category_id: String(categoryIdFor(product)),
    price: String(Math.round(product.price)),
    sale_price: product.sale_price == null ? '' : String(Math.round(product.sale_price)),
    quantity: String(product.quantity),
    description: product.description || '',
  };
}

// Errores de la API por campo: { sku: ['Ya existe…'] } → { sku: 'Ya existe…' }.
function fieldErrorsFrom(err) {
  const data = err?.response?.data;
  if (!data || typeof data !== 'object') return {};
  return Object.fromEntries(
    Object.entries(data).map(([field, messages]) => [field, Array.isArray(messages) ? messages[0] : String(messages)])
  );
}

function Field({ label, error, children, wide, hint }) {
  return (
    <label className={`admin-field${wide ? ' admin-field-wide' : ''}`}>
      {label}
      {children}
      {hint && !error && <span className="admin-field-hint">{hint}</span>}
      {error && <span className="admin-field-error">{error}</span>}
    </label>
  );
}

export default function AdminProductForm() {
  const { id } = useParams();
  const { categories, products, run } = useOutletContext();
  const navigate = useNavigate();
  const product = id ? products.find((item) => String(item.id) === id) : null;

  const [form, setForm] = useState(() => (product ? formFromProduct(product) : EMPTY_PRODUCT));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  if (id && !product) return <Navigate to="/admin/productos" replace />;

  const set = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setErrors({});
    setSaving(true);
    const payload = {
      ...form,
      category_id: Number(form.category_id),
      price: Number(form.price),
      sale_price: form.sale_price === '' ? null : Number(form.sale_price),
      quantity: Number(form.quantity),
    };
    const ok = await run(
      () => (product ? updateAdminProduct(product.id, payload) : createAdminProduct(payload)),
      {
        success: product ? 'Producto actualizado' : 'Producto creado',
        onError: (message, err) => {
          const fieldErrors = fieldErrorsFrom(err);
          setErrors(Object.keys(fieldErrors).length ? fieldErrors : { form: message });
        },
      }
    );
    setSaving(false);
    if (ok) navigate('/admin/productos');
  };

  return (
    <>
      <AdminPageHeader
        title={product ? 'Editar producto' : 'Nuevo producto'}
        description={product ? `${product.name} · ${product.sku}` : 'Completa los datos con los que aparecerá en la tienda.'}
      />

      <form className="admin-card admin-form grid-form" onSubmit={submit} data-testid="admin-product-form">
        <Field label="Nombre" error={errors.name} wide>
          <input value={form.name} onChange={set('name')} maxLength={200} required />
        </Field>
        <Field label="SKU" error={errors.sku}>
          <input value={form.sku} onChange={set('sku')} maxLength={50} required />
        </Field>
        <Field label="Código interno" error={errors.internal_code}>
          <input value={form.internal_code} onChange={set('internal_code')} maxLength={50} required />
        </Field>
        <Field label="Marca" error={errors.brand}>
          <input value={form.brand} onChange={set('brand')} maxLength={50} required />
        </Field>
        <Field label="Categoría" error={errors.category_id}>
          <select value={form.category_id} onChange={set('category_id')} required>
            <option value="">Elige una categoría</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>{category.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Precio con IVA" error={errors.price}>
          <input type="number" min="0" step="1" inputMode="numeric" value={form.price} onChange={set('price')} required />
        </Field>
        <Field label="Precio de oferta" error={errors.sale_price} hint="Opcional. Debe ser menor que el precio normal.">
          <input type="number" min="0" step="1" inputMode="numeric" value={form.sale_price} onChange={set('sale_price')} />
        </Field>
        <Field label="Stock" error={errors.quantity}>
          <input type="number" min="0" step="1" inputMode="numeric" value={form.quantity} onChange={set('quantity')} required />
        </Field>
        <Field label="Descripción" error={errors.description} wide>
          <textarea value={form.description} onChange={set('description')} rows={4} />
        </Field>

        {errors.form && <p className="admin-form-error" role="alert">{errors.form}</p>}
        <div className="form-actions-row">
          <button className="btn-primary" type="submit" disabled={saving}>
            {product ? 'Guardar cambios' : 'Crear producto'}
          </button>
          <Link to="/admin/productos" className="btn-secondary">Cancelar</Link>
        </div>
      </form>
    </>
  );
}
