"""Demo pública: cuentas demo protegidas y reinicio diario de la tienda."""
import hmac
import os
import time
from io import StringIO

from django.conf import settings
from django.core.management import call_command
from django.db import transaction
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

# Variable de entorno y valor por defecto de cada usuario demo (los mismos de bootstrap_portfolio).
DEMO_USERNAMES = (
    ("PORTFOLIO_ADMIN_USERNAME", "admin_portfolio"),
    ("PORTFOLIO_CUSTOMER_USERNAME", "cliente_demo"),
    ("PORTFOLIO_DISTRIBUTOR_USERNAME", "dist_demo"),
    ("PORTFOLIO_CUSTOMER_QA_USERNAME", "cliente_qa"),
    ("PORTFOLIO_DISTRIBUTOR_QA_USERNAME", "dist_qa"),
)

PROTECTED_ACCOUNT_MESSAGE = (
    "Las cuentas de demostración no se pueden modificar. "
    "Crea una cuenta nueva si quieres probar estos cambios."
)


def demo_usernames() -> set:
    return {os.getenv(variable, default) for variable, default in DEMO_USERNAMES}


def is_protected_demo_account(user) -> bool:
    return settings.DEMO_MODE and user.username in demo_usernames()


def reset_demo_store() -> str:
    """Borra todos los datos y vuelve a cargar el catálogo, las cuentas y los pedidos demo."""
    output = StringIO()
    with transaction.atomic():
        call_command("flush", interactive=False, verbosity=0)
        call_command("bootstrap_portfolio", stdout=output)
    return output.getvalue()


class DemoResetView(APIView):
    """Lo llama el cron diario de Vercel con el encabezado Authorization: Bearer <CRON_SECRET>."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request):
        if not (settings.DEMO_MODE and settings.CRON_SECRET):
            return Response({"detail": "No encontrado."}, status=status.HTTP_404_NOT_FOUND)

        expected = f"Bearer {settings.CRON_SECRET}".encode()
        provided = request.headers.get("Authorization", "").encode()
        if not hmac.compare_digest(provided, expected):
            return Response({"detail": "No autorizado."}, status=status.HTTP_401_UNAUTHORIZED)

        started = time.monotonic()
        reset_demo_store()
        return Response({"detail": "Demo reiniciada.", "seconds": round(time.monotonic() - started, 1)})
