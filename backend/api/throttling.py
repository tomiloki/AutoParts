import math

from rest_framework.exceptions import Throttled
from rest_framework.throttling import ScopedRateThrottle


class SpanishThrottleMixin:
    """Limita por IP con ScopedRateThrottle y responde el 429 en espanol."""

    throttle_classes = [ScopedRateThrottle]

    def throttled(self, request, wait):
        seconds = math.ceil(wait) if wait else 1
        # Se crea sin `wait` para que DRF no agregue su texto en ingles al mensaje;
        # se asigna despues para que la respuesta mantenga el header Retry-After.
        exc = Throttled(detail=f"Demasiados intentos. Vuelve a intentarlo en {seconds} segundos.")
        exc.wait = seconds
        raise exc
