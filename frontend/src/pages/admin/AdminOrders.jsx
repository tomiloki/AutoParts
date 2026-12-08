import React from 'react';
import { useOutletContext } from 'react-router-dom';

import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, labelFor } from '../../constants/labels';
import { updateAdminOrderStatus, updateAdminPaymentStatus } from '../../services/adminService';
import { AdminPageHeader } from './AdminLayout';
import { ORDER_STATUSES, PAYMENT_STATUSES, formatCLP } from './useAdminData';

export default function AdminOrders() {
  const { orders, payments, run } = useOutletContext();

  const changeOrder = (id, status) =>
    run(() => updateAdminOrderStatus(id, status), {
      success: 'Estado del pedido actualizado',
      error: 'No fue posible actualizar el estado del pedido.',
    });
  const changePayment = (id, status) =>
    run(() => updateAdminPaymentStatus(id, status), {
      success: 'Estado del pago actualizado',
      error: 'No fue posible actualizar el estado del pago.',
    });

  return (
    <>
      <AdminPageHeader title="Pedidos" description="Pedidos de la tienda y sus pagos con Webpay." />

      <section className="admin-card" aria-labelledby="admin-orders-title">
        <h2 id="admin-orders-title">Pedidos</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>N.º</th>
                <th>Cliente</th>
                <th>Estado</th>
                <th>Total</th>
                <th>Cambiar estado</th>
              </tr>
            </thead>
            <tbody>
              {orders.length === 0 && (
                <tr><td colSpan={5}>Todavía no hay pedidos.</td></tr>
              )}
              {orders.map((order) => (
                <tr key={order.id}>
                  <td>#{order.id}</td>
                  <td>{order.user?.username || '-'}</td>
                  <td>{labelFor(ORDER_STATUS_LABELS, order.status)}</td>
                  <td>{formatCLP(order.total)}</td>
                  <td>
                    <select
                      aria-label={`Estado del pedido ${order.id}`}
                      value={order.status}
                      onChange={(event) => changeOrder(order.id, event.target.value)}
                    >
                      {ORDER_STATUSES.map((status) => (
                        <option key={status} value={status}>{labelFor(ORDER_STATUS_LABELS, status)}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-card" aria-labelledby="admin-payments-title">
        <h2 id="admin-payments-title">Pagos</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>N.º pago</th>
                <th>Pedido</th>
                <th>Cliente</th>
                <th>Monto</th>
                <th>Método</th>
                <th>Estado</th>
                <th>Cambiar estado</th>
              </tr>
            </thead>
            <tbody>
              {payments.length === 0 && (
                <tr><td colSpan={7}>Todavía no hay pagos.</td></tr>
              )}
              {payments.map((payment) => (
                <tr key={payment.id}>
                  <td>{payment.id}</td>
                  <td>#{payment.order_id}</td>
                  <td>{payment.username || '-'}</td>
                  <td>{formatCLP(payment.amount)}</td>
                  <td>{payment.method}</td>
                  <td>{labelFor(PAYMENT_STATUS_LABELS, payment.status)}</td>
                  <td>
                    <select
                      aria-label={`Estado del pago ${payment.id}`}
                      value={payment.status}
                      onChange={(event) => changePayment(payment.id, event.target.value)}
                    >
                      {PAYMENT_STATUSES.map((status) => (
                        <option key={status} value={status}>{labelFor(PAYMENT_STATUS_LABELS, status)}</option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
