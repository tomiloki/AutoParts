import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';

import { addToCart } from '../services/cartService';
import '../styles/productCard.css';
import ProductImage from './ProductImage';
import { useLoginRedirect } from '../hooks/useLoginRedirect';

export default function ProductCard({ product }) {
  const navigate = useNavigate();
  const ensureLoggedIn = useLoginRedirect();
  const [feedback, setFeedback] = useState(null);
  const feedbackTimerRef = useRef(null);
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

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const setTransientFeedback = (type, message) => {
    if (feedbackTimerRef.current) {
      clearTimeout(feedbackTimerRef.current);
    }
    setFeedback({ type, message });
    feedbackTimerRef.current = setTimeout(() => setFeedback(null), 2300);
  };

  const handleAddToCart = async () => {
    if (!ensureLoggedIn('Inicia sesión para agregar productos al carrito.')) return;
    try {
      await addToCart(product.id, 1);
      setTransientFeedback('success', 'Producto agregado al carrito');
    } catch (err) {
      setTransientFeedback('error', 'No se pudo agregar al carrito');
      toast.error(err?.message || 'No se pudo agregar el producto al carrito.', {
        toastId: `cart-add-error-${product.id}`,
      });
    }
  };

  const formattedPrice = `$${Math.round(priceToDisplay).toLocaleString('es-CL')}`;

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
          <div>
            <p className="product-price">{formattedPrice}</p>
            <p className="product-price-label">{priceLabel}</p>
          </div>
          <p className={`product-stock ${outOfStock ? 'out' : 'in'}`}>
            {outOfStock ? 'Sin stock' : `${product.quantity} en stock`}
          </p>
        </div>

        <button
          type="button"
          className="btn-primary btn-sm product-add-btn"
          onClick={handleAddToCart}
          disabled={outOfStock}
          data-testid={`product-add-btn-${product.id}`}
        >
          {outOfStock ? 'Sin stock' : 'Agregar al carrito'}
        </button>
        {feedback && (
          <p className={`cart-feedback ${feedback.type}`} role="status" aria-live="polite">
            {feedback.message}
          </p>
        )}
      </div>
    </article>
  );
}
