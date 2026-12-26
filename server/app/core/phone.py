"""Indian mobile numbers: stored as the bare 10 digits, shown masked."""

import re

_MOBILE = re.compile(r"^[6-9]\d{9}$")


def normalize_mobile(value: str) -> str:
    """'+91 90807 16503', '09080716503' and '9080716503' all become '9080716503'.
    Raises ValueError for anything that is not a 10-digit Indian mobile number."""
    digits = re.sub(r"[\s\-()]", "", value or "")
    if digits.startswith("+91"):
        digits = digits[3:]
    elif len(digits) == 12 and digits.startswith("91"):
        digits = digits[2:]
    elif len(digits) == 11 and digits.startswith("0"):
        digits = digits[1:]
    if not _MOBILE.match(digits):
        raise ValueError("enter a valid 10-digit mobile number")
    return digits


def mask_mobile(phone: str) -> str:
    """'9080716503' → '******6503'."""
    return "*" * (len(phone) - 4) + phone[-4:]


def mask_email(email: str) -> str:
    """'operations@michy.in' → 'op********@michy.in'."""
    name, _, domain = email.partition("@")
    keep = name[:2] if len(name) > 2 else name[:1]
    return f"{keep}{'*' * max(len(name) - len(keep), 1)}@{domain}"
