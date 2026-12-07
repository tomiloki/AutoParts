import { useEffect } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/**
 * Lleva la página arriba al navegar a otra ruta o cambiar los filtros.
 * Con atrás/adelante (POP) deja que el navegador restaure la posición.
 */
export default function ScrollToTop() {
  const { pathname, search } = useLocation();
  const navigationType = useNavigationType();

  useEffect(() => {
    if (navigationType !== 'POP') {
      window.scrollTo(0, 0);
    }
  }, [pathname, search, navigationType]);

  return null;
}
