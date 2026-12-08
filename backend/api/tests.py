import os
import subprocess
import sys
from datetime import timedelta
from decimal import Decimal
from io import StringIO
from unittest.mock import Mock, patch

import jwt
from django.core.exceptions import ValidationError as DjangoValidationError
from django.conf import settings
from django.core.cache import cache
from django.core.management import call_command
from django.test import SimpleTestCase, override_settings
from django.utils import timezone
from requests.exceptions import RequestException
from rest_framework import status
from rest_framework.test import APITestCase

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
from .services import compute_order_amounts, compute_total_with_tax, expire_stale_orders


COMPANY = {
    "business_name": "Repuestos del Sur SpA",
    "rut": "76.123.456-0",
    "business_activity": "Venta de repuestos automotrices",
    "address": "Av. Matta 1234",
    "commune": "Santiago",
    "region": "metropolitana",
    "phone": "+56 9 1234 5678",
}


@override_settings(WEBPAY_COMMERCE_CODE="test-commerce", WEBPAY_API_KEY="test-key")
class EcommerceApiTests(APITestCase):
    def setUp(self):
        # Los contadores de throttling viven en la cache; se limpian para que cada test parta de cero.
        cache.clear()
        self.password = "StrongPass123!"
        self.category = Category.objects.create(name="Frenos")
        self.product = Product.objects.create(
            sku="SKU-001",
            brand="ACME",
            internal_code="IC-001",
            name="Disco de freno",
            category=self.category,
            price=Decimal("10000"),
            quantity=20,
            description="Disco ventilado",
            author="seed",
        )
        self.customer = User.objects.create_user(
            username="customer1",
            email="customer@example.com",
            password=self.password,
            role="customer",
        )
        self.distributor = User.objects.create_user(
            username="dist1",
            email="dist@example.com",
            password=self.password,
            role="distributor",
        )
        self.admin = User.objects.create_user(
            username="admin1",
            email="admin@example.com",
            password=self.password,
            role="admin",
            is_staff=True,
        )

    def authenticate(self, username, password=None):
        pwd = password or self.password
        response = self.client.post("/api/token/", {"username": username, "password": pwd}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        access = response.data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        return access

    def test_register_cannot_create_admin_role(self):
        response = self.client.post(
            "/api/register/",
            {
                "username": "new-admin",
                "email": "new-admin@example.com",
                "password": self.password,
                "role": "admin",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_token_contains_role_and_username(self):
        access = self.authenticate("customer1")
        payload = jwt.decode(access, options={"verify_signature": False})
        self.assertEqual(payload["role"], "customer")
        self.assertEqual(payload["username"], "customer1")

    def test_b2b_requires_distributor_or_admin(self):
        anon_response = self.client.get("/api/products/?channel=b2b")
        self.assertEqual(anon_response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.credentials()
        self.authenticate("dist1")
        response = self.client.get("/api/products/?channel=b2b")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertGreater(len(response.data["results"]), 0)
        first_product = response.data["results"][0]
        self.assertTrue(first_product["is_b2b_price"])
        self.assertLess(first_product["effective_price"], float(first_product["price"]))

    def test_public_product_contract_hides_internal_fields(self):
        response = self.client.get("/api/products/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        first_product = response.data["results"][0]
        self.assertNotIn("internal_code", first_product)
        self.assertNotIn("author", first_product)

    def test_product_rejects_negative_price_and_quantity(self):
        product = Product(
            sku="SKU-BAD-001",
            brand="ACME",
            internal_code="IC-BAD",
            name="Producto invalido",
            category=self.category,
            price=Decimal("-1"),
            quantity=-1,
        )

        with self.assertRaises(DjangoValidationError):
            product.full_clean()

    def test_admin_product_api_rejects_negative_values(self):
        self.authenticate("admin1")
        response = self.client.post(
            "/api/admin/products/",
            {
                "sku": "SKU-BAD-002",
                "brand": "ACME",
                "internal_code": "IC-BAD-002",
                "name": "Producto invalido API",
                "category_id": self.category.id,
                "price": -100,
                "quantity": -2,
                "description": "No debe guardarse",
                "author": "test",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_product_author_is_the_admin_user(self):
        self.authenticate("admin1")
        response = self.client.post(
            "/api/admin/products/",
            {
                "sku": "SKU-AUTHOR-001",
                "brand": "ACME",
                "internal_code": "IC-AUTHOR-001",
                "name": "Producto con autor",
                "category_id": self.category.id,
                "price": 1000,
                "quantity": 3,
                "author": "otro",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Product.objects.get(sku="SKU-AUTHOR-001").author, "admin1")

    def test_create_order_keeps_cart_and_stock_until_payment_commit(self):
        self.authenticate("customer1")
        add_cart = self.client.post(
            "/api/cart/",
            {"product_id": self.product.id, "quantity": 3},
            format="json",
        )
        self.assertEqual(add_cart.status_code, status.HTTP_201_CREATED)

        response = self.client.post("/api/orders/", {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        self.product.refresh_from_db()
        self.assertEqual(self.product.quantity, 20)
        self.assertEqual(CartItem.objects.filter(user=self.customer).count(), 1)

    def _order_for(self, username, quantity=2):
        self.client.credentials()
        self.authenticate(username)
        add_cart = self.client.post(
            "/api/cart/",
            {"product_id": self.product.id, "quantity": quantity},
            format="json",
        )
        self.assertEqual(add_cart.status_code, status.HTTP_201_CREATED)
        response = self.client.post("/api/orders/", {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        return response

    @override_settings(B2B_DISCOUNT_PERCENT=12)
    def test_order_uses_b2b_price_for_distributor(self):
        # Lista 10.000 con IVA -> neto 8.403,36 -> 12% de descuento -> 7.395 neto.
        response = self._order_for("dist1")
        self.assertEqual(response.data["items"][0]["price"], 7395.0)
        self.assertFalse(response.data["prices_include_tax"])
        self.assertEqual(response.data["total"], 14790.0)
        self.assertEqual(response.data["net_amount"], 14790.0)
        self.assertEqual(response.data["tax_amount"], 2810.0)
        self.assertEqual(response.data["total_with_tax"], 17600.0)
        order_item = OrderItem.objects.get(order_id=response.data["id"])
        self.assertEqual(order_item.price, Decimal("7395"))

    @override_settings(B2B_DISCOUNT_PERCENT=12)
    def test_order_uses_list_price_for_customer(self):
        response = self._order_for("customer1")
        self.assertEqual(response.data["items"][0]["price"], 10000.0)
        self.assertTrue(response.data["prices_include_tax"])
        self.assertEqual(response.data["total"], 20000.0)
        # El precio de lista ya incluye IVA: el total a pagar no suma nada encima.
        self.assertEqual(response.data["total_with_tax"], 20000.0)
        self.assertEqual(response.data["net_amount"], 16807.0)
        self.assertEqual(response.data["tax_amount"], 3193.0)

    @override_settings(B2B_DISCOUNT_PERCENT=12)
    def test_cart_subtotal_matches_user_price(self):
        for username, expected in (("customer1", 20000.0), ("dist1", 14790.0)):
            self.client.credentials()
            self.authenticate(username)
            self.client.post("/api/cart/", {"product_id": self.product.id, "quantity": 2}, format="json")
            cart = self.client.get("/api/cart/")
            items = cart.data["results"] if isinstance(cart.data, dict) else cart.data
            self.assertEqual(items[0]["subtotal"], expected)
            self.assertEqual(items[0]["product"]["effective_price"], expected / 2)

    @override_settings(B2B_DISCOUNT_PERCENT=12)
    def test_sale_price_is_exposed_and_charged(self):
        self.product.sale_price = Decimal("8000")
        self.product.save()

        detail = self.client.get(f"/api/products/{self.product.id}/")
        self.assertEqual(detail.data["effective_price"], 8000.0)
        self.assertEqual(detail.data["regular_price"], 10000.0)
        self.assertTrue(detail.data["on_sale"])
        self.assertEqual(detail.data["discount_percent"], 20)

        response = self._order_for("customer1")
        self.assertEqual(response.data["items"][0]["price"], 8000.0)

        # El distribuidor parte del precio de oferta: 8.000 / 1,19 * 0,88 = 5.916 neto.
        self.client.credentials()
        response = self._order_for("dist1")
        self.assertEqual(response.data["items"][0]["price"], 5916.0)

    def test_products_can_be_filtered_by_offer(self):
        Product.objects.create(
            sku="SKU-OFF",
            brand="ACME",
            internal_code="IC-OFF",
            name="Pastillas en oferta",
            category=self.category,
            price=Decimal("20000"),
            sale_price=Decimal("15000"),
            quantity=5,
        )
        response = self.client.get("/api/products/", {"on_sale": "1"})
        results = response.data["results"] if isinstance(response.data, dict) else response.data
        self.assertEqual([item["sku"] for item in results], ["SKU-OFF"])
        self.assertEqual(results[0]["discount_percent"], 25)

    def test_admin_sale_price_must_be_below_price(self):
        self.authenticate("admin1")
        url = f"/api/admin/products/{self.product.id}/"
        rejected = self.client.patch(url, {"sale_price": "10000"}, format="json")
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("sale_price", rejected.data)

        accepted = self.client.patch(url, {"sale_price": "9000"}, format="json")
        self.assertEqual(accepted.status_code, status.HTTP_200_OK)
        cleared = self.client.patch(url, {"sale_price": None}, format="json")
        self.assertEqual(cleared.status_code, status.HTTP_200_OK)
        self.product.refresh_from_db()
        self.assertIsNone(self.product.sale_price)

    def test_paused_offer_keeps_its_price_but_charges_the_regular_one(self):
        self.authenticate("admin1")
        url = f"/api/admin/products/{self.product.id}/"
        paused = self.client.patch(url, {"sale_price": "8000", "sale_active": False}, format="json")
        self.assertEqual(paused.status_code, status.HTTP_200_OK)
        self.assertEqual(paused.data["sale_price"], "8000.00")
        self.assertFalse(paused.data["sale_active"])

        self.client.credentials()
        detail = self.client.get(f"/api/products/{self.product.id}/").data
        self.assertFalse(detail["on_sale"])
        self.assertIsNone(detail["sale_price"])
        self.assertEqual(detail["effective_price"], 10000.0)
        self.assertEqual(self.client.get("/api/products/", {"on_sale": "1"}).data["count"], 0)
        self.assertEqual(self._order_for("customer1").data["items"][0]["price"], 10000.0)

        # Al reactivarla vuelve el mismo precio de oferta, sin escribirlo de nuevo.
        self.client.credentials()
        self.authenticate("admin1")
        self.client.patch(url, {"sale_active": True}, format="json")
        self.client.credentials()
        self.assertEqual(self.client.get(f"/api/products/{self.product.id}/").data["effective_price"], 8000.0)

    def test_home_promos_lists_active_promos_in_order_with_product_price(self):
        self.product.sale_price = Decimal("8000")
        self.product.save()
        HomePromo.objects.create(kind="marca", title="Todo ACME", link="/catalog?q=ACME", position=2)
        HomePromo.objects.create(kind="oferta", title="Disco en oferta", product=self.product, position=1)
        HomePromo.objects.create(kind="novedad", title="Oculta", link="/catalog", position=0, is_active=False)

        response = self.client.get("/api/home-promos/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([promo["title"] for promo in response.data], ["Disco en oferta", "Todo ACME"])
        offer = response.data[0]
        self.assertEqual(offer["kind_label"], "Oferta")
        self.assertEqual(offer["product"]["effective_price"], 8000.0)
        self.assertEqual(offer["product"]["regular_price"], 10000.0)
        self.assertNotIn("internal_code", offer["product"])
        self.assertIsNone(response.data[1]["product"])

    def test_admin_home_promos_require_admin_and_a_valid_target(self):
        url = "/api/admin/home-promos/"
        self.authenticate("customer1")
        self.assertEqual(self.client.get(url).status_code, status.HTTP_403_FORBIDDEN)

        self.client.credentials()
        self.authenticate("admin1")
        no_target = self.client.post(url, {"kind": "marca", "title": "Sin destino"}, format="json")
        self.assertEqual(no_target.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("link", no_target.data)

        external = self.client.post(
            url, {"kind": "marca", "title": "Externa", "link": "https://example.com"}, format="json"
        )
        self.assertEqual(external.status_code, status.HTTP_400_BAD_REQUEST)

        bad_image = self.client.post(
            url,
            {"kind": "marca", "title": "Foto rara", "link": "/catalog", "image": "/media/x.png"},
            format="json",
        )
        self.assertEqual(bad_image.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("image", bad_image.data)

        created = self.client.post(
            url,
            {
                "kind": "oferta",
                "title": "Disco en oferta",
                "product_id": self.product.id,
                "image": "/categorias/discos-de-freno.jpg",
                "position": 1,
            },
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["product"]["sku"], "SKU-001")

        promo_url = f"{url}{created.data['id']}/"
        toggled = self.client.patch(promo_url, {"is_active": False}, format="json")
        self.assertEqual(toggled.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get("/api/home-promos/").data, [])
        self.assertEqual(self.client.delete(promo_url).status_code, status.HTTP_204_NO_CONTENT)

    def make_product(self, sku, **extra):
        data = {
            "sku": sku,
            "brand": "ACME",
            "internal_code": f"IC-{sku}",
            "name": f"Producto {sku}",
            "category": self.category,
            "price": Decimal("5000"),
            "quantity": 10,
            "author": "seed",
        }
        data.update(extra)
        return Product.objects.create(**data)

    def test_home_featured_lists_the_admin_order_and_skips_what_cannot_be_bought(self):
        second = self.make_product("SKU-002", sale_price=Decimal("4000"))
        sold_out = self.make_product("SKU-003", quantity=0)
        hidden = self.make_product("SKU-004", is_active=False)
        for position, product in enumerate([second, sold_out, self.product, hidden], start=1):
            FeaturedProduct.objects.create(product=product, position=position)

        response = self.client.get("/api/home-featured/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([product["sku"] for product in response.data], ["SKU-002", "SKU-001"])
        self.assertEqual(response.data[0]["effective_price"], 4000.0)
        self.assertNotIn("internal_code", response.data[0])

    def test_admin_replaces_the_featured_list_in_one_request(self):
        url = "/api/admin/home-featured/"
        second = self.make_product("SKU-002")
        self.authenticate("customer1")
        self.assertEqual(self.client.get(url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.put(url, {"product_ids": []}, format="json").status_code, status.HTTP_403_FORBIDDEN)

        self.client.credentials()
        self.authenticate("admin1")
        saved = self.client.put(url, {"product_ids": [second.id, self.product.id]}, format="json")
        self.assertEqual(saved.status_code, status.HTTP_200_OK)
        self.assertEqual([product["sku"] for product in saved.data], ["SKU-002", "SKU-001"])
        self.assertTrue(saved.data[0]["is_visible"])

        # El admin ve también los que la portada no muestra, para poder quitarlos.
        Product.objects.filter(pk=second.pk).update(quantity=0)
        listed = self.client.get(url)
        self.assertEqual([(product["sku"], product["quantity"]) for product in listed.data], [("SKU-002", 0), ("SKU-001", 20)])

        reordered = self.client.put(url, {"product_ids": [self.product.id]}, format="json")
        self.assertEqual([product["sku"] for product in reordered.data], ["SKU-001"])
        self.assertEqual(FeaturedProduct.objects.count(), 1)

        repeated = self.client.put(url, {"product_ids": [self.product.id, self.product.id]}, format="json")
        self.assertEqual(repeated.status_code, status.HTTP_400_BAD_REQUEST)
        missing = self.client.put(url, {"product_ids": [999999]}, format="json")
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)
        extra = [self.make_product(f"SKU-X{index}").id for index in range(FeaturedProduct.LIMIT + 1)]
        too_many = self.client.put(url, {"product_ids": extra}, format="json")
        self.assertEqual(too_many.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Elige hasta 10 productos.", str(too_many.data))
        # Lo que falla no toca la lista guardada.
        self.assertEqual(list(FeaturedProduct.objects.values_list("product__sku", flat=True)), ["SKU-001"])

    def test_register_as_distributor_creates_pending_request(self):
        response = self.client.post(
            "/api/register/",
            {
                "username": "nuevo-dist",
                "email": "nuevo-dist@example.com",
                "password": self.password,
                "role": "distributor",
                "company": COMPANY,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        application = DistributorApplication.objects.get(user__username="nuevo-dist")
        self.assertEqual(application.rut, "76123456-0")
        self.assertEqual(application.business_name, "Repuestos del Sur SpA")
        self.assertEqual(response.data["role"], "customer")
        self.assertTrue(response.data["distributor_requested"])

        user = User.objects.get(username="nuevo-dist")
        self.assertEqual(user.role, "customer")
        self.assertTrue(user.distributor_requested)

        self.authenticate("nuevo-dist")
        b2b = self.client.get("/api/products/?channel=b2b")
        self.assertEqual(b2b.status_code, status.HTTP_403_FORBIDDEN)

    def test_register_as_distributor_requires_valid_company_data(self):
        base = {"email": "x@example.com", "password": self.password, "role": "distributor"}
        missing = self.client.post("/api/register/", {**base, "username": "sin-empresa"}, format="json")
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("company", missing.data)

        bad_rut = self.client.post(
            "/api/register/",
            {**base, "username": "rut-malo", "company": {**COMPANY, "rut": "76.123.456-7"}},
            format="json",
        )
        self.assertEqual(bad_rut.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("rut", bad_rut.data["company"])
        self.assertFalse(User.objects.filter(username__in=["sin-empresa", "rut-malo"]).exists())

    def test_customer_requests_distributor_account_from_their_profile(self):
        url = "/api/distributor-application/"
        self.assertEqual(self.client.get(url).status_code, status.HTTP_401_UNAUTHORIZED)

        self.authenticate("customer1")
        self.assertEqual(self.client.get(url).data, {"status": "none", "application": None})

        invalid = self.client.post(url, {**COMPANY, "phone": "123"}, format="json")
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("phone", invalid.data)

        created = self.client.post(url, COMPANY, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created.data["status"], "pending")
        self.assertEqual(created.data["application"]["region_label"], "Metropolitana de Santiago")
        self.customer.refresh_from_db()
        self.assertTrue(self.customer.distributor_requested)

        again = self.client.post(url, COMPANY, format="json")
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)

        # El admin ve los datos de la empresa y rechaza; el cliente puede corregir y reenviar.
        self.client.credentials()
        self.authenticate("admin1")
        users = self.client.get("/api/admin/users/")
        rows = users.data["results"] if isinstance(users.data, dict) else users.data
        row = next(item for item in rows if item["username"] == "customer1")
        self.assertEqual(row["distributor_application"]["rut"], "76123456-0")
        self.client.patch(f"/api/admin/users/{self.customer.id}/", {"distributor_requested": False}, format="json")

        self.client.credentials()
        self.authenticate("customer1")
        self.assertEqual(self.client.get(url).data["status"], "rejected")
        resent = self.client.post(url, {**COMPANY, "business_name": "Repuestos del Sur Ltda."}, format="json")
        self.assertEqual(resent.status_code, status.HTTP_201_CREATED)
        self.assertEqual(DistributorApplication.objects.get(user=self.customer).business_name, "Repuestos del Sur Ltda.")

    def test_distributor_cannot_request_again(self):
        self.authenticate("dist1")
        url = "/api/distributor-application/"
        self.assertEqual(self.client.get(url).data["status"], "approved")
        self.assertEqual(self.client.post(url, COMPANY, format="json").status_code, status.HTTP_400_BAD_REQUEST)

    def test_admin_approves_distributor_request(self):
        self.customer.distributor_requested = True
        self.customer.save(update_fields=["distributor_requested"])

        self.authenticate("admin1")
        response = self.client.patch(
            f"/api/admin/users/{self.customer.id}/",
            {"role": "distributor"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.role, "distributor")
        self.assertFalse(self.customer.distributor_requested)

    def test_admin_rejects_distributor_request(self):
        self.customer.distributor_requested = True
        self.customer.save(update_fields=["distributor_requested"])

        self.authenticate("admin1")
        response = self.client.patch(
            f"/api/admin/users/{self.customer.id}/",
            {"distributor_requested": False},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.role, "customer")
        self.assertFalse(self.customer.distributor_requested)

        reopen = self.client.patch(
            f"/api/admin/users/{self.customer.id}/",
            {"distributor_requested": True},
            format="json",
        )
        self.assertEqual(reopen.status_code, status.HTTP_400_BAD_REQUEST)

    @patch("api.webpay_views.requests.post")
    def test_webpay_charges_list_price_when_prices_include_tax(self, mock_post):
        self.authenticate("customer1")
        order = Order.objects.create(
            user=self.customer, status=Order.STATUS_PENDING, prices_include_tax=True
        )
        OrderItem.objects.create(order=order, product=self.product, quantity=2, price=Decimal("10000"))
        mock_post.return_value = Mock(
            raise_for_status=Mock(return_value=None),
            json=Mock(return_value={"url": "https://webpay3gint.transbank.cl/mock", "token": "token-iva"}),
        )

        response = self.client.post("/api/webpay/init/", {"order_id": order.id}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(mock_post.call_args.kwargs["json"]["amount"], 20000)
        self.assertEqual(Payment.objects.get(order=order).amount, Decimal("20000"))

    @patch("api.webpay_views.requests.post")
    @patch("api.webpay_views.requests.put")
    def test_webpay_init_and_commit_flow(self, mock_put, mock_post):
        self.authenticate("customer1")

        order = Order.objects.create(user=self.customer, status=Order.STATUS_PENDING)
        OrderItem.objects.create(
            order=order,
            product=self.product,
            quantity=2,
            price=Decimal("10000"),
        )
        CartItem.objects.create(
            user=self.customer,
            product=self.product,
            quantity=3,
        )

        post_response = Mock()
        post_response.raise_for_status.return_value = None
        post_response.json.return_value = {
            "url": "https://webpay3gint.transbank.cl/mock",
            "token": "token-abc-123",
        }
        mock_post.return_value = post_response

        init_response = self.client.post("/api/webpay/init/", {"order_id": order.id}, format="json")
        self.assertEqual(init_response.status_code, status.HTTP_200_OK)

        payment = Payment.objects.get(order=order)
        self.assertEqual(payment.status, Payment.STATUS_INITIATED)

        expected_amount = int(compute_total_with_tax(Decimal("20000")))

        put_response = Mock()
        put_response.raise_for_status.return_value = None
        put_response.json.return_value = {
            "status": "AUTHORIZED",
            "buy_order": str(order.id),
            "amount": expected_amount,
            "authorization_code": "AUTH001",
        }
        mock_put.return_value = put_response

        self.client.credentials()
        commit_response = self.client.post(
            "/api/webpay/commit/",
            {"token_ws": "token-abc-123"},
            format="json",
        )
        self.assertEqual(commit_response.status_code, status.HTTP_200_OK)
        self.assertNotIn("order", commit_response.data)
        self.assertEqual(commit_response.data["payment"]["order_id"], order.id)
        self.assertEqual(commit_response.data["payment"]["payment_status"], Payment.STATUS_PAID)
        self.assertEqual(commit_response.data["commit"]["status"], "AUTHORIZED")

        order.refresh_from_db()
        payment.refresh_from_db()
        self.product.refresh_from_db()
        cart_item = CartItem.objects.get(user=self.customer, product=self.product)
        self.assertEqual(order.status, Order.STATUS_COMPLETED)
        self.assertEqual(payment.status, Payment.STATUS_PAID)
        self.assertEqual(self.product.quantity, 18)
        self.assertEqual(cart_item.quantity, 1)

    def _paid_order_without_stock(self, quantity=2):
        """Pedido con pago iniciado cuyo stock se agoto mientras el cliente pagaba."""
        order = Order.objects.create(user=self.customer, status=Order.STATUS_PAYMENT_IN_PROGRESS)
        OrderItem.objects.create(order=order, product=self.product, quantity=quantity, price=Decimal("10000"))
        payment = Payment.objects.create(
            order=order,
            amount=Decimal("23800"),
            method="webpay",
            status=Payment.STATUS_INITIATED,
            token_ws="token-sin-stock",
        )
        self.product.quantity = 1
        self.product.save(update_fields=["quantity"])
        return order, payment

    @staticmethod
    def _mock_response(payload):
        response = Mock()
        response.raise_for_status.return_value = None
        response.json.return_value = payload
        return response

    @patch("api.webpay_views.requests.post")
    @patch("api.webpay_views.requests.put")
    def test_commit_without_stock_refunds_the_charge(self, mock_put, mock_post):
        order, payment = self._paid_order_without_stock()
        mock_put.return_value = self._mock_response(
            {"status": "AUTHORIZED", "buy_order": str(order.id), "amount": 23800}
        )
        mock_post.return_value = self._mock_response({"type": "REVERSED"})

        response = self.client.post("/api/webpay/commit/", {"token_ws": "token-sin-stock"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["refund"], {"status": Payment.STATUS_REFUNDED, "amount": 23800})
        refund_url = mock_post.call_args.args[0]
        self.assertTrue(refund_url.endswith("/transactions/token-sin-stock/refunds"))
        self.assertEqual(mock_post.call_args.kwargs["json"], {"amount": 23800})

        order.refresh_from_db()
        payment.refresh_from_db()
        self.product.refresh_from_db()
        self.assertEqual(order.status, Order.STATUS_REJECTED)
        self.assertEqual(payment.status, Payment.STATUS_REFUNDED)
        self.assertEqual(self.product.quantity, 1)

        # Un segundo commit con el mismo token no vuelve a llamar a Webpay.
        mock_put.reset_mock()
        retry = self.client.post("/api/webpay/commit/", {"token_ws": "token-sin-stock"}, format="json")
        self.assertEqual(retry.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(retry.data["already_committed"])
        mock_put.assert_not_called()

    @patch("api.webpay_views.requests.post")
    @patch("api.webpay_views.requests.put")
    def test_commit_without_stock_flags_failed_refund(self, mock_put, mock_post):
        order, payment = self._paid_order_without_stock()
        mock_put.return_value = self._mock_response(
            {"status": "AUTHORIZED", "buy_order": str(order.id), "amount": 23800}
        )
        mock_post.side_effect = RequestException("timeout")

        response = self.client.post("/api/webpay/commit/", {"token_ws": "token-sin-stock"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["refund"]["status"], Payment.STATUS_REFUND_PENDING)
        payment.refresh_from_db()
        self.assertEqual(payment.status, Payment.STATUS_REFUND_PENDING)

    @patch("api.webpay_views.requests.post")
    @patch("api.webpay_views.requests.put")
    def test_rejected_card_without_stock_does_not_refund(self, mock_put, mock_post):
        order, payment = self._paid_order_without_stock()
        mock_put.return_value = self._mock_response(
            {"status": "FAILED", "buy_order": str(order.id), "amount": 23800}
        )

        response = self.client.post("/api/webpay/commit/", {"token_ws": "token-sin-stock"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        mock_post.assert_not_called()
        payment.refresh_from_db()
        self.assertEqual(payment.status, Payment.STATUS_REJECTED)

    @patch("api.webpay_views.requests.post")
    def test_webpay_init_checks_stock_before_charging(self, mock_post):
        order, _ = self._paid_order_without_stock()
        self.authenticate("customer1")

        response = self.client.post("/api/webpay/init/", {"order_id": order.id}, format="json")

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertIn("Disco de freno", response.data["detail"][0])
        mock_post.assert_not_called()

    @override_settings(WEBPAY_COMMERCE_CODE="", WEBPAY_API_KEY="")
    @patch("api.webpay_views.requests.post")
    def test_webpay_init_explains_missing_credentials(self, mock_post):
        order = Order.objects.create(user=self.customer)
        OrderItem.objects.create(order=order, product=self.product, quantity=1, price=Decimal("10000"))
        self.authenticate("customer1")

        response = self.client.post("/api/webpay/init/", {"order_id": order.id}, format="json")

        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertIn("WEBPAY_COMMERCE_CODE", response.data["error"])
        mock_post.assert_not_called()

    def test_admin_cannot_delete_product_with_orders(self):
        order = Order.objects.create(user=self.customer)
        OrderItem.objects.create(order=order, product=self.product, quantity=1, price=Decimal("10000"))
        self.authenticate("admin1")

        response = self.client.delete(f"/api/admin/products/{self.product.id}/")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(Product.objects.filter(id=self.product.id).exists())
        self.assertTrue(OrderItem.objects.filter(order=order).exists())

    def test_admin_can_delete_product_without_orders(self):
        self.authenticate("admin1")
        response = self.client.delete(f"/api/admin/products/{self.product.id}/")
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)

    def test_login_is_rate_limited_per_ip(self):
        wrong_credentials = {"username": self.customer.username, "password": self.password[::-1]}
        for _ in range(10):
            response = self.client.post("/api/token/", wrong_credentials, format="json")
            self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

        blocked = self.client.post(
            "/api/token/", {"username": "customer1", "password": self.password}, format="json"
        )
        self.assertEqual(blocked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertTrue(blocked.data["detail"].startswith("Demasiados intentos."))
        self.assertIn("Retry-After", blocked.headers)

    def test_register_is_rate_limited_per_ip(self):
        for index in range(20):
            self.client.post(
                "/api/register/",
                {
                    "username": f"spam{index}",
                    "email": f"spam{index}@example.com",
                    "password": self.password,
                    "role": "customer",
                },
                format="json",
            )
        blocked = self.client.post(
            "/api/register/",
            {"username": "spam-final", "email": "spam-final@example.com", "password": self.password, "role": "customer"},
            format="json",
        )
        self.assertEqual(blocked.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertFalse(User.objects.filter(username="spam-final").exists())

    def _backdate(self, order, minutes):
        Order.objects.filter(id=order.id).update(created_at=timezone.now() - timedelta(minutes=minutes))

    def test_expire_stale_orders_cancels_only_old_unpaid_orders(self):
        limit = settings.ORDER_EXPIRATION_MINUTES
        stale = Order.objects.create(user=self.customer, status=Order.STATUS_PAYMENT_IN_PROGRESS)
        stale_payment = Payment.objects.create(
            order=stale, amount=Decimal("11900"), method="webpay", status=Payment.STATUS_INITIATED
        )
        fresh = Order.objects.create(user=self.customer, status=Order.STATUS_PENDING)
        completed = Order.objects.create(user=self.customer, status=Order.STATUS_COMPLETED)
        self._backdate(stale, limit + 5)
        self._backdate(completed, limit + 5)

        self.assertEqual(expire_stale_orders(), 1)

        for order in (stale, fresh, completed):
            order.refresh_from_db()
        stale_payment.refresh_from_db()
        self.assertEqual(stale.status, Order.STATUS_CANCELLED)
        self.assertEqual(stale_payment.status, Payment.STATUS_REJECTED)
        self.assertEqual(fresh.status, Order.STATUS_PENDING)
        self.assertEqual(completed.status, Order.STATUS_COMPLETED)

    def test_expire_orders_command_and_user_orders_listing(self):
        stale = Order.objects.create(user=self.customer, status=Order.STATUS_PENDING)
        self._backdate(stale, settings.ORDER_EXPIRATION_MINUTES + 1)

        self.authenticate("customer1")
        listing = self.client.get("/api/orders/user/")
        self.assertEqual(listing.data[0]["status"], Order.STATUS_CANCELLED)

        output = StringIO()
        call_command("expire_orders", stdout=output)
        self.assertIn("Pedidos expirados: 0", output.getvalue())

    @patch("api.webpay_views.requests.post")
    @patch("api.webpay_views.requests.put")
    def test_commit_on_expired_order_refunds_the_charge(self, mock_put, mock_post):
        order = Order.objects.create(user=self.customer, status=Order.STATUS_CANCELLED)
        OrderItem.objects.create(order=order, product=self.product, quantity=1, price=Decimal("10000"))
        payment = Payment.objects.create(
            order=order, amount=Decimal("11900"), method="webpay",
            status=Payment.STATUS_REJECTED, token_ws="token-expirado",
        )
        mock_put.return_value = self._mock_response(
            {"status": "AUTHORIZED", "buy_order": str(order.id), "amount": 11900}
        )
        mock_post.return_value = self._mock_response({"type": "NULLIFIED"})

        response = self.client.post("/api/webpay/commit/", {"token_ws": "token-expirado"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["refund"], {"status": Payment.STATUS_REFUNDED, "amount": 11900})
        order.refresh_from_db()
        payment.refresh_from_db()
        self.product.refresh_from_db()
        self.assertEqual(order.status, Order.STATUS_CANCELLED)
        self.assertEqual(payment.status, Payment.STATUS_REFUNDED)
        self.assertEqual(self.product.quantity, 20)

    def test_payment_endpoint_deprecated_and_admin_only(self):
        self.authenticate("customer1")
        forbidden_response = self.client.post("/api/payments/", {}, format="json")
        self.assertEqual(forbidden_response.status_code, status.HTTP_403_FORBIDDEN)

        self.client.credentials()
        self.authenticate("admin1")
        deprecated_response = self.client.post("/api/payments/", {}, format="json")
        self.assertEqual(deprecated_response.status_code, status.HTTP_410_GONE)

    def _order(self, user, quantity=1, price="10000", order_status=Order.STATUS_PENDING, days_ago=0,
               payment_status=None, token=None):
        """Pedido de prueba. Con payment_status "pagado" queda pagado en el mismo momento."""
        order = Order.objects.create(user=user, status=order_status, prices_include_tax=user.role == "customer")
        OrderItem.objects.create(order=order, product=self.product, quantity=quantity, price=Decimal(price))
        # Ahora mismo (o N días atrás): un pedido sin pagar más antiguo que una hora se vencería.
        placed_at = timezone.now() - timedelta(days=days_ago)
        Order.objects.filter(pk=order.pk).update(created_at=placed_at)
        if payment_status:
            Payment.objects.create(
                order=order,
                amount=compute_order_amounts(order)["total"],
                method="webpay",
                status=payment_status,
                paid_at=placed_at if payment_status == Payment.STATUS_PAID else None,
                token_ws=token or f"token-{order.id}",
            )
        order.refresh_from_db()
        return order

    def test_admin_lists_payments_with_filters_and_cannot_edit_them(self):
        paid = self._order(self.customer, order_status=Order.STATUS_COMPLETED, payment_status=Payment.STATUS_PAID)
        self._order(self.distributor, payment_status=Payment.STATUS_INITIATED)

        self.authenticate("admin1")
        listed = self.client.get("/api/admin/payments/").data
        self.assertEqual(listed["count"], 2)
        self.assertEqual([item["customer"]["username"] for item in listed["results"]], ["dist1", "customer1"])

        only_paid = self.client.get("/api/admin/payments/", {"status": Payment.STATUS_PAID}).data["results"]
        self.assertEqual([item["order_id"] for item in only_paid], [paid.id])
        by_order = self.client.get("/api/admin/payments/", {"q": f"#{paid.id}"}).data["results"]
        self.assertEqual([item["order_id"] for item in by_order], [paid.id])
        self.assertEqual(self.client.get("/api/admin/payments/", {"status": "x"}).status_code, status.HTTP_400_BAD_REQUEST)

        # El estado lo mueve Webpay: no hay edición manual que marque como pagado algo sin cobrar.
        payment = Payment.objects.get(order=paid)
        response = self.client.patch(f"/api/admin/payments/{payment.id}/", {"status": "pagado"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_admin_orders_filter_by_status_segment_dates_and_customer(self):
        DistributorApplication.objects.create(user=self.distributor, **COMPANY)
        pending = self._order(self.customer, quantity=2)
        completed = self._order(
            self.distributor, order_status=Order.STATUS_COMPLETED, payment_status=Payment.STATUS_PAID
        )
        old = self._order(self.customer, order_status=Order.STATUS_CANCELLED, days_ago=10)

        self.client.credentials()
        self.authenticate("customer1")
        self.assertEqual(self.client.get("/api/admin/orders/").status_code, status.HTTP_403_FORBIDDEN)

        self.client.credentials()
        self.authenticate("admin1")

        def ids(**params):
            response = self.client.get("/api/admin/orders/", params)
            self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
            return [item["id"] for item in response.data["results"]]

        self.assertEqual(ids(), [completed.id, pending.id, old.id])
        self.assertEqual(ids(status=Order.STATUS_COMPLETED), [completed.id])
        self.assertEqual(ids(segment="b2b"), [completed.id])
        self.assertEqual(ids(segment="b2c"), [pending.id, old.id])
        self.assertEqual(ids(q="Repuestos del Sur"), [completed.id])
        self.assertEqual(ids(q="customer@"), [pending.id, old.id])
        self.assertEqual(ids(q=f"#{old.id}"), [old.id])
        self.assertEqual(ids(date_from=timezone.localdate().isoformat()), [completed.id, pending.id])
        self.assertEqual(ids(date_to=(timezone.localdate() - timedelta(days=5)).isoformat()), [old.id])

        row = self.client.get("/api/admin/orders/", {"status": Order.STATUS_PENDING}).data["results"][0]
        self.assertEqual(row["customer"]["name"], "customer1")
        self.assertEqual(row["segment"], "b2c")
        self.assertEqual(row["units"], 2)
        self.assertEqual(row["total"], 20000.0)
        self.assertIsNone(row["payment_status"])
        company_row = self.client.get("/api/admin/orders/", {"segment": "b2b"}).data["results"][0]
        self.assertEqual(company_row["customer"]["company"], COMPANY["business_name"])

        self.assertEqual(self.client.get("/api/admin/orders/", {"status": "x"}).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.get("/api/admin/orders/", {"segment": "x"}).status_code, status.HTTP_400_BAD_REQUEST)
        bad_date = self.client.get("/api/admin/orders/", {"date_from": "08-12-2026"})
        self.assertEqual(bad_date.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("date_from", bad_date.data)

    def test_admin_orders_are_paginated_by_ten(self):
        for _ in range(11):
            self._order(self.customer)
        self.authenticate("admin1")
        first = self.client.get("/api/admin/orders/").data
        self.assertEqual(first["count"], 11)
        self.assertEqual(len(first["results"]), 10)
        self.assertEqual(len(self.client.get("/api/admin/orders/", {"page": 2}).data["results"]), 1)

    def test_admin_order_detail_and_cancel_only_while_unpaid(self):
        order = self._order(self.distributor, quantity=3, payment_status=Payment.STATUS_INITIATED)
        Order.objects.filter(pk=order.pk).update(status=Order.STATUS_PAYMENT_IN_PROGRESS, created_at=timezone.now())

        self.authenticate("admin1")
        detail = self.client.get(f"/api/admin/orders/{order.id}/").data
        self.assertEqual(detail["actions"], ["cancel"])
        self.assertEqual(detail["items"][0]["name"], "Disco de freno")
        self.assertEqual(detail["items"][0]["subtotal"], 30000.0)
        self.assertEqual(detail["net_amount"], 30000.0)
        self.assertEqual(detail["tax_amount"], 5700.0)
        self.assertEqual(detail["total"], 35700.0)
        self.assertEqual(detail["payment"]["status"], Payment.STATUS_INITIATED)

        self.assertEqual(
            self.client.patch(f"/api/admin/orders/{order.id}/", {"status": "completado"}, format="json").status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )

        cancelled = self.client.post(f"/api/admin/orders/{order.id}/cancel/")
        self.assertEqual(cancelled.status_code, status.HTTP_200_OK)
        self.assertEqual(cancelled.data["status"], Order.STATUS_CANCELLED)
        self.assertEqual(cancelled.data["payment"]["status"], Payment.STATUS_REJECTED)
        self.assertEqual(cancelled.data["actions"], [])

        again = self.client.post(f"/api/admin/orders/{order.id}/cancel/")
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)
        paid = self._order(self.customer, order_status=Order.STATUS_COMPLETED, payment_status=Payment.STATUS_PAID)
        self.assertEqual(self.client.post(f"/api/admin/orders/{paid.id}/cancel/").status_code, status.HTTP_400_BAD_REQUEST)
        paid.refresh_from_db()
        self.assertEqual(paid.status, Order.STATUS_COMPLETED)

    @patch("api.views.refund_transaction")
    def test_admin_retries_a_refund_transbank_did_not_accept(self, mock_refund):
        order = self._order(
            self.customer,
            order_status=Order.STATUS_REJECTED,
            payment_status=Payment.STATUS_REFUND_PENDING,
            token="token-reembolso",
        )
        self.authenticate("admin1")
        self.assertEqual(self.client.get(f"/api/admin/orders/{order.id}/").data["actions"], ["retry_refund"])

        mock_refund.return_value = False
        failed = self.client.post(f"/api/admin/orders/{order.id}/retry-refund/")
        self.assertEqual(failed.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertEqual(Payment.objects.get(order=order).status, Payment.STATUS_REFUND_PENDING)

        mock_refund.return_value = True
        refunded = self.client.post(f"/api/admin/orders/{order.id}/retry-refund/")
        self.assertEqual(refunded.status_code, status.HTTP_200_OK)
        mock_refund.assert_called_with("token-reembolso", 10000)
        self.assertEqual(refunded.data["payment"]["status"], Payment.STATUS_REFUNDED)
        self.assertEqual(refunded.data["actions"], [])

        self.assertEqual(
            self.client.post(f"/api/admin/orders/{order.id}/retry-refund/").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_admin_metrics_compare_the_period_with_the_previous_one(self):
        paid = {"order_status": Order.STATUS_COMPLETED, "payment_status": Payment.STATUS_PAID}
        self._order(self.customer, quantity=2, **paid)
        self._order(self.distributor, quantity=1, days_ago=3, **paid)
        self._order(self.customer, quantity=1, price="5000", days_ago=10, **paid)
        self._order(self.customer, quantity=1, order_status=Order.STATUS_REJECTED,
                    payment_status=Payment.STATUS_REJECTED)
        Order.objects.create(user=self.customer, status=Order.STATUS_PENDING)
        self._order(self.customer, order_status=Order.STATUS_REJECTED, payment_status=Payment.STATUS_REFUND_PENDING)

        self.authenticate("admin1")
        response = self.client.get("/api/admin/metrics/", {"days": 7})
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.data

        self.assertEqual(data["period"]["days"], 7)
        self.assertEqual(data["current"]["revenue"], 31900)
        self.assertEqual(data["current"]["orders"], 2)
        self.assertEqual(data["current"]["average_ticket"], 15950)
        self.assertEqual(data["current"]["b2c"], {"revenue": 20000, "orders": 1})
        self.assertEqual(data["current"]["b2b"], {"revenue": 11900, "orders": 1})
        self.assertEqual(data["previous"]["revenue"], 5000)
        self.assertEqual(data["previous"]["orders"], 1)

        self.assertEqual(len(data["daily"]), 7)
        self.assertEqual(data["daily"][-1], {"date": timezone.localdate().isoformat(), "revenue": 20000, "orders": 1})
        self.assertEqual(data["daily"][-4]["revenue"], 11900)
        self.assertEqual(sum(day["orders"] for day in data["daily"]), 2)

        # El distribuidor pagó precio neto: en el ranking cuenta con IVA, igual que el cliente final.
        self.assertEqual(data["top_products"], [
            {"id": self.product.id, "name": "Disco de freno", "sku": "SKU-001", "units": 3, "revenue": 31900},
        ])
        self.assertEqual(data["pending"], {"orders_awaiting_payment": 1, "refunds_pending": 1})

        self.assertEqual(self.client.get("/api/admin/metrics/", {"days": 15}).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.get("/api/admin/metrics/").data["period"]["days"], 30)

    def test_deleting_a_category_hides_its_products_until_they_get_a_new_one(self):
        self.authenticate("admin1")
        response = self.client.delete(f"/api/admin/categories/{self.category.id}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["hidden_products"], 1)
        self.assertFalse(Category.objects.filter(pk=self.category.pk).exists())

        self.product.refresh_from_db()
        self.assertIsNone(self.product.category)
        self.assertFalse(self.product.is_active)
        self.assertEqual(self.client.get("/api/products/").data["count"], 0)
        self.assertEqual(self.client.get(f"/api/products/{self.product.id}/").status_code, status.HTTP_404_NOT_FOUND)
        admin_list = self.client.get("/api/admin/products/")
        self.assertEqual([item["id"] for item in admin_list.data["results"]], [self.product.id])

        url = f"/api/admin/products/{self.product.id}/"
        publish_without_category = self.client.patch(url, {"is_active": True}, format="json")
        self.assertEqual(publish_without_category.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(publish_without_category.data["is_active"][0], "Asigna una categoría para publicar el producto.")

        new_category = Category.objects.create(name="Discos")
        republished = self.client.patch(url, {"category_id": new_category.id, "is_active": True}, format="json")
        self.assertEqual(republished.status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.get("/api/products/").data["count"], 1)

    def test_hidden_products_cannot_be_bought(self):
        self.authenticate("customer1")
        added = self.client.post("/api/cart/", {"product_id": self.product.id, "quantity": 1}, format="json")
        self.assertEqual(added.status_code, status.HTTP_201_CREATED)

        Product.objects.filter(pk=self.product.pk).update(is_active=False)
        order = self.client.post("/api/orders/", {}, format="json")
        self.assertEqual(order.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("ya no está disponible", str(order.data))
        self.assertFalse(Order.objects.exists())

        again = self.client.post("/api/cart/", {"product_id": self.product.id, "quantity": 1}, format="json")
        self.assertEqual(again.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("Este producto ya no está disponible.", str(again.data))

    def test_home_promo_with_a_hidden_product_falls_back_to_its_link(self):
        HomePromo.objects.create(kind="oferta", title="Con enlace", product=self.product, link="/catalog?q=ACME", position=1)
        HomePromo.objects.create(kind="oferta", title="Sin enlace", product=self.product, position=2)
        Product.objects.filter(pk=self.product.pk).update(is_active=False)

        response = self.client.get("/api/home-promos/")
        self.assertEqual([promo["title"] for promo in response.data], ["Con enlace"])
        self.assertIsNone(response.data[0]["product"])

    def test_bootstrap_leaves_some_products_out_of_stock_or_low(self):
        # El fixture solo se carga en una base sin productos.
        Product.objects.all().delete()
        call_command("bootstrap_portfolio", stdout=StringIO())
        out_of_stock = Product.objects.get(sku="AP-00014")
        self.assertEqual(out_of_stock.quantity, 0)
        self.assertEqual(Product.objects.get(sku="AP-00036").quantity, 2)

        # Un segundo arranque no reabastece los productos de muestra ni pisa lo que cambió el admin.
        Product.objects.filter(sku="AP-00036").update(quantity=40)
        call_command("bootstrap_portfolio", stdout=StringIO())
        self.assertEqual(Product.objects.get(sku="AP-00014").quantity, 0)
        self.assertEqual(Product.objects.get(sku="AP-00036").quantity, 40)

    def test_bootstrap_picks_featured_products_once(self):
        Product.objects.all().delete()
        call_command("bootstrap_portfolio", stdout=StringIO())
        featured = list(FeaturedProduct.objects.select_related("product"))
        self.assertEqual(len(featured), FeaturedProduct.LIMIT)
        self.assertTrue(all(slot.product.quantity > 0 and slot.product.is_visible for slot in featured))
        # Uno por categoría mientras alcancen, y nada que ya esté en las promociones de arriba.
        self.assertEqual(len({slot.product.category_id for slot in featured}), FeaturedProduct.LIMIT)
        promoted = set(HomePromo.objects.exclude(product=None).values_list("product_id", flat=True))
        self.assertFalse(promoted & {slot.product_id for slot in featured})

        # Lo que elige después el admin no se pisa en el siguiente arranque.
        FeaturedProduct.objects.exclude(pk=featured[0].pk).delete()
        call_command("bootstrap_portfolio", stdout=StringIO())
        self.assertEqual(FeaturedProduct.objects.count(), 1)

    def test_bootstrap_creates_the_demo_order_history_once(self):
        Product.objects.all().delete()
        call_command("bootstrap_portfolio", stdout=StringIO())

        demo_payments = Payment.objects.filter(token_ws__startswith="demo-")
        paid = demo_payments.filter(status=Payment.STATUS_PAID)
        self.assertGreater(paid.count(), 100)
        self.assertFalse(paid.filter(paid_at__isnull=True).exists())
        self.assertTrue(paid.filter(order__prices_include_tax=False).exists())
        self.assertFalse(
            Order.objects.filter(payment__in=paid).exclude(status=Order.STATUS_COMPLETED).exists()
        )
        oldest = Order.objects.filter(payment__in=demo_payments).order_by("created_at").first()
        self.assertGreaterEqual(oldest.created_at.date(), timezone.localdate() - timedelta(days=181))

        total = demo_payments.count()
        call_command("bootstrap_portfolio", "--demo-orders", stdout=StringIO())
        self.assertEqual(Payment.objects.filter(token_ws__startswith="demo-").count(), total)

        self.authenticate("admin1")
        report = self.client.get("/api/admin/metrics/", {"days": 90}).data
        self.assertGreater(report["current"]["revenue"], 0)
        self.assertEqual(len(report["top_products"]), 5)

    def test_admin_renames_category_without_duplicating_names(self):
        self.authenticate("admin1")
        other = Category.objects.create(name="Embragues")

        duplicate = self.client.post("/api/admin/categories/", {"name": f"  {self.category.name.upper()} "}, format="json")
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(duplicate.data["name"][0], "Ya existe una categoría con ese nombre.")

        clash = self.client.patch(f"/api/admin/categories/{other.id}/", {"name": self.category.name}, format="json")
        self.assertEqual(clash.status_code, status.HTTP_400_BAD_REQUEST)

        renamed = self.client.patch(f"/api/admin/categories/{other.id}/", {"name": " Embragues y cajas "}, format="json")
        self.assertEqual(renamed.status_code, status.HTTP_200_OK)
        other.refresh_from_db()
        self.assertEqual(other.name, "Embragues y cajas")

        # Guardar el mismo nombre no choca consigo misma.
        same = self.client.patch(f"/api/admin/categories/{other.id}/", {"name": "Embragues y cajas"}, format="json")
        self.assertEqual(same.status_code, status.HTTP_200_OK)

    def test_admin_can_update_user_activation_and_role(self):
        self.authenticate("admin1")
        response = self.client.patch(
            f"/api/admin/users/{self.customer.id}/",
            {"role": "distributor", "is_active": "false"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.customer.refresh_from_db()
        self.assertEqual(self.customer.role, "distributor")
        self.assertFalse(self.customer.is_active)

    def test_admin_cannot_deactivate_or_demote_self(self):
        self.authenticate("admin1")

        deactivate = self.client.patch(
            f"/api/admin/users/{self.admin.id}/",
            {"is_active": False},
            format="json",
        )
        self.assertEqual(deactivate.status_code, status.HTTP_400_BAD_REQUEST)

        demote = self.client.patch(
            f"/api/admin/users/{self.admin.id}/",
            {"role": "customer"},
            format="json",
        )
        self.assertEqual(demote.status_code, status.HTTP_400_BAD_REQUEST)

    def test_webpay_return_redirects_token_to_frontend(self):
        response = self.client.post("/api/webpay/return/", {"token_ws": "token-xyz-1"})
        self.assertEqual(response.status_code, status.HTTP_302_FOUND)
        self.assertIn("/checkout/success?token_ws=token-xyz-1", response["Location"])

    def test_webpay_return_redirects_cancelled_without_token(self):
        response = self.client.post("/api/webpay/return/", {"TBK_TOKEN": "tbk-cancel-1"})
        self.assertEqual(response.status_code, status.HTTP_302_FOUND)
        self.assertIn("cancelled=1", response["Location"])
        self.assertIn("tbk_token=tbk-cancel-1", response["Location"])

    def test_health_includes_generated_request_id_header(self):
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("X-Request-ID", response.headers)
        self.assertTrue(len(response.headers["X-Request-ID"]) >= 8)

    def test_health_preserves_incoming_request_id_header(self):
        response = self.client.get("/api/health/", HTTP_X_REQUEST_ID="qa-request-123")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.headers.get("X-Request-ID"), "qa-request-123")


class SecretKeySettingsTests(SimpleTestCase):
    """Carga settings en un proceso aparte para probar la validacion de DJANGO_SECRET_KEY."""

    def _load_settings(self, **env):
        clean_env = {key: value for key, value in os.environ.items() if not key.startswith("DJANGO_")}
        clean_env.update(env)
        return subprocess.run(
            [sys.executable, "-c", "import backend.settings"],
            cwd=settings.BASE_DIR,
            env=clean_env,
            capture_output=True,
            text=True,
        )

    def test_production_requires_real_secret_key(self):
        for key in ("", "replace-me-with-a-strong-secret", "django-insecure-abc"):
            result = self._load_settings(DJANGO_DEBUG="False", DJANGO_SECRET_KEY=key)
            self.assertNotEqual(result.returncode, 0, key)
            self.assertIn("ImproperlyConfigured", result.stderr)

    def test_production_accepts_custom_secret_key(self):
        result = self._load_settings(DJANGO_DEBUG="False", DJANGO_SECRET_KEY="una-clave-propia-larga-y-aleatoria")
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_debug_allows_placeholder_secret_key(self):
        result = self._load_settings(DJANGO_DEBUG="True", DJANGO_SECRET_KEY="replace-me-with-a-strong-secret")
        self.assertEqual(result.returncode, 0, result.stderr)


class SettingsFromEnvironmentTests(SimpleTestCase):
    """Carga settings en un proceso aparte con distintas variables de entorno."""

    def _settings(self, expression, **env):
        clean_env = {
            key: value
            for key, value in os.environ.items()
            if not key.startswith(("DJANGO_", "WEBPAY_", "VERCEL", "DATABASE_URL", "DEMO_MODE"))
        }
        clean_env.update({"DJANGO_DEBUG": "True", **env})
        result = subprocess.run(
            [sys.executable, "-c", f"import backend.settings as s; print({expression})"],
            cwd=settings.BASE_DIR,
            env=clean_env,
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        return result.stdout.strip()

    def test_database_url_takes_precedence(self):
        db = self._settings(
            "s.DATABASES['default']",
            DATABASE_URL="postgres://tienda:clave@db.example.com:5432/autoparts?sslmode=require",
            DJANGO_DB_ENGINE="sqlite",
        )
        self.assertIn("'ENGINE': 'django.db.backends.postgresql'", db)
        self.assertIn("'HOST': 'db.example.com'", db)
        self.assertIn("'sslmode': 'require'", db)
        self.assertIn("'DISABLE_SERVER_SIDE_CURSORS': True", db)

    def test_vercel_hosts_are_allowed_and_https_is_trusted(self):
        out = self._settings(
            "s.ALLOWED_HOSTS, getattr(s, 'SECURE_PROXY_SSL_HEADER', None)",
            VERCEL="1",
            VERCEL_URL="autoparts-api-abc123.vercel.app",
            VERCEL_PROJECT_PRODUCTION_URL="autoparts-api.vercel.app",
        )
        self.assertIn("autoparts-api-abc123.vercel.app", out)
        self.assertIn("'autoparts-api.vercel.app'", out)
        self.assertIn("HTTP_X_FORWARDED_PROTO", out)

    def test_webpay_integration_uses_public_test_credentials(self):
        self.assertEqual(self._settings("bool(s.WEBPAY_COMMERCE_CODE and s.WEBPAY_API_KEY)"), "True")
        placeholder = self._settings(
            "bool(s.WEBPAY_COMMERCE_CODE)", WEBPAY_COMMERCE_CODE="replace-me-with-webpay-sandbox-commerce-code"
        )
        self.assertEqual(placeholder, "True")
        production = self._settings("repr(s.WEBPAY_COMMERCE_CODE)", WEBPAY_HOST="https://webpay3g.transbank.cl")
        self.assertEqual(production, "''")

    def test_demo_mode_closes_django_admin_unless_reopened(self):
        self.assertEqual(self._settings("s.DJANGO_ADMIN_ENABLED"), "True")
        self.assertEqual(self._settings("s.DJANGO_ADMIN_ENABLED", DEMO_MODE="true"), "False")
        self.assertEqual(
            self._settings("s.DJANGO_ADMIN_ENABLED", DEMO_MODE="true", DJANGO_ADMIN_ENABLED="true"), "True"
        )

    def test_pyproject_lists_the_same_dependencies_as_requirements(self):
        import tomllib

        with open(settings.BASE_DIR / "pyproject.toml", "rb") as handle:
            pyproject = tomllib.load(handle)
        requirements = (settings.BASE_DIR / "requirements.txt").read_text(encoding="utf-8").split()
        self.assertEqual(pyproject["project"]["dependencies"], requirements)


class DjangoAdminUrlTests(SimpleTestCase):
    def _has_admin(self):
        from backend.urls import build_urlpatterns

        return any(str(pattern.pattern) == "admin/" for pattern in build_urlpatterns())

    def test_admin_is_published_only_when_enabled(self):
        with override_settings(DJANGO_ADMIN_ENABLED=True):
            self.assertTrue(self._has_admin())
        with override_settings(DJANGO_ADMIN_ENABLED=False):
            self.assertFalse(self._has_admin())


@override_settings(DEMO_MODE=True, CRON_SECRET="cron-de-prueba")
class PublicDemoTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.password = "StrongPass123!"
        self.admin = User.objects.create_user(
            username="admin_propio", email="a@example.com", password=self.password, role="admin", is_staff=True
        )
        self.demo_customer = User.objects.create_user(
            username="cliente_demo", email="c@example.com", password=self.password, role="customer"
        )
        self.other_customer = User.objects.create_user(
            username="cliente_nuevo", email="n@example.com", password=self.password, role="customer"
        )
        token = self.client.post(
            "/api/token/", {"username": "admin_propio", "password": self.password}, format="json"
        ).data["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

    def test_demo_accounts_cannot_be_deactivated_or_change_role(self):
        for payload in ({"is_active": False}, {"role": "admin"}):
            response = self.client.patch(f"/api/admin/users/{self.demo_customer.id}/", payload, format="json")
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
            self.assertIn("cuentas de demostración", response.data["detail"])
        self.demo_customer.refresh_from_db()
        self.assertTrue(self.demo_customer.is_active)
        self.assertEqual(self.demo_customer.role, "customer")

        response = self.client.patch(f"/api/admin/users/{self.other_customer.id}/", {"is_active": False}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_demo_accounts_can_be_edited_outside_demo_mode(self):
        with override_settings(DEMO_MODE=False):
            response = self.client.patch(f"/api/admin/users/{self.demo_customer.id}/", {"is_active": False}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_bootstrap_admin_is_not_superuser_in_demo_mode(self):
        call_command("bootstrap_portfolio", "--skip-fixtures", stdout=StringIO())
        demo_admin = User.objects.get(username="admin_portfolio")
        self.assertEqual(demo_admin.role, "admin")
        self.assertFalse(demo_admin.is_superuser)

    def test_reset_requires_the_cron_secret(self):
        self.client.credentials()
        self.assertEqual(self.client.get("/api/cron/reset-demo/").status_code, status.HTTP_401_UNAUTHORIZED)
        wrong = self.client.get("/api/cron/reset-demo/", HTTP_AUTHORIZATION="Bearer otra-clave")
        self.assertEqual(wrong.status_code, status.HTTP_401_UNAUTHORIZED)
        with override_settings(DEMO_MODE=False):
            off = self.client.get("/api/cron/reset-demo/", HTTP_AUTHORIZATION="Bearer cron-de-prueba")
        self.assertEqual(off.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(User.objects.filter(username="cliente_nuevo").exists())

    def test_reset_restores_the_original_store(self):
        self.client.credentials()
        response = self.client.get("/api/cron/reset-demo/", HTTP_AUTHORIZATION="Bearer cron-de-prueba")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)

        self.assertFalse(User.objects.filter(username__in=["admin_propio", "cliente_nuevo"]).exists())
        self.assertEqual(
            set(User.objects.values_list("username", flat=True)),
            {"admin_portfolio", "cliente_demo", "dist_demo", "cliente_qa", "dist_qa"},
        )
        self.assertTrue(Product.objects.filter(sku="AP-00014", quantity=0).exists())
        self.assertTrue(Payment.objects.filter(token_ws__startswith="demo-").exists())
        login = self.client.post(
            "/api/token/", {"username": "cliente_demo", "password": "local-demo-customer-password"}, format="json"
        )
        self.assertEqual(login.status_code, status.HTTP_200_OK)
