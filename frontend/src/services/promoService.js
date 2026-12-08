import api from './api';

// Promociones activas de la portada, en el orden que fijó el admin.
export const getHomePromos = async () => {
  const response = await api.get('/home-promos/');
  return response.data ?? [];
};
