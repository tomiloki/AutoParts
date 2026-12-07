import React, { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { useAuth } from '../context/authContext';
import { getOrderById } from '../services/orderService';
import { commitWebpay } from '../services/paymentService';
import '../styles/checkoutSuccess.css';
import PriceSummary from './PriceSummary';
import ProductImage from './ProductImage';
import { formatCLP, orderAmounts } from '../utils/pricing';

function RefundNotice({ refund }) {
  if (!refund) return null;
  if (refund.status === 'reembolsado') {
    return (
      <p data-testid="checkout-refund">
        Te devolvimos ${formatCLP(refund.amount)} CLP. Dependiendo de tu banco, el abono puede tardar
        algunos días hábiles en verse reflejado.
      </p>
    );
  }
  return (
    <p data-testid="checkout-refund">
      No pudimos devolver automáticamente los ${formatCLP(refund.amount)} CLP cobrados. Te contactaremos
      para gestionar la devolución.
    </p>
  );
}

export default function CheckoutSuccess() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const tokenWs = params.get('token_ws');
  const cancelled = params.get('cancelled') === '1';
  const tbkToken = params.get('tbk_token') || params.get('TBK_TOKEN');
  const [result, setResult] = useState(null);
  const [order, setOrder] = useState(null);
  const [error, setError] = useState('');
  const [failure, setFailure] = useState(null);
  const didCommit = useRef(false);

  useEffect(() => {
    if (!tokenWs || didCommit.current) return;
    didCommit.current = true;

    commitWebpay(tokenWs)
      .then(async (payload) => {
        setResult(payload);
        if (payload.order) {
          setOrder(payload.order);
          return;
        }

        const orderId = payload.payment?.order_id;
        if (orderId) {
          try {
            const orderDetail = await getOrderById(orderId);
            setOrder(orderDetail);
          } catch {
            setOrder(null);
          }
        }
      })
      .catch((err) => {
        const data = err.response?.data;
        if (data?.payment) {
          setFailure(data);
          return;
        }
        setError('No fue posible confirmar el pago con Webpay.');
      });
  }, [tokenWs]);

  if (cancelled) {
    return (
      <main className="page-shell checkout-success-page">
        <div className="checkout-success-card">
          <h1>Pago cancelado</h1>
          <p>La transacción fue cancelada o expiró antes de confirmarse.</p>
          {tbkToken && <p className="subtotal">Referencia Webpay: {tbkToken}</p>}
          <div className="actions">
            <Link to="/profile" className="btn-secondary">Volver a pedidos</Link>
            <Link to="/cart" className="btn-primary">Regresar al carrito</Link>
          </div>
        </div>
      </main>
    );
  }

  if (!tokenWs) {
    return <p className="state-panel error">No se encontró el token de pago.</p>;
  }

  if (error) {
    return (
      <main className="page-shell checkout-success-page">
        <div className="checkout-success-card">
          <h1>Pago no confirmado</h1>
          <p>{error}</p>
          <Link to="/profile" className="btn-secondary">Volver a mis pedidos</Link>
        </div>
      </main>
    );
  }

  if (failure) {
    const reasons = Array.isArray(failure.detail) ? failure.detail : [];
    return (
      <main className="page-shell checkout-success-page">
        <div className="checkout-success-card" data-testid="checkout-failure">
          <h1>Pedido no completado</h1>
          <p>{failure.error}</p>
          {reasons.length > 0 && (
            <ul className="checkout-reasons">
              {reasons.map((reason) => <li key={reason}>{reason}</li>)}
            </ul>
          )}
          <RefundNotice refund={failure.refund} />
          <div className="actions">
            <Link to="/profile" className="btn-secondary">Ver mis pedidos</Link>
            <Link to="/cart" className="btn-primary">Volver al carrito</Link>
          </div>
        </div>
      </main>
    );
  }

  if (!result) return <p className="state-panel">Confirmando pago...</p>;

  const { commit, payment } = result;

  if (payment?.payment_status !== 'pagado') {
    return (
      <main className="page-shell checkout-success-page">
        <div className="checkout-success-card" data-testid="checkout-rejected">
          <h1>Pago rechazado</h1>
          <p>Webpay no autorizó el pago, así que no se hizo ningún cargo. Puedes intentarlo nuevamente.</p>
          <div className="actions">
            <Link to="/profile" className="btn-secondary">Ver mis pedidos</Link>
            <Link to="/cart" className="btn-primary">Volver al carrito</Link>
          </div>
        </div>
      </main>
    );
  }
  const items = order?.items || [];
  const orderId = order?.id || payment?.order_id;
  const paidAmount = payment?.amount || commit?.amount || 0;

  return (
    <main className="page-shell checkout-success-page fade-in-up">
      <article className="checkout-success-card">
        <header>
          <p className="success-kicker">Pago confirmado</p>
          <h1>Gracias{user?.username ? `, ${user.username}` : ''}</h1>
          <p>Pedido #{orderId} procesado correctamente.</p>
        </header>

        {items.length > 0 ? (
          <ul className="success-items-list">
            {items.map((item, index) => (
              <li key={`${item.product.id}-${index}`} className="success-item">
                <ProductImage src={item.product.image} alt={item.product.name} category={item.product.category?.name} className="item-thumb" loading="lazy" />
                <div className="item-info">
                  <p className="item-name">{item.product.name}</p>
                  <p className="item-qty">Cantidad: {item.quantity}</p>
                </div>
                <p className="item-subtotal">${(item.quantity * item.price).toLocaleString('es-CL')} CLP</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="subtotal">
            Pago confirmado. Inicia sesión y revisa tu perfil para ver el detalle completo del pedido.
          </p>
        )}

        <div className="totals">
          {order?.total_with_tax !== undefined ? (
            <PriceSummary amounts={orderAmounts(order)} lineClassName="subtotal" totalClassName="total" totalLabel="Total pagado" />
          ) : (
            <p className="total">Total pagado: ${formatCLP(paidAmount)} CLP</p>
          )}
        </div>

        <div className="actions">
          <Link to="/" className="btn-secondary">Volver al inicio</Link>
          <Link to="/profile" className="btn-primary">Ver mis pedidos</Link>
        </div>
      </article>
    </main>
  );
}

