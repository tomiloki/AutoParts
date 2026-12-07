export const TAX_RATE = 0.19;

export const formatCLP = (value) => Math.round(Number(value) || 0).toLocaleString('es-CL');

// Misma regla que el backend: el precio de lista incluye IVA; el precio mayorista es neto.
export function summarizeAmounts(itemsTotal, pricesIncludeTax) {
  if (pricesIncludeTax) {
    const total = Math.round(itemsTotal);
    const net = Math.round(total / (1 + TAX_RATE));
    return { net, tax: total - net, total, pricesIncludeTax };
  }
  const net = Math.round(itemsTotal);
  const total = Math.round(net * (1 + TAX_RATE));
  return { net, tax: total - net, total, pricesIncludeTax };
}

// Usa los montos que calculó el backend para el pedido.
export function orderAmounts(order) {
  return {
    net: order.net_amount,
    tax: order.tax_amount,
    total: order.total_with_tax,
    pricesIncludeTax: order.prices_include_tax,
  };
}
