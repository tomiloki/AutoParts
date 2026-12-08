from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView


def build_urlpatterns():
    patterns = [
        path("api/", include("api.urls")),
        path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
        path("api/docs/swagger/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
        path("api/docs/redoc/", SpectacularRedocView.as_view(url_name="schema"), name="redoc"),
    ]
    # En la demo pública el /admin/ de Django queda cerrado: la tienda se administra desde su propio panel.
    if settings.DJANGO_ADMIN_ENABLED:
        patterns.insert(0, path("admin/", admin.site.urls))
    if settings.DEBUG:
        patterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
    return patterns


urlpatterns = build_urlpatterns()
