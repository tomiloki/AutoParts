import api from "./api";

// Las listas de Administración se muestran completas: se recorren todas las paginas de la API.
async function getAllPages(url, params = {}) {
  let page = 1;
  let items = [];
  for (;;) {
    const { data } = await api.get(url, { params: { ...params, page } });
    if (!Array.isArray(data.results)) return data;
    items = items.concat(data.results);
    if (!data.next) return items;
    page += 1;
  }
}

// Ventas del período (7, 30 o 90 días) y lo que está por revisar.
export const getAdminMetrics = async (days = 30) => {
  const response = await api.get("/admin/metrics/", { params: { days } });
  return response.data;
};

export const getAdminProducts = (params = {}) => getAllPages("/admin/products/", params);

export const createAdminProduct = async (payload) => {
  const response = await api.post("/admin/products/", payload);
  return response.data;
};

export const updateAdminProduct = async (id, payload) => {
  const response = await api.patch(`/admin/products/${id}/`, payload);
  return response.data;
};

export const deleteAdminProduct = async (id) => {
  await api.delete(`/admin/products/${id}/`);
};

export const getAdminCategories = () => getAllPages("/admin/categories/");

export const createAdminCategory = async (payload) => {
  const response = await api.post("/admin/categories/", payload);
  return response.data;
};

export const updateAdminCategory = async (id, payload) => {
  const response = await api.patch(`/admin/categories/${id}/`, payload);
  return response.data;
};

export const deleteAdminCategory = async (id) => {
  await api.delete(`/admin/categories/${id}/`);
};

// Pedidos y pagos se piden de a una página (20), con los filtros que aplica la API.
export const getAdminOrders = async (params = {}) => {
  const response = await api.get("/admin/orders/", { params });
  return response.data;
};

export const getAdminOrder = async (id) => {
  const response = await api.get(`/admin/orders/${id}/`);
  return response.data;
};

export const cancelAdminOrder = async (id) => {
  const response = await api.post(`/admin/orders/${id}/cancel/`);
  return response.data;
};

export const retryAdminRefund = async (id) => {
  const response = await api.post(`/admin/orders/${id}/retry-refund/`);
  return response.data;
};

export const getAdminPayments = async (params = {}) => {
  const response = await api.get("/admin/payments/", { params });
  return response.data;
};

export const getAdminUsers = (params = {}) => getAllPages("/admin/users/", params);

export const updateAdminUser = async (id, payload) => {
  const response = await api.patch(`/admin/users/${id}/`, payload);
  return response.data;
};

export const getAdminHomePromos = async () => {
  const response = await api.get("/admin/home-promos/");
  return response.data;
};

export const createAdminHomePromo = async (payload) => {
  const response = await api.post("/admin/home-promos/", payload);
  return response.data;
};

export const updateAdminHomePromo = async (id, payload) => {
  const response = await api.patch(`/admin/home-promos/${id}/`, payload);
  return response.data;
};

export const deleteAdminHomePromo = async (id) => {
  await api.delete(`/admin/home-promos/${id}/`);
};

export const getAdminHomeFeatured = async () => {
  const response = await api.get("/admin/home-featured/");
  return response.data;
};

// Guarda la lista completa de destacados en este orden (reemplaza la anterior).
export const saveAdminHomeFeatured = async (productIds) => {
  const response = await api.put("/admin/home-featured/", { product_ids: productIds });
  return response.data;
};
