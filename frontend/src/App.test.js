import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import App from './App';
import Navbar from './components/Navbar';
import CheckoutSuccess from './components/CheckoutSuccess';
import ProductCard from './components/ProductCard';
import Cart from './pages/Cart';
import Home from './pages/Home';
import Catalog from './pages/Catalog';
import AdminLayout from './pages/admin/AdminLayout';
import AdminCategories from './pages/admin/AdminCategories';
import AdminCustomers, { DistributorRequests } from './pages/admin/AdminCustomers';
import AdminOrderDetail from './pages/admin/AdminOrderDetail';
import AdminOrders from './pages/admin/AdminOrders';
import AdminProductForm from './pages/admin/AdminProductForm';
import AdminProducts from './pages/admin/AdminProducts';
import AdminSummary from './pages/admin/AdminSummary';
import AdminHomePromos, { FeaturedManager, INITIAL_PROMO_FORM, PromoManager } from './pages/admin/AdminHomePromos';
import * as adminService from './services/adminService';
import Login from './pages/Login';
import Register from './pages/Register';
import ProductImage from './components/ProductImage';
import * as authContext from './context/authContext';
import { addToCart, getCartItems } from './services/cartService';
import { getCategories } from './services/categoryService';
import { getProducts } from './services/productService';
import { getHomeFeatured, getHomePromos } from './services/promoService';
import { getDistributorApplication, submitDistributorApplication } from './services/distributorService';
import Distributors from './pages/Distributors';
import { activeNavKey } from './components/Navbar';
import { commitWebpay } from './services/paymentService';

jest.mock('./services/categoryService', () => ({
  getCategories: jest.fn(),
}));

jest.mock('./services/productService', () => ({
  getProducts: jest.fn(),
}));

jest.mock('./services/promoService', () => ({
  getHomeFeatured: jest.fn(),
  getHomePromos: jest.fn(),
}));

jest.mock('./services/distributorService', () => ({
  getDistributorApplication: jest.fn(),
  submitDistributorApplication: jest.fn(),
}));

jest.mock('./services/paymentService', () => ({
  commitWebpay: jest.fn(),
  initWebpay: jest.fn(),
}));

jest.mock('./services/adminService', () => ({
  getAdminMetrics: jest.fn(),
  getAdminProducts: jest.fn(),
  getAdminOrders: jest.fn(),
  getAdminPayments: jest.fn(),
  getAdminUsers: jest.fn(),
  getAdminCategories: jest.fn(),
  getAdminHomePromos: jest.fn(),
  getAdminHomeFeatured: jest.fn(),
  saveAdminHomeFeatured: jest.fn(),
  createAdminProduct: jest.fn(),
  updateAdminProduct: jest.fn(),
  deleteAdminProduct: jest.fn(),
  createAdminCategory: jest.fn(),
  updateAdminCategory: jest.fn(),
  deleteAdminCategory: jest.fn(),
  createAdminHomePromo: jest.fn(),
  updateAdminHomePromo: jest.fn(),
  deleteAdminHomePromo: jest.fn(),
  getAdminOrder: jest.fn(),
  cancelAdminOrder: jest.fn(),
  retryAdminRefund: jest.fn(),
  updateAdminUser: jest.fn(),
}));

jest.mock('./services/cartService', () => ({
  addToCart: jest.fn(),
  getCartItems: jest.fn(),
}));

jest.mock('./context/authContext', () => {
  const actual = jest.requireActual('./context/authContext');
  return {
    ...actual,
    useAuth: jest.fn(),
  };
});

const sampleProduct = {
  id: 10,
  sku: 'SKU-10',
  brand: 'ACME',
  name: 'Filtro premium',
  category: { id: 1, name: 'Filtros' },
  price: 19990,
  effective_price: 19990,
  is_b2b_price: false,
  quantity: 4,
  image: '',
  description: 'Filtro de alto flujo',
};

function renderWithRouter(ui, route = '/') {
  window.history.pushState({}, 'Test page', route);
  return render(<MemoryRouter initialEntries={[route]}>{ui}</MemoryRouter>);
}

beforeEach(() => {
  jest.clearAllMocks();
  authContext.useAuth.mockReturnValue({
    isLoggedIn: false,
    role: undefined,
    user: null,
    login: jest.fn(),
    logout: jest.fn(),
    register: jest.fn(),
  });
  getCategories.mockResolvedValue([{ id: 1, name: 'Filtros' }]);
  getProducts.mockResolvedValue({ results: [sampleProduct] });
  getHomePromos.mockResolvedValue([]);
  getHomeFeatured.mockResolvedValue([]);
});

test('protected admin route redirects unauthenticated users to login', async () => {
  window.history.pushState({}, 'Admin', '/admin');

  render(<App />);

  expect(await screen.findByTestId('login-form')).toBeInTheDocument();
});

test('login submits credentials and navigates on success', async () => {
  const login = jest.fn().mockResolvedValue({ success: true });
  authContext.useAuth.mockReturnValue({ login });

  renderWithRouter(<Login />);

  fireEvent.change(screen.getByTestId('login-username'), { target: { value: 'cliente_demo' } });
  fireEvent.change(screen.getByTestId('login-password'), { target: { value: 'local-test-password' } });
  fireEvent.click(screen.getByTestId('login-submit'));

  await waitFor(() => {
    expect(login).toHaveBeenCalledWith({ username: 'cliente_demo', password: 'local-test-password' });
  });
});

test('catalog renders loaded products and category filters', async () => {
  renderWithRouter(<Catalog />);

  expect(await screen.findByText('Filtro premium')).toBeInTheDocument();
  expect(screen.getByTestId('catalog-category-all')).toBeInTheDocument();
  expect(screen.getByTestId('catalog-category-1')).toHaveTextContent('Filtros');
});

test('catalog shows a recoverable error state when product loading fails', async () => {
  getProducts.mockRejectedValueOnce(new Error('network'));

  renderWithRouter(<Catalog />);

  expect(await screen.findByText('No fue posible cargar los productos para este filtro.')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
});

test('product card adds a product to cart and shows inline feedback', async () => {
  addToCart.mockResolvedValue({ id: 1 });
  authContext.useAuth.mockReturnValue({ isLoggedIn: true, role: 'customer' });

  renderWithRouter(<ProductCard product={sampleProduct} />);
  fireEvent.click(screen.getByTestId('product-add-btn-10'));

  await waitFor(() => expect(addToCart).toHaveBeenCalledWith(10, 1));
  expect(await screen.findByText('Producto agregado al carrito')).toBeInTheDocument();
});

test('navbar renders cart badge using authenticated cart state', async () => {
  const { getCartItems } = require('./services/cartService');
  getCartItems.mockResolvedValue([{ quantity: 2 }, { quantity: 3 }]);
  authContext.useAuth.mockReturnValue({
    isLoggedIn: true,
    role: 'customer',
    user: { username: 'cliente_demo', role: 'customer' },
    logout: jest.fn(),
  });

  renderWithRouter(<Navbar />);

  expect(await screen.findByTestId('nav-cart-count')).toHaveTextContent('5');
});

test('distributor cart shows net prices and adds IVA', async () => {
  getCartItems.mockResolvedValue([
    {
      id: 1,
      quantity: 2,
      product: { ...sampleProduct, price: '10000.00', effective_price: 7395, is_b2b_price: true },
    },
  ]);

  renderWithRouter(<Cart />);

  expect(await screen.findByText(/neto mayorista/)).toBeInTheDocument();
  expect(screen.getByText('$14.790 CLP')).toBeInTheDocument();
  expect(screen.getByText('IVA (19%)')).toBeInTheDocument();
  expect(screen.getByText('$2.810 CLP')).toBeInTheDocument();
  expect(screen.getByTestId('price-total')).toHaveTextContent('Total$17.600 CLP');
});

test('customer cart total is the list price with IVA included', async () => {
  getCartItems.mockResolvedValue([
    {
      id: 1,
      quantity: 2,
      product: { ...sampleProduct, price: '10000.00', effective_price: 10000, is_b2b_price: false },
    },
  ]);

  renderWithRouter(<Cart />);

  expect(await screen.findByTestId('price-total')).toHaveTextContent('Total$20.000 CLP');
  expect(screen.getByText('IVA incluido (19%)')).toBeInTheDocument();
  expect(screen.getByText('$3.193 CLP')).toBeInTheDocument();
});

test('distributor requests show the company data and let the admin approve or reject', () => {
  const onApprove = jest.fn();
  const onReject = jest.fn();
  const users = [
    {
      id: 7, username: 'taller_sur', email: 'taller@example.com', role: 'customer', distributor_requested: true, is_active: true,
      distributor_application: {
        business_name: 'Taller Sur SpA', rut: '76123456-0', business_activity: 'Mecánica', address: 'Av. Matta 1234',
        commune: 'Santiago', region_label: 'Región Metropolitana', phone: '+56 9 1234 5678', submitted_at: '2026-12-07T12:00:00Z',
      },
    },
    { id: 8, username: 'cliente', email: 'cliente@example.com', role: 'customer', distributor_requested: false, is_active: true },
  ];

  render(<DistributorRequests users={users} onApprove={onApprove} onReject={onReject} />);

  expect(screen.getByTestId('distributor-company-7')).toHaveTextContent('Taller Sur SpA');
  expect(screen.getByTestId('distributor-company-7')).toHaveTextContent('RUT 76.123.456-0');
  expect(screen.queryByTestId('approve-distributor-8')).not.toBeInTheDocument();

  fireEvent.click(screen.getByTestId('approve-distributor-7'));
  expect(onApprove).toHaveBeenCalledWith(users[0]);
  fireEvent.click(screen.getByTestId('reject-distributor-7'));
  expect(onReject).toHaveBeenCalledWith(users[0]);
});

test('promo manager shows which promos reach the home page and edits them', () => {
  const onEdit = jest.fn();
  const onToggle = jest.fn();
  const onSubmit = jest.fn((event) => event.preventDefault());
  const promo = (id, extra) => ({
    id, kind: 'marca', kind_label: 'Marca destacada', title: `Promo ${id}`, text: '', cta_label: 'Ver',
    link: '/catalog', image: '', product: null, position: id, is_active: true, ...extra,
  });
  const promos = [
    promo(1, { product: { id: 81, sku: 'PORT-DEMO-001', name: 'Kit de frenos' }, link: '' }),
    promo(2),
    promo(3, { is_active: false }),
    promo(4),
    promo(5),
  ];

  render(
    <PromoManager
      editingPromoId={null}
      error="Indica un producto o un enlace."
      form={INITIAL_PROMO_FORM}
      onCancel={jest.fn()}
      onChange={jest.fn()}
      onDelete={jest.fn()}
      onEdit={onEdit}
      onSubmit={onSubmit}
      onToggle={onToggle}
      products={[{ id: 81, sku: 'PORT-DEMO-001', name: 'Kit de frenos' }]}
      promos={promos}
    />
  );

  const rows = screen.getAllByRole('row').slice(1);
  expect(rows.map((row) => row.cells[4].textContent)).toEqual([
    'En portada', 'En portada', 'Pausada', 'En portada', 'Activa, sin espacio',
  ]);
  expect(rows[0]).toHaveTextContent('Kit de frenos (PORT-DEMO-001)');
  expect(screen.getByRole('alert')).toHaveTextContent('Indica un producto o un enlace.');

  fireEvent.click(within(rows[2]).getByRole('button', { name: 'Activar' }));
  expect(onToggle).toHaveBeenCalledWith(promos[2]);
  fireEvent.click(within(rows[1]).getByRole('button', { name: 'Editar' }));
  expect(onEdit).toHaveBeenCalledWith(promos[1]);
  fireEvent.click(screen.getByRole('button', { name: 'Crear tarjeta' }));
  expect(onSubmit).toHaveBeenCalled();
});

test('checkout explains the refund when stock ran out after payment', async () => {
  commitWebpay.mockRejectedValue({
    response: {
      status: 409,
      data: {
        error: 'No se pudo finalizar el pedido por falta de stock.',
        detail: ['Stock insuficiente para Filtro premium. Quedan 0 unidades.'],
        payment: { order_id: 5, payment_status: 'reembolsado' },
        refund: { status: 'reembolsado', amount: 23800 },
      },
    },
  });

  renderWithRouter(<CheckoutSuccess />, '/checkout/success?token_ws=tok-1');

  expect(await screen.findByTestId('checkout-failure')).toHaveTextContent('Pedido no completado');
  expect(screen.getByText('Stock insuficiente para Filtro premium. Quedan 0 unidades.')).toBeInTheDocument();
  expect(screen.getByTestId('checkout-refund')).toHaveTextContent('Te devolvimos $23.800 CLP');
});

test('checkout does not claim success when Webpay rejects the card', async () => {
  commitWebpay.mockResolvedValue({
    payment: { order_id: 5, payment_status: 'rechazado' },
    commit: { status: 'FAILED' },
  });

  renderWithRouter(<CheckoutSuccess />, '/checkout/success?token_ws=tok-2');

  expect(await screen.findByTestId('checkout-rejected')).toHaveTextContent('Pago rechazado');
});

test('catalog loads the next page when the user asks for more products', async () => {
  getProducts
    .mockResolvedValueOnce({ count: 2, next: 'page-2', results: [sampleProduct] })
    .mockResolvedValueOnce({ count: 2, next: null, results: [{ ...sampleProduct, id: 11, name: 'Filtro economico' }] });

  renderWithRouter(<Catalog />);

  expect(await screen.findByText('Mostrando 1 de 2 productos')).toBeInTheDocument();
  fireEvent.click(screen.getByTestId('load-more-btn'));

  expect(await screen.findByText('Filtro economico')).toBeInTheDocument();
  expect(screen.getByText('Mostrando 2 de 2 productos')).toBeInTheDocument();
  expect(screen.queryByTestId('load-more-btn')).not.toBeInTheDocument();
  expect(getProducts).toHaveBeenLastCalledWith({ q: '', category: '', page: 2 });
});

test('product image falls back to the placeholder when the photo fails', () => {
  render(<ProductImage src="/media/products/no-existe.jpg" alt="Filtro premium" />);

  const image = screen.getByAltText('Filtro premium');
  fireEvent.error(image);

  expect(image).toHaveAttribute('src', '/product-placeholder.svg');
  expect(image).toHaveAttribute('alt', '');
});

test('product image uses the category photo, then the placeholder', () => {
  render(<ProductImage src="/media/products/no-existe.jpg" alt="Filtro premium" category="Filtros de aceite" />);

  const image = screen.getByAltText('Filtro premium');
  fireEvent.error(image);
  expect(image).toHaveAttribute('src', '/categorias/filtros-de-aceite.jpg');
  expect(image).toHaveAttribute('alt', '');

  fireEvent.error(image);
  expect(image).toHaveAttribute('src', '/product-placeholder.svg');
});

test('category photo matches names with tildes', () => {
  render(<ProductImage src={null} alt="Bujía" category="Bujías" />);
  expect(screen.getByRole('presentation')).toHaveAttribute('src', '/categorias/bujias.jpg');
});

test('register preselects the distributor account type and asks for the company data', () => {
  renderWithRouter(<Register />, '/register?tipo=distribuidor');

  expect(screen.getByTestId('register-role')).toHaveValue('distributor');
  expect(screen.getByTestId('register-distributor-hint')).toBeInTheDocument();
  expect(screen.getByLabelText('Razón social')).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('RUT de la empresa'), { target: { value: '761234560' } });
  expect(screen.getByLabelText('RUT de la empresa')).toHaveValue('76.123.456-0');

  fireEvent.change(screen.getByTestId('register-role'), { target: { value: 'customer' } });
  expect(screen.queryByTestId('register-company')).not.toBeInTheDocument();
});

test('header highlights only the link of the current page', () => {
  expect(activeNavKey('/catalog', '')).toBe('catalog');
  expect(activeNavKey('/catalog', '?category=3')).toBe('catalog');
  expect(activeNavKey('/catalog', '?ofertas=1')).toBe('offers');
  expect(activeNavKey('/distribuidores', '')).toBe('distributors');
  expect(activeNavKey('/', '')).toBe('');

  renderWithRouter(<Navbar />, '/about');
  expect(screen.getByTestId('nav-about-link')).toHaveClass('is-active');
  expect(screen.getByTestId('nav-about-link')).toHaveAttribute('aria-current', 'page');
  expect(screen.getByTestId('nav-offers-link')).not.toHaveClass('is-active');
  expect(screen.getByTestId('nav-distributors-link')).toHaveAttribute('href', '/distribuidores');
});

test('mobile menu lists pages and categories and closes on Escape or after choosing', async () => {
  getCategories.mockResolvedValue([{ id: 3, name: 'Baterías' }]);
  renderWithRouter(<Navbar />, '/about');
  const toggle = screen.getByTestId('nav-menu-toggle');

  // Al tocar el botón el navegador le da el foco; aquí hay que dárselo a mano.
  toggle.focus();
  fireEvent.click(toggle);
  const menu = screen.getByRole('dialog', { name: 'Menú' });
  expect(toggle).toHaveAttribute('aria-expanded', 'true');
  expect(within(menu).getByRole('link', { name: 'Nosotros' })).toHaveAttribute('aria-current', 'page');
  expect(await within(menu).findByRole('link', { name: 'Baterías' })).toHaveAttribute('href', '/catalog?category=3');
  expect(within(menu).getByRole('link', { name: 'Crear cuenta' })).toHaveAttribute('href', '/register');
  expect(within(menu).queryByRole('link', { name: 'Administración' })).not.toBeInTheDocument();

  fireEvent.keyDown(menu, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(toggle).toHaveFocus();

  fireEvent.click(toggle);
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name: 'Contacto' }));
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
});

test('distributors page sends logged-out visitors to log in', () => {
  render(
    <MemoryRouter initialEntries={['/distribuidores']}>
      <Routes>
        <Route path="/distribuidores" element={<Distributors />} />
        <Route path="/login" element={<Login />} />
      </Routes>
    </MemoryRouter>
  );

  expect(screen.getByTestId('login-form')).toBeInTheDocument();
  expect(screen.getByText('Inicia sesión para solicitar tu cuenta de distribuidor.')).toBeInTheDocument();
  expect(screen.getByTestId('login-register-distributor')).toHaveAttribute('href', '/register?tipo=distribuidor');
});

test('customer sends the distributor request and sees the confirmation', async () => {
  authContext.useAuth.mockReturnValue({ isLoggedIn: true, role: 'customer', user: { username: 'cliente' } });
  getDistributorApplication.mockResolvedValue({ status: 'none', application: null });
  submitDistributorApplication.mockResolvedValue({
    status: 'pending',
    application: { business_name: 'Repuestos del Sur SpA', rut: '76123456-0', submitted_at: '2026-12-07T12:00:00Z' },
  });

  renderWithRouter(<Distributors />, '/distribuidores');

  await screen.findByTestId('distributor-form');
  fireEvent.click(screen.getByTestId('distributor-submit'));
  expect(submitDistributorApplication).not.toHaveBeenCalled();
  expect(screen.getAllByText('Este dato es obligatorio.')).toHaveLength(7);

  const values = {
    'Razón social': 'Repuestos del Sur SpA',
    'RUT de la empresa': '761234560',
    Giro: 'Venta de repuestos',
    'Dirección': 'Av. Matta 1234',
    Comuna: 'Santiago',
    'Región': 'metropolitana',
    'Teléfono de contacto': '+56 9 1234 5678',
  };
  Object.entries(values).forEach(([label, value]) => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  });
  fireEvent.click(screen.getByTestId('distributor-submit'));

  const sent = await screen.findByTestId('distributor-sent');
  expect(submitDistributorApplication).toHaveBeenCalledWith(expect.objectContaining({ rut: '76.123.456-0', region: 'metropolitana' }));
  expect(within(sent).getByText('Repuestos del Sur SpA')).toBeInTheDocument();
  expect(within(sent).getByRole('link', { name: 'Volver al inicio' })).toHaveAttribute('href', '/');
});

test('distributors page shows a pending request instead of the form', async () => {
  authContext.useAuth.mockReturnValue({ isLoggedIn: true, role: 'customer', user: { username: 'cliente' } });
  getDistributorApplication.mockResolvedValue({
    status: 'pending',
    application: { business_name: 'Taller Norte', rut: '761234560', submitted_at: '2026-12-07T12:00:00Z' },
  });

  renderWithRouter(<Distributors />, '/distribuidores');

  const pending = await screen.findByTestId('distributor-pending');
  expect(within(pending).getByText('Taller Norte')).toBeInTheDocument();
  expect(screen.queryByTestId('distributor-form')).not.toBeInTheDocument();
});

test('home links each category to the filtered catalog and shows featured products', async () => {
  getCategories.mockResolvedValue([{ id: 3, name: 'Bujías' }]);
  getProducts.mockImplementation((params = {}) => Promise.resolve({
    results: params.on_sale ? [] : [sampleProduct],
  }));

  renderWithRouter(<Home />);

  const categoryLink = await screen.findByRole('link', { name: 'Bujías' });
  expect(categoryLink).toHaveAttribute('href', '/catalog?category=3');
  expect(await screen.findByText('Filtro premium')).toBeInTheDocument();
  expect(screen.getByTestId('home-distributor-cta')).toBeInTheDocument();
});

test('home promos come from the admin panel with the live product price', async () => {
  const kit = {
    ...sampleProduct,
    id: 11,
    name: 'Kit de frenos delanteros (pastillas y discos)',
    category: { id: 5, name: 'Pastillas de freno' },
    effective_price: 84990,
    regular_price: 99990,
    on_sale: true,
    discount_percent: 15,
  };
  const soldOut = { ...sampleProduct, id: 12, name: 'Kit agotado', quantity: 0 };
  getProducts.mockResolvedValue({ results: [sampleProduct, kit] });
  getHomePromos.mockResolvedValue([
    { id: 1, kind_label: 'Oferta', title: 'Kit de frenos', text: '', cta_label: 'Ver oferta', link: '', image: '', product: kit },
    { id: 2, kind_label: 'Marca destacada', title: 'Todo Bosch', text: 'Filtros y frenos', cta_label: 'Ver Bosch', link: '/catalog?q=Bosch', image: '/categorias/filtros-de-aceite.jpg', product: null },
    { id: 3, kind_label: 'Liquidación', title: 'Kit agotado', text: '', cta_label: 'Ver', link: '/catalog?q=kit', image: '', product: soldOut },
    { id: 4, kind_label: 'Novedad', title: 'Cuarta promo', text: '', cta_label: 'Ver', link: '/catalog', image: '', product: null },
  ]);

  renderWithRouter(<Home />);

  const offerPromo = await screen.findByTestId('home-promo-1');
  expect(offerPromo).toHaveAttribute('href', '/product/11');
  expect(within(offerPromo).getByText('Oferta')).toBeInTheDocument();
  expect(within(offerPromo).getByText('$99.990')).toBeInTheDocument();
  expect(within(offerPromo).getByText('$84.990')).toBeInTheDocument();
  expect(within(offerPromo).getByText('-15%')).toBeInTheDocument();
  expect(screen.getByTestId('home-promo-2')).toHaveAttribute('href', '/catalog?q=Bosch');
  // Producto agotado: enlaza al respaldo y no muestra precio.
  const soldOutPromo = screen.getByTestId('home-promo-3');
  expect(soldOutPromo).toHaveAttribute('href', '/catalog?q=kit');
  expect(within(soldOutPromo).queryByText(/\$/)).not.toBeInTheDocument();
  // Solo hay tres espacios.
  expect(screen.queryByTestId('home-promo-4')).not.toBeInTheDocument();
  // El producto promocionado no se repite en destacados.
  expect(await screen.findByText('Filtro premium')).toBeInTheDocument();
  expect(screen.queryByText(kit.name)).not.toBeInTheDocument();
});

test('home shows the featured products the admin chose first and fills the rest from the catalog', async () => {
  const chosen = [
    { ...sampleProduct, id: 21, name: 'Batería Varta', category: { id: 7, name: 'Baterías' } },
    { ...sampleProduct, id: 22, name: 'Amortiguador Monroe', category: { id: 8, name: 'Suspensión' } },
  ];
  getHomeFeatured.mockResolvedValue(chosen);
  getProducts.mockResolvedValue({ results: [chosen[1], sampleProduct] });

  renderWithRouter(<Home />);

  const row = await screen.findByTestId('home-featured');
  const names = within(row).getAllByRole('heading').map((heading) => heading.textContent);
  expect(names).toEqual(['Batería Varta', 'Amortiguador Monroe', 'Filtro premium']);

  // Con diez elegidos no hace falta pedir el catálogo.
  getProducts.mockClear();
  getHomeFeatured.mockResolvedValue(
    Array.from({ length: 12 }, (_, index) => ({ ...sampleProduct, id: 100 + index, name: `Destacado ${index + 1}` }))
  );
  renderWithRouter(<Home />);
  expect(await screen.findByText('Destacado 10')).toBeInTheDocument();
  expect(screen.queryByText('Destacado 11')).not.toBeInTheDocument();
  expect(getProducts).not.toHaveBeenCalled();
});

test('featured manager reorders, removes and adds products, saving the whole list', async () => {
  const onSave = jest.fn().mockResolvedValue(true);
  const featured = [
    { id: 1, sku: 'AP-1', name: 'Filtro de aceite Bosch', quantity: 3, is_visible: true },
    { id: 3, sku: 'AP-3', name: 'Bujía NGK', quantity: 0, is_visible: true },
  ];
  const { rerender } = render(<FeaturedManager featured={featured} products={adminProducts} onSave={onSave} />);

  const table = screen.getByTestId('admin-featured');
  expect(within(table).getByText('En portada')).toBeInTheDocument();
  expect(within(table).getByText('Agotado: no se muestra')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Subir Filtro de aceite Bosch' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Bajar Bujía NGK' })).toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: 'Bajar Filtro de aceite Bosch' }));
  expect(onSave).toHaveBeenLastCalledWith([3, 1]);
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Bujía NGK' }));
  expect(onSave).toHaveBeenLastCalledWith([1], 'Producto quitado de destacados');

  // El buscador encuentra por nombre, marca o SKU, y solo entre los productos visibles que no están
  // elegidos: ni el embrague oculto ni la bujía, que ya está en la lista.
  const search = screen.getByRole('searchbox', { name: 'Buscar producto para destacar' });
  expect(screen.queryByRole('list', { name: 'Resultados' })).not.toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'sachs' } });
  expect(screen.getByText(/Sin resultados/)).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'BUJIA' } });
  expect(screen.getByText(/Sin resultados/)).toBeInTheDocument();
  fireEvent.change(search, { target: { value: 'trw' } });
  const results = screen.getByRole('list', { name: 'Resultados' });
  expect(within(results).getAllByRole('listitem')).toHaveLength(1);
  fireEvent.click(within(results).getByRole('button', { name: 'Agregar Pastillas de freno' }));
  expect(onSave).toHaveBeenLastCalledWith([1, 3, 2], 'Producto agregado a destacados');
  await waitFor(() => expect(search).toHaveValue(''));

  const full = Array.from({ length: 10 }, (_, index) => ({ id: 50 + index, sku: `S-${index}`, name: `P ${index}`, quantity: 1, is_visible: true }));
  rerender(<FeaturedManager featured={full} products={adminProducts} onSave={onSave} />);
  const fullSearch = screen.getByRole('searchbox', { name: 'Buscar producto para destacar' });
  expect(fullSearch).toBeDisabled();
  expect(fullSearch).toHaveAttribute('placeholder', 'Ya hay 10: quita uno para agregar otro');
});

test('admin home page saves the featured list through the API', async () => {
  mockAdminData();
  adminService.getAdminHomeFeatured.mockResolvedValue([
    { id: 4, sku: 'AP-4', name: 'Embrague Sachs', quantity: 9, is_visible: false },
  ]);
  adminService.saveAdminHomeFeatured.mockResolvedValue([]);

  renderAdmin('/admin/portada');

  expect(await screen.findByRole('heading', { name: 'Productos destacados' })).toBeInTheDocument();
  expect(screen.getByText('Oculto: no se muestra')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Quitar Embrague Sachs' }));
  await waitFor(() => expect(adminService.saveAdminHomeFeatured).toHaveBeenCalledWith([]));
  await waitFor(() => expect(adminService.getAdminHomeFeatured).toHaveBeenCalledTimes(2));
});

test('product card sends logged-out visitors to the login page instead of calling the API', () => {
  render(
    <MemoryRouter initialEntries={['/catalog']}>
      <Routes>
        <Route path="/catalog" element={<ProductCard product={sampleProduct} />} />
        <Route path="/login" element={<Login />} />
      </Routes>
    </MemoryRouter>
  );

  fireEvent.click(screen.getByTestId('product-add-btn-10'));

  expect(addToCart).not.toHaveBeenCalled();
  expect(screen.getByTestId('login-form')).toBeInTheDocument();
  expect(screen.getByText('Inicia sesión para agregar productos al carrito.')).toBeInTheDocument();
});

test('login fills a demo account and returns to the page the visitor came from', async () => {
  const login = jest.fn().mockResolvedValue({ success: true });
  authContext.useAuth.mockReturnValue({ login });

  render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state: { from: '/product/10' } }]}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/product/:id" element={<p>Detalle del producto</p>} />
      </Routes>
    </MemoryRouter>
  );

  fireEvent.click(screen.getByTestId('login-demo-customer'));
  expect(screen.getByTestId('login-username')).toHaveValue('cliente_demo');
  fireEvent.click(screen.getByTestId('login-submit'));

  expect(await screen.findByText('Detalle del producto')).toBeInTheDocument();
  expect(login).toHaveBeenCalledWith({ username: 'cliente_demo', password: 'local-demo-customer-password' });
});

test('add to cart button confirms on the button itself', async () => {
  addToCart.mockResolvedValue({ id: 1 });
  authContext.useAuth.mockReturnValue({ isLoggedIn: true, role: 'customer' });

  renderWithRouter(<ProductCard product={sampleProduct} />);
  const button = screen.getByTestId('product-add-btn-10');
  fireEvent.click(button);

  await waitFor(() => expect(button).toHaveTextContent('Agregado'));
  expect(button).toHaveClass('is-added');
});

test('navbar hides the navigation row when scrolling down and shows it when scrolling up', async () => {
  getCartItems.mockResolvedValue([]);
  renderWithRouter(<Navbar />);
  const nav = screen.getByRole('navigation', { name: 'Navegación principal' });
  const scrollTo = async (y) => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true, writable: true });
    fireEvent.scroll(window);
  };

  await scrollTo(600);
  await waitFor(() => expect(nav).toHaveClass('is-hidden'));

  await scrollTo(400);
  await waitFor(() => expect(nav).not.toHaveClass('is-hidden'));

  Object.defineProperty(window, 'scrollY', { value: 0, configurable: true, writable: true });
});

const adminProducts = [
  { ...sampleProduct, id: 1, name: 'Filtro de aceite Bosch', sku: 'AP-1', brand: 'Bosch', internal_code: 'F1', price: '8000.00', sale_price: null, quantity: 3 },
  { ...sampleProduct, id: 2, name: 'Pastillas de freno', sku: 'AP-2', brand: 'TRW', internal_code: 'P2', category: { id: 2, name: 'Frenos' }, price: '20000.00', sale_price: '15000.00', quantity: 30 },
  { ...sampleProduct, id: 3, name: 'Bujía NGK', sku: 'AP-3', brand: 'NGK', internal_code: 'B3', price: '2500.00', sale_price: null, quantity: 0 },
  { ...sampleProduct, id: 4, name: 'Embrague Sachs', sku: 'AP-4', brand: 'Sachs', internal_code: 'E4', category: null, is_active: false, price: '90000.00', sale_price: null, quantity: 9 },
];

function salesReport(days = 30) {
  const daily = Array.from({ length: days }, (_, index) => {
    const date = new Date(2026, 10, 9 + index);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return { date: iso, revenue: index === days - 1 ? 150000 : 0, orders: index === days - 1 ? 3 : 0 };
  });
  return {
    period: { days, start: daily[0].date, end: daily[days - 1].date },
    current: {
      revenue: 150000, orders: 3, average_ticket: 50000,
      b2c: { revenue: 100000, orders: 2 }, b2b: { revenue: 50000, orders: 1 },
    },
    previous: {
      revenue: 100000, orders: 3, average_ticket: 33333,
      b2c: { revenue: 100000, orders: 3 }, b2b: { revenue: 0, orders: 0 },
    },
    daily,
    top_products: [
      { id: 2, name: 'Pastillas de freno', sku: 'AP-2', units: 4, revenue: 90000 },
      { id: 1, name: 'Filtro de aceite Bosch', sku: 'AP-1', units: 6, revenue: 60000 },
    ],
    pending: { orders_awaiting_payment: 1, refunds_pending: 1 },
  };
}

const adminOrder = {
  id: 9,
  created_at: '2026-12-07T15:30:00-03:00',
  status: 'pendiente',
  customer: { id: 7, username: 'taller', name: 'Taller Pérez', email: 't@example.com', role: 'customer', company: null },
  segment: 'b2c',
  units: 2,
  total: 16000,
  payment_status: null,
};

function mockAdminData({ users = [] } = {}) {
  adminService.getAdminMetrics.mockImplementation(async (days) => salesReport(days));
  adminService.getAdminProducts.mockResolvedValue(adminProducts);
  adminService.getAdminOrders.mockResolvedValue({ count: 1, next: null, previous: null, results: [adminOrder] });
  adminService.getAdminPayments.mockResolvedValue({ count: 0, next: null, previous: null, results: [] });
  adminService.getAdminUsers.mockResolvedValue(users);
  adminService.getAdminCategories.mockResolvedValue([{ id: 1, name: 'Filtros' }, { id: 2, name: 'Frenos' }, { id: 4, name: 'Embragues' }]);
  adminService.getAdminHomePromos.mockResolvedValue([]);
  adminService.getAdminHomeFeatured.mockResolvedValue([]);
}

function renderAdmin(route) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <Routes>
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminSummary />} />
          <Route path="pedidos" element={<AdminOrders />} />
          <Route path="pedidos/:id" element={<AdminOrderDetail />} />
          <Route path="productos" element={<AdminProducts />} />
          <Route path="categorias" element={<AdminCategories />} />
          <Route path="productos/nuevo" element={<AdminProductForm />} />
          <Route path="productos/:id" element={<AdminProductForm />} />
          <Route path="portada" element={<AdminHomePromos />} />
          <Route path="clientes" element={<AdminCustomers />} />
        </Route>
      </Routes>
    </MemoryRouter>
  );
}

test('admin summary lists what needs attention and the sidebar marks the section', async () => {
  mockAdminData({ users: [{ id: 7, username: 'taller', email: 't@example.com', role: 'customer', distributor_requested: true, is_active: true }] });

  renderAdmin('/admin');

  const tasks = await screen.findByTestId('admin-tasks');
  expect(within(tasks).getByRole('link', { name: '1 solicitud de distribuidor por revisar' })).toHaveAttribute('href', '/admin/clientes');
  expect(within(tasks).getByRole('link', { name: '2 productos con 5 unidades o menos' })).toHaveAttribute('href', '/admin/productos?stock=bajo');
  expect(await within(tasks).findByRole('link', { name: '1 pedido esperando pago' })).toHaveAttribute('href', '/admin/pedidos');
  expect(within(tasks).getByRole('link', { name: '1 reembolso que Transbank no aceptó' }))
    .toHaveAttribute('href', '/admin/pedidos?vista=pagos&estado=reembolso_pendiente');

  const sidebar = screen.getByRole('navigation', { name: 'Secciones de administración' });
  expect(within(sidebar).getByRole('link', { name: /Resumen/ })).toHaveClass('is-active');
  expect(within(sidebar).getByRole('link', { name: /Clientes/ })).toHaveTextContent('1');
});

test('admin products filters by search, stock and offers', async () => {
  mockAdminData();

  renderAdmin('/admin/productos?stock=bajo');

  expect(await screen.findByTestId('admin-product-1')).toBeInTheDocument();
  expect(screen.getByTestId('admin-product-3')).toBeInTheDocument();
  expect(screen.queryByTestId('admin-product-2')).not.toBeInTheDocument();
  expect(screen.getByText('2 de 4 productos')).toBeInTheDocument();

  fireEvent.change(screen.getByRole('combobox', { name: /^Stock/ }), { target: { value: '' } });
  fireEvent.change(screen.getByRole('searchbox', { name: /^Buscar productos/ }), { target: { value: 'bujia' } });
  expect(screen.getByTestId('admin-product-3')).toBeInTheDocument();
  expect(screen.queryByTestId('admin-product-1')).not.toBeInTheDocument();

  fireEvent.change(screen.getByRole('searchbox', { name: /^Buscar productos/ }), { target: { value: '' } });
  fireEvent.change(screen.getByRole('combobox', { name: /^Oferta/ }), { target: { value: '1' } });
  expect(screen.getByTestId('admin-product-2')).toBeInTheDocument();
  expect(screen.queryByTestId('admin-product-1')).not.toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox', { name: /^Oferta/ }), { target: { value: 'pausadas' } });
  expect(screen.queryByTestId('admin-product-2')).not.toBeInTheDocument();
});

test('admin product form picks a brand from the list and only publishes products with a category', async () => {
  mockAdminData();
  adminService.updateAdminProduct.mockResolvedValue({});

  renderAdmin('/admin/productos/4');

  const form = await screen.findByTestId('admin-product-form');
  const brand = within(form).getByRole('combobox', { name: /^Marca/ });
  expect(within(brand).getAllByRole('option').map((option) => option.textContent)).toEqual([
    'Elige una marca', 'Bosch', 'NGK', 'Sachs', 'TRW', 'Otra marca…',
  ]);
  expect(brand).toHaveValue('Sachs');

  const saleActive = screen.getByTestId('admin-product-sale-active');
  expect(saleActive).toBeDisabled();
  fireEvent.change(within(form).getByRole('spinbutton', { name: /^Precio de oferta/ }), { target: { value: '80000' } });
  expect(saleActive).toBeEnabled();
  fireEvent.click(saleActive);
  expect(within(form).getByText('Pausada: se guarda el precio de oferta, pero la tienda cobra el normal.')).toBeInTheDocument();

  const published = screen.getByTestId('admin-product-active');
  expect(published).toBeDisabled();
  expect(published).not.toBeChecked();
  expect(within(form).getByText('Asígnale una categoría para poder publicarlo.')).toBeInTheDocument();

  fireEvent.change(brand, { target: { value: '__nueva__' } });
  fireEvent.change(within(form).getByRole('textbox', { name: 'Nombre de la marca nueva' }), { target: { value: 'bosch' } });
  fireEvent.change(within(form).getByRole('combobox', { name: /^Categoría/ }), { target: { value: '2' } });
  expect(published).toBeEnabled();
  fireEvent.click(published);
  fireEvent.click(within(form).getByRole('button', { name: 'Guardar cambios' }));

  await waitFor(() => expect(adminService.updateAdminProduct).toHaveBeenCalledWith(4, expect.objectContaining({
    brand: 'Bosch', category_id: 2, is_active: true, sale_price: 80000, sale_active: false,
  })));
});

test('admin products shows hidden products and filters by status', async () => {
  mockAdminData();

  renderAdmin('/admin/productos?estado=sin-categoria');

  const row = await screen.findByTestId('admin-product-4');
  expect(row).toHaveTextContent('Sin categoría');
  expect(row).toHaveTextContent('Oculto · sin categoría');
  expect(screen.queryByTestId('admin-product-1')).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Ofertas/ })).not.toBeInTheDocument();
});

test('admin categories renames a category and warns that deleting it hides its products', async () => {
  mockAdminData();
  adminService.updateAdminCategory.mockResolvedValue({});
  adminService.deleteAdminCategory.mockResolvedValue({ hidden_products: 2 });

  renderAdmin('/admin/categorias');

  // Escape cierra la ventana sin borrar nada.
  const embragues = await screen.findByTestId('admin-category-4');
  fireEvent.click(within(embragues).getByRole('button', { name: 'Eliminar' }));
  fireEvent.keyDown(await screen.findByRole('dialog'), { key: 'Escape' });
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  const filtros = screen.getByTestId('admin-category-1');
  fireEvent.click(within(filtros).getByRole('button', { name: 'Eliminar' }));
  const dialog = await screen.findByRole('dialog', { name: 'Eliminar la categoría "Filtros"' });
  expect(dialog).toHaveTextContent('Sus 2 productos quedarán ocultos en la tienda hasta que les asignes otra categoría');
  const submit = within(dialog).getByRole('button', { name: 'Eliminar categoría' });
  expect(submit).toBeDisabled();
  const word = within(dialog).getByRole('textbox', { name: /Escribe eliminar para confirmar/ });
  fireEvent.change(word, { target: { value: 'elimina' } });
  expect(submit).toBeDisabled();
  fireEvent.change(word, { target: { value: ' Eliminar ' } });
  fireEvent.click(submit);
  await waitFor(() => expect(adminService.deleteAdminCategory).toHaveBeenCalledWith(1));
  expect(adminService.deleteAdminCategory).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

  fireEvent.click(within(filtros).getByRole('button', { name: 'Renombrar' }));
  fireEvent.change(within(filtros).getByRole('textbox', { name: 'Nuevo nombre para Filtros' }), { target: { value: 'Filtros y aceites' } });
  fireEvent.click(within(filtros).getByRole('button', { name: 'Guardar' }));

  await waitFor(() => expect(adminService.updateAdminCategory).toHaveBeenCalledWith(1, { name: 'Filtros y aceites' }));
});

test('admin summary compares sales with the previous period and changes the period', async () => {
  mockAdminData();

  renderAdmin('/admin');

  const kpis = await screen.findByTestId('admin-kpis');
  const [sales, orders, ticket] = within(kpis).getAllByRole('article');
  expect(sales).toHaveTextContent('Ventas$150.000');
  expect(sales).toHaveTextContent('+50 % vs. los 30 días anteriores');
  expect(orders).toHaveTextContent('= Igual que los 30 días anteriores');
  expect(ticket).toHaveTextContent('$50.000');
  expect(adminService.getAdminMetrics).toHaveBeenCalledWith(30);

  expect(screen.getByRole('img', { name: /Clientes finales: \$100\.000 \(67 %\); Distribuidores: \$50\.000 \(33 %\)/ })).toBeInTheDocument();
  const top = screen.getByTestId('admin-top-products');
  expect(within(top).getAllByRole('link').map((link) => link.textContent)).toEqual(['Pastillas de freno', 'Filtro de aceite Bosch']);
  expect(screen.getByTestId('admin-sales-chart')).toBeInTheDocument();
  expect(screen.getByText('Ver como tabla')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: '7 días' }));
  await waitFor(() => expect(adminService.getAdminMetrics).toHaveBeenLastCalledWith(7));
  expect(await screen.findAllByText(/vs\. los 7 días anteriores/)).toHaveLength(2);
  expect(screen.getByRole('button', { name: '7 días' })).toHaveAttribute('aria-pressed', 'true');
});

test('admin orders filter through the API and payments live in their own tab', async () => {
  mockAdminData();

  renderAdmin('/admin/pedidos');

  const row = await screen.findByTestId('admin-order-9');
  expect(row).toHaveTextContent('Taller Pérez');
  expect(row).toHaveTextContent('Cliente final');
  expect(row).toHaveTextContent('Pendiente de pago');
  expect(within(row).getByRole('link', { name: '#9' })).toHaveAttribute('href', '/admin/pedidos/9');
  expect(adminService.getAdminOrders).toHaveBeenLastCalledWith({});

  fireEvent.change(screen.getByRole('combobox', { name: /^Estado del pedido/ }), { target: { value: 'completado' } });
  await waitFor(() => expect(adminService.getAdminOrders).toHaveBeenLastCalledWith({ status: 'completado' }));
  fireEvent.change(screen.getByRole('combobox', { name: /^Tipo de cliente/ }), { target: { value: 'b2b' } });
  await waitFor(() => expect(adminService.getAdminOrders).toHaveBeenLastCalledWith({ status: 'completado', segment: 'b2b' }));
  fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar pedidos' }), { target: { value: '#9' } });
  await waitFor(() => expect(adminService.getAdminOrders).toHaveBeenLastCalledWith({ q: '#9', status: 'completado', segment: 'b2b' }));

  expect(screen.getByRole('tab', { name: 'Pedidos' })).toHaveAttribute('aria-selected', 'true');
  fireEvent.click(screen.getByRole('tab', { name: 'Pagos' }));
  expect(screen.getByRole('tab', { name: 'Pagos' })).toHaveAttribute('aria-selected', 'true');
  expect(await screen.findByText('Todavía no hay pagos.')).toBeInTheDocument();
  expect(adminService.getAdminPayments).toHaveBeenLastCalledWith({});
  expect(screen.queryByRole('combobox', { name: /^Tipo de cliente/ })).not.toBeInTheDocument();
});

test('admin order detail only offers the actions its status allows', async () => {
  mockAdminData();
  const detail = {
    ...adminOrder,
    items: [{ id: 1, product_id: 1, name: 'Filtro de aceite Bosch', sku: 'AP-1', brand: 'Bosch', quantity: 2, unit_price: 8000, subtotal: 16000 }],
    prices_include_tax: true,
    net_amount: 13445,
    tax_amount: 2555,
    payment: null,
    actions: ['cancel'],
  };
  adminService.getAdminOrder.mockResolvedValue(detail);
  adminService.cancelAdminOrder.mockResolvedValue({ ...detail, status: 'cancelado', actions: [] });

  renderAdmin('/admin/pedidos/9');

  expect(await screen.findByRole('heading', { name: 'Pedido #9' })).toBeInTheDocument();
  expect(adminService.getAdminOrder).toHaveBeenCalledWith('9');
  expect(screen.getByTestId('admin-order-totals')).toHaveTextContent('Neto$13.445IVA (19 %)$2.555Total$16.000');
  expect(screen.getByText('El cliente todavía no inicia el pago.')).toBeInTheDocument();
  expect(screen.queryByTestId('admin-order-action-retry_refund')).not.toBeInTheDocument();

  fireEvent.click(screen.getByTestId('admin-order-action-cancel'));
  const dialog = await screen.findByRole('dialog', { name: 'Cancelar el pedido #9' });
  expect(within(dialog).getByRole('button', { name: 'Volver' })).toHaveFocus();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar pedido' }));
  await waitFor(() => expect(adminService.cancelAdminOrder).toHaveBeenCalledWith(9));
  expect(await screen.findByText('Cancelado')).toBeInTheDocument();
  expect(screen.queryByTestId('admin-order-action-cancel')).not.toBeInTheDocument();
});
