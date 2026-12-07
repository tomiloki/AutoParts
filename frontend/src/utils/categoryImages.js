// Fotos referenciales por categoría (frontend/public/categorias). Créditos en docs/CREDITOS-IMAGENES.md.
const CATEGORY_IMAGES = new Set([
  'alarmas',
  'alternadores',
  'amortiguadores',
  'baterias',
  'bujias',
  'cinturones-de-seguridad',
  'correas-de-distribucion',
  'cubre-asientos',
  'discos-de-freno',
  'filtros-de-aceite',
  'filtros-de-aire',
  'kits-de-emergencia',
  'luces-y-faros',
  'pastillas-de-freno',
  'rotulas',
  'sensores-y-fusibles',
]);

export function slugify(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function categoryImageFor(categoryName) {
  if (!categoryName) return null;
  const slug = slugify(categoryName);
  return CATEGORY_IMAGES.has(slug) ? `/categorias/${slug}.jpg` : null;
}
