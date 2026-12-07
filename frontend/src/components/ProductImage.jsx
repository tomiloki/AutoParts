import React, { useState } from 'react';

export const PRODUCT_PLACEHOLDER = '/product-placeholder.svg';

/** Imagen de producto que cae a un placeholder si no hay URL o si la foto no carga. */
export default function ProductImage({ src, alt, ...props }) {
  const [failed, setFailed] = useState(false);
  const showPlaceholder = !src || failed;

  return (
    <img
      {...props}
      src={showPlaceholder ? PRODUCT_PLACEHOLDER : src}
      alt={showPlaceholder ? '' : alt}
      onError={() => setFailed(true)}
    />
  );
}
