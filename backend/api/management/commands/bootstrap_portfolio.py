import os
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.files.storage import default_storage
from django.core.management import BaseCommand, call_command

from api.models import Category, HomePromo, Product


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
        self._ensure_demo_users(force_passwords=options["force_passwords"])
        self.stdout.write(self.style.SUCCESS("Bootstrap completado correctamente."))

    def _load_products_fixture(self):
        if Product.objects.exists():
            self.stdout.write("Fixture omitido: ya existen productos en la base de datos.")
            return False

        call_command("loaddata", "api/fixtures/products.json")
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
                "is_superuser": True,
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
