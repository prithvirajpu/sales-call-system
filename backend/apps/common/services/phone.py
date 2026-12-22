"""Phone number normalization utilities for Indian and E.164 inputs."""

from __future__ import annotations

import re

_SEPARATOR_RE = re.compile(r"[\s().-]+")
_COMPACT_PHONE_RE = re.compile(r"^\+?\d+$")

_INDIAN_COUNTRY_CODE = "91"
_INDIAN_NATIONAL_LENGTH = 10
_E164_MIN_LENGTH = 8
_E164_MAX_LENGTH = 15


def normalize_phone(raw: str) -> str:
    """Normalize a raw phone string into canonical E.164 format.

    Strips whitespace, dashes, parentheses, and dots, then normalizes:
    - 10-digit Indian national numbers (e.g. ``9876543210``) -> ``+919876543210``
    - 11-digit trunk-prefixed Indian numbers (e.g. ``09876543210``) -> ``+919876543210``
    - 12-digit Indian numbers with country code (e.g. ``919876543210``) -> ``+919876543210``
    - Valid E.164 numbers with leading ``+`` (e.g. ``+91 98765-43210``, ``+1 (415) 555-2671``)

    Raises:
        ValueError: If the input is not a string or cannot be normalized to a valid number.
    """
    if not isinstance(raw, str):
        raise ValueError("Phone number must be a string.")

    cleaned = raw.strip()
    if not cleaned:
        raise ValueError("Phone number cannot be empty.")

    compact = _SEPARATOR_RE.sub("", cleaned)
    if not _COMPACT_PHONE_RE.fullmatch(compact):
        raise ValueError(f"Invalid characters in phone number: {raw!r}.")

    if compact.startswith("+"):
        digits = compact[1:]
        if not digits or digits.startswith("0"):
            raise ValueError(f"Invalid E.164 phone number: {raw!r}.")

        if digits.startswith(_INDIAN_COUNTRY_CODE):
            national = digits[len(_INDIAN_COUNTRY_CODE) :]
            if len(national) != _INDIAN_NATIONAL_LENGTH or national.startswith("0"):
                raise ValueError(f"Invalid Indian phone number: {raw!r}.")
            return f"+{digits}"

        if not (_E164_MIN_LENGTH <= len(digits) <= _E164_MAX_LENGTH):
            raise ValueError(f"Invalid E.164 phone number length: {raw!r}.")
        return f"+{digits}"

    # Indian national format: 10 digits, cannot start with 0.
    if len(compact) == _INDIAN_NATIONAL_LENGTH and not compact.startswith("0"):
        return f"+{_INDIAN_COUNTRY_CODE}{compact}"

    # Indian trunk-prefixed format: leading 0 + 10-digit national number.
    if (
        len(compact) == _INDIAN_NATIONAL_LENGTH + 1
        and compact.startswith("0")
        and not compact[1:].startswith("0")
    ):
        return f"+{_INDIAN_COUNTRY_CODE}{compact[1:]}"

    # Indian country code without '+': 91 + 10-digit national number.
    if (
        len(compact) == len(_INDIAN_COUNTRY_CODE) + _INDIAN_NATIONAL_LENGTH
        and compact.startswith(_INDIAN_COUNTRY_CODE)
        and not compact[len(_INDIAN_COUNTRY_CODE) :].startswith("0")
    ):
        return f"+{compact}"

    raise ValueError(f"Unsupported or invalid phone number format: {raw!r}.")
