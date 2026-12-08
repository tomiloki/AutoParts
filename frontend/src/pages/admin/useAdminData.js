import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';

import {
  getAdminCategories,
  getAdminHomePromos,
  getAdminMetrics,
  getAdminOrders,
  getAdminPayments,
  getAdminProducts,
  getAdminUsers,
} from '../../services/adminService';

export const ORDER_STATUSES = ['pendiente', 'pago_en_proceso', 'completado', 'rechazado', 'cancelado'];
export const PAYMENT_STATUSES = ['pendiente', 'iniciada', 'pagado', 'rechazado', 'reembolsado', 'reembolso_pendiente'];
export const USER_ROLES = ['customer', 'distributor', 'admin'];

// Bajo este stock un producto aparece como crítico (mismo umbral que /api/admin/metrics/).
export const LOW_STOCK = 5;

// Primer mensaje de validación que devuelve la API, sea cual sea el campo.
export function firstApiError(err, fallback) {
  const data = err?.response?.data;
  if (!data || typeof data !== 'object') return fallback;
  const first = Object.values(data)[0];
  return (Array.isArray(first) ? first[0] : first) || fallback;
}

export function categoryIdFor(product) {
  return product.category?.id ?? product.category ?? '';
}

// La tienda muestra un producto si está publicado y tiene categoría (igual que el backend).
export function isVisible(product) {
  return product.is_active !== false && Boolean(product.category);
}

export function discountPercent(product) {
  if (product.sale_price == null || !Number(product.price)) return 0;
  return Math.round((1 - Number(product.sale_price) / Number(product.price)) * 100);
}

export function formatCLP(value) {
  return `$${Math.round(Number(value) || 0).toLocaleString('es-CL')}`;
}

const listOf = (data) => data?.results ?? data ?? [];

// Datos que comparten todas las secciones de Administración. Se cargan una vez al entrar y
// se recargan después de cada cambio, así cada página ve lo mismo que guardó la API.
export function useAdminData() {
  const [data, setData] = useState({
    metrics: null,
    products: [],
    orders: [],
    payments: [],
    users: [],
    categories: [],
    promos: [],
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const reload = useCallback(async () => {
    try {
      const [metrics, products, orders, payments, users, categories, promos] = await Promise.all([
        getAdminMetrics(),
        getAdminProducts(),
        getAdminOrders(),
        getAdminPayments(),
        getAdminUsers(),
        getAdminCategories(),
        getAdminHomePromos(),
      ]);
      setData({
        metrics,
        products: listOf(products),
        orders: listOf(orders),
        payments: listOf(payments),
        users: listOf(users),
        categories: listOf(categories),
        promos: listOf(promos),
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
