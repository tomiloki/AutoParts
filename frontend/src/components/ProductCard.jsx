import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';

import '../styles/productCard.css';
import AddToCartButton from './AddToCartButton';
import ProductImage from './ProductImage';

export default function ProductCard({ product }) {
  const navigate = useNavigate();
  const outOfStock = product.quantity <= 0;

  const priceToDisplay = useMemo(() => {
    if (typeof product.effective_price === 'number') {
      return product.effective_price;
    }
    return Number(product.price);
  }, [product]);

  const priceLabel = product.is_b2b_price ? 'Neto + IVA' : 'IVA incluido';

  const handleViewDetail = () => {
    navigate(`/product/${product.id}`);
  };

  const formattedPrice = `$${Math.round(priceToDisplay).toLocaleString('es-CL')}`;
  const onSale = Boolean(product.on_sale) && typeof product.regular_price === 'number';

  return (
    <article
      className={`product-card ${outOfStock ? 'sold-out' : ''}`}
      data-testid={`product-card-${product.id}`}
    >
      <button
        type="button"
        className="product-card-media"
        onClick={handleViewDetail}
        aria-label={`Ver ${product.name}`}
        tabIndex={-1}
      >
        <ProductImage src={product.image} alt={product.name} category={product.category?.name} loading="lazy" width="480" height="360" />
        {outOfStock && <span className="product-card-flag">Agotado</span>}
        {!outOfStock && onSale && (
          <span className="product-card-flag sale">-{product.discount_percent}%</span>
        )}
      </button>

      <div className="product-card-body">
        <p className="product-card-category">{product.category?.name}</p>
        <h3 className="product-name">
          <button
            type="button"
            className="product-name-link"
            onClick={handleViewDetail}
            data-testid={`product-detail-btn-${product.id}`}
          >
            {product.name}
          </button>
        </h3>
        <p className="product-sku">SKU {product.sku}</p>

        <div className="product-card-footer">
          {/* Sin oferta la línea queda vacía: así todas las tarjetas miden lo mismo. */}
          <p className="product-price-before" aria-hidden={onSale ? undefined : 'true'}>
            {onSale && (
              <>
                <span className="visually-hidden">Antes </span>
                <s>${Math.round(product.regular_price).toLocaleString('es-CL')}</s>
              </>
            )}
          </p>
          <p className={`product-price${onSale ? ' sale' : ''}`}>{formattedPrice}</p>
          <div className="product-card-meta">
            <p className="product-price-label">{priceLabel}</p>
            <p className={`product-stock ${outOfStock ? 'out' : 'in'}`}>
              {outOfStock ? 'Sin stock' : `${product.quantity} en stock`}
            </p>
          </div>
        </div>

        <AddToCartButton
          productId={product.id}
          outOfStock={outOfStock}
          className="btn-sm product-add-btn"
          testId={`product-add-btn-${product.id}`}
        />
      </div>
    </article>
  );
}
