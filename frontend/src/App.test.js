import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import App from './App';
import Navbar from './components/Navbar';
import CheckoutSuccess from './components/checkoutSuccess';
import ProductCard from './components/productCard';
import Cart from './pages/cart';
import Home from './pages/home';
import Catalog from './pages/catalog';
import { UsersTable } from './pages/admin/AdminDashboardSections';
import Login from './pages/login';
import Register from './pages/register';
import ProductImage from './components/ProductImage';
import * as authContext from './context/authContext';
import { addToCart, getCartItems } from './services/cartService';
import { getCategories } from './services/categoryService';
import { getProducts } from './services/productService';
import { commitWebpay } from './services/paymentService';

jest.mock('./services/categoryService', () => ({
  getCategories: jest.fn(),
}));

jest.mock('./services/productService', () => ({
  getProducts: jest.fn(),
}));

jest.mock('./services/paymentService', () => ({
  commitWebpay: jest.fn(),
  initWebpay: jest.fn(),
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
});

test('protected admin route redirects unauthenticated users to login', async () => {
  window.history.pushState({}, 'Admin', '/admin-app');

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

test('users table lets the admin approve or reject distributor requests', () => {
  const onRoleChange = jest.fn();
  const onRejectDistributor = jest.fn();
  const users = [
    { id: 7, username: 'taller_sur', email: 'taller@example.com', role: 'customer', distributor_requested: true, is_active: true },
    { id: 8, username: 'cliente', email: 'cliente@example.com', role: 'customer', distributor_requested: false, is_active: true },
  ];

  render(
    <UsersTable
      users={users}
      onActiveChange={jest.fn()}
      onRoleChange={onRoleChange}
      onRejectDistributor={onRejectDistributor}
    />
  );

  expect(screen.getByTestId('admin-pending-distributors')).toHaveTextContent('1 solicitud de distribuidor pendiente.');
  expect(screen.queryByTestId('approve-distributor-8')).not.toBeInTheDocument();

  fireEvent.click(screen.getByTestId('approve-distributor-7'));
  expect(onRoleChange).toHaveBeenCalledWith(7, 'distributor');

  fireEvent.click(screen.getByTestId('reject-distributor-7'));
  expect(onRejectDistributor).toHaveBeenCalledWith(7);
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

test('register preselects the distributor account type from the home link', () => {
  renderWithRouter(<Register />, '/register?tipo=distribuidor');

  expect(screen.getByTestId('register-role')).toHaveValue('distributor');
  expect(screen.getByTestId('register-distributor-hint')).toBeInTheDocument();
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

test('home promos show the live offer price and link to the product or the brand', async () => {
  const kit = {
    ...sampleProduct,
    id: 11,
    sku: 'PORT-DEMO-001',
    name: 'Kit de frenos delanteros (pastillas y discos)',
    price: 99990,
    sale_price: 84990,
    effective_price: 84990,
    regular_price: 99990,
    on_sale: true,
    discount_percent: 15,
  };
  getProducts.mockImplementation((params = {}) => Promise.resolve({
    results: params.on_sale ? [kit] : [sampleProduct, kit],
  }));

  renderWithRouter(<Home />);

  const offerPromo = screen.getByTestId('home-promo-oferta-kit-frenos');
  await waitFor(() => expect(offerPromo).toHaveAttribute('href', '/product/11'));
  expect(within(offerPromo).getByText('$99.990')).toBeInTheDocument();
  expect(within(offerPromo).getByText('$84.990')).toBeInTheDocument();
  expect(within(offerPromo).getByText('-15%')).toBeInTheDocument();
  expect(screen.getByTestId('home-promo-marca-bosch')).toHaveAttribute('href', '/catalog?q=Bosch');
  // Sin oferta vigente, la liquidación enlaza a su búsqueda y no inventa un precio.
  const clearance = screen.getByTestId('home-promo-liquidacion-kit-emergencia');
  expect(clearance).toHaveAttribute('href', '/catalog?q=Michelin');
  expect(within(clearance).queryByText(/\$/)).not.toBeInTheDocument();
  // El producto promocionado no se repite en destacados.
  expect(await screen.findByText('Filtro premium')).toBeInTheDocument();
  expect(screen.queryByText(kit.name)).not.toBeInTheDocument();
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

test('catalog shows the wholesale notice to distributors', async () => {
  authContext.useAuth.mockReturnValue({ isLoggedIn: true, role: 'distributor' });

  renderWithRouter(<Catalog />);

  expect(await screen.findByTestId('catalog-b2b-notice')).toBeInTheDocument();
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
