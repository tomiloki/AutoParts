import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';

import { initWebpay } from '../services/paymentService';
import { getOrderById } from '../services/orderService';
import '../styles/orderSummary.css';
import ProductImage from '../components/ProductImage';
import { ORDER_STATUS_LABELS, labelFor } from '../constants/labels';
import PriceSummary from '../components/PriceSummary';
import { orderAmounts } from '../utils/pricing';

const PAYABLE_STATUSES = ['pendiente', 'pago_en_proceso'];

export default function OrderSummary() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    let mounted = true;
    getOrderById(id)
      .then((data) => {
        if (mounted) setOrder(data);
      })
      .catch(() => {
        if (mounted) setError('No se encontró la orden solicitada.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [id]);

  const handlePayment = async () => {
    if (!order) return;
    setProcessing(true);
    try {
      const { url, token } = await initWebpay(order.id);
      const form = document.createElement('form');
      form.method = 'POST';
      form.action = url;

      const input = document.createElement('input');
      input.type = 'hidden';
      input.name = 'token_ws';
      input.value = token;
      form.appendChild(input);

      document.body.appendChild(form);
      form.submit();
    } catch (err) {
      const data = err.response?.data;
      const reason = Array.isArray(data?.detail) ? data.detail.join(' ') : data?.error;
      setError(reason || 'No fue posible iniciar el pago Webpay.');
      setProcessing(false);
    }
  };

  if (loading) return <p className="state-panel">Cargando orden...</p>;
  if (error) {
    return (
      <div className="state-panel error" role="status">
        <p>{error}</p>
        <Link to="/cart" className="btn-secondary">Volver al carrito</Link>
      </div>
    );
  }
  if (!order) return null;

  // Fecha corta ("7 dic 2026, 7:18 p. m.") para que quepa en una línea en el celular.
  const formattedDate = new Intl.DateTimeFormat('es-CL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(order.created_at));

  return (
    <main className="page-shell order-summary-page fade-in-up">
      <article className="order-summary-card">
        <header className="order-header">
          <div className="order-heading">
            <p className="order-label">Orden #{order.id}</p>
            <h1>Resumen de compra</h1>
            <p className="order-date">Emitida el {formattedDate}</p>
          </div>
          <p className={`status order-status status-${order.status}`}>{labelFor(ORDER_STATUS_LABELS, order.status)}</p>
        </header>

        <ul className="order-items-list" data-testid="order-items-list">
          {order.items.map((item, index) => {
            const itemSubtotal = item.quantity * item.price;
            return (
              <li key={`${item.product.id}-${index}`} className="order-item">
                <ProductImage
                  src={item.product.image}
                  alt={item.product.name}
                  category={item.product.category?.name}
                  className="thumb-small"
                  loading="lazy"
                />
                <div className="item-details">
                  <p className="item-name">{item.product.name}</p>
                  <p className="item-sku">SKU: {item.product.sku}</p>
                </div>
                <div className="item-qty">
                  ${item.price.toLocaleString('es-CL')} x {item.quantity}
                </div>
                <div className="item-subtotal">${itemSubtotal.toLocaleString('es-CL')}</div>
              </li>
            );
          })}
        </ul>

        <div className="order-total" data-testid="order-total">
          <PriceSummary amounts={orderAmounts(order)} />
        </div>

        <footer className="order-actions">
          {PAYABLE_STATUSES.includes(order.status) ? (
            <button
              type="button"
              className="btn-primary"
              onClick={handlePayment}
              disabled={processing}
              data-testid="order-pay-webpay-btn"
            >
              {processing ? 'Redirigiendo...' : 'Pagar con Webpay'}
            </button>
          ) : (
            <>
              <p className="payment-status">Este pedido ya no requiere pago adicional.</p>
              <Link to="/profile" className="btn-secondary">Ver mis pedidos</Link>
            </>
          )}
          <Link to="/" className="btn-ghost">Volver al inicio</Link>
        </footer>
      </article>
    </main>
  );
}

