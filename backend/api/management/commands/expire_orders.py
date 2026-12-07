from django.core.management.base import BaseCommand

from api.services import expire_stale_orders


class Command(BaseCommand):
    help = "Cancela pedidos sin pagar mas antiguos que ORDER_EXPIRATION_MINUTES (para ejecutar con cron)."

    def handle(self, *args, **options):
        cancelled = expire_stale_orders()
        self.stdout.write(self.style.SUCCESS(f"Pedidos expirados: {cancelled}"))
