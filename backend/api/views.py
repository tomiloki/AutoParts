import logging
from datetime import date

from django.db import connection, transaction
from django.db.models import F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.pagination import PageNumberPagination
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from .admin_reports import PERIODS, sales_report
from .demo import PROTECTED_ACCOUNT_MESSAGE, is_protected_demo_account
from .models import (
    CartItem,
    Category,
    DistributorApplication,
    FeaturedProduct,
    HomePromo,
    Order,
    OrderItem,
    Payment,
    Product,
    User,
)
from .permissions import IsAdminRole
from .services import expire_stale_orders, has_b2b_pricing, unit_price_for
from .serializers import save_distributor_application
from .throttling import SpanishThrottleMixin
from .webpay_views import refund_transaction
from .serializers import (
    CartItemSerializer,
    CategorySerializer,
    CustomTokenObtainPairSerializer,
    DistributorApplicationSerializer,
    FeaturedProductSummarySerializer,
    FeaturedProductsUpdateSerializer,
    HomePromoAdminSerializer,
    HomePromoSerializer,
    UNPAID_ORDER_STATUSES,
    OrderAdminDetailSerializer,
    OrderAdminListSerializer,
    OrderSerializer,
    PaymentAdminSerializer,
    ProductAdminSerializer,
    ProductSerializer,
    UserAdminSerializer,
    UserRegisterSerializer,
    UserSerializer,
)

logger = logging.getLogger(__name__)


class CustomTokenObtainPairView(SpanishThrottleMixin, TokenObtainPairView):
    serializer_class = CustomTokenObtainPairSerializer
    throttle_scope = "login"


def visible_products():
    """Productos que la tienda muestra y vende: publicados y con categoría."""
    return Product.objects.filter(is_active=True, category__isnull=False)


def build_products_queryset(request):
    queryset = visible_products().select_related("category").order_by("-created_at")

    term = (request.query_params.get("q") or request.query_params.get("search") or "").strip()
    if term:
        queryset = queryset.filter(
            Q(name__icontains=term)
            | Q(brand__icontains=term)
            | Q(category__name__icontains=term)
            | Q(sku__icontains=term)
        )

    category_id = request.query_params.get("category")
    if category_id:
        queryset = queryset.filter(category_id=category_id)

    if request.query_params.get("on_sale", "").lower() in ("1", "true"):
        queryset = queryset.filter(sale_active=True, sale_price__isnull=False, sale_price__lt=F("price"))

    channel = request.query_params.get("channel", "b2c").lower()
    if channel == "b2b":
        if not has_b2b_pricing(request.user):
            raise PermissionDenied("El canal B2B requiere autenticación con rol distribuidor o admin.")

    return queryset


class ProductViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = ProductSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        return build_products_queryset(self.request)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["channel"] = self.request.query_params.get("channel", "b2c").lower()
        return context


class RegisterView(SpanishThrottleMixin, generics.CreateAPIView):
    queryset = User.objects.all()
    serializer_class = UserRegisterSerializer
    permission_classes = [AllowAny]
    throttle_scope = "register"


class PaymentView(APIView):
    permission_classes = [IsAuthenticated, IsAdminRole]

    def post(self, request):
        return Response(
            {
                "detail": "Endpoint deprecado. Usa /api/webpay/init/ y /api/webpay/commit/."
            },
            status=status.HTTP_410_GONE,
        )


class CatalogView(generics.ListAPIView):
    serializer_class = ProductSerializer
    permission_classes = [AllowAny]

    def get_queryset(self):
        return build_products_queryset(self.request)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        context["channel"] = self.request.query_params.get("channel", "b2c").lower()
        return context


class CartItemListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CartItemSerializer

    def get_queryset(self):
        return CartItem.objects.filter(user=self.request.user).select_related("product")

    def perform_create(self, serializer):
        user = self.request.user
        product = serializer.validated_data["product"]
        quantity = serializer.validated_data.get("quantity", 1)

        if not product.is_visible:
            raise ValidationError("Este producto ya no está disponible.")
        if quantity > product.quantity:
            raise ValidationError(f"Solo quedan {product.quantity} unidades en stock.")

        existing = CartItem.objects.filter(user=user, product=product).first()
        if existing:
            new_qty = existing.quantity + quantity
            if new_qty > product.quantity:
                raise ValidationError(f"Solo quedan {product.quantity} unidades en stock.")
            existing.quantity = new_qty
            existing.save(update_fields=["quantity"])
            serializer.instance = existing
            return

        serializer.instance = CartItem.objects.create(
            user=user,
            product=product,
            quantity=quantity,
        )
        logger.info(
            "Cart item created",
            extra={
                "event": "cart_item_created",
                "user_id": user.id,
                "role": user.role,
                "order_id": None,
                "payment_id": None,
                "path": self.request.path,
                "method": self.request.method,
            },
        )


class CartItemDetailView(generics.RetrieveUpdateDestroyAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = CartItemSerializer
    lookup_url_kwarg = "pk"

    def get_queryset(self):
        return CartItem.objects.filter(user=self.request.user).select_related("product")

    def perform_update(self, serializer):
        product = serializer.instance.product
        quantity = serializer.validated_data.get("quantity", serializer.instance.quantity)
        if quantity > product.quantity:
            raise ValidationError(f"Solo quedan {product.quantity} unidades en stock.")
        serializer.save()


class CreateOrderView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        user = request.user
        cart_items = list(
            CartItem.objects.select_related("product")
            .filter(user=user)
            .order_by("id")
        )

        if not cart_items:
            return Response({"error": "El carrito está vacío."}, status=status.HTTP_400_BAD_REQUEST)

        for item in cart_items:
            if not item.product.is_visible:
                raise ValidationError(
                    f"{item.product.name} ya no está disponible. Quítalo del carrito para continuar."
                )
            if item.quantity > item.product.quantity:
                raise ValidationError(
                    f"Stock insuficiente para {item.product.name}. Quedan {item.product.quantity}."
                )

        order = Order.objects.create(
            user=user,
            status=Order.STATUS_PENDING,
            prices_include_tax=not has_b2b_pricing(user),
        )
        logger.info(
            "Order creation started",
            extra={
                "event": "order_create_started",
                "order_id": order.id,
                "user_id": user.id,
                "role": user.role,
                "path": request.path,
                "method": request.method,
            },
        )
        for item in cart_items:
            OrderItem.objects.create(
                order=order,
                product=item.product,
                quantity=item.quantity,
                price=unit_price_for(item.product, user),
            )

        logger.info(
            "Order created successfully",
            extra={
                "event": "order_created",
                "order_id": order.id,
                "user_id": user.id,
                "role": user.role,
                "path": request.path,
                "method": request.method,
            },
        )
        serializer = OrderSerializer(order, context={"request": request})
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class CategoryListAPIView(generics.ListAPIView):
    queryset = Category.objects.all().order_by("name")
    serializer_class = CategorySerializer
    permission_classes = [AllowAny]
    pagination_class = None


class OrderDetailView(generics.RetrieveAPIView):
    serializer_class = OrderSerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        expire_stale_orders()
        return Order.objects.filter(user=self.request.user).prefetch_related("items__product")


class UserProfileView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        serializer = UserSerializer(request.user, context={"request": request})
        return Response(serializer.data)


class DistributorApplicationView(APIView):
    """Solicitud de cuenta de distribuidor del usuario conectado.

    Estados: none (no ha pedido), pending (en revision), rejected (un admin la rechazo y puede
    volver a enviarla) y approved (ya tiene precios mayoristas).
    """

    permission_classes = [IsAuthenticated]

    @staticmethod
    def _payload(user):
        application = DistributorApplication.objects.filter(user=user).first()
        if has_b2b_pricing(user):
            state = "approved"
        elif user.distributor_requested:
            state = "pending"
        elif application:
            state = "rejected"
        else:
            state = "none"
        data = DistributorApplicationSerializer(application).data if application else None
        return {"status": state, "application": data}

    def get(self, request):
        return Response(self._payload(request.user))

    def post(self, request):
        user = request.user
        if has_b2b_pricing(user):
            return Response({"detail": "Tu cuenta ya tiene precios de distribuidor."}, status=status.HTTP_400_BAD_REQUEST)
        if user.distributor_requested:
            return Response(
                {"detail": "Ya tienes una solicitud en revisión."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        serializer = DistributorApplicationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        save_distributor_application(user, serializer.validated_data)
        return Response(self._payload(user), status=status.HTTP_201_CREATED)


class UserOrdersListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        expire_stale_orders()
        orders = (
            Order.objects.filter(user=request.user)
            .order_by("-created_at")
            .prefetch_related("items__product")
        )
        serializer = OrderSerializer(orders, many=True, context={"request": request})
        return Response(serializer.data)


class AdminCategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all().order_by("name")
    serializer_class = CategorySerializer
    permission_classes = [IsAuthenticated, IsAdminRole]

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        """Elimina la categoría y oculta sus productos hasta que se les asigne otra."""
        category = self.get_object()
        hidden = category.products.update(category=None, is_active=False)
        category.delete()
        return Response({"hidden_products": hidden}, status=status.HTTP_200_OK)


class HomePromoListView(generics.ListAPIView):
    """Promociones activas de la portada, en orden. La portada muestra las tres primeras."""

    serializer_class = HomePromoSerializer
    permission_classes = [AllowAny]
    pagination_class = None

    def get_queryset(self):
        # Una tarjeta cuyo producto quedó oculto y que no tiene enlace no lleva a ningún lado.
        orphan = Q(link="") & (Q(product__is_active=False) | Q(product__category__isnull=True))
        return HomePromo.objects.filter(is_active=True).exclude(orphan).select_related("product__category")


class HomeFeaturedListView(generics.ListAPIView):
    """Destacados de la portada en el orden que fijó el admin. Solo los que se pueden comprar ahora."""

    serializer_class = ProductSerializer
    permission_classes = [AllowAny]
    pagination_class = None

    def get_queryset(self):
        return (
            visible_products()
            .filter(featured_slot__isnull=False, quantity__gt=0)
            .select_related("category")
            .order_by("featured_slot__position", "featured_slot__id")
        )


class AdminHomeFeaturedView(APIView):
    """Todos los destacados, también los agotados u ocultos, y el reemplazo de la lista en un solo PUT."""

    permission_classes = [IsAuthenticated, IsAdminRole]
    serializer_class = FeaturedProductsUpdateSerializer

    def get(self, request):
        products = [slot.product for slot in FeaturedProduct.objects.select_related("product")]
        return Response(FeaturedProductSummarySerializer(products, many=True).data)

    @transaction.atomic
    def put(self, request):
        serializer = FeaturedProductsUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        FeaturedProduct.objects.all().delete()
        FeaturedProduct.objects.bulk_create(
            FeaturedProduct(product_id=product_id, position=position)
            for position, product_id in enumerate(serializer.validated_data["product_ids"], start=1)
        )
        return self.get(request)


class AdminHomePromoViewSet(viewsets.ModelViewSet):
    queryset = HomePromo.objects.select_related("product").all()
    serializer_class = HomePromoAdminSerializer
    permission_classes = [IsAuthenticated, IsAdminRole]
    pagination_class = None


class AdminProductViewSet(viewsets.ModelViewSet):
    queryset = Product.objects.select_related("category").all().order_by("-created_at")
    serializer_class = ProductAdminSerializer
    permission_classes = [IsAuthenticated, IsAdminRole]

    def perform_create(self, serializer):
        serializer.save(author=self.request.user.username)

    def destroy(self, request, *args, **kwargs):
        product = self.get_object()
        if OrderItem.objects.filter(product=product).exists():
            return Response(
                {
                    "detail": (
                        "No se puede eliminar un producto con pedidos asociados. "
                        "Para retirarlo del catálogo, deja su stock en 0."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        return super().destroy(request, *args, **kwargs)


class AdminPagination(PageNumberPagination):
    page_size = 10


def _parse_date(value, field):
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ValidationError({field: "Fecha inválida. Usa el formato AAAA-MM-DD."})


def _customer_search(term, prefix):
    """Busca por nombre de usuario, correo, nombre o empresa del cliente."""
    lookups = [
        "username__icontains",
        "email__icontains",
        "first_name__icontains",
        "last_name__icontains",
        "distributor_application__business_name__icontains",
    ]
    query = Q()
    for lookup in lookups:
        query |= Q(**{f"{prefix}{lookup}": term})
    return query


def _search_query(raw, id_field, user_prefix):
    """"#12" busca solo el pedido 12; "12" busca ese pedido o clientes con 12 en sus datos."""
    term = (raw or "").strip()
    if not term:
        return None
    by_number = term.startswith("#")
    term = term.lstrip("#").strip()
    if not term:
        return None
    if by_number:
        return Q(**{id_field: int(term)}) if term.isdigit() else Q(pk__in=[])
    query = _customer_search(term, user_prefix)
    if term.isdigit():
        query |= Q(**{id_field: int(term)})
    return query


class AdminOrderViewSet(viewsets.ReadOnlyModelViewSet):
    """Pedidos de la tienda. El estado lo mueve el pago con Webpay; Administración solo puede
    cancelar un pedido que no se ha pagado y reintentar un reembolso que Transbank no aceptó."""

    permission_classes = [IsAuthenticated, IsAdminRole]
    pagination_class = AdminPagination

    def get_serializer_class(self):
        return OrderAdminListSerializer if self.action == "list" else OrderAdminDetailSerializer

    def get_queryset(self):
        queryset = (
            Order.objects.select_related("user__distributor_application", "payment")
            .prefetch_related("items__product")
            .order_by("-created_at", "-id")
        )
        if self.action != "list":
            return queryset

        params = self.request.query_params
        order_status = params.get("status")
        if order_status:
            if order_status not in dict(Order.STATUS_CHOICES):
                raise ValidationError({"status": "Estado de pedido inválido."})
            queryset = queryset.filter(status=order_status)

        segment = params.get("segment")
        if segment:
            if segment not in {"b2c", "b2b"}:
                raise ValidationError({"segment": "Usa b2c o b2b."})
            queryset = queryset.filter(prices_include_tax=segment == "b2c")

        if params.get("date_from"):
            queryset = queryset.filter(created_at__date__gte=_parse_date(params["date_from"], "date_from"))
        if params.get("date_to"):
            queryset = queryset.filter(created_at__date__lte=_parse_date(params["date_to"], "date_to"))

        query = _search_query(params.get("q"), "id", "user__")
        return queryset.filter(query) if query is not None else queryset

    def list(self, request, *args, **kwargs):
        expire_stale_orders()
        return super().list(request, *args, **kwargs)

    def retrieve(self, request, *args, **kwargs):
        expire_stale_orders()
        return super().retrieve(request, *args, **kwargs)

    def _detail(self, order_id):
        return Response(OrderAdminDetailSerializer(self.get_queryset().get(pk=order_id)).data)

    def _log(self, request, event, order, **extra):
        logger.info(
            "Admin order action",
            extra={
                "event": event,
                "order_id": order.id,
                "user_id": request.user.id,
                "role": request.user.role,
                "path": request.path,
                "method": request.method,
                **extra,
            },
        )

    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        expire_stale_orders()
        with transaction.atomic():
            order = get_object_or_404(Order.objects.select_for_update(), pk=pk)
            if order.status not in UNPAID_ORDER_STATUSES:
                return Response(
                    {"detail": "Solo se pueden cancelar pedidos que todavía no se pagan."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            order.status = Order.STATUS_CANCELLED
            order.save(update_fields=["status"])
            # Si el cliente igual termina de pagar en Webpay, el commit ve el pedido cancelado y
            # reembolsa el cobro (igual que con un pedido vencido).
            Payment.objects.filter(
                order=order,
                status__in=[Payment.STATUS_PENDING, Payment.STATUS_INITIATED],
            ).update(status=Payment.STATUS_REJECTED)
        self._log(request, "admin_order_cancelled", order)
        return self._detail(order.id)

    @action(detail=True, methods=["post"], url_path="retry-refund")
    def retry_refund(self, request, pk=None):
        order = self.get_object()
        payment = getattr(order, "payment", None)
        if not payment or payment.status != Payment.STATUS_REFUND_PENDING:
            return Response(
                {"detail": "Este pedido no tiene un reembolso pendiente."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not refund_transaction(payment.token_ws, int(payment.amount)):
            self._log(request, "admin_refund_retry_failed", order, payment_id=payment.id)
            return Response(
                {"detail": "Transbank no aceptó el reembolso. Vuelve a intentarlo más tarde."},
                status=status.HTTP_502_BAD_GATEWAY,
            )
        payment.status = Payment.STATUS_REFUNDED
        payment.save(update_fields=["status"])
        self._log(request, "admin_refund_retried", order, payment_id=payment.id)
        return self._detail(order.id)


class AdminPaymentViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = PaymentAdminSerializer
    permission_classes = [IsAuthenticated, IsAdminRole]
    pagination_class = AdminPagination

    def get_queryset(self):
        queryset = Payment.objects.select_related("order__user__distributor_application").order_by(
            "-order__created_at", "-id"
        )
        params = self.request.query_params
        payment_status = params.get("status")
        if payment_status:
            if payment_status not in dict(Payment.STATUS_CHOICES):
                raise ValidationError({"status": "Estado de pago inválido."})
            queryset = queryset.filter(status=payment_status)

        query = _search_query(params.get("q"), "order_id", "order__user__")
        return queryset.filter(query) if query is not None else queryset

    def list(self, request, *args, **kwargs):
        expire_stale_orders()
        return super().list(request, *args, **kwargs)


class AdminUserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.select_related("distributor_application").order_by("-date_joined")
    serializer_class = UserAdminSerializer
    permission_classes = [IsAuthenticated, IsAdminRole]
    http_method_names = ["get", "patch", "head", "options"]

    @staticmethod
    def _parse_bool(value, field="is_active"):
        if isinstance(value, bool):
            return value

        if isinstance(value, str):
            normalized = value.strip().lower()
            if normalized in {"true", "1", "yes", "on"}:
                return True
            if normalized in {"false", "0", "no", "off"}:
                return False

        if isinstance(value, (int, float)):
            return bool(value)

        raise ValidationError({field: f"Valor inválido para {field}."})

    def partial_update(self, request, *args, **kwargs):
        user = self.get_object()
        if is_protected_demo_account(user):
            return Response({"detail": PROTECTED_ACCOUNT_MESSAGE}, status=status.HTTP_403_FORBIDDEN)
        if "role" in request.data:
            role = request.data["role"]
            if role not in {"customer", "distributor", "admin"}:
                return Response({"detail": "Rol inválido."}, status=status.HTTP_400_BAD_REQUEST)
            if user.id == request.user.id and role != "admin":
                return Response(
                    {"detail": "No puedes remover tu propio rol admin."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            user.role = role
            user.is_staff = role == "admin"
            if role != "customer":
                user.distributor_requested = False

        if "distributor_requested" in request.data:
            # Solo se permite cerrar la solicitud (rechazo); aprobar es cambiar el rol a distribuidor.
            if self._parse_bool(request.data["distributor_requested"], "distributor_requested"):
                return Response(
                    {"detail": "Una solicitud de distribuidor solo la crea el propio usuario desde su cuenta."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            user.distributor_requested = False

        if "is_active" in request.data:
            parsed_is_active = self._parse_bool(request.data["is_active"])
            if user.id == request.user.id and not parsed_is_active:
                return Response(
                    {"detail": "No puedes desactivar tu propio usuario."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            user.is_active = parsed_is_active

        user.save(update_fields=["role", "is_staff", "is_active", "distributor_requested"])
        serializer = self.get_serializer(user)
        return Response(serializer.data)


class AdminMetricsView(APIView):
    """Ventas del período (7, 30 o 90 días) comparadas con el período anterior de igual largo."""

    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request):
        expire_stale_orders()
        try:
            days = int(request.query_params.get("days", 30))
        except ValueError:
            days = None
        if days not in PERIODS:
            raise ValidationError({"days": "Elige un período de 7, 30 o 90 días."})
        return Response(sales_report(days))


class HealthCheckView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        db_ok = True
        try:
            with connection.cursor() as cursor:
                cursor.execute("SELECT 1")
                cursor.fetchone()
        except Exception:
            logger.exception("Health check database validation failed")
            db_ok = False

        payload = {
            "service": "autoparts-backend",
            "status": "ok" if db_ok else "degraded",
            "database": "ok" if db_ok else "error",
            "timestamp": timezone.now().isoformat(),
        }
        status_code = status.HTTP_200_OK if db_ok else status.HTTP_503_SERVICE_UNAVAILABLE
        return Response(payload, status=status_code)
