import React, { useMemo, useState } from 'react';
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
  sale_active: true,
  quantity: '',
  description: '',
  is_active: true,
};

const NEW_BRAND = '__nueva__';

function formFromProduct(product) {
  return {
    sku: product.sku,
    brand: product.brand,
    internal_code: product.internal_code,
    name: product.name,
    category_id: String(categoryIdFor(product)),
    price: String(Math.round(product.price)),
    sale_price: product.sale_price == null ? '' : String(Math.round(product.sale_price)),
    sale_active: product.sale_active !== false,
    quantity: String(product.quantity),
    description: product.description || '',
    is_active: product.is_active !== false,
  };
}

// Marca elegida de las que ya existen o escrita a mano; "bosch" se guarda como la existente "Bosch".
function BrandField({ brands, value, onChange, error }) {
  const known = brands.some((brand) => brand === value);
  const [typing, setTyping] = useState(Boolean(value) && !known);

  return (
    <Field label="Marca" error={error} hint={typing ? 'Escribe la marca tal como quieres que aparezca en la tienda.' : undefined}>
      <select
        value={typing ? NEW_BRAND : value}
        onChange={(event) => {
          if (event.target.value === NEW_BRAND) {
            setTyping(true);
            onChange('');
          } else {
            setTyping(false);
            onChange(event.target.value);
          }
        }}
        required={!typing}
      >
        <option value="">Elige una marca</option>
        {brands.map((brand) => (
          <option key={brand} value={brand}>{brand}</option>
        ))}
        <option value={NEW_BRAND}>Otra marca…</option>
      </select>
      {typing && (
        <input
          aria-label="Nombre de la marca nueva"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={50}
          placeholder="Ej.: Sachs"
          required
        />
      )}
    </Field>
  );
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
  const brands = useMemo(
    () => [...new Set(products.map((item) => item.brand).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [products]
  );

  if (id && !product) return <Navigate to="/admin/productos" replace />;

  const set = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));
  const hasCategory = form.category_id !== '';
  const hasSalePrice = form.sale_price !== '';

  const submit = async (event) => {
    event.preventDefault();
    setErrors({});
    setSaving(true);
    const typedBrand = form.brand.trim();
    const payload = {
      ...form,
      brand: brands.find((brand) => brand.toLowerCase() === typedBrand.toLowerCase()) || typedBrand,
      category_id: hasCategory ? Number(form.category_id) : null,
      is_active: hasCategory && form.is_active,
      price: Number(form.price),
      sale_price: hasSalePrice ? Number(form.sale_price) : null,
      sale_active: form.sale_active,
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
        <BrandField
          brands={brands}
          value={form.brand}
          onChange={(brand) => setForm((prev) => ({ ...prev, brand }))}
          error={errors.brand}
        />
        <Field
          label="Categoría"
          error={errors.category_id}
          hint={hasCategory ? undefined : 'Sin categoría el producto queda oculto en la tienda.'}
        >
          <select value={form.category_id} onChange={set('category_id')}>
            <option value="">Sin categoría</option>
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
        <div className="admin-field admin-sale-toggle">
          Oferta
          <label className="admin-check">
            <input
              type="checkbox"
              checked={hasSalePrice && form.sale_active}
              disabled={!hasSalePrice}
              onChange={(event) => setForm((prev) => ({ ...prev, sale_active: event.target.checked }))}
              data-testid="admin-product-sale-active"
            />
            Oferta activa
          </label>
          <span className="admin-field-hint">
            {!hasSalePrice
              ? 'Escribe un precio de oferta para activarla.'
              : form.sale_active
                ? 'La tienda cobra el precio de oferta.'
                : 'Pausada: se guarda el precio de oferta, pero la tienda cobra el normal.'}
          </span>
          {errors.sale_active && <span className="admin-field-error">{errors.sale_active}</span>}
        </div>
        <Field label="Descripción" error={errors.description} wide>
          <textarea value={form.description} onChange={set('description')} rows={4} />
        </Field>
        <div className="admin-field-wide admin-publish">
          <label className="admin-check">
            <input
              type="checkbox"
              checked={hasCategory && form.is_active}
              disabled={!hasCategory}
              onChange={(event) => setForm((prev) => ({ ...prev, is_active: event.target.checked }))}
              data-testid="admin-product-active"
            />
            Publicado en la tienda
          </label>
          <span className="admin-field-hint">
            {hasCategory
              ? 'Si lo desmarcas, el producto deja de aparecer en la tienda y no se puede comprar.'
              : 'Asígnale una categoría para poder publicarlo.'}
          </span>
          {errors.is_active && <span className="admin-field-error">{errors.is_active}</span>}
        </div>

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
