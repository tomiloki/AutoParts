import re

from django.core.exceptions import ValidationError

RUT_RE = re.compile(r"^(\d{7,8})-?([\dK])$")


def normalize_rut(value: str) -> str:
    """Deja el RUT como 12345678-5: sin puntos ni espacios y con K mayuscula."""
    return re.sub(r"[.\s]", "", value or "").upper()


def rut_check_digit(body: str) -> str:
    total = 0
    factor = 2
    for digit in reversed(body):
        total += int(digit) * factor
        factor = 2 if factor == 7 else factor + 1
    remainder = 11 - (total % 11)
    if remainder == 11:
        return "0"
    if remainder == 10:
        return "K"
    return str(remainder)


def validate_rut(value: str) -> str:
    """Valida el digito verificador (modulo 11) y devuelve el RUT normalizado."""
    normalized = normalize_rut(value)
    match = RUT_RE.match(normalized)
    if not match:
        raise ValidationError("Ingresa un RUT válido, por ejemplo 76.123.456-0.")
    body, check = match.groups()
    if rut_check_digit(body) != check:
        raise ValidationError("El RUT no es válido: revisa el dígito verificador.")
    return f"{body}-{check}"


PHONE_RE = re.compile(r"^\+?[\d\s]{8,20}$")


def validate_phone(value: str) -> str:
    cleaned = " ".join((value or "").split())
    if not PHONE_RE.match(cleaned) or len(re.sub(r"\D", "", cleaned)) < 8:
        raise ValidationError("Ingresa un teléfono válido, por ejemplo +56 9 1234 5678.")
    return cleaned
