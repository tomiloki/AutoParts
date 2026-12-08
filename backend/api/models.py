from django.utils.translation import gettext_lazy as _
from django.contrib.auth.models import AbstractUser
from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models


class Category(models.Model):
    name = models.CharField(max_length=100, verbose_name=_("Nombre de la categoria"))

    class Meta:
        verbose_name = _("Categoria")
        verbose_name_plural = _("Categorias")

    def __str__(self):
        return self.name


class Product(models.Model):
    sku = models.CharField(max_length=50, unique=True, verbose_name=_("SKU"))
    brand = models.CharField(max_length=50, verbose_name=_("Marca"))
    internal_code = models.CharField(max_length=50, verbose_name=_("Codigo interno"))
    name = models.CharField(max_length=200, verbose_name=_("Nombre del producto"))
    # Al eliminar una categoría sus productos quedan sin categoría y ocultos (ver
    # AdminCategoryViewSet.destroy); vuelven a la tienda cuando el admin les asigna otra.
    category = models.ForeignKey(
        Category,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="products",
        verbose_name=_("Categoria"),
    )
    price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(0)],
        verbose_name=_("Precio CLP"),
    )
    sale_price = models.DecimalField(
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
        verbose_name=_("Precio oferta CLP"),
        help_text=_("Opcional. Si se indica, debe ser menor que el precio y es el que se cobra."),
    )
    # Pausar una oferta guarda su precio para volver a activarla después.
    sale_active = models.BooleanField(default=True, verbose_name=_("Oferta activa"))
    quantity = models.IntegerField(
        default=0,
        validators=[MinValueValidator(0)],
        verbose_name=_("Cantidad en stock"),
    )
    is_active = models.BooleanField(
        default=True,
        verbose_name=_("Publicado"),
        help_text=_("Si está desmarcado, el producto no aparece en la tienda ni se puede comprar."),
    )
    image = models.ImageField(upload_to="products/", null=True, blank=True, verbose_name=_("Imagen"))
    description = models.TextField(blank=True, verbose_name=_("Descripcion tecnica"))
    author = models.CharField(
        max_length=100,
        default="",
        help_text=_("Nombre del autor o persona que registro el producto"),
        verbose_name=_("Autor"),
    )
    created_at = models.DateTimeField(auto_now_add=True, verbose_name=_("Fecha de creacion"))

    class Meta:
        verbose_name = _("Producto")
        verbose_name_plural = _("Productos")
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                check=models.Q(price__gte=0),
                name="product_price_non_negative",
            ),
            models.CheckConstraint(
                check=models.Q(quantity__gte=0),
                name="product_quantity_non_negative",
            ),
            models.CheckConstraint(
                check=models.Q(sale_price__isnull=True)
                | (models.Q(sale_price__gte=0) & models.Q(sale_price__lt=models.F("price"))),
                name="product_sale_price_below_price",
            ),
        ]

    def __str__(self):
        return f"{self.name} - {self.brand}"

    @property
    def is_visible(self):
        """Se muestra y se vende en la tienda: está publicado y tiene categoría."""
        return self.is_active and self.category_id is not None

    @property
    def on_sale(self):
        return self.sale_active and self.sale_price is not None and self.sale_price < self.price

    @property
    def current_price(self):
        """Precio de lista con IVA que se cobra hoy: el de oferta si hay, si no el normal."""
        return self.sale_price if self.on_sale else self.price

    @property
    def discount_percent(self):
        if not self.on_sale or not self.price:
            return 0
        return int((self.price - self.sale_price) * 100 / self.price)


class HomePromo(models.Model):
    """Tarjeta promocional bajo el banner de la portada, editable desde Administración > Portada."""

    KIND_OFFER = "oferta"
    KIND_BRAND = "marca"
    KIND_CLEARANCE = "liquidacion"
    KIND_NEW = "novedad"
    KIND_SEASON = "temporada"
    KIND_CHOICES = (
        (KIND_OFFER, "Oferta"),
        (KIND_BRAND, "Marca destacada"),
        (KIND_CLEARANCE, "Liquidación"),
        (KIND_NEW, "Novedad"),
        (KIND_SEASON, "Temporada"),
    )

    kind = models.CharField(max_length=20, choices=KIND_CHOICES, default=KIND_OFFER, verbose_name=_("Tipo"))
    title = models.CharField(max_length=80, verbose_name=_("Titulo"))
    text = models.CharField(max_length=160, blank=True, verbose_name=_("Texto"))
    cta_label = models.CharField(max_length=40, default="Ver productos", verbose_name=_("Texto del boton"))
    product = models.ForeignKey(
        Product,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="home_promos",
        verbose_name=_("Producto"),
        help_text=_("Opcional. Si se indica, la tarjeta muestra su precio y enlaza a su ficha."),
    )
    link = models.CharField(
        max_length=200,
        blank=True,
        verbose_name=_("Enlace"),
        help_text=_("Ruta interna, por ejemplo /catalog?q=Bosch. Se usa si no hay producto o si se agoto."),
    )
    image = models.CharField(
        max_length=120,
        blank=True,
        verbose_name=_("Foto"),
        help_text=_("Foto de categoria, por ejemplo /categorias/baterias.jpg. Vacia: la del producto."),
    )
    position = models.PositiveSmallIntegerField(default=0, verbose_name=_("Orden"))
    is_active = models.BooleanField(default=True, verbose_name=_("Activa"))

    class Meta:
        verbose_name = _("Promocion de portada")
        verbose_name_plural = _("Promociones de portada")
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.get_kind_display()}: {self.title}"


class FeaturedProduct(models.Model):
    """Producto destacado de la portada, elegido y ordenado desde Administración > Portada."""

    # La portada muestra hasta diez; si el admin elige menos, completa el resto sola.
    LIMIT = 10

    product = models.OneToOneField(
        Product,
        on_delete=models.CASCADE,
        related_name="featured_slot",
        verbose_name=_("Producto"),
    )
    position = models.PositiveSmallIntegerField(default=0, verbose_name=_("Orden"))

    class Meta:
        verbose_name = _("Producto destacado")
        verbose_name_plural = _("Productos destacados")
        ordering = ["position", "id"]

    def __str__(self):
        return f"{self.position}. {self.product.name}"


class User(AbstractUser):
    ROLE_CHOICES = (
        ("customer", _("Cliente Final")),
        ("distributor", _("Distribuidor")),
        ("admin", _("Administrador")),
    )
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default="customer")
    distributor_requested = models.BooleanField(
        default=False,
        help_text=_("Solicito cuenta de distribuidor y espera aprobacion de un administrador"),
        verbose_name=_("Solicitud de distribuidor pendiente"),
    )

    class Meta:
        verbose_name = _("Usuario")
        verbose_name_plural = _("Usuarios")

    def __str__(self):
        return f"{self.username} ({self.role})"


CHILE_REGIONS = (
    ("arica", "Arica y Parinacota"),
    ("tarapaca", "Tarapacá"),
    ("antofagasta", "Antofagasta"),
    ("atacama", "Atacama"),
    ("coquimbo", "Coquimbo"),
    ("valparaiso", "Valparaíso"),
    ("metropolitana", "Metropolitana de Santiago"),
    ("ohiggins", "Libertador General Bernardo O'Higgins"),
    ("maule", "Maule"),
    ("nuble", "Ñuble"),
    ("biobio", "Biobío"),
    ("araucania", "La Araucanía"),
    ("los_rios", "Los Ríos"),
    ("los_lagos", "Los Lagos"),
    ("aysen", "Aysén del General Carlos Ibáñez del Campo"),
    ("magallanes", "Magallanes y de la Antártica Chilena"),
)


class DistributorApplication(models.Model):
    """Datos de la empresa con que un cliente pide cuenta de distribuidor."""

    user = models.OneToOneField(
        "User",
        on_delete=models.CASCADE,
        related_name="distributor_application",
        verbose_name=_("Usuario"),
    )
    business_name = models.CharField(max_length=120, verbose_name=_("Razon social"))
    rut = models.CharField(max_length=12, verbose_name=_("RUT empresa"))
    business_activity = models.CharField(max_length=120, verbose_name=_("Giro"))
    address = models.CharField(max_length=200, verbose_name=_("Direccion"))
    commune = models.CharField(max_length=80, verbose_name=_("Comuna"))
    region = models.CharField(max_length=20, choices=CHILE_REGIONS, verbose_name=_("Region"))
    phone = models.CharField(max_length=20, verbose_name=_("Telefono"))
    submitted_at = models.DateTimeField(auto_now=True, verbose_name=_("Fecha de envio"))

    class Meta:
        verbose_name = _("Solicitud de distribuidor")
        verbose_name_plural = _("Solicitudes de distribuidor")

    def __str__(self):
        return f"{self.business_name} ({self.rut})"


class Order(models.Model):
    STATUS_PENDING = "pendiente"
    STATUS_PAYMENT_IN_PROGRESS = "pago_en_proceso"
    STATUS_COMPLETED = "completado"
    STATUS_REJECTED = "rechazado"
    STATUS_CANCELLED = "cancelado"

    STATUS_CHOICES = (
        (STATUS_PENDING, "Pendiente"),
        (STATUS_PAYMENT_IN_PROGRESS, "Pago en proceso"),
        (STATUS_COMPLETED, "Completado"),
        (STATUS_REJECTED, "Rechazado"),
        (STATUS_CANCELLED, "Cancelado"),
    )

    user = models.ForeignKey(User, on_delete=models.CASCADE, verbose_name=_("Usuario"))
    created_at = models.DateTimeField(auto_now_add=True, verbose_name=_("Fecha de pedido"))
    status = models.CharField(max_length=32, default=STATUS_PENDING, choices=STATUS_CHOICES)
    # True: los precios de los items ya incluyen IVA (cliente final).
    # False: los precios son netos y el IVA se suma al total (distribuidores).
    prices_include_tax = models.BooleanField(default=False, verbose_name=_("Precios con IVA incluido"))

    class Meta:
        verbose_name = _("Pedido")
        verbose_name_plural = _("Pedidos")
        ordering = ["-created_at"]

    def __str__(self):
        return f"Pedido #{self.id} de {self.user.username}"


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items", verbose_name=_("Pedido"))
    # PROTECT: un producto con pedidos no se puede borrar, para no perder el historial de ventas.
    product = models.ForeignKey(Product, on_delete=models.PROTECT, verbose_name=_("Producto"))
    quantity = models.PositiveIntegerField(verbose_name=_("Cantidad"))
    price = models.DecimalField(max_digits=10, decimal_places=2, verbose_name=_("Precio unitario CLP"))

    class Meta:
        verbose_name = _("Item de pedido")
        verbose_name_plural = _("Items de pedido")

    def __str__(self):
        return f"{self.quantity} x {self.product.name}"


class Payment(models.Model):
    STATUS_PENDING = "pendiente"
    STATUS_INITIATED = "iniciada"
    STATUS_PAID = "pagado"
    STATUS_REJECTED = "rechazado"
    STATUS_REFUNDED = "reembolsado"
    STATUS_REFUND_PENDING = "reembolso_pendiente"

    STATUS_CHOICES = (
        (STATUS_PENDING, "Pendiente"),
        (STATUS_INITIATED, "Iniciada"),
        (STATUS_PAID, "Pagado"),
        (STATUS_REJECTED, "Rechazado"),
        (STATUS_REFUNDED, "Reembolsado"),
        (STATUS_REFUND_PENDING, "Reembolso pendiente"),
    )

    order = models.OneToOneField(Order, on_delete=models.CASCADE, verbose_name=_("Pedido"))
    amount = models.DecimalField(max_digits=10, decimal_places=2, verbose_name=_("Monto CLP"))
    method = models.CharField(max_length=50, verbose_name=_("Metodo de pago"))
    status = models.CharField(max_length=20, default=STATUS_PENDING, choices=STATUS_CHOICES)
    paid_at = models.DateTimeField(null=True, blank=True, verbose_name=_("Fecha de pago"))
    token_ws = models.CharField(max_length=255, null=True, blank=True, verbose_name="Token Webpay")

    class Meta:
        verbose_name = _("Pago")
        verbose_name_plural = _("Pagos")

    def __str__(self):
        return f"Pago #{self.id} - {self.status}"


class CartItem(models.Model):
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="cart_items",
        verbose_name=_("Usuario"),
    )
    product = models.ForeignKey(Product, on_delete=models.CASCADE, verbose_name=_("Producto"))
    quantity = models.PositiveIntegerField(default=1, verbose_name=_("Cantidad"))
    added_at = models.DateTimeField(auto_now_add=True, verbose_name=_("Fecha de agregado"))

    class Meta:
        unique_together = ("user", "product")
        verbose_name = _("Item de carrito")
        verbose_name_plural = _("Items de carrito")

    def __str__(self):
        return f"{self.user.username} - {self.product.name} (x{self.quantity})"
