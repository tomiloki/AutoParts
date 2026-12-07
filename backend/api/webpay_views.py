import logging
from decimal import Decimal
from urllib.parse import urlencode

import requests
from django.conf import settings
from django.db import transaction
from django.http import HttpResponseRedirect
from django.shortcuts import get_object_or_404
from django.urls import reverse
from django.utils import timezone
from requests.exceptions import RequestException
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import CartItem, Order, Payment, Product
from .serializers import OrderSerializer
from .services import compute_order_amounts, expire_stale_orders

logger = logging.getLogger(__name__)

WEBPAY_TRANSACTIONS_PATH = "/rswebpaytransaction/api/webpay/v1.2/transactions"
REFUND_OK_TYPES = {"REVERSED", "NULLIFIED"}


def webpay_headers() -> dict:
    return {
        "Tbk-Api-Key-Id": settings.WEBPAY_COMMERCE_CODE,
        "Tbk-Api-Key-Secret": settings.WEBPAY_API_KEY,
        "Content-Type": "application/json",
    }


def stock_problems(order_items) -> list:
    """Mensajes de los items que piden mas unidades de las que hay en stock."""
    return [
        f"Stock insuficiente para {item.product.name}. Quedan {item.product.quantity} unidades."
        for item in order_items
        if item.quantity > item.product.quantity
    ]


def refund_transaction(token: str, amount: int) -> bool:
    """Anula o reversa en Webpay el monto cobrado. Devuelve True si Transbank lo acepto."""
    url = f"{settings.WEBPAY_HOST}{WEBPAY_TRANSACTIONS_PATH}/{token}/refunds"
    try:
        response = requests.post(
            url,
            json={"amount": amount},
            headers=webpay_headers(),
            timeout=settings.WEBPAY_TIMEOUT_SECONDS,
        )
        response.raise_for_status()
        refund = response.json()
    except (RequestException, ValueError):
        logger.exception("Error al reembolsar transaccion Webpay token=%s", token)
        return False
    return refund.get("type") in REFUND_OK_TYPES


class WebpayInitView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        expire_stale_orders()
        order = get_object_or_404(Order, id=request.data.get("order_id"), user=request.user)

        if order.status in {Order.STATUS_COMPLETED, Order.STATUS_CANCELLED}:
            return Response({"error": "El pedido no admite nuevos pagos."}, status=status.HTTP_400_BAD_REQUEST)

        items = list(order.items.select_related("product"))
        if not items:
            return Response({"error": "El pedido no tiene productos."}, status=status.HTTP_400_BAD_REQUEST)

        amount = int(compute_order_amounts(order)["total"])

        payment = Payment.objects.filter(order=order).first()
        if payment and payment.status == Payment.STATUS_PAID:
            serializer = OrderSerializer(order, context={"request": request})
            return Response(
                {
                    "detail": "El pedido ya fue pagado.",
                    "order": serializer.data,
                    "already_paid": True,
                },
                status=status.HTTP_200_OK,
            )

        # Se revisa antes de cobrar para no enviar a Webpay un pedido que ya no se puede despachar.
        # El commit vuelve a revisarlo con bloqueo, porque el stock puede cambiar mientras el cliente paga.
        problems = stock_problems(items)
        if problems:
            return Response(
                {"error": "Hay productos sin stock suficiente.", "detail": problems},
                status=status.HTTP_409_CONFLICT,
            )

        if not (settings.WEBPAY_COMMERCE_CODE and settings.WEBPAY_API_KEY):
            logger.error("Webpay sin configurar: faltan WEBPAY_COMMERCE_CODE o WEBPAY_API_KEY")
            return Response(
                {
                    "error": (
                        "Webpay no está configurado en el servidor: faltan WEBPAY_COMMERCE_CODE "
                        "y WEBPAY_API_KEY en backend/.env."
                    )
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        session_id = f"{request.user.id}-{order.id}-{int(timezone.now().timestamp())}"
        buy_order = str(order.id)
        return_url = request.build_absolute_uri(reverse("webpay-return"))

        payload = {
            "buy_order": buy_order,
            "session_id": session_id,
            "amount": amount,
            "return_url": return_url,
        }

        url = f"{settings.WEBPAY_HOST}{WEBPAY_TRANSACTIONS_PATH}"

        try:
            response = requests.post(
                url,
                json=payload,
                headers=webpay_headers(),
                timeout=settings.WEBPAY_TIMEOUT_SECONDS,
            )
            response.raise_for_status()
            data = response.json()
        except RequestException:
            logger.exception("Error al iniciar transaccion Webpay para order_id=%s", order.id)
            return Response(
                {"error": "No fue posible iniciar la transacción en Webpay."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        Payment.objects.update_or_create(
            order=order,
            defaults={
                "amount": amount,
                "method": "webpay",
                "status": Payment.STATUS_INITIATED,
                "token_ws": data["token"],
            },
        )

        order.status = Order.STATUS_PAYMENT_IN_PROGRESS
        order.save(update_fields=["status"])

        logger.info(
            "Webpay transaction initialized",
            extra={
                "event": "webpay_init",
                "order_id": order.id,
                "user_id": request.user.id,
                "role": request.user.role,
                "path": request.path,
                "method": request.method,
            },
        )

        return Response({"url": data["url"], "token": data["token"]}, status=status.HTTP_200_OK)


class WebpayReturnView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    def _frontend_success_url(self, **params):
        base_url = f"{settings.FRONTEND_URL.rstrip('/')}/checkout/success"
        clean_params = {key: value for key, value in params.items() if value is not None}
        if not clean_params:
            return base_url
        return f"{base_url}?{urlencode(clean_params)}"

    def post(self, request):
        token = request.data.get("token_ws") or request.POST.get("token_ws")
        if token:
            logger.info(
                "Webpay return received with token",
                extra={
                    "event": "webpay_return",
                    "path": request.path,
                    "method": request.method,
                },
            )
            return HttpResponseRedirect(self._frontend_success_url(token_ws=token))

        return HttpResponseRedirect(
            self._frontend_success_url(
                cancelled="1",
                tbk_token=request.data.get("TBK_TOKEN") or request.POST.get("TBK_TOKEN"),
            )
        )

    def get(self, request):
        token = request.query_params.get("token_ws")
        if token:
            return HttpResponseRedirect(self._frontend_success_url(token_ws=token))

        return HttpResponseRedirect(
            self._frontend_success_url(
                cancelled=request.query_params.get("cancelled", "1"),
                tbk_token=request.query_params.get("TBK_TOKEN"),
            )
        )


class WebpayCommitView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]

    @staticmethod
    def _safe_commit_summary(commit: dict) -> dict:
        return {
            "status": commit.get("status"),
            "amount": commit.get("amount"),
            "buy_order": commit.get("buy_order"),
            "authorization_code": commit.get("authorization_code"),
            "payment_type_code": commit.get("payment_type_code"),
            "response_code": commit.get("response_code"),
        }

    @staticmethod
    def _payment_summary(payment: Payment, already_committed: bool = False) -> dict:
        order = payment.order
        return {
            "payment_id": payment.id,
            "order_id": order.id,
            "payment_status": payment.status,
            "order_status": order.status,
            "amount": float(payment.amount),
            "paid_at": payment.paid_at.isoformat() if payment.paid_at else None,
            "already_committed": already_committed,
        }

    def _reject(self, payment, order, *, token, charged_amount, error, detail, event,
                order_status=Order.STATUS_REJECTED):
        """Rechaza el pedido. Si Webpay alcanzo a cobrar, pide el reembolso del monto cobrado."""
        if charged_amount:
            refunded = refund_transaction(token, charged_amount)
            payment.status = Payment.STATUS_REFUNDED if refunded else Payment.STATUS_REFUND_PENDING
        else:
            payment.status = Payment.STATUS_REJECTED
        payment.paid_at = None
        payment.save(update_fields=["status", "paid_at"])
        order.status = order_status
        order.save(update_fields=["status"])

        log = logger.error if payment.status == Payment.STATUS_REFUND_PENDING else logger.warning
        log(
            "Webpay commit rejected",
            extra={
                "event": event,
                "payment_id": payment.id,
                "order_id": order.id,
                "payment_status": payment.status,
            },
        )
        return Response(
            {
                "error": error,
                "detail": detail,
                "payment": self._payment_summary(payment),
                "refund": self._refund_summary(payment, charged_amount),
            },
            status=status.HTTP_409_CONFLICT,
        )

    @staticmethod
    def _refund_summary(payment, charged_amount):
        if payment.status not in {Payment.STATUS_REFUNDED, Payment.STATUS_REFUND_PENDING}:
            return None
        return {"status": payment.status, "amount": charged_amount}

    def post(self, request):
        token = request.data.get("token_ws")
        if not token:
            return Response({"error": "token_ws no proporcionado."}, status=status.HTTP_400_BAD_REQUEST)

        payment = get_object_or_404(Payment, token_ws=token)
        order = payment.order

        if payment.status == Payment.STATUS_PAID and order.status == Order.STATUS_COMPLETED:
            logger.info(
                "Webpay commit skipped (already committed)",
                extra={
                    "event": "webpay_commit_already_processed",
                    "payment_id": payment.id,
                    "order_id": order.id,
                    "path": request.path,
                    "method": request.method,
                },
            )
            return Response(
                {
                    "payment": self._payment_summary(payment, already_committed=True),
                    "commit": {"status": "AUTHORIZED", "amount": float(payment.amount), "buy_order": str(order.id)},
                    "already_committed": True,
                },
                status=status.HTTP_200_OK,
            )

        if payment.status in {Payment.STATUS_REFUNDED, Payment.STATUS_REFUND_PENDING}:
            return Response(
                {
                    "error": "El pedido fue rechazado y el pago se devolvió.",
                    "payment": self._payment_summary(payment, already_committed=True),
                    "refund": self._refund_summary(payment, int(payment.amount)),
                    "already_committed": True,
                },
                status=status.HTTP_409_CONFLICT,
            )

        url = f"{settings.WEBPAY_HOST}{WEBPAY_TRANSACTIONS_PATH}/{token}"

        try:
            response = requests.put(
                url,
                headers=webpay_headers(),
                timeout=settings.WEBPAY_TIMEOUT_SECONDS,
            )
            response.raise_for_status()
            commit = response.json()
        except RequestException:
            logger.exception("Error al confirmar transaccion Webpay token=%s", token)
            return Response(
                {"error": "Error al confirmar la transacción en Webpay."},
                status=status.HTTP_502_BAD_GATEWAY,
            )

        expected_buy_order = str(order.id)
        expected_amount = int(compute_order_amounts(order)["total"])

        commit_buy_order = str(commit.get("buy_order", ""))
        commit_amount = int(commit.get("amount", 0))
        commit_is_authorized = commit.get("status") == "AUTHORIZED"
        # Monto que Webpay efectivamente cobro: es lo que hay que devolver si el pedido se rechaza.
        charged_amount = commit_amount if commit_is_authorized else 0

        if order.status == Order.STATUS_CANCELLED:
            # El pedido expiro mientras el cliente estaba en Webpay: no se despacha y se devuelve el cobro.
            return self._reject(
                payment,
                order,
                token=token,
                charged_amount=charged_amount,
                error="El pedido expiró antes de confirmar el pago.",
                detail=[],
                event="webpay_commit_expired_order",
                order_status=Order.STATUS_CANCELLED,
            )

        if commit_buy_order != expected_buy_order or commit_amount != expected_amount:
            return self._reject(
                payment,
                order,
                token=token,
                charged_amount=charged_amount,
                error="La respuesta de Webpay no coincide con el pedido.",
                detail={
                    "expected_buy_order": expected_buy_order,
                    "expected_amount": expected_amount,
                    "commit_buy_order": commit_buy_order,
                    "commit_amount": commit_amount,
                },
                event="webpay_commit_mismatch",
            )

        if commit_is_authorized:
            try:
                with transaction.atomic():
                    order_items = list(order.items.select_related("product").order_by("id"))
                    locked_products = {
                        product.id: product
                        for product in Product.objects.select_for_update().filter(
                            id__in=[item.product_id for item in order_items]
                        )
                    }

                    for item in order_items:
                        item.product = locked_products[item.product_id]
                    problems = stock_problems(order_items)
                    if problems:
                        raise ValidationError(problems)

                    for item in order_items:
                        product = locked_products[item.product_id]
                        product.quantity -= item.quantity
                        product.save(update_fields=["quantity"])

                        cart_item = CartItem.objects.filter(
                            user=order.user,
                            product_id=item.product_id,
                        ).first()
                        if cart_item:
                            remaining_qty = cart_item.quantity - item.quantity
                            if remaining_qty > 0:
                                cart_item.quantity = remaining_qty
                                cart_item.save(update_fields=["quantity"])
                            else:
                                cart_item.delete()

                    payment.status = Payment.STATUS_PAID
                    payment.paid_at = timezone.now()
                    payment.save(update_fields=["status", "paid_at"])

                    order.status = Order.STATUS_COMPLETED
                    order.save(update_fields=["status"])
            except ValidationError as exc:
                return self._reject(
                    payment,
                    order,
                    token=token,
                    charged_amount=charged_amount,
                    error="No se pudo finalizar el pedido por falta de stock.",
                    detail=getattr(exc, "detail", str(exc)),
                    event="webpay_commit_stock_conflict",
                )
        else:
            payment.status = Payment.STATUS_REJECTED
            payment.paid_at = None
            payment.save(update_fields=["status", "paid_at"])
            order.status = Order.STATUS_REJECTED
            order.save(update_fields=["status"])

        logger.info(
            "Webpay commit processed",
            extra={
                "event": "webpay_commit",
                "payment_id": payment.id,
                "order_id": order.id,
                "path": request.path,
                "method": request.method,
            },
        )

        return Response(
            {
                "payment": self._payment_summary(payment),
                "commit": self._safe_commit_summary(commit),
                "already_committed": False,
            },
            status=status.HTTP_200_OK,
        )
