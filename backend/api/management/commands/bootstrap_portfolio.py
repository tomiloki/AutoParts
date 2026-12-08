import os
import random
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.files.storage import default_storage
from django.core.management import BaseCommand, call_command
from django.db import transaction
from django.utils import timezone

from api.models import Category, FeaturedProduct, HomePromo, Order, OrderItem, Payment, Product
from api.services import compute_order_amounts, has_b2b_pricing, unit_price_for


class Command(BaseCommand):
    help = "Prepara datos demo para portafolio (usuarios base + fixture de productos)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--skip-fixtures",
            action="store_true",
            help="No cargar fixture de productos/categorias.",
        )
        parser.add_argument(
            "--force-passwords",
            action="store_true",
            help="Forzar actualizacion de password en usuarios demo ya existentes.",
        )
        parser.add_argument(
            "--reset-stock",
            action="store_true",
            help="Reasigna stock demo en todo el catalogo (no solo agotados).",
        )
        parser.add_argument(
            "--demo-orders",
            action="store_true",
            help="Crea el historial de pedidos demo aunque el catalogo ya existiera.",
        )

    def handle(self, *args, **options):
        self.stdout.write(self.style.NOTICE("Iniciando bootstrap de portafolio..."))

        fixture_loaded = False
        if not options["skip_fixtures"]:
            fixture_loaded = self._load_products_fixture()

        self._ensure_demo_product()
        self._ensure_demo_offers()
        self._ensure_home_promos()
        self._clear_missing_images()
        self._rebalance_catalog_stock(force_all=options["reset_stock"])
        if fixture_loaded:
            self._apply_stock_showcase()
        self._ensure_featured_products()
        self._ensure_demo_users(force_passwords=options["force_passwords"])
        if fixture_loaded or options["demo_orders"]:
            self._ensure_demo_orders()
        self.stdout.write(self.style.SUCCESS("Bootstrap completado correctamente."))

    def _load_products_fixture(self):
        if Product.objects.exists():
            self.stdout.write("Fixture omitido: ya existen productos en la base de datos.")
            return False

        # Por nombre: Django lo busca en api/fixtures sin depender de la carpeta actual.
        call_command("loaddata", "products")
        self.stdout.write(self.style.SUCCESS("Fixture de productos/categorias cargado."))
        return True

    def _ensure_demo_users(self, force_passwords: bool):
        User = get_user_model()
        users_to_ensure = [
            {
                "username": os.getenv("PORTFOLIO_ADMIN_USERNAME", "admin_portfolio"),
                "email": os.getenv("PORTFOLIO_ADMIN_EMAIL", "admin@autoparts.local"),
                "password": os.getenv("PORTFOLIO_ADMIN_PASSWORD", "local-demo-admin-password"),
                "role": "admin",
                "is_staff": True,
                # En la demo pública el admin solo usa el panel de la tienda, nunca el /admin/ de Django.
                "is_superuser": not settings.DEMO_MODE,
            },
            {
                "username": os.getenv("PORTFOLIO_CUSTOMER_USERNAME", "cliente_demo"),
                "email": os.getenv("PORTFOLIO_CUSTOMER_EMAIL", "cliente@autoparts.local"),
                "password": os.getenv("PORTFOLIO_CUSTOMER_PASSWORD", "local-demo-customer-password"),
                "role": "customer",
                "is_staff": False,
                "is_superuser": False,
            },
            {
                "username": os.getenv("PORTFOLIO_DISTRIBUTOR_USERNAME", "dist_demo"),
                "email": os.getenv("PORTFOLIO_DISTRIBUTOR_EMAIL", "dist@autoparts.local"),
                "password": os.getenv("PORTFOLIO_DISTRIBUTOR_PASSWORD", "local-demo-distributor-password"),
                "role": "distributor",
                "is_staff": False,
                "is_superuser": False,
            },
            {
                "username": os.getenv("PORTFOLIO_CUSTOMER_QA_USERNAME", "cliente_qa"),
                "email": os.getenv("PORTFOLIO_CUSTOMER_QA_EMAIL", "cliente.qa@autoparts.local"),
                "password": os.getenv("PORTFOLIO_CUSTOMER_QA_PASSWORD", "local-demo-customer-qa-password"),
                "role": "customer",
                "is_staff": False,
                "is_superuser": False,
            },
            {
                "username": os.getenv("PORTFOLIO_DISTRIBUTOR_QA_USERNAME", "dist_qa"),
                "email": os.getenv("PORTFOLIO_DISTRIBUTOR_QA_EMAIL", "dist.qa@autoparts.local"),
                "password": os.getenv("PORTFOLIO_DISTRIBUTOR_QA_PASSWORD", "local-demo-distributor-qa-password"),
                "role": "distributor",
                "is_staff": False,
                "is_superuser": False,
            },
        ]

        for payload in users_to_ensure:
            user, created = User.objects.get_or_create(
                username=payload["username"],
                defaults={
                    "email": payload["email"],
                    "role": payload["role"],
                    "is_staff": payload["is_staff"],
                    "is_superuser": payload["is_superuser"],
                },
            )

            needs_password_update = created or force_passwords
            if user.role != payload["role"]:
                user.role = payload["role"]
            if user.email != payload["email"]:
                user.email = payload["email"]
            if user.is_staff != payload["is_staff"]:
                user.is_staff = payload["is_staff"]
            if user.is_superuser != payload["is_superuser"]:
                user.is_superuser = payload["is_superuser"]
            if needs_password_update:
                user.set_password(payload["password"])
            user.save()

            action = "creado" if created else "actualizado"
            self.stdout.write(
                f"Usuario {action}: {payload['username']} ({payload['role']})"
            )

    def _clear_missing_images(self):
        """Quita referencias a fotos que no existen en media/, para que el frontend use la foto de la categoria."""
        cleared = 0
        for product in Product.objects.exclude(image=""):
            if not default_storage.exists(product.image.name):
                product.image = ""
                product.save(update_fields=["image"])
                cleared += 1
        if cleared:
            self.stdout.write(f"Imagenes inexistentes quitadas: {cleared}")

    def _ensure_demo_product(self):
        category, _ = Category.objects.get_or_create(name="Pastillas de freno")
        product, created = Product.objects.update_or_create(
            sku="PORT-DEMO-001",
            defaults={
                "brand": "AutoParts",
                "internal_code": "PORT-001",
                "name": "Kit de frenos delanteros (pastillas y discos)",
                "category": category,
                "price": Decimal("99990.00"),
                "quantity": 25,
                "description": "Kit de pastillas y discos de freno delanteros para autos compactos.",
                "author": "system-bootstrap",
            },
        )
        action = "creado" if created else "actualizado"
        self.stdout.write(f"Producto demo {action}: {product.sku}")
        # Versiones anteriores lo guardaban en una categoria propia; se elimina si quedo vacia.
        Category.objects.filter(name="Demo Portfolio", products__isnull=True).delete()

    # Ofertas de la portada. Solo se cargan si no hay ninguna, para no pisar las que edite el admin.
    DEMO_OFFERS = {
        "PORT-DEMO-001": Decimal("84990"),
        "AP-00047": Decimal("63990"),
        "AP-00055": Decimal("11990"),
        "AP-00031": Decimal("52990"),
        "AP-00079": Decimal("49990"),
        "AP-00006": Decimal("9990"),
    }

    def _ensure_demo_offers(self):
        if Product.objects.filter(sale_price__isnull=False).exists():
            self.stdout.write("Ofertas demo omitidas: ya hay productos en oferta.")
            return
        applied = 0
        for sku, sale_price in self.DEMO_OFFERS.items():
            applied += Product.objects.filter(sku=sku, price__gt=sale_price).update(sale_price=sale_price)
        self.stdout.write(f"Ofertas demo aplicadas: {applied}")

    def _ensure_home_promos(self):
        """Tres promociones de ejemplo para la portada. No pisa las que ya edito el admin."""
        if HomePromo.objects.exists():
            self.stdout.write("Promociones de portada omitidas: ya existen.")
            return
        promos = [
            {
                "kind": HomePromo.KIND_OFFER,
                "title": "Kit de frenos delanteros",
                "text": "Pastillas y discos para autos compactos, listos para instalar.",
                "cta_label": "Ver oferta",
                "product": Product.objects.filter(sku="PORT-DEMO-001").first(),
                "link": "/catalog?ofertas=1",
                "image": "/categorias/pastillas-de-freno.jpg",
            },
            {
                "kind": HomePromo.KIND_BRAND,
                "title": "Todo Bosch en un solo lugar",
                "text": "Filtros, frenos, baterías, bujías, alternadores y sensores de la marca alemana.",
                "cta_label": "Ver productos Bosch",
                "link": "/catalog?q=Bosch",
                "image": "/categorias/filtros-de-aceite.jpg",
            },
            {
                "kind": HomePromo.KIND_CLEARANCE,
                "title": "Kit de emergencia Michelin",
                "text": "14 piezas con cables de arranque, linterna y botiquín para el viaje.",
                "cta_label": "Aprovechar",
                "product": Product.objects.filter(sku="AP-00079").first(),
                "link": "/catalog?q=Michelin",
                "image": "/categorias/kits-de-emergencia.jpg",
            },
        ]
        for position, data in enumerate(promos, start=1):
            HomePromo.objects.create(position=position, **data)
        self.stdout.write(f"Promociones de portada creadas: {len(promos)}")

    def _ensure_featured_products(self):
        """Destacados de categorías distintas para la portada. No pisa los que ya eligió el admin."""
        if FeaturedProduct.objects.exists():
            self.stdout.write("Destacados de portada omitidos: ya existen.")
            return
        promoted = HomePromo.objects.exclude(product=None).values_list("product_id", flat=True)
        candidates = list(
            Product.objects.filter(is_active=True, category__isnull=False, quantity__gt=0)
            .exclude(id__in=promoted)
            .order_by("category__name", "sku")
        )
        seen = set()
        varied = []
        for product in candidates:
            if product.category_id not in seen:
                seen.add(product.category_id)
                varied.append(product)
        rest = [product for product in candidates if product not in varied]
        chosen = (varied + rest)[: FeaturedProduct.LIMIT]
        FeaturedProduct.objects.bulk_create(
            FeaturedProduct(product=product, position=position) for position, product in enumerate(chosen, start=1)
        )
        self.stdout.write(f"Destacados de portada creados: {len(chosen)}")

    # Productos que la demo deja agotados o con poco stock para que se vean esos casos en la
    # tienda y en Administración. El reabastecimiento de abajo no los toca.
    STOCK_SHOWCASE = {
        "AP-00014": 0,
        "AP-00062": 0,
        "AP-00036": 2,
        "AP-00073": 3,
        "AP-00043": 5,
    }

    def _apply_stock_showcase(self):
        """Se aplica solo al cargar el catálogo por primera vez; después manda lo que edite el admin."""
        applied = 0
        for sku, quantity in self.STOCK_SHOWCASE.items():
            applied += Product.objects.filter(sku=sku).update(quantity=quantity)
        self.stdout.write(f"Stock de muestra aplicado: {applied} productos agotados o con poco stock.")

    def _rebalance_catalog_stock(self, force_all: bool = False):
        restockable = Product.objects.exclude(sku__in=self.STOCK_SHOWCASE)
        products_to_restock = restockable if force_all else restockable.filter(quantity__lte=0)
        updated_count = 0
        for product in products_to_restock:
            # Distribucion deterministica para stock demo variado.
            product.quantity = 8 + (product.id % 7) * 4
            product.save(update_fields=["quantity"])
            updated_count += 1

        if force_all:
            self.stdout.write(f"Stock demo reseteado en {updated_count} productos.")
        else:
            self.stdout.write(f"Stock demo ajustado en {updated_count} productos.")

    # Historial de pedidos para que el Resumen de Administración tenga ventas que mostrar.
    DEMO_ORDER_DAYS = 180
    DEMO_TOKEN_PREFIX = "demo-"

    def _ensure_demo_orders(self):
        """Pedidos de los clientes demo en los últimos 180 días, siempre los mismos (semilla fija).

        Los pagos demo llevan un token "demo-<id>" para no repetirlos y no se cobran en Webpay. No
        descuentan stock: son historia, no compras nuevas.
        """
        if Payment.objects.filter(token_ws__startswith=self.DEMO_TOKEN_PREFIX).exists():
            self.stdout.write("Pedidos demo omitidos: ya existen.")
            return

        User = get_user_model()
        customers = list(User.objects.filter(username__in=["cliente_demo", "cliente_qa"], role="customer"))
        distributors = list(User.objects.filter(username__in=["dist_demo", "dist_qa"], role="distributor"))
        products = list(Product.objects.filter(is_active=True, category__isnull=False).order_by("id"))
        if not customers or not distributors or not products:
            self.stdout.write("Pedidos demo omitidos: faltan clientes o productos demo.")
            return

        rng = random.Random(20241)
        # Unos pocos productos se venden mucho más que el resto, como en una tienda real.
        rng.shuffle(products)
        weights = [1 / (rank + 2) for rank in range(len(products))]
        now = timezone.now()
        today = timezone.localdate()
        created = 0

        with transaction.atomic():
            for days_ago in range(self.DEMO_ORDER_DAYS, -1, -1):
                day = today - timedelta(days=days_ago)
                # Las ventas crecen de a poco en el semestre y bajan el fin de semana.
                expected = 1.0 + 2.2 * (1 - days_ago / self.DEMO_ORDER_DAYS)
                if day.weekday() >= 5:
                    expected *= 0.55
                orders_today = sum(rng.random() < expected / 5 for _ in range(5))
                for _ in range(orders_today):
                    placed_at = timezone.make_aware(
                        datetime.combine(day, time(rng.randint(9, 21), rng.randint(0, 59)))
                    )
                    if placed_at >= now:
                        continue
                    is_b2b = rng.random() < 0.3
                    user = rng.choice(distributors if is_b2b else customers)
                    self._create_demo_order(rng, user, products, weights, placed_at, is_b2b)
                    created += 1

        self.stdout.write(self.style.SUCCESS(f"Pedidos demo creados: {created}."))

    @staticmethod
    def _demo_quantity(rng, product, is_b2b):
        """Un taller compra varias unidades de lo barato y pocas de lo caro; un cliente final, casi siempre una."""
        expensive = product.current_price >= 100000
        if is_b2b:
            return rng.choice([1, 1, 2, 2, 3] if expensive else [2, 2, 3, 4, 6])
        return rng.choice([1] if expensive else [1, 1, 1, 2, 2, 4])

    def _create_demo_order(self, rng, user, products, weights, placed_at, is_b2b):
        order = Order.objects.create(user=user, prices_include_tax=not has_b2b_pricing(user))
        chosen = []
        for product in rng.choices(products, weights=weights, k=rng.choice([1, 1, 1, 2, 2, 3])):
            if product not in chosen:
                chosen.append(product)
        for product in chosen:
            OrderItem.objects.create(
                order=order,
                product=product,
                quantity=self._demo_quantity(rng, product, is_b2b),
                price=unit_price_for(product, user),
            )

        outcome = rng.random()
        paid_at = None
        if outcome < 0.86:
            order_status, payment_status = Order.STATUS_COMPLETED, Payment.STATUS_PAID
            paid_at = placed_at + timedelta(minutes=rng.randint(1, 12))
        elif outcome < 0.94:
            # Pedido abandonado: venció sin pagarse.
            order_status, payment_status = Order.STATUS_CANCELLED, Payment.STATUS_REJECTED
        elif outcome < 0.98:
            order_status, payment_status = Order.STATUS_REJECTED, Payment.STATUS_REJECTED
        else:
            # Se cobró, pero faltó stock al confirmar y el cobro se devolvió.
            order_status, payment_status = Order.STATUS_REJECTED, Payment.STATUS_REFUNDED

        Payment.objects.create(
            order=order,
            amount=compute_order_amounts(order)["total"],
            method="webpay",
            status=payment_status,
            paid_at=paid_at,
            token_ws=f"{self.DEMO_TOKEN_PREFIX}{order.id}",
        )
        # created_at se fija al crear; se corrige después para ubicar el pedido en su día.
        Order.objects.filter(pk=order.pk).update(status=order_status, created_at=placed_at)
