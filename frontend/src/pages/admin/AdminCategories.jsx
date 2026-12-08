import React, { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';

import { createAdminCategory, deleteAdminCategory, updateAdminCategory } from '../../services/adminService';
import { AdminPageHeader } from './AdminLayout';
import { categoryIdFor } from './useAdminData';

function CategoryRow({ category, count, onRename, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [error, setError] = useState('');

  const save = async (event) => {
    event.preventDefault();
    if (name.trim() === category.name) {
      setEditing(false);
      return;
    }
    const ok = await onRename(category, name, setError);
    if (ok) setEditing(false);
  };

  const cancel = () => {
    setName(category.name);
    setError('');
    setEditing(false);
  };

  return (
    <tr data-testid={`admin-category-${category.id}`}>
      <td>
        {editing ? (
          <form className="admin-inline-form" onSubmit={save}>
            <input
              aria-label={`Nuevo nombre para ${category.name}`}
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
              required
              autoFocus
            />
            <button type="submit" className="btn-primary btn-mini">Guardar</button>
            <button type="button" className="btn-ghost btn-mini" onClick={cancel}>Cancelar</button>
            {error && <span className="admin-field-error">{error}</span>}
          </form>
        ) : (
          <span className="admin-cell-title">{category.name}</span>
        )}
      </td>
      <td className="num">
        {count > 0 ? <Link to={`/admin/productos?categoria=${category.id}`}>{count}</Link> : 0}
      </td>
      <td>
        {!editing && (
          <div className="table-actions">
            <button type="button" className="btn-secondary btn-mini" onClick={() => setEditing(true)}>
              Renombrar
            </button>
            <button
              type="button"
              className="btn-ghost btn-mini"
              onClick={() => onDelete(category)}
              disabled={count > 0}
              title={count > 0 ? 'Mueve o elimina sus productos antes de borrarla' : undefined}
            >
              Eliminar
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}

export default function AdminCategories() {
  const { categories, products, run } = useOutletContext();
  const [name, setName] = useState('');
  const [error, setError] = useState('');

  const counts = useMemo(() => {
    const result = {};
    products.forEach((product) => {
      const id = categoryIdFor(product);
      result[id] = (result[id] || 0) + 1;
    });
    return result;
  }, [products]);

  const create = async (event) => {
    event.preventDefault();
    setError('');
    const ok = await run(() => createAdminCategory({ name: name.trim() }), {
      success: 'Categoría creada',
      onError: setError,
    });
    if (ok) setName('');
  };

  const rename = (category, nextName, onError) =>
    run(() => updateAdminCategory(category.id, { name: nextName.trim() }), {
      success: 'Categoría renombrada',
      onError,
    });

  const remove = (category) => {
    if (!window.confirm(`¿Eliminar la categoría "${category.name}"?`)) return;
    run(() => deleteAdminCategory(category.id), {
      success: 'Categoría eliminada',
      error: 'No fue posible eliminar la categoría.',
    });
  };

  return (
    <>
      <AdminPageHeader
        title="Categorías"
        description="Ordenan el catálogo y el menú Categorías de la tienda. Solo se pueden eliminar las que no tienen productos."
      />

      <section className="admin-card" aria-labelledby="admin-new-category-title">
        <h2 id="admin-new-category-title">Nueva categoría</h2>
        <form className="admin-inline-form" onSubmit={create}>
          <label className="visually-hidden" htmlFor="admin-new-category">Nombre de la categoría</label>
          <input
            id="admin-new-category"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ej.: Embragues"
            maxLength={100}
            required
          />
          <button className="btn-primary" type="submit">Crear categoría</button>
          {error && <span className="admin-field-error" role="alert">{error}</span>}
        </form>
      </section>

      <section className="admin-card" aria-label="Categorías">
        <div className="table-wrap">
          <table className="is-narrow">
            <thead>
              <tr>
                <th>Nombre</th>
                <th className="num">Productos</th>
                <th><span className="visually-hidden">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {categories.map((category) => (
                <CategoryRow
                  key={category.id}
                  category={category}
                  count={counts[category.id] || 0}
                  onRename={rename}
                  onDelete={remove}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
