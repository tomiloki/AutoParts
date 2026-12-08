import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/authContext';
import { Eye, EyeOff } from 'lucide-react';
import { DEMO_ACCOUNTS } from '../constants/demoAccounts';
import '../styles/auth.css';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const successMessage = location.state?.message || '';
  const notice = location.state?.notice || '';
  const redirectTo = location.state?.from || '/catalog';
  const distributorSignup = Boolean(location.state?.distributorSignup);
  const [form, setForm] = useState({ username: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const handleChange = (event) => {
    setForm((prev) => ({ ...prev, [event.target.name]: event.target.value }));
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const response = await login(form);
      if (response.success) {
        navigate(redirectTo, { replace: true });
      } else {
        setError(response.error || 'Usuario o contraseña incorrectos.');
      }
    } catch {
      setError('No se pudo conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-card">
        <h1>Iniciar sesión</h1>

        {notice && <div className="alert info" role="status">{notice}</div>}
        {successMessage && <div className="alert success">{successMessage}</div>}
        {error && <div className="alert error">{error}</div>}

        <section className="demo-accounts" aria-labelledby="demo-accounts-title">
          <h2 id="demo-accounts-title">Cuentas de demostración</h2>
          <p>Elige una para completar usuario y contraseña.</p>
          <div className="demo-accounts-list">
            {DEMO_ACCOUNTS.map((account) => (
              <button
                key={account.id}
                type="button"
                className="demo-account"
                onClick={() => {
                  setForm({ username: account.username, password: account.password });
                  setError('');
                }}
                disabled={loading}
                data-testid={`login-demo-${account.id}`}
              >
                <span className="demo-account-role">{account.label}</span>
                <span className="demo-account-user">{account.username}</span>
              </button>
            ))}
          </div>
        </section>

        <form onSubmit={handleSubmit} noValidate data-testid="login-form">
          <div className="form-field">
            <label htmlFor="username">Usuario</label>
            <input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              data-testid="login-username"
              value={form.username}
              onChange={handleChange}
              placeholder="tu_usuario"
              disabled={loading}
              required
            />
          </div>

          <div className="form-field password-field">
            <label htmlFor="password">Contraseña</label>
            <div className="password-wrapper">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                data-testid="login-password"
                value={form.password}
                onChange={handleChange}
                placeholder="tu_contrasena"
                disabled={loading}
                required
              />
              <button
                type="button"
                className="toggle-visibility"
                onClick={() => setShowPassword((value) => !value)}
                disabled={loading}
                aria-label="Mostrar u ocultar contraseña"
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </div>

          <button className="form-submit" type="submit" disabled={loading} data-testid="login-submit">
            {loading ? 'Ingresando...' : 'Ingresar'}
          </button>
        </form>

        <p className="alternative">
          ¿No tienes cuenta?{' '}
          {distributorSignup ? (
            <Link to="/register?tipo=distribuidor" className="link" data-testid="login-register-distributor">
              Crea una cuenta de distribuidor
            </Link>
          ) : (
            <Link to="/register" className="link">Regístrate aquí</Link>
          )}
        </p>
      </div>
    </main>
  );
}

