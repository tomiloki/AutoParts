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

export const getAdminMetrics = async () => {
  const response = await api.get("/admin/metrics/");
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

export const getAdminOrders = (params = {}) => getAllPages("/admin/orders/", params);

export const updateAdminOrderStatus = async (id, status) => {
  const response = await api.patch(`/admin/orders/${id}/`, { status });
  return response.data;
};

export const getAdminPayments = (params = {}) => getAllPages("/admin/payments/", params);

export const updateAdminPaymentStatus = async (id, status) => {
  const response = await api.patch(`/admin/payments/${id}/`, { status });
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
