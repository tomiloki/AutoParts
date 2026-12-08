import logging
from decimal import Decimal

from django.db import connection, transaction
from django.db.models import F, Q, Sum
from django.utils import timezone
from rest_framework import generics, status, viewsets
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

from .models import CartItem, Category, DistributorApplication, HomePromo, Order, OrderItem, Payment, Product, User
from .permissions import IsAdminRole
from .services import expire_stale_orders, has_b2b_pricing, unit_price_for
from .serializers import save_distributor_application
from .throttling import SpanishThrottleMixin
from .serializers import (
    CartItemSerializer,
    CategorySerializer,
    CustomTokenObtainPairSerializer,
    DistributorApplicationSerializer,
    HomePromoAdminSerializer,
    HomePromoSerializer,
    OrderAdminSerializer,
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
        queryset = queryset.filter(sale_price__isnull=False, sale_price__lt=F("price"))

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


class AdminOrderViewSet(viewsets.ModelViewSet):
    queryset = Order.objects.select_related("user").prefetch_related("items__product").all().order_by("-created_at")
    serializer_class = OrderAdminSerializer
    permission_classes = [IsAuthenticated, IsAdminRole]
    http_method_names = ["get", "patch", "head", "options"]

    def list(self, request, *args, **kwargs):
        expire_stale_orders()
        return super().list(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        order = self.get_object()
        new_status = request.data.get("status")
        valid_statuses = {choice[0] for choice in Order.STATUS_CHOICES}
        if new_status not in valid_statuses:
            return Response(
                {"detail": "Estado de pedido inválido."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        order.status = new_status
        order.save(update_fields=["status"])
        serializer = self.get_serializer(order)
        return Response(serializer.data)


class AdminPaymentViewSet(viewsets.ModelViewSet):
    queryset = Payment.objects.select_related("order__user").all().order_by("-id")
    serializer_class = PaymentAdminSerializer
    permission_classes = [IsAuthenticated, IsAdminRole]
    http_method_names = ["get", "patch", "head", "options"]

    def list(self, request, *args, **kwargs):
        expire_stale_orders()
        return super().list(request, *args, **kwargs)

    def partial_update(self, request, *args, **kwargs):
        payment = self.get_object()
        new_status = request.data.get("status")
        valid_statuses = {choice[0] for choice in Payment.STATUS_CHOICES}

        if new_status not in valid_statuses:
            return Response(
                {"detail": "Estado de pago inválido."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        payment.status = new_status
        if new_status == Payment.STATUS_PAID:
            payment.paid_at = timezone.now()
            payment.order.status = Order.STATUS_COMPLETED
        elif new_status in {Payment.STATUS_REJECTED, Payment.STATUS_REFUNDED, Payment.STATUS_REFUND_PENDING}:
            payment.paid_at = None
            payment.order.status = Order.STATUS_REJECTED
        elif new_status == Payment.STATUS_INITIATED:
            payment.paid_at = None
            payment.order.status = Order.STATUS_PAYMENT_IN_PROGRESS
        else:
            payment.paid_at = None
            payment.order.status = Order.STATUS_PENDING

        payment.save(update_fields=["status", "paid_at"])
        payment.order.save(update_fields=["status"])

        logger.info(
            "Admin updated payment status",
            extra={
                "event": "admin_payment_status_updated",
                "payment_id": payment.id,
                "order_id": payment.order_id,
                "user_id": request.user.id,
                "role": request.user.role,
                "status_code": status.HTTP_200_OK,
                "path": request.path,
                "method": request.method,
            },
        )

        serializer = self.get_serializer(payment)
        return Response(serializer.data)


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
    permission_classes = [IsAuthenticated, IsAdminRole]

    def get(self, request):
        expire_stale_orders()
        paid_total = Payment.objects.filter(status=Payment.STATUS_PAID).aggregate(total=Sum("amount"))["total"]
        metrics = {
            "orders_total": Order.objects.count(),
            "orders_pending": Order.objects.filter(status=Order.STATUS_PENDING).count(),
            "orders_completed": Order.objects.filter(status=Order.STATUS_COMPLETED).count(),
            "users_total": User.objects.count(),
            "products_total": Product.objects.count(),
            "stock_critical": Product.objects.filter(quantity__lte=5).count(),
            "revenue_paid": float(paid_total or Decimal("0")),
        }
        return Response(metrics)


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
