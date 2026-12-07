export const ORDER_STATUS_LABELS = {
  pendiente: 'Pendiente de pago',
  pago_en_proceso: 'Pago en proceso',
  completado: 'Completado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
};

export const PAYMENT_STATUS_LABELS = {
  pendiente: 'Pendiente',
  iniciada: 'Iniciado',
  pagado: 'Pagado',
  rechazado: 'Rechazado',
  reembolsado: 'Reembolsado',
  reembolso_pendiente: 'Reembolso pendiente',
};

export const ROLE_LABELS = {
  customer: 'Cliente',
  distributor: 'Distribuidor',
  admin: 'Administrador',
};

export function labelFor(labels, value) {
  return labels[value] || value;
}
