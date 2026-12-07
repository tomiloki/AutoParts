import React from 'react';

/** Lista de categorías para filtrar el catálogo. `selected` es el id como string ('' = todas). */
export default function CategorySidebar({ categories, selected, onSelect }) {
  return (
    <aside className="catalog-sidebar">
      <nav aria-label="Filtros por categoría">
        <h2 className="sidebar-title">Categorías</h2>
        <ul className="sidebar-list" data-testid="catalog-categories">
          <li>
            <button
              type="button"
              className={!selected ? 'active' : ''}
              aria-pressed={!selected}
              onClick={() => onSelect('')}
              data-testid="catalog-category-all"
            >
              Todas
            </button>
          </li>
          {categories.map((category) => {
            const id = category.id.toString();
            return (
              <li key={category.id}>
                <button
                  type="button"
                  className={id === selected ? 'active' : ''}
                  aria-pressed={id === selected}
                  onClick={() => onSelect(id)}
                  data-testid={`catalog-category-${category.id}`}
                >
                  {category.name}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
