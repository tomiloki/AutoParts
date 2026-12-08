import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';

import {
  getAdminCategories,
  getAdminHomeFeatured,
  getAdminHomePromos,
  getAdminProducts,
  getAdminUsers,
} from '../../services/adminService';

export const ORDER_STATUSES = ['pendiente', 'pago_en_proceso', 'completado', 'rechazado', 'cancelado'];
export const PAYMENT_STATUSES = ['pendiente', 'iniciada', 'pagado', 'rechazado', 'reembolsado', 'reembolso_pendiente'];
export const USER_ROLES = ['customer', 'distributor', 'admin'];

// Con este stock o menos un producto aparece como stock bajo.
export const LOW_STOCK = 5;

// Primer mensaje de validación que devuelve la API, sea cual sea el campo.
export function firstApiError(err, fallback) {
  const data = err?.response?.data;
  if (!data || typeof data !== 'object') return fallback;
  const first = Object.values(data)[0];
  return (Array.isArray(first) ? first[0] : first) || fallback;
}

// Para buscar sin importar mayúsculas ni tildes.
export function normalize(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function categoryIdFor(product) {
  return product.category?.id ?? product.category ?? '';
}

// La tienda muestra un producto si está publicado y tiene categoría (igual que el backend).
export function isVisible(product) {
  return product.is_active !== false && Boolean(product.category);
}

// Tiene precio de oferta y la oferta no está pausada.
export function hasActiveOffer(product) {
  return product.sale_price != null && product.sale_active !== false;
}

export function discountPercent(product) {
  if (product.sale_price == null || !Number(product.price)) return 0;
  return Math.round((1 - Number(product.sale_price) / Number(product.price)) * 100);
}

export function formatCLP(value) {
  return `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`;
}

const listOf = (data) => data?.results ?? data ?? [];

// Catálogo y clientes, que comparten las secciones de Administración. Se cargan una vez al entrar
// y se recargan después de cada cambio, así cada página ve lo mismo que guardó la API. Pedidos,
// pagos y ventas se piden aparte, por página y por período, porque crecen sin límite.
export function useAdminData() {
  const [data, setData] = useState({
    products: [],
    users: [],
    categories: [],
    promos: [],
    featured: [],
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const reload = useCallback(async () => {
    try {
      const [products, users, categories, promos, featured] = await Promise.all([
        getAdminProducts(),
        getAdminUsers(),
        getAdminCategories(),
        getAdminHomePromos(),
        getAdminHomeFeatured(),
      ]);
      setData({
        products: listOf(products),
        users: listOf(users),
        categories: listOf(categories),
        promos: listOf(promos),
        featured: listOf(featured),
      });
      setLoadError('');
    } catch {
      setLoadError('No fue posible cargar la administración.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  // Ejecuta un cambio, avisa el resultado y recarga. Devuelve true si salió bien; los errores de
  // validación quedan en `onError` para que el formulario los muestre junto a sus campos.
  const run = useCallback(
    async (action, { success, error, onError } = {}) => {
      try {
        await action();
        if (success) toast.success(success);
        await reload();
        return true;
      } catch (err) {
        const message = firstApiError(err, error || 'No fue posible guardar el cambio.');
        if (onError) onError(message, err);
        else toast.error(message);
        return false;
      }
    },
    [reload]
  );

  return { ...data, loading, loadError, reload, run };
}

export function formatCompactCLP(value) {
  const compact = new Intl.NumberFormat('es-CL', { notation: 'compact', maximumFractionDigits: 1 });
  return `$${compact.format(Number(value) || 0)}`;
}

export function formatDateTime(value) {
  if (!value) return '-';
  return new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

// Pide datos a la API cada vez que cambian los parámetros. Mientras recarga deja visible lo
// anterior (loading con data) en vez de vaciar la tabla.
export function useAdminRequest(fetcher, params) {
  const key = JSON.stringify(params);
  const [state, setState] = useState({ data: null, error: '', loading: true });

  const load = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true }));
    try {
      const data = await fetcher(JSON.parse(key));
      setState({ data, error: '', loading: false });
    } catch (err) {
      setState((prev) => ({ ...prev, error: firstApiError(err, 'No fue posible cargar los datos.'), loading: false }));
    }
  }, [fetcher, key]);

  useEffect(() => {
    load();
  }, [load]);

  return { ...state, reload: load };
}
