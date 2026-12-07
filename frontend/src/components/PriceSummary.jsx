import React from 'react';

import { formatCLP } from '../utils/pricing';

function PriceRow({ label, value, className = '', testId }) {
  return (
    <p className={`price-row ${className}`} data-testid={testId}>
      <span>{label}</span>
      <span>${formatCLP(value)} CLP</span>
    </p>
  );
}

/** Desglose neto, IVA y total, con los montos alineados a la derecha. */
export default function PriceSummary({ amounts, totalLabel = 'Total' }) {
  const { net, tax, total, pricesIncludeTax } = amounts;

  return (
    <div className="price-summary">
      <PriceRow label="Neto" value={net} />
      <PriceRow label={pricesIncludeTax ? 'IVA incluido (19%)' : 'IVA (19%)'} value={tax} />
      <PriceRow label={totalLabel} value={total} className="price-row-total" testId="price-total" />
    </div>
  );
}
