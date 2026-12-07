import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { toast } from 'react-toastify';

import { useLoginRedirect } from '../hooks/useLoginRedirect';
import { addToCart } from '../services/cartService';

const ADDED_MS = 2000;

/**
 * Botón "Agregar al carrito" que confirma en el mismo botón: pasa a "Agregando…"
 * y luego a "Agregado" por un momento. Sin sesión, lleva al login.
 */
export default function AddToCartButton({ productId, quantity = 1, outOfStock = false, className = '', testId }) {
  const ensureLoggedIn = useLoginRedirect();
  const [status, setStatus] = useState('idle');
  const timerRef = useRef(null);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const handleClick = async () => {
    if (!ensureLoggedIn('Inicia sesión para agregar productos al carrito.')) return;
    clearTimeout(timerRef.current);
    setStatus('adding');
    try {
      await addToCart(productId, quantity);
      setStatus('added');
      timerRef.current = setTimeout(() => setStatus('idle'), ADDED_MS);
    } catch (err) {
      setStatus('idle');
      toast.error(err?.message || 'No se pudo agregar el producto al carrito.', {
        toastId: `cart-add-error-${productId}`,
      });
    }
  };

  let label = 'Agregar al carrito';
  if (outOfStock) label = 'Sin stock';
  else if (status === 'adding') label = 'Agregando…';
  else if (status === 'added') label = 'Agregado';

  return (
    <>
      <button
        type="button"
        className={`btn-primary add-to-cart-btn ${status === 'added' ? 'is-added' : ''} ${className}`}
        onClick={handleClick}
        disabled={outOfStock || status === 'adding'}
        data-testid={testId}
      >
        {status === 'added' && <Check size={16} aria-hidden="true" />}
        {label}
      </button>
      <span className="visually-hidden" role="status" aria-live="polite">
        {status === 'added' ? 'Producto agregado al carrito' : ''}
      </span>
    </>
  );
}
