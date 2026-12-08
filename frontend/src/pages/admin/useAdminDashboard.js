import { useEffect, useMemo, useState } from 'react';

import {
  createAdminCategory,
  createAdminHomePromo,
  createAdminProduct,
  deleteAdminCategory,
  deleteAdminHomePromo,
  deleteAdminProduct,
  getAdminCategories,
  getAdminHomePromos,
  getAdminMetrics,
  getAdminOrders,
  getAdminPayments,
  getAdminProducts,
  getAdminUsers,
  updateAdminHomePromo,
  updateAdminOrderStatus,
  updateAdminPaymentStatus,
  updateAdminProduct,
  updateAdminUser,
} from '../../services/adminService';

export const ORDER_STATUSES = ['pendiente', 'pago_en_proceso', 'completado', 'rechazado', 'cancelado'];
export const PAYMENT_STATUSES = ['pendiente', 'iniciada', 'pagado', 'rechazado', 'reembolsado', 'reembolso_pendiente'];
export const USER_ROLES = ['customer', 'distributor', 'admin'];

export const INITIAL_PRODUCT_FORM = {
  sku: '',
  brand: '',
  internal_code: '',
  name: '',
  category_id: '',
  price: '',
  sale_price: '',
  quantity: '',
  description: '',
};

export const PROMO_KINDS = [
  ['oferta', 'Oferta'],
  ['marca', 'Marca destacada'],
  ['liquidacion', 'Liquidación'],
  ['novedad', 'Novedad'],
  ['temporada', 'Temporada'],
];

export const INITIAL_PROMO_FORM = {
  kind: 'oferta',
  title: '',
  text: '',
  cta_label: 'Ver productos',
  product_id: '',
  link: '',
  image: '',
  position: '1',
  is_active: true,
};

// Primer mensaje de validación que devuelve la API, sea cual sea el campo.
function firstApiError(err, fallback) {
  const data = err.response?.data;
  if (!data || typeof data !== 'object') return fallback;
  const first = Object.values(data)[0];
  return (Array.isArray(first) ? first[0] : first) || fallback;
}

function categoryIdFor(product) {
  return product.category?.id ?? product.category ?? '';
}

export function useAdminDashboard() {
  const [metrics, setMetrics] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);
  const [users, setUsers] = useState([]);
  const [categories, setCategories] = useState([]);
  const [promos, setPromos] = useState([]);
  const [promoForm, setPromoForm] = useState(INITIAL_PROMO_FORM);
  const [editingPromoId, setEditingPromoId] = useState(null);
  const [promoError, setPromoError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [opMessage, setOpMessage] = useState('');

  const [categoryName, setCategoryName] = useState('');
  const [productForm, setProductForm] = useState(INITIAL_PRODUCT_FORM);
  const [editingProductId, setEditingProductId] = useState(null);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [m, productsData, ordersData, paymentsData, usersData, categoriesData, promosData] = await Promise.all([
        getAdminMetrics(),
        getAdminProducts(),
        getAdminOrders(),
        getAdminPayments(),
        getAdminUsers(),
        getAdminCategories(),
        getAdminHomePromos(),
      ]);
      setMetrics(m);
      setProducts(productsData.results ?? productsData);
      setOrders(ordersData.results ?? ordersData);
      setPayments(paymentsData.results ?? paymentsData);
      setUsers(usersData.results ?? usersData);
      setCategories(categoriesData.results ?? categoriesData);
      const promoList = promosData.results ?? promosData;
      setPromos(promoList);
      // Una promoción nueva propone quedar al final.
      setPromoForm((prev) => (prev.title ? prev : { ...prev, position: String(promoList.length + 1) }));
    } catch {
      setError('No fue posible cargar el backoffice.');
      setMetrics(null);
      setProducts([]);
      setOrders([]);
      setPayments([]);
      setUsers([]);
      setCategories([]);
      setPromos([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const summaryCards = useMemo(() => {
    if (!metrics) return [];
    return [
      { label: 'Órdenes totales', value: metrics.orders_total },
      { label: 'Pendientes', value: metrics.orders_pending },
      { label: 'Completadas', value: metrics.orders_completed },
      { label: 'Stock crítico', value: metrics.stock_critical },
      { label: 'Ingresos', value: `$${Math.round(metrics.revenue_paid || 0).toLocaleString('es-CL')}` },
    ];
  }, [metrics]);

  const showOperationMessage = (message) => {
    setOpMessage(message);
    window.setTimeout(() => setOpMessage(''), 2200);
  };

  const resetProductForm = () => {
    setEditingProductId(null);
    setProductForm(INITIAL_PRODUCT_FORM);
  };

  const handleCreateCategory = async (event) => {
    event.preventDefault();
    if (!categoryName.trim()) return;

    try {
      await createAdminCategory({ name: categoryName.trim() });
      setCategoryName('');
      showOperationMessage('Categoría creada');
      await loadData();
    } catch {
      setError('No fue posible crear la categoría.');
    }
  };

  const handleDeleteCategory = async (category) => {
    const hasProducts = products.some((product) => categoryIdFor(product) === category.id);
    if (hasProducts) {
      setError('No se puede eliminar una categoría con productos asociados.');
      return;
    }

    if (!window.confirm(`¿Eliminar la categoría "${category.name}"?`)) return;

    try {
      await deleteAdminCategory(category.id);
      showOperationMessage('Categoría eliminada');
      await loadData();
    } catch {
      setError('No fue posible eliminar la categoría.');
    }
  };

  const handleCreateOrUpdateProduct = async (event) => {
    event.preventDefault();

    const payload = {
      ...productForm,
      category_id: Number(productForm.category_id),
      price: Number(productForm.price),
      sale_price: productForm.sale_price === '' ? null : Number(productForm.sale_price),
      quantity: Number(productForm.quantity),
    };

    try {
      if (editingProductId) {
        await updateAdminProduct(editingProductId, payload);
        showOperationMessage('Producto actualizado');
      } else {
        await createAdminProduct(payload);
        showOperationMessage('Producto creado');
      }
      resetProductForm();
      await loadData();
    } catch (err) {
      setError(err.response?.data?.sale_price?.[0] || 'No fue posible guardar el producto.');
    }
  };

  const startEditProduct = (product) => {
    setEditingProductId(product.id);
    setProductForm({
      sku: product.sku,
      brand: product.brand,
      internal_code: product.internal_code,
      name: product.name,
      category_id: String(categoryIdFor(product)),
      price: String(product.price),
      sale_price: product.sale_price == null ? '' : String(product.sale_price),
      quantity: String(product.quantity),
      description: product.description || '',
    });
  };

  const handleDeleteProduct = async (product) => {
    if (!window.confirm(`¿Eliminar el producto "${product.name}"?`)) return;

    try {
      await deleteAdminProduct(product.id);
      showOperationMessage('Producto eliminado');
      if (editingProductId === product.id) resetProductForm();
      await loadData();
    } catch (err) {
      setError(err.response?.data?.detail || 'No fue posible eliminar el producto.');
    }
  };

  const resetPromoForm = () => {
    setEditingPromoId(null);
    setPromoError('');
    setPromoForm({ ...INITIAL_PROMO_FORM, position: String(promos.length + 1) });
  };

  const handleSavePromo = async (event) => {
    event.preventDefault();
    setPromoError('');
    const payload = {
      ...promoForm,
      product_id: promoForm.product_id === '' ? null : Number(promoForm.product_id),
      position: Number(promoForm.position) || 0,
    };
    try {
      if (editingPromoId) {
        await updateAdminHomePromo(editingPromoId, payload);
        showOperationMessage('Promoción actualizada');
      } else {
        await createAdminHomePromo(payload);
        showOperationMessage('Promoción creada');
      }
      setEditingPromoId(null);
      setPromoForm(INITIAL_PROMO_FORM);
      await loadData();
    } catch (err) {
      setPromoError(firstApiError(err, 'No fue posible guardar la promoción.'));
    }
  };

  const startEditPromo = (promo) => {
    setEditingPromoId(promo.id);
    setPromoError('');
    setPromoForm({
      kind: promo.kind,
      title: promo.title,
      text: promo.text || '',
      cta_label: promo.cta_label,
      product_id: promo.product ? String(promo.product.id) : '',
      link: promo.link || '',
      image: promo.image || '',
      position: String(promo.position),
      is_active: promo.is_active,
    });
  };

  const handleTogglePromo = async (promo) => {
    try {
      await updateAdminHomePromo(promo.id, { is_active: !promo.is_active });
      showOperationMessage(promo.is_active ? 'Promoción pausada' : 'Promoción activada');
      await loadData();
    } catch (err) {
      setPromoError(firstApiError(err, 'No fue posible cambiar la promoción.'));
    }
  };

  const handleDeletePromo = async (promo) => {
    if (!window.confirm(`¿Eliminar la promoción "${promo.title}"?`)) return;
    try {
      await deleteAdminHomePromo(promo.id);
      showOperationMessage('Promoción eliminada');
      if (editingPromoId === promo.id) {
        setEditingPromoId(null);
        setPromoForm(INITIAL_PROMO_FORM);
      }
      await loadData();
    } catch (err) {
      setPromoError(firstApiError(err, 'No fue posible eliminar la promoción.'));
    }
  };

  const handleOrderStatus = async (orderId, nextStatus) => {
    try {
      await updateAdminOrderStatus(orderId, nextStatus);
      showOperationMessage('Estado de orden actualizado');
      await loadData();
    } catch {
      setError('No fue posible actualizar el estado de la orden.');
    }
  };

  const handlePaymentStatus = async (paymentId, nextStatus) => {
    try {
      await updateAdminPaymentStatus(paymentId, nextStatus);
      showOperationMessage('Estado de pago actualizado');
      await loadData();
    } catch {
      setError('No fue posible actualizar el estado del pago.');
    }
  };

  const handleUserRole = async (userId, role) => {
    try {
      await updateAdminUser(userId, { role });
      showOperationMessage('Rol actualizado');
      await loadData();
    } catch {
      setError('No fue posible actualizar el rol.');
    }
  };

  const handleRejectDistributor = async (userId) => {
    try {
      await updateAdminUser(userId, { distributor_requested: false });
      showOperationMessage('Solicitud de distribuidor rechazada');
      await loadData();
    } catch {
      setError('No fue posible rechazar la solicitud.');
    }
  };

  const handleUserActive = async (userId, isActive) => {
    try {
      await updateAdminUser(userId, { is_active: isActive });
      showOperationMessage('Estado de usuario actualizado');
      await loadData();
    } catch {
      setError('No fue posible actualizar el estado del usuario.');
    }
  };

  return {
    categories,
    categoryName,
    editingProductId,
    editingPromoId,
    error,
    handlers: {
      handleCreateCategory,
      handleCreateOrUpdateProduct,
      handleDeleteCategory,
      handleDeleteProduct,
      handleDeletePromo,
      handleSavePromo,
      handleTogglePromo,
      handleOrderStatus,
      handlePaymentStatus,
      handleRejectDistributor,
      handleUserActive,
      handleUserRole,
      loadData,
      resetProductForm,
      resetPromoForm,
      setCategoryName,
      setProductForm,
      setPromoForm,
      startEditProduct,
      startEditPromo,
    },
    loading,
    opMessage,
    orders,
    payments,
    productForm,
    products,
    promoError,
    promoForm,
    promos,
    summaryCards,
    users,
  };
}
