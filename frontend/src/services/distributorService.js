import api from './api';

// Estado de la solicitud de distribuidor del usuario: none, pending, rejected o approved.
export const getDistributorApplication = async () => {
  const response = await api.get('/distributor-application/');
  return response.data;
};

export const submitDistributorApplication = async (company) => {
  const response = await api.post('/distributor-application/', company);
  return response.data;
};
