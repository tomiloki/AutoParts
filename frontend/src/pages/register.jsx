import React, { useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/authContext';
import { Eye, EyeOff } from 'lucide-react';
import '../styles/auth.css';

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [form, setForm] = useState({
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: searchParams.get('tipo') === 'distribuidor' ? 'distributor' : 'customer',
  });
  const [errors, setErrors] = useState({});
  const [generalError, setGeneralError] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const handleChange = e => {
    setForm({ ...form, [e.target.name]: e.target.value });
    setErrors({ ...errors, [e.target.name]: '' });
    setGeneralError('');
  };

  const validateBeforeSubmit = () => {
    const newErrors = {};
    const { username, email, password, confirmPassword, role } = form;

    if (!username.trim()) newErrors.username = 'El nombre de usuario es obligatorio.';
    if (!email.trim()) {
      newErrors.email = 'El correo es obligatorio.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      newErrors.email = 'Ingresa un correo válido.';
    }
    if (!password) {
      newErrors.password = 'La contraseña es obligatoria.';
    } else if (!/^(?=.*[A-Za-z])(?=.*\d)(?=.*[@$!%*?&]).{8,}$/.test(password)) {
      newErrors.password = 'Debe tener al menos 8 caracteres, con una letra, un número y un símbolo.';
    }
    if (!confirmPassword) {
      newErrors.confirmPassword = 'Confirma tu contraseña.';
    } else if (password !== confirmPassword) {
      newErrors.confirmPassword = 'Las contraseñas no coinciden.';
    }
    if (!['customer', 'distributor'].includes(role)) {
      newErrors.role = 'Selecciona un tipo de cuenta válido.';
    }

    return newErrors;
  };

  const handleSubmit = async e => {
    e.preventDefault();
    const clientErrors = validateBeforeSubmit();
    if (Object.keys(clientErrors).length) {
      setErrors(clientErrors);
      return;
    }
    setLoading(true);
    setGeneralError('');
    setErrors({});
    try {
      const result = await register({
        username: form.username,
        email: form.email,
        password: form.password,
        role: form.role,
      });
      if (result.success) {
        const message = form.role === 'distributor'
          ? 'Cuenta creada. Tu solicitud de distribuidor quedó pendiente de aprobación; mientras tanto puedes comprar como cliente.'
          : 'Cuenta creada. Ya puedes iniciar sesión.';
        navigate('/login', { state: { message } });
      } else {
        setErrors(result.errors || {});
        setGeneralError(result.error || 'Error al registrarse.');
      }
    } catch {
      setGeneralError('No se pudo conectar con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="auth-page">
      <div className="auth-card auth-card--wide">
        <h1>Crear cuenta</h1>
        {generalError && <div className="alert error">{generalError}</div>}

        <form onSubmit={handleSubmit} noValidate data-testid="register-form">
          <div className="form-field">
            <label htmlFor="username">Usuario</label>
            <input
              id="username"
              type="text"
              name="username"
              autoComplete="username"
              data-testid="register-username"
              value={form.username}
              onChange={handleChange}
              placeholder="tu_usuario"
              disabled={loading}
              required
            />
            {errors.username && <div className="alert error">{errors.username}</div>}
          </div>

          <div className="form-field">
            <label htmlFor="email">Correo electrónico</label>
            <input
              id="email"
              type="email"
              name="email"
              autoComplete="email"
              data-testid="register-email"
              value={form.email}
              onChange={handleChange}
              placeholder="ejemplo@dominio.com"
              disabled={loading}
              required
            />
            {errors.email && <div className="alert error">{errors.email}</div>}
          </div>

          <div className="form-field password-field">
            <label htmlFor="password">Contraseña</label>
            <div className="password-wrapper">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                autoComplete="new-password"
                data-testid="register-password"
                value={form.password}
                onChange={handleChange}
                placeholder="Mín. 8 caracteres, letra, número y símbolo"
                disabled={loading}
                required
              />
              <button
                type="button"
                className="toggle-visibility"
                onClick={() => setShowPassword(v => !v)}
                disabled={loading}
                aria-label="Mostrar u ocultar contraseña"
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {errors.password && <div className="alert error">{errors.password}</div>}
          </div>

          <div className="form-field password-field">
            <label htmlFor="confirmPassword">Confirmar contraseña</label>
            <div className="password-wrapper">
              <input
                id="confirmPassword"
                type={showConfirm ? 'text' : 'password'}
                name="confirmPassword"
                autoComplete="new-password"
                data-testid="register-confirm-password"
                value={form.confirmPassword}
                onChange={handleChange}
                placeholder="Repite tu contraseña"
                disabled={loading}
                required
              />
              <button
                type="button"
                className="toggle-visibility"
                onClick={() => setShowConfirm(v => !v)}
                disabled={loading}
                aria-label="Mostrar u ocultar contraseña"
              >
                {showConfirm ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {errors.confirmPassword && <div className="alert error">{errors.confirmPassword}</div>}
          </div>

          <div className="form-field">
            <label htmlFor="role">Tipo de cuenta</label>
            <select
              id="role"
              name="role"
              data-testid="register-role"
              value={form.role}
              onChange={handleChange}
              disabled={loading}
              required
            >
              <option value="customer">Cliente</option>
              <option value="distributor">Distribuidor (requiere aprobación)</option>
            </select>
            {form.role === 'distributor' && (
              <p className="field-hint" data-testid="register-distributor-hint">
                Un administrador revisará tu solicitud antes de habilitar el canal y los precios mayoristas.
              </p>
            )}
            {errors.role && <div className="alert error">{errors.role}</div>}
          </div>

          <button className="form-submit" type="submit" disabled={loading} data-testid="register-submit">
            {loading ? 'Registrando...' : 'Registrar'}
          </button>
        </form>

        <p className="alternative">
          Ya tienes cuenta?{' '}
          <Link to="/login" className="link">
            Inicia sesión
          </Link>
        </p>
      </div>
    </main>
  );
}
