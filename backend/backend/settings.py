import os
from datetime import timedelta
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured


def env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    raw = os.getenv(name, default)
    return [item.strip() for item in raw.split(",") if item.strip()]


BASE_DIR = Path(__file__).resolve().parent.parent

DEBUG = env_bool("DJANGO_DEBUG", False)

# Valores de ejemplo que nunca deben llegar a un servidor publicado.
PLACEHOLDER_SECRET_KEYS = {"", "replace-me-with-a-strong-secret"}
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "").strip()
if SECRET_KEY in PLACEHOLDER_SECRET_KEYS or SECRET_KEY.startswith("django-insecure"):
    if not DEBUG:
        raise ImproperlyConfigured(
            "Define DJANGO_SECRET_KEY con un valor propio, largo y aleatorio cuando DJANGO_DEBUG=False."
        )
    SECRET_KEY = "django-insecure-solo-para-desarrollo-local"

ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
# En Vercel el dominio de cada despliegue llega en estas variables; así no hay que repetirlo a mano.
for _vercel_var in ("VERCEL_URL", "VERCEL_BRANCH_URL", "VERCEL_PROJECT_PRODUCTION_URL"):
    _vercel_host = os.getenv(_vercel_var, "").strip()
    if _vercel_host and _vercel_host not in ALLOWED_HOSTS:
        ALLOWED_HOSTS.append(_vercel_host)

CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS")
# Detrás de un proxy con HTTPS (Vercel, Render, Nginx) para que las URLs absolutas salgan con https.
if env_bool("DJANGO_BEHIND_HTTPS_PROXY", bool(os.getenv("VERCEL"))):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

# Demo pública: cuentas demo que no se pueden modificar, sin /admin/ de Django y con reinicio diario.
DEMO_MODE = env_bool("DEMO_MODE", False)
DJANGO_ADMIN_ENABLED = env_bool("DJANGO_ADMIN_ENABLED", not DEMO_MODE)
# Vercel lo manda como "Authorization: Bearer <CRON_SECRET>" al llamar al cron de reinicio.
CRON_SECRET = os.getenv("CRON_SECRET", "").strip()

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "corsheaders",
    "rest_framework",
    "drf_spectacular",
    "api",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "api.middleware.RequestIdMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "backend.urls"

CORS_ALLOWED_ORIGINS = env_list("DJANGO_CORS_ALLOWED_ORIGINS")
if DEBUG and not CORS_ALLOWED_ORIGINS:
    CORS_ALLOWED_ORIGINS = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ]

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "backend.wsgi.application"

DB_ENGINE = os.getenv("DJANGO_DB_ENGINE", "postgres").lower()
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
if DATABASE_URL:
    # Neon, Render o cualquier Postgres administrado entregan la conexión en una sola URL.
    DATABASES = {
        "default": dj_database_url.parse(
            DATABASE_URL,
            conn_max_age=int(os.getenv("POSTGRES_CONN_MAX_AGE", "60")),
            conn_health_checks=True,
        )
    }
    # El pooler de Neon (PgBouncer en modo transacción) no admite cursores del lado del servidor.
    DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = True
elif DB_ENGINE == "sqlite":
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.getenv("POSTGRES_DB", "autoparts"),
            "USER": os.getenv("POSTGRES_USER", "autoparts"),
            "PASSWORD": os.getenv("POSTGRES_PASSWORD", "autoparts"),
            "HOST": os.getenv("POSTGRES_HOST", "localhost"),
            "PORT": os.getenv("POSTGRES_PORT", "5432"),
            "CONN_MAX_AGE": int(os.getenv("POSTGRES_CONN_MAX_AGE", "60")),
        }
    }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

AUTH_USER_MODEL = "api.User"

LANGUAGE_CODE = "es-cl"
LANGUAGES = [
    ("es", "Espanol"),
    ("en", "Ingles"),
]

TIME_ZONE = os.getenv("DJANGO_TIME_ZONE", "America/Santiago")
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": (
        "rest_framework_simplejwt.authentication.JWTAuthentication",
    ),
    "DEFAULT_PERMISSION_CLASSES": (
        "rest_framework.permissions.IsAuthenticated",
    ),
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": int(os.getenv("API_PAGE_SIZE", "12")),
    # Limites por IP para los endpoints publicos de autenticacion (ver api/throttling.py).
    "DEFAULT_THROTTLE_RATES": {
        "login": os.getenv("THROTTLE_LOGIN_RATE", "10/minute"),
        "register": os.getenv("THROTTLE_REGISTER_RATE", "20/hour"),
    },
    # Cantidad de proxies delante de Django (p. ej. 1 en Render o detras de Nginx) para leer la IP real.
    "NUM_PROXIES": int(os.environ["DRF_NUM_PROXIES"]) if os.getenv("DRF_NUM_PROXIES") else None,
}

SPECTACULAR_SETTINGS = {
    "TITLE": "AutoParts API",
    "DESCRIPTION": "API de e-commerce automotriz (B2C + B2B + Administración)",
    "VERSION": "1.0.0",
    "SERVE_INCLUDE_SCHEMA": False,
}

SIMPLE_JWT = {
    "ACCESS_TOKEN_LIFETIME": timedelta(minutes=int(os.getenv("JWT_ACCESS_MINUTES", "60"))),
    "REFRESH_TOKEN_LIFETIME": timedelta(days=int(os.getenv("JWT_REFRESH_DAYS", "1"))),
    "AUTH_HEADER_TYPES": ("Bearer",),
    "USER_ID_FIELD": "id",
    "USER_ID_CLAIM": "user_id",
    "TOKEN_OBTAIN_SERIALIZER": "api.serializers.CustomTokenObtainPairSerializer",
}

WEBPAY_INTEGRATION_HOST = "https://webpay3gint.transbank.cl"
WEBPAY_HOST = os.getenv("WEBPAY_HOST", WEBPAY_INTEGRATION_HOST).strip().rstrip("/")


def webpay_credential(name: str) -> str:
    value = os.getenv(name, "").strip()
    return "" if value.startswith("replace-me") else value


WEBPAY_COMMERCE_CODE = webpay_credential("WEBPAY_COMMERCE_CODE")
WEBPAY_API_KEY = webpay_credential("WEBPAY_API_KEY")
if WEBPAY_HOST == WEBPAY_INTEGRATION_HOST and not (WEBPAY_COMMERCE_CODE or WEBPAY_API_KEY):
    # Ambiente de integración: Transbank publica estas credenciales de prueba y el SDK las incluye.
    from transbank.common.integration_api_keys import IntegrationApiKeys
    from transbank.common.integration_commerce_codes import IntegrationCommerceCodes

    WEBPAY_COMMERCE_CODE = IntegrationCommerceCodes.WEBPAY_PLUS
    WEBPAY_API_KEY = IntegrationApiKeys.WEBPAY
WEBPAY_TIMEOUT_SECONDS = int(os.getenv("WEBPAY_TIMEOUT_SECONDS", "20"))
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:3000")

B2B_DISCOUNT_PERCENT = float(os.getenv("B2B_DISCOUNT_PERCENT", "12"))

# Minutos tras los cuales un pedido sin pagar (pendiente o con pago iniciado) se cancela.
ORDER_EXPIRATION_MINUTES = int(os.getenv("ORDER_EXPIRATION_MINUTES", "60"))

LOG_LEVEL = os.getenv("DJANGO_LOG_LEVEL", "INFO")
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "filters": {
        "request_id": {
            "()": "api.log_context.RequestIdFilter",
        },
    },
    "formatters": {
        "json": {
            "()": "api.logging.JsonLogFormatter",
        }
    },
    "handlers": {
        "console": {
            "class": "logging.StreamHandler",
            "formatter": "json",
            "filters": ["request_id"],
        }
    },
    "loggers": {
        "api.request": {
            "handlers": ["console"],
            "level": LOG_LEVEL,
            "propagate": False,
        },
    },
    "root": {
        "handlers": ["console"],
        "level": LOG_LEVEL,
    },
}
