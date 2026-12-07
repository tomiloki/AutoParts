import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuth } from '../context/authContext';

/**
 * Devuelve `ensureLoggedIn(notice)`: true si hay sesión; si no, lleva al login
 * con un aviso y la ruta actual para volver después de ingresar.
 */
export function useLoginRedirect() {
  const { isLoggedIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  return useCallback(
    (notice) => {
      if (isLoggedIn) return true;
      navigate('/login', { state: { from: `${location.pathname}${location.search}`, notice } });
      return false;
    },
    [isLoggedIn, navigate, location.pathname, location.search]
  );
}
