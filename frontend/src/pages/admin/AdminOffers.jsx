import React, { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';

import { updateAdminProduct } from '../../services/adminService';
import { AdminPageHeader } from './AdminLayout';
import { formatCLP } from './useAdminData';

function discount(price, salePrice) {
  return Math.round((1 - Number(salePrice) / Number(price)) * 100);
}

function OfferRow({ product, onSave, onRemove }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(Math.round(product.sale_price)));
  const [error, setError] = useState('');

  const save = async (event) => {
    event.preventDefault();
    const ok = await onSave(product, value, setError);
    if (ok) setEditing(false);
  };

  return (
    <tr data-testid={`admin-offer-${product.id}`}>
      <td>
        <span className="admin-cell-title">{product.name}</span>
        <span className="admin-cell-meta">{product.sku} · {product.brand}</span>
      </td>
      <td className="num">{formatCLP(product.price)}</td>
      <td className="num">
        {editing ? (
          <form className="admin-inline-form is-compact" onSubmit={save}>
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              aria-label={`Precio de oferta de ${product.name}`}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              required
            />
            <button type="submit" className="btn-primary btn-mini">Guardar</button>
            <button type="button" className="btn-ghost btn-mini" onClick={() => { setEditing(false); setError(''); }}>
              Cancelar
            </button>
            {error && <span className="admin-field-error">{error}</span>}
          </form>
        ) : (
          <span className="admin-sale-price">{formatCLP(product.sale_price)}</span>
        )}
      </td>
      <td className="num"><span className="admin-discount">-{discount(product.price, product.sale_price)}%</span></td>
      <td className="num">{product.quantity}</td>
      <td>
        {!editing && (
          <div className="table-actions">
            <button type="button" className="btn-secondary btn-mini" onClick={() => setEditing(true)}>
              Cambiar precio
            </button>
            <button type="button" className="btn-ghost btn-mini" onClick={() => onRemove(product)}>
              Quitar oferta
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

export default function AdminOffers() {
  const { products, run } = useOutletContext();
  const [productId, setProductId] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [error, setError] = useState('');

  const onSale = useMemo(
    () => products.filter((product) => product.sale_price != null).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [products]
  );
  const candidates = useMemo(
    () => products.filter((product) => product.sale_price == null).sort((a, b) => a.name.localeCompare(b.name, 'es')),
    [products]
  );
  const selected = candidates.find((product) => String(product.id) === productId);

  const setPrice = (product, value, onError) =>
    run(() => updateAdminProduct(product.id, { sale_price: Number(value) }), {
      success: 'Precio de oferta actualizado',
      onError,
    });

  const add = async (event) => {
    event.preventDefault();
    setError('');
    const ok = await run(() => updateAdminProduct(Number(productId), { sale_price: Number(salePrice) }), {
      success: 'Oferta creada',
      onError: setError,
    });
    if (ok) {
      setProductId('');
      setSalePrice('');
    }
  };

  const remove = (product) =>
    run(() => updateAdminProduct(product.id, { sale_price: null }), {
      success: `${product.name} vuelve a su precio normal`,
      error: 'No fue posible quitar la oferta.',
    });

  return (
    <>
      <AdminPageHeader
        title="Ofertas"
        description="Productos con precio rebajado. La tienda los marca con su descuento y los muestra en Ofertas; los distribuidores aplican su descuento sobre el precio rebajado."
        actions={<Link to="/catalog?ofertas=1" className="btn-secondary">Ver en la tienda</Link>}
      />

      <section className="admin-card" aria-labelledby="admin-new-offer-title">
        <h2 id="admin-new-offer-title">Nueva oferta</h2>
        <form className="admin-form admin-offer-form" onSubmit={add} data-testid="admin-offer-form">
          <label className="admin-field">
            Producto
            <select value={productId} onChange={(event) => setProductId(event.target.value)} required>
              <option value="">Elige un producto</option>
              {candidates.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name} · {product.sku} · {formatCLP(product.price)}
                </option>
              ))}
            </select>
          </label>
          <label className="admin-field">
            Precio de oferta
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={salePrice}
              onChange={(event) => setSalePrice(event.target.value)}
              required
            />
            {selected && !error && (
              <span className="admin-field-hint">
                Precio normal {formatCLP(selected.price)}
                {salePrice && Number(salePrice) < Number(selected.price) && ` · ${discount(selected.price, salePrice)}% de descuento`}
              </span>
            )}
            {error && <span className="admin-field-error" role="alert">{error}</span>}
          </label>
          <div className="form-actions-row">
            <button type="submit" className="btn-primary">Crear oferta</button>
          </div>
        </form>
      </section>

      <section className="admin-card" aria-label="Productos en oferta">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th className="num">Precio normal</th>
                <th className="num">Precio oferta</th>
                <th className="num">Descuento</th>
                <th className="num">Stock</th>
                <th><span className="visually-hidden">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {onSale.length === 0 && (
                <tr><td colSpan={6}>No hay productos en oferta.</td></tr>
              )}
              {onSale.map((product) => (
                <OfferRow key={product.id} product={product} onSave={setPrice} onRemove={remove} />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
