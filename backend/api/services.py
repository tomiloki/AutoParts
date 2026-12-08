from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.conf import settings
from django.utils import timezone

TAX_RATE = Decimal("0.19")

# Roles con acceso al canal B2B y a su lista de precios.
B2B_ROLES = frozenset({"distributor", "admin"})


def quantize_clp(value: Decimal) -> Decimal:
    return Decimal(value).quantize(Decimal("1"), rounding=ROUND_HALF_UP)


def compute_order_subtotal(order_items) -> Decimal:
    total = Decimal("0")
    for item in order_items:
        total += Decimal(item.quantity) * Decimal(item.price)
    return quantize_clp(total)


def compute_total_with_tax(subtotal: Decimal, tax_rate: Decimal = TAX_RATE) -> Decimal:
    total = Decimal(subtotal) * (Decimal("1") + tax_rate)
    return quantize_clp(total)


def net_from_gross(amount: Decimal, tax_rate: Decimal = TAX_RATE) -> Decimal:
    return quantize_clp(Decimal(amount) / (Decimal("1") + tax_rate))


def compute_b2b_price(price: Decimal, discount_percent: float) -> Decimal:
    """Precio mayorista neto: el precio de lista incluye IVA y el mayorista se informa sin IVA."""
    discount_factor = Decimal("1") - (Decimal(str(discount_percent)) / Decimal("100"))
    if discount_factor < 0:
        discount_factor = Decimal("0")
    net_list_price = Decimal(price) / (Decimal("1") + TAX_RATE)
    return quantize_clp(net_list_price * discount_factor)


def compute_order_amounts(order) -> dict:
    """Neto, IVA y total a pagar del pedido segun si sus precios ya incluyen IVA."""
    items_total = compute_order_subtotal(order.items.all())
    if order.prices_include_tax:
        total = items_total
        net = net_from_gross(total)
    else:
        net = items_total
        total = compute_total_with_tax(net)
    return {"net": net, "tax": total - net, "total": total}


def has_b2b_pricing(user) -> bool:
    return bool(user and user.is_authenticated and user.role in B2B_ROLES)


def unit_price_for(product, user) -> Decimal:
    """Precio unitario del usuario: neto mayorista para roles B2B, precio con IVA para el resto.

    Si el producto esta en oferta, ambos parten del precio de oferta.
    """
    if has_b2b_pricing(user):
        return compute_b2b_price(product.current_price, settings.B2B_DISCOUNT_PERCENT)
    return Decimal(product.current_price)


def expire_stale_orders(now=None) -> int:
    """Cancela pedidos sin pagar mas antiguos que ORDER_EXPIRATION_MINUTES. Devuelve cuantos cancelo.

    El stock no se reserva al crear el pedido, asi que expirar no libera unidades: solo evita que
    pedidos abandonados queden abiertos para siempre en el panel de administración y en el perfil del cliente.
    """
    from .models import Order, Payment

    cutoff = (now or timezone.now()) - timedelta(minutes=settings.ORDER_EXPIRATION_MINUTES)
    stale_ids = list(
        Order.objects.filter(
            status__in=[Order.STATUS_PENDING, Order.STATUS_PAYMENT_IN_PROGRESS],
            created_at__lt=cutoff,
        ).values_list("id", flat=True)
    )
    if not stale_ids:
        return 0
    Payment.objects.filter(
        order_id__in=stale_ids,
        status__in=[Payment.STATUS_PENDING, Payment.STATUS_INITIATED],
    ).update(status=Payment.STATUS_REJECTED)
    return Order.objects.filter(id__in=stale_ids).update(status=Order.STATUS_CANCELLED)
