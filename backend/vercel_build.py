"""Build de Vercel: deja la base al día antes de publicar (migraciones y datos demo)."""
import os

import django
from django.core.management import call_command


def main():
    if not os.getenv("DATABASE_URL"):
        print("Sin DATABASE_URL: se omiten las migraciones y los datos demo.")
        return
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "backend.settings")
    django.setup()
    call_command("migrate", interactive=False)
    # Solo carga lo que falte: no pisa los cambios hechos en la demo antes del próximo reinicio.
    call_command("bootstrap_portfolio")


if __name__ == "__main__":
    main()
