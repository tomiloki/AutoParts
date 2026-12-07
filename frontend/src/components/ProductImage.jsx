import React, { useEffect, useState } from 'react';

import { categoryImageFor } from '../utils/categoryImages';

export const PRODUCT_PLACEHOLDER = '/product-placeholder.svg';

/**
 * Imagen de producto. Si el producto no tiene foto o no carga, usa la foto
 * referencial de su categoría y, si tampoco hay, un placeholder.
 */
export default function ProductImage({ src, alt, category, ...props }) {
  const candidates = [src, categoryImageFor(category), PRODUCT_PLACEHOLDER].filter(Boolean);
  const key = candidates.join('|');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [key]);

  const current = candidates[Math.min(index, candidates.length - 1)];
  const isProductPhoto = Boolean(src) && current === src;

  return (
    <img
      {...props}
      src={current}
      alt={isProductPhoto ? alt : ''}
      data-image-kind={isProductPhoto ? 'product' : current === PRODUCT_PLACEHOLDER ? 'placeholder' : 'category'}
      onError={() => setIndex((value) => Math.min(value + 1, candidates.length - 1))}
    />
  );
}
