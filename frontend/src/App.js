import React from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ToastContainer } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";

import { AuthProvider, useAuth } from "./context/authContext";
import Footer from "./components/footer";
import Navbar from "./components/Navbar";
import ScrollToTop from "./components/ScrollToTop";
import CheckoutSuccess from "./components/checkoutSuccess";
import About from "./pages/about";
import AdminCategories from "./pages/admin/AdminCategories";
import AdminCustomers from "./pages/admin/AdminCustomers";
import AdminHomePromos from "./pages/admin/AdminHomePromos";
import AdminLayout from "./pages/admin/AdminLayout";
import AdminOrderDetail from "./pages/admin/AdminOrderDetail";
import AdminOrders from "./pages/admin/AdminOrders";
import AdminProductForm from "./pages/admin/AdminProductForm";
import AdminProducts from "./pages/admin/AdminProducts";
import AdminSummary from "./pages/admin/AdminSummary";
import Cart from "./pages/cart";
import Catalog from "./pages/catalog";
import Contact from "./pages/contact";
import Distributors from "./pages/distributors";
import Home from "./pages/home";
import Login from "./pages/login";
import OrderSummary from "./pages/orderSummary";
import ProductDetail from "./pages/productDetail";
import Profile from "./pages/profile";
import Register from "./pages/register";

function ProtectedRoute({ allowedRoles, children }) {
  const { isLoggedIn, role } = useAuth();
  const location = useLocation();

  if (!isLoggedIn) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  if (!allowedRoles.includes(role)) {
    return <Navigate to="/" replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <ScrollToTop />
        <a href="#main-content" className="skip-link">Saltar al contenido principal</a>
        <Navbar />
        <ToastContainer position="top-right" autoClose={3000} pauseOnHover />

        <main className="main-content" id="main-content">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/catalog" element={<Catalog />} />
            {/* El catálogo ya muestra precios mayoristas a los distribuidores; la ruta antigua redirige. */}
            <Route path="/catalog/b2b" element={<Navigate to="/catalog" replace />} />
            <Route path="/product/:id" element={<ProductDetail />} />

            <Route
              path="/cart"
              element={
                <ProtectedRoute allowedRoles={["customer", "distributor", "admin"]}>
                  <Cart />
                </ProtectedRoute>
              }
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute allowedRoles={["customer", "distributor", "admin"]}>
                  <Profile />
                </ProtectedRoute>
              }
            />
            <Route
              path="/order/:id"
              element={
                <ProtectedRoute allowedRoles={["customer", "distributor", "admin"]}>
                  <OrderSummary />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={["admin"]}>
                  <AdminLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<AdminSummary />} />
              <Route path="pedidos" element={<AdminOrders />} />
              <Route path="pedidos/:id" element={<AdminOrderDetail />} />
              <Route path="productos" element={<AdminProducts />} />
              <Route path="productos/nuevo" element={<AdminProductForm />} />
              <Route path="productos/:id" element={<AdminProductForm />} />
              <Route path="categorias" element={<AdminCategories />} />
              <Route path="ofertas" element={<Navigate to="/admin/productos?oferta=1" replace />} />
              <Route path="portada" element={<AdminHomePromos />} />
              <Route path="clientes" element={<AdminCustomers />} />
              <Route path="*" element={<Navigate to="/admin" replace />} />
            </Route>
            {/* Dirección anterior del panel. */}
            <Route path="/admin-app" element={<Navigate to="/admin" replace />} />

            <Route path="/checkout/success" element={<CheckoutSuccess />} />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/distribuidores" element={<Distributors />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>

        <Footer />
      </BrowserRouter>
    </AuthProvider>
  );
}

