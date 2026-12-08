import React, { useCallback, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'react-toastify';

import { ROLE_LABELS, labelFor } from '../../constants/labels';
import { cancelAdminOrder, getAdminOrder, retryAdminRefund } from '../../services/adminService';
import { AdminPageHeader } from './AdminLayout';
import { useConfirm } from './ConfirmDialog';
import { OrderStatus, PaymentStatus } from './AdminStatus';
import { firstApiError, formatCLP, formatDateTime, useAdminRequest } from './useAdminData';

const ACTIONS = {
  cancel: {
    label: 'Cancelar pedido',
    className: 'btn-secondary admin-btn-danger',
    danger: true,
    confirm: (order) => ({
      title: `Cancelar el pedido #${order.id}`,
      message: 'El cliente ya no podrá pagarlo. Si alcanza a pagar en Webpay, el cobro se le devuelve solo.',
    }),
    run: cancelAdminOrder,
    success: 'Pedido cancelado',
  },
  retry_refund: {
    label: 'Reintentar reembolso',
    className: 'btn-primary',
    confirm: (order) => ({
      title: 'Reintentar reembolso',
      message: `Se le pide otra vez a Transbank que devuelva ${formatCLP(order.payment?.amount)} al cliente.`,
    }),
    run: retryAdminRefund,
    success: 'Reembolso hecho',
  },
};

const STATUS_HINTS = {
  pendiente: 'Esperando que el cliente pague. Se cancela solo si no lo paga dentro de una hora.',
  pago_en_proceso: 'El cliente está pagando en Webpay.',
  completado: 'Pagado con Webpay.',
  rechazado: 'El pago no se completó o faltó stock al confirmarlo.',
  cancelado: 'No se pagó a tiempo o se canceló desde Administración.',
};

function fetchOrder({ id }) {
  return getAdminOrder(id);
}

export default function AdminOrderDetail() {
  const { id } = useParams();
  const location = useLocation();
  const backTo = `/admin/pedidos${location.state?.from || ''}`;
  const { data, error, loading } = useAdminRequest(fetchOrder, { id });
  const [updated, setUpdated] = useState(null);
  const [busy, setBusy] = useState('');
  const [dialog, confirm] = useConfirm();

  // Lo que devuelve una acción reemplaza al pedido cargado, sin volver a pedirlo.
  const order = updated && data && updated.id === data.id ? updated : data;

  const runAction = useCallback(async (key) => {
    const action = ACTIONS[key];
    const { title, message } = action.confirm(order);
    const confirmed = await confirm({
      title,
      message: <p>{message}</p>,
      confirmLabel: action.label,
      cancelLabel: 'Volver',
      danger: action.danger,
    });
    if (!confirmed) return;
    setBusy(key);
    try {
      setUpdated(await action.run(order.id));
      toast.success(action.success);
    } catch (err) {
      toast.error(firstApiError(err, 'No fue posible completar la acción.'));
    } finally {
      setBusy('');
    }
  }, [order, confirm]);

  const back = (
    <Link to={backTo} className="admin-back-link">
      <ArrowLeft size={16} aria-hidden="true" /> Volver a pedidos
    </Link>
  );

  if (!order) {
    return (
      <>
        {back}
        {loading ? (
          <div className="admin-skeleton skeleton" aria-hidden="true" />
        ) : (
          <div className="state-panel error"><p>{error}</p></div>
        )}
      </>
    );
  }

  const { customer, payment } = order;

  return (
    <>
      {dialog}
      {back}
      <AdminPageHeader
        title={`Pedido #${order.id}`}
        description={`Hecho el ${formatDateTime(order.created_at)}`}
        actions={order.actions.length > 0 && order.actions.map((key) => (
          <button
            key={key}
            type="button"
            className={ACTIONS[key].className}
            onClick={() => runAction(key)}
            disabled={Boolean(busy)}
            data-testid={`admin-order-action-${key}`}
          >
            {busy === key ? 'Procesando…' : ACTIONS[key].label}
          </button>
        ))}
      />

      <div className="admin-detail-grid">
        <section className="admin-card" aria-labelledby="admin-order-status-title">
          <h2 id="admin-order-status-title">Estado</h2>
          <p className="admin-detail-status"><OrderStatus status={order.status} /></p>
          <p className="admin-field-hint">{STATUS_HINTS[order.status]}</p>
        </section>

        <section className="admin-card" aria-labelledby="admin-order-customer-title">
          <h2 id="admin-order-customer-title">Cliente</h2>
          <dl className="admin-detail-data">
            {customer.company && (<><dt>Empresa</dt><dd>{customer.company}</dd></>)}
            <dt>Nombre</dt><dd>{customer.name}</dd>
            <dt>Correo</dt><dd>{customer.email ? <a href={`mailto:${customer.email}`}>{customer.email}</a> : '-'}</dd>
            <dt>Cuenta</dt><dd>{labelFor(ROLE_LABELS, customer.role)}</dd>
            <dt>Precios</dt><dd>{order.segment === 'b2b' ? 'Netos de distribuidor' : 'De cliente final, con IVA'}</dd>
          </dl>
        </section>

        <section className="admin-card" aria-labelledby="admin-order-payment-title">
          <h2 id="admin-order-payment-title">Pago</h2>
          {payment ? (
            <dl className="admin-detail-data">
              <dt>Estado</dt><dd><PaymentStatus status={payment.status} /></dd>
              <dt>Monto</dt><dd>{formatCLP(payment.amount)}</dd>
              <dt>Método</dt><dd>{payment.method === 'webpay' ? 'Webpay' : payment.method}</dd>
              <dt>Pagado el</dt><dd>{payment.paid_at ? formatDateTime(payment.paid_at) : '-'}</dd>
            </dl>
          ) : (
            <p className="admin-empty">El cliente todavía no inicia el pago.</p>
          )}
        </section>
      </div>

      <section className="admin-card" aria-labelledby="admin-order-items-title">
        <h2 id="admin-order-items-title">Productos</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th className="num">Cantidad</th>
                <th className="num">Precio unitario</th>
                <th className="num">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <Link to={`/admin/productos/${item.product_id}`} className="admin-cell-title">{item.name}</Link>
                    <span className="admin-cell-meta">{item.brand} · SKU {item.sku}</span>
                  </td>
                  <td className="num">{item.quantity}</td>
                  <td className="num">{formatCLP(item.unit_price)}</td>
                  <td className="num">{formatCLP(item.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="admin-order-totals" data-testid="admin-order-totals">
          <dt>Neto</dt><dd>{formatCLP(order.net_amount)}</dd>
          <dt>IVA (19 %)</dt><dd>{formatCLP(order.tax_amount)}</dd>
          <dt>Total</dt><dd>{formatCLP(order.total)}</dd>
        </dl>
        <p className="admin-field-hint">
          {order.prices_include_tax
            ? 'Cliente final: los precios unitarios incluyen IVA.'
            : 'Distribuidor: los precios unitarios son netos y el IVA se suma al total.'}
        </p>
      </section>
    </>
  );
}
