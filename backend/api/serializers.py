from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer

import re

from django.core.exceptions import ValidationError as DjangoValidationError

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
from .validators import validate_phone, validate_rut
from .services import (
    compute_b2b_price,
    compute_order_amounts,
    compute_order_subtotal,
    has_b2b_pricing,
    unit_price_for,
)


class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ["id", "name"]

    def validate_name(self, value):
        name = value.strip()
        if not name:
            raise serializers.ValidationError("Escribe el nombre de la categoría.")
        others = Category.objects.filter(name__iexact=name)
        if self.instance is not None:
            others = others.exclude(pk=self.instance.pk)
        if others.exists():
            raise serializers.ValidationError("Ya existe una categoría con ese nombre.")
        return name


class ProductSerializer(serializers.ModelSerializer):
    category = CategorySerializer(read_only=True)
    effective_price = serializers.SerializerMethodField()
    regular_price = serializers.SerializerMethodField()
    is_b2b_price = serializers.SerializerMethodField()
    on_sale = serializers.BooleanField(read_only=True)
    discount_percent = serializers.IntegerField(read_only=True)
    sale_price = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id",
            "sku",
            "brand",
            "name",
            "category",
            "price",
            "sale_price",
            "effective_price",
            "regular_price",
            "on_sale",
            "discount_percent",
            "is_b2b_price",
            "created_at",
            "quantity",
            "image",
            "description",
        ]
        read_only_fields = ["id", "created_at"]

    def _is_b2b_channel(self):
        request = self.context.get("request")
        channel = self.context.get("channel")
        if channel == "b2b":
            return True
        return has_b2b_pricing(getattr(request, "user", None))

    def _channel_price(self, amount):
        if self._is_b2b_channel():
            return float(compute_b2b_price(amount, settings.B2B_DISCOUNT_PERCENT))
        return float(amount)

    def get_effective_price(self, obj):
        return self._channel_price(obj.current_price)

    def get_sale_price(self, obj):
        # Una oferta pausada no se muestra en la tienda.
        return str(obj.sale_price) if obj.on_sale else None

    def get_regular_price(self, obj):
        """Precio del mismo canal sin la oferta, para mostrarlo tachado."""
        return self._channel_price(obj.price)

    def get_is_b2b_price(self, obj):
        return self._is_b2b_channel()


class ProductAdminSerializer(serializers.ModelSerializer):
    category = CategorySerializer(read_only=True)
    category_id = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.all(),
        source="category",
        allow_null=True,
    )

    class Meta:
        model = Product
        fields = [
            "id",
            "sku",
            "brand",
            "internal_code",
            "name",
            "category",
            "category_id",
            "price",
            "sale_price",
            "sale_active",
            "quantity",
            "is_active",
            "image",
            "description",
            "author",
            "created_at",
        ]
        read_only_fields = ["id", "created_at", "category", "author"]

    def validate(self, attrs):
        attrs = super().validate(attrs)
        category = attrs["category"] if "category" in attrs else getattr(self.instance, "category", None)
        is_active = attrs.get("is_active", getattr(self.instance, "is_active", True))
        if is_active and category is None:
            raise serializers.ValidationError(
                {"is_active": "Asigna una categoría para publicar el producto."}
            )
        price = attrs.get("price", getattr(self.instance, "price", None))
        sale_price = attrs.get("sale_price", getattr(self.instance, "sale_price", None))
        if sale_price is not None and price is not None and sale_price >= price:
            raise serializers.ValidationError(
                {"sale_price": "El precio de oferta debe ser menor que el precio normal."}
            )
        return attrs


class DistributorApplicationSerializer(serializers.ModelSerializer):
    region_label = serializers.CharField(source="get_region_display", read_only=True)

    class Meta:
        model = DistributorApplication
        fields = [
            "business_name",
            "rut",
            "business_activity",
            "address",
            "commune",
            "region",
            "region_label",
            "phone",
            "submitted_at",
        ]
        read_only_fields = ["region_label", "submitted_at"]

    def validate_rut(self, value):
        try:
            return validate_rut(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])

    def validate_phone(self, value):
        try:
            return validate_phone(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages[0])


def save_distributor_application(user, data):
    """Guarda (o actualiza) los datos de la empresa y deja la solicitud pendiente."""
    DistributorApplication.objects.update_or_create(user=user, defaults=data)
    user.distributor_requested = True
    user.save(update_fields=["distributor_requested"])


class UserRegisterSerializer(serializers.ModelSerializer):
    PUBLIC_ROLE_CHOICES = (
        ("customer", "Cliente"),
        ("distributor", "Distribuidor"),
    )

    password = serializers.CharField(write_only=True, validators=[validate_password])
    role = serializers.ChoiceField(choices=PUBLIC_ROLE_CHOICES)
    company = DistributorApplicationSerializer(write_only=True, required=False)

    class Meta:
        model = User
        fields = ("username", "email", "password", "role", "distributor_requested", "company")
        read_only_fields = ("distributor_requested",)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if attrs.get("role") == "distributor" and not attrs.get("company"):
            raise serializers.ValidationError(
                {"company": "Completa los datos de tu empresa para solicitar la cuenta de distribuidor."}
            )
        return attrs

    def validate_email(self, value):
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError("Ya existe un usuario con ese correo.")
        return value

    def create(self, validated_data):
        # Quien pide cuenta de distribuidor parte como cliente hasta que un admin la apruebe.
        company = validated_data.pop("company", None)
        user = User.objects.create_user(
            username=validated_data["username"],
            email=validated_data["email"],
            password=validated_data["password"],
            role="customer",
        )
        if validated_data["role"] == "distributor" and company:
            save_distributor_application(user, company)
        return user


class CustomTokenObtainPairSerializer(TokenObtainPairSerializer):
    @classmethod
    def get_token(cls, user):
        token = super().get_token(user)
        token["role"] = user.role
        token["username"] = user.username
        return token


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "email", "role", "distributor_requested"]


class UserAdminSerializer(serializers.ModelSerializer):
    distributor_application = DistributorApplicationSerializer(read_only=True)

    class Meta:
        model = User
        fields = [
            "id",
            "username",
            "email",
            "role",
            "distributor_requested",
            "distributor_application",
            "is_active",
            "is_staff",
            "date_joined",
            "last_login",
        ]
        read_only_fields = ["id", "is_staff", "date_joined", "last_login"]


class CartItemSerializer(serializers.ModelSerializer):
    product = ProductSerializer(read_only=True)
    product_id = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.all(),
        source="product",
        write_only=True,
        help_text="ID del producto a agregar al carrito"
    )
    subtotal = serializers.SerializerMethodField()

    class Meta:
        model = CartItem
        fields = ["id", "product", "product_id", "quantity", "subtotal"]
        read_only_fields = ["id", "product", "subtotal"]

    def get_subtotal(self, obj):
        request = self.context.get("request")
        unit_price = unit_price_for(obj.product, getattr(request, "user", None))
        return float(unit_price * obj.quantity)

    def validate_quantity(self, value):
        if value < 1:
            raise serializers.ValidationError("La cantidad debe ser al menos 1.")
        return value


class OrderItemSerializer(serializers.ModelSerializer):
    product = ProductSerializer(read_only=True)
    price = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = ["product", "quantity", "price"]

    def get_price(self, obj):
        return float(obj.price)


class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    total = serializers.SerializerMethodField()
    net_amount = serializers.SerializerMethodField()
    tax_amount = serializers.SerializerMethodField()
    total_with_tax = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "id",
            "created_at",
            "status",
            "items",
            "prices_include_tax",
            "total",
            "net_amount",
            "tax_amount",
            "total_with_tax",
        ]
        read_only_fields = fields

    def _amounts(self, obj):
        cache = self.context.setdefault("_order_amounts", {})
        if obj.pk not in cache:
            cache[obj.pk] = compute_order_amounts(obj)
        return cache[obj.pk]

    def get_total(self, obj):
        return float(compute_order_subtotal(obj.items.all()))

    def get_net_amount(self, obj):
        return float(self._amounts(obj)["net"])

    def get_tax_amount(self, obj):
        return float(self._amounts(obj)["tax"])

    def get_total_with_tax(self, obj):
        return float(self._amounts(obj)["total"])


UNPAID_ORDER_STATUSES = (Order.STATUS_PENDING, Order.STATUS_PAYMENT_IN_PROGRESS)


def order_admin_actions(order):
    """Acciones que Administración puede hacer con el pedido en su estado actual."""
    actions = []
    if order.status in UNPAID_ORDER_STATUSES:
        actions.append("cancel")
    payment = getattr(order, "payment", None)
    if payment and payment.status == Payment.STATUS_REFUND_PENDING:
        actions.append("retry_refund")
    return actions


def customer_summary(user):
    application = getattr(user, "distributor_application", None)
    return {
        "id": user.id,
        "username": user.username,
        "name": user.get_full_name() or user.username,
        "email": user.email,
        "role": user.role,
        "company": application.business_name if application and user.role == "distributor" else None,
    }


class OrderAdminListSerializer(serializers.ModelSerializer):
    customer = serializers.SerializerMethodField()
    segment = serializers.SerializerMethodField()
    units = serializers.SerializerMethodField()
    total = serializers.SerializerMethodField()
    payment_status = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = ["id", "created_at", "status", "customer", "segment", "units", "total", "payment_status"]
        read_only_fields = fields

    def get_customer(self, obj):
        return customer_summary(obj.user)

    def get_segment(self, obj):
        # Cliente final paga precios con IVA; distribuidor, precios netos más IVA.
        return "b2c" if obj.prices_include_tax else "b2b"

    def get_units(self, obj):
        return sum(item.quantity for item in obj.items.all())

    def get_total(self, obj):
        """Monto a pagar, con IVA."""
        return float(compute_order_amounts(obj)["total"])

    def get_payment_status(self, obj):
        payment = getattr(obj, "payment", None)
        return payment.status if payment else None


class OrderAdminItemSerializer(serializers.ModelSerializer):
    product_id = serializers.IntegerField(source="product.id")
    name = serializers.CharField(source="product.name")
    sku = serializers.CharField(source="product.sku")
    brand = serializers.CharField(source="product.brand")
    unit_price = serializers.SerializerMethodField()
    subtotal = serializers.SerializerMethodField()

    class Meta:
        model = OrderItem
        fields = ["id", "product_id", "name", "sku", "brand", "quantity", "unit_price", "subtotal"]
        read_only_fields = fields

    def get_unit_price(self, obj):
        return float(obj.price)

    def get_subtotal(self, obj):
        return float(obj.price * obj.quantity)


class OrderAdminDetailSerializer(OrderAdminListSerializer):
    items = OrderAdminItemSerializer(many=True, read_only=True)
    prices_include_tax = serializers.BooleanField(read_only=True)
    net_amount = serializers.SerializerMethodField()
    tax_amount = serializers.SerializerMethodField()
    payment = serializers.SerializerMethodField()
    actions = serializers.SerializerMethodField()

    class Meta(OrderAdminListSerializer.Meta):
        fields = OrderAdminListSerializer.Meta.fields + [
            "items",
            "prices_include_tax",
            "net_amount",
            "tax_amount",
            "payment",
            "actions",
        ]
        read_only_fields = fields

    def get_net_amount(self, obj):
        return float(compute_order_amounts(obj)["net"])

    def get_tax_amount(self, obj):
        return float(compute_order_amounts(obj)["tax"])

    def get_payment(self, obj):
        payment = getattr(obj, "payment", None)
        if not payment:
            return None
        return {
            "id": payment.id,
            "status": payment.status,
            "amount": float(payment.amount),
            "method": payment.method,
            "paid_at": payment.paid_at,
        }

    def get_actions(self, obj):
        return order_admin_actions(obj)


class PaymentAdminSerializer(serializers.ModelSerializer):
    order_id = serializers.IntegerField(source="order.id", read_only=True)
    order_status = serializers.CharField(source="order.status", read_only=True)
    order_created_at = serializers.DateTimeField(source="order.created_at", read_only=True)
    customer = serializers.SerializerMethodField()

    class Meta:
        model = Payment
        fields = [
            "id",
            "order_id",
            "order_status",
            "order_created_at",
            "customer",
            "amount",
            "method",
            "status",
            "paid_at",
        ]
        read_only_fields = fields

    def get_customer(self, obj):
        return customer_summary(obj.order.user)


PROMO_IMAGE_RE = re.compile(r"^/categorias/[a-z0-9-]+\.jpg$")


class HomePromoSerializer(serializers.ModelSerializer):
    """Contrato publico: la portada recibe el producto con el precio de su canal."""

    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    product = serializers.SerializerMethodField()

    class Meta:
        model = HomePromo
        fields = ["id", "kind", "kind_label", "title", "text", "cta_label", "link", "image", "product"]

    def get_product(self, obj):
        # Un producto oculto no se muestra: la tarjeta usa su enlace, como si no tuviera producto.
        if obj.product is None or not obj.product.is_visible:
            return None
        return ProductSerializer(obj.product, context=self.context).data


class PromoProductSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = Product
        fields = ["id", "sku", "name"]


class FeaturedProductSummarySerializer(serializers.ModelSerializer):
    """Un destacado en Administración > Portada, con lo necesario para saber si la portada lo muestra."""

    is_visible = serializers.BooleanField(read_only=True)

    class Meta:
        model = Product
        fields = ["id", "sku", "name", "quantity", "is_visible"]
        read_only_fields = fields


class FeaturedProductsUpdateSerializer(serializers.Serializer):
    """La lista completa de destacados, en orden. Reemplaza la anterior."""

    product_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1),
        allow_empty=True,
        max_length=FeaturedProduct.LIMIT,
        error_messages={"max_length": f"Elige hasta {FeaturedProduct.LIMIT} productos."},
    )

    def validate_product_ids(self, value):
        if len(set(value)) != len(value):
            raise serializers.ValidationError("Un producto aparece dos veces.")
        found = set(Product.objects.filter(id__in=value).values_list("id", flat=True))
        if len(found) != len(value):
            raise serializers.ValidationError("Uno de los productos ya no existe.")
        return value


class HomePromoAdminSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    product = PromoProductSummarySerializer(read_only=True)
    product_id = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.all(),
        source="product",
        allow_null=True,
        required=False,
    )

    class Meta:
        model = HomePromo
        fields = [
            "id",
            "kind",
            "kind_label",
            "title",
            "text",
            "cta_label",
            "product",
            "product_id",
            "link",
            "image",
            "position",
            "is_active",
        ]
        read_only_fields = ["id", "kind_label", "product"]

    def validate_link(self, value):
        value = value.strip()
        if value and (not value.startswith("/") or value.startswith("//")):
            raise serializers.ValidationError("Usa una ruta interna de la tienda, por ejemplo /catalog?q=Bosch.")
        return value

    def validate_image(self, value):
        value = value.strip()
        if value and not PROMO_IMAGE_RE.match(value):
            raise serializers.ValidationError("Elige una de las fotos de categoría.")
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        product = attrs.get("product", getattr(self.instance, "product", None))
        link = attrs.get("link", getattr(self.instance, "link", ""))
        if not product and not link:
            raise serializers.ValidationError(
                {"link": "Indica un producto o un enlace para que la tarjeta lleve a algún lado."}
            )
        return attrs
