import React from 'react';

import { formatCLP } from '../utils/pricing';

export default function PriceSummary({ amounts, lineClassName, totalClassName, totalLabel = 'Total' }) {
  const { net, tax, total, pricesIncludeTax } = amounts;

  if (pricesIncludeTax) {
    return (
      <>
        <p className={totalClassName} data-testid="price-total">{totalLabel}: ${formatCLP(total)} CLP</p>
        <p className={lineClassName}>Incluye IVA (19%): ${formatCLP(tax)} CLP</p>
      </>
    );
  }

  return (
    <>
      <p className={lineClassName}>Neto: ${formatCLP(net)} CLP</p>
      <p className={lineClassName}>IVA (19%): ${formatCLP(tax)} CLP</p>
      <p className={totalClassName} data-testid="price-total">{totalLabel}: ${formatCLP(total)} CLP</p>
    </>
  );
}
