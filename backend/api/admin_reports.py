"""Cifras de ventas para el Resumen de Administración.

Una venta es un pago con estado "pagado"; cuenta en el día en que se pagó (hora de Chile). Los
montos son lo que pagó el cliente, con IVA, tanto para clientes finales como para distribuidores.
"""

from datetime import datetime, time, timedelta
from decimal import Decimal

from django.db.models import Count, F, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone

from .models import Order, OrderItem, Payment
from .services import TAX_RATE, quantize_clp

PERIODS = (7, 30, 90)
TOP_PRODUCTS = 5


def _start_of(day):
    return timezone.make_aware(datetime.combine(day, time.min))


def paid_payments(start, end):
    """Pagos pagados entre dos fechas locales, ambas incluidas."""
    return Payment.objects.filter(
        status=Payment.STATUS_PAID,
        paid_at__gte=_start_of(start),
        paid_at__lt=_start_of(end + timedelta(days=1)),
    )


def _totals(payments):
    segments = {"b2c": {"revenue": 0, "orders": 0}, "b2b": {"revenue": 0, "orders": 0}}
    rows = payments.values("order__prices_include_tax").annotate(revenue=Sum("amount"), orders=Count("id"))
    for row in rows:
        segment = segments["b2c" if row["order__prices_include_tax"] else "b2b"]
        segment["revenue"] = int(row["revenue"] or 0)
        segment["orders"] = row["orders"]
    revenue = segments["b2c"]["revenue"] + segments["b2b"]["revenue"]
    orders = segments["b2c"]["orders"] + segments["b2b"]["orders"]
    return {
        "revenue": revenue,
        "orders": orders,
        "average_ticket": round(revenue / orders) if orders else 0,
        **segments,
    }


def _daily(payments, start, days):
    rows = (
        payments.annotate(day=TruncDate("paid_at"))
        .values("day")
        .annotate(revenue=Sum("amount"), orders=Count("id"))
    )
    by_day = {row["day"]: row for row in rows}
    series = []
    for offset in range(days):
        day = start + timedelta(days=offset)
        row = by_day.get(day)
        series.append({
            "date": day.isoformat(),
            "revenue": int(row["revenue"]) if row else 0,
            "orders": row["orders"] if row else 0,
        })
    return series


def _top_products(payments):
    rows = (
        OrderItem.objects.filter(order__payment__in=payments)
        .values("product_id", "product__name", "product__sku", "order__prices_include_tax")
        .annotate(units=Sum("quantity"), amount=Sum(F("quantity") * F("price")))
    )
    products = {}
    for row in rows:
        amount = Decimal(row["amount"] or 0)
        # Los pedidos de distribuidor guardan precios netos: se les suma el IVA para comparar igual.
        if not row["order__prices_include_tax"]:
            amount *= Decimal("1") + TAX_RATE
        product = products.setdefault(
            row["product_id"],
            {
                "id": row["product_id"],
                "name": row["product__name"],
                "sku": row["product__sku"],
                "units": 0,
                "revenue": Decimal("0"),
            },
        )
        product["units"] += row["units"]
        product["revenue"] += amount
    ranked = sorted(products.values(), key=lambda item: (-item["revenue"], -item["units"], item["name"]))
    return [{**item, "revenue": int(quantize_clp(item["revenue"]))} for item in ranked[:TOP_PRODUCTS]]


def sales_report(days, today=None):
    today = today or timezone.localdate()
    start = today - timedelta(days=days - 1)
    previous_end = start - timedelta(days=1)
    previous_start = previous_end - timedelta(days=days - 1)

    current = paid_payments(start, today)
    return {
        "period": {"days": days, "start": start.isoformat(), "end": today.isoformat()},
        "current": _totals(current),
        "previous": _totals(paid_payments(previous_start, previous_end)),
        "daily": _daily(current, start, days),
        "top_products": _top_products(current),
        "pending": {
            "orders_awaiting_payment": Order.objects.filter(
                status__in=[Order.STATUS_PENDING, Order.STATUS_PAYMENT_IN_PROGRESS]
            ).count(),
            "refunds_pending": Payment.objects.filter(status=Payment.STATUS_REFUND_PENDING).count(),
        },
    }
