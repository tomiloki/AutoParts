// Espacios promocionales bajo el banner de la portada. La tienda los usa para lo que
// necesite empujar: una oferta, una marca o un producto que quiere liquidar.
// Si la promo apunta a un producto (sku), la tarjeta muestra su precio real y enlaza a su ficha;
// si el producto ya no está en oferta, enlaza a `to` sin mostrar precio.
const HOME_PROMOS = [
  {
    id: 'oferta-kit-frenos',
    kicker: 'Oferta',
    title: 'Kit de frenos delanteros',
    text: 'Pastillas y discos para autos compactos, listos para instalar.',
    cta: 'Ver oferta',
    sku: 'PORT-DEMO-001',
    to: '/catalog?ofertas=1',
    image: '/categorias/pastillas-de-freno.jpg',
  },
  {
    id: 'marca-bosch',
    kicker: 'Marca destacada',
    title: 'Todo Bosch en un solo lugar',
    text: 'Filtros, frenos, baterías, bujías, alternadores y sensores de la marca alemana.',
    cta: 'Ver productos Bosch',
    to: '/catalog?q=Bosch',
    image: '/categorias/filtros-de-aceite.jpg',
  },
  {
    id: 'liquidacion-kit-emergencia',
    kicker: 'Liquidación',
    title: 'Kit de emergencia Michelin',
    text: '14 piezas con cables de arranque, linterna y botiquín para el viaje.',
    cta: 'Aprovechar',
    sku: 'AP-00079',
    to: '/catalog?q=Michelin',
    image: '/categorias/kits-de-emergencia.jpg',
  },
];

export default HOME_PROMOS;
