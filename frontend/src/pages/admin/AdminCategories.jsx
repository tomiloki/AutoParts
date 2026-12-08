import React, { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';

import { createAdminCategory, deleteAdminCategory, updateAdminCategory } from '../../services/adminService';
import { AdminPageHeader } from './AdminLayout';
import AdminPagination, { paginate } from './AdminPagination';
import { useConfirm } from './ConfirmDialog';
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
    <tr data-testid={`admin-category-${category.id}`} className={editing ? 'is-editing' : undefined}>
      <td className="cell-name">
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
      <td className="cell-count num">
        {count > 0 ? <Link to={`/admin/productos?categoria=${category.id}`}>{count}</Link> : 0}
        <span className="admin-mobile-only"> {count === 1 ? 'producto' : 'productos'}</span>
      </td>
      <td className="cell-actions">
        {!editing && (
          <div className="table-actions">
            <button type="button" className="btn-secondary btn-mini" onClick={() => setEditing(true)}>
              Renombrar
            </button>
            <button
              type="button"
              className="btn-ghost btn-mini"
              onClick={() => onDelete(category, count)}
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
  const [dialog, confirm] = useConfirm();
  const [page, setPage] = useState(1);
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

  const remove = async (category, count) => {
    let consequence = 'No tiene productos, así que la tienda no cambia.';
    if (count === 1) consequence = 'Su producto quedará oculto en la tienda hasta que le asignes otra categoría y lo vuelvas a publicar.';
    if (count > 1) consequence = `Sus ${count} productos quedarán ocultos en la tienda hasta que les asignes otra categoría y los vuelvas a publicar.`;
    const confirmed = await confirm({
      title: `Eliminar la categoría "${category.name}"`,
      message: <p>{consequence}</p>,
      confirmLabel: 'Eliminar categoría',
      danger: true,
      typeToConfirm: 'eliminar',
    });
    if (!confirmed) return;
    run(() => deleteAdminCategory(category.id), {
      success: count > 0
        ? `Categoría eliminada. ${count === 1 ? '1 producto quedó oculto' : `${count} productos quedaron ocultos`} sin categoría.`
        : 'Categoría eliminada',
      error: 'No fue posible eliminar la categoría.',
    });
  };

  const pageData = paginate(categories, page);

  return (
    <>
      {dialog}
      <AdminPageHeader
        title="Categorías"
        description="Ordenan el catálogo y el menú Categorías de la tienda. Si eliminas una, sus productos quedan ocultos hasta que les asignes otra."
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
        {pageData.pages > 1 && (
          <p className="admin-count">{categories.length} categorías · mostrando {pageData.from}–{pageData.to}</p>
        )}
        <div className="table-wrap is-stacked">
          <table className="is-narrow admin-categories-table">
            <thead>
              <tr>
                <th>Nombre</th>
                <th className="num">Productos</th>
                <th><span className="visually-hidden">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {pageData.items.map((category) => (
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
        <AdminPagination current={pageData.current} pages={pageData.pages} onChange={setPage} label="Páginas de categorías" />
      </section>
    </>
  );
}
