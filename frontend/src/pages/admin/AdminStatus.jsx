import React from 'react';

import { ORDER_STATUS_LABELS, PAYMENT_STATUS_LABELS, labelFor } from '../../constants/labels';

// El tono acompaña al texto del estado; nunca lo reemplaza.
const ORDER_TONES = {
  pendiente: 'is-waiting',
  pago_en_proceso: 'is-waiting',
  completado: 'is-good',
  rechazado: 'is-bad',
  cancelado: 'is-off',
};

const PAYMENT_TONES = {
  pendiente: 'is-waiting',
  iniciada: 'is-waiting',
  pagado: 'is-good',
  rechazado: 'is-bad',
  reembolsado: 'is-off',
  reembolso_pendiente: 'is-alert',
};

export function OrderStatus({ status }) {
  return <span className={`admin-status ${ORDER_TONES[status] || ''}`}>{labelFor(ORDER_STATUS_LABELS, status)}</span>;
}

export function PaymentStatus({ status }) {
  if (!status) return <span className="admin-muted">Sin pago</span>;
  return <span className={`admin-status ${PAYMENT_TONES[status] || ''}`}>{labelFor(PAYMENT_STATUS_LABELS, status)}</span>;
}

export const SEGMENT_LABELS = { b2c: 'Cliente final', b2b: 'Distribuidor' };

export function CustomerCell({ customer, segment }) {
  return (
    <>
      <span className="admin-cell-title">{customer?.company || customer?.name || '-'}</span>
      <span className="admin-cell-meta">
        {customer?.company ? `${customer.name} · ` : ''}
        {SEGMENT_LABELS[segment] || (customer?.role === 'distributor' ? 'Distribuidor' : 'Cliente final')}
      </span>
    </>
  );
}
