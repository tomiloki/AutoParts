import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';

import { getProductById } from '../services/productService';
import '../styles/productDetail.css';
import AddToCartButton from '../components/AddToCartButton';
import ProductImage from '../components/ProductImage';

export default function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();

  const [product, setProduct] = useState(null);
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;
    setLoading(true);

    getProductById(id)
      .then((data) => {
        if (!mounted) return;
        setProduct(data);
        if (data.quantity <= 0) setQty(0);
      })
      .catch((err) => {
        if (!mounted) return;
        if (err.message === 'Producto no encontrado') {
          navigate('/catalog', { replace: true });
        } else {
          setError('No fue posible cargar el detalle del producto.');
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [id, navigate]);

  const outOfStock = useMemo(() => (product?.quantity || 0) <= 0, [product]);

  const onQtyChange = (event) => {
    if (!product) return;
    let value = Number.parseInt(event.target.value, 10) || 1;
    if (value < 1) value = 1;
    if (value > product.quantity) {
      value = product.quantity;
      toast.warn(`Stock máximo disponible: ${product.quantity}`, {
        toastId: `detail-stock-max-${product.id}`,
      });
    }
    setQty(value);
  };

  if (loading) {
    return (
      <section className="page-shell product-detail-loading" aria-hidden="true">
        <div className="skeleton product-detail-skeleton-media" />
        <div className="skeleton product-detail-skeleton-copy" />
      </section>
    );
  }

  if (error) return <p className="page-shell state-panel error">{error}</p>;
  if (!product) return null;

  const price = Math.round(Number(product.effective_price ?? product.price)).toLocaleString('es-CL');

  return (
    <main className="page-shell product-detail-page fade-in-up">
      <nav className="breadcrumb" aria-label="Ruta de navegación">
        <Link to="/">Inicio</Link>
        <span aria-hidden="true">/</span>
        <Link to="/catalog">Catálogo</Link>
        <span aria-hidden="true">/</span>
        <Link to={`/catalog?category=${product.category.id}`}>{product.category.name}</Link>
      </nav>

      <article className="product-detail-layout">
        <div className="product-media-wrap">
          {outOfStock && <p className="badge-out">Sin stock</p>}
          <ProductImage
            src={product.image}
            alt={product.name}
            category={product.category?.name}
            loading="eager"
            width="900"
            height="675"
          />
          {!product.image && <p className="media-note">Imagen referencial de la categoría</p>}
        </div>

        <section className="product-info">
          <p className="meta-line">{product.category.name}</p>
          <h1 className="title">{product.name}</h1>
          <dl className="product-specs">
            {product.brand && (
              <div>
                <dt>Marca</dt>
                <dd>{product.brand}</dd>
              </div>
            )}
            <div>
              <dt>SKU</dt>
              <dd>{product.sku}</dd>
            </div>
          </dl>

          <div className="buy-box">
            {product.on_sale && (
              <p className="price-before">
                <s>${Math.round(product.regular_price).toLocaleString('es-CL')}</s>
                <span className="price-discount">-{product.discount_percent}%</span>
              </p>
            )}
            <p className={`price${product.on_sale ? ' sale' : ''}`}>${price}</p>
            <p className="price-tag">
              {product.is_b2b_price ? 'Precio mayorista neto, más IVA' : 'IVA incluido'}
            </p>
            <p className={`stock ${outOfStock ? 'out' : 'in'}`}>
              {outOfStock ? 'Agotado' : `${product.quantity} unidades disponibles`}
            </p>

            <div className="product-detail-actions">
              <label htmlFor="qty" className="qty-label">Cantidad</label>
              <input
                id="qty"
                type="number"
                min="1"
                max={product.quantity}
                value={qty}
                onChange={onQtyChange}
                disabled={outOfStock}
                data-testid="product-detail-qty"
              />
              <AddToCartButton
                productId={product.id}
                quantity={qty}
                outOfStock={outOfStock}
                className="btn-add"
                testId="product-detail-add-to-cart"
              />
            </div>
          </div>

          <div className="description">
            <h2>Descripción</h2>
            <p>{product.description || 'Este producto no tiene descripción.'}</p>
          </div>
        </section>
      </article>
    </main>
  );
}
