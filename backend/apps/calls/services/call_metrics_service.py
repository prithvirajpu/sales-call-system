"""PostgreSQL aggregation helpers for per-phone call metrics."""

from __future__ import annotations

from typing import Any

from django.db.models import Count, Q

from apps.calls.models import CallDirection, CallLog
from apps.common.exceptions import ValidationAppError
from apps.common.services import normalize_phone


def get_call_metrics_for_normalized(normalized_phone: str) -> dict[str, Any]:
    """Aggregate call counts and latest call metadata for an E.164 phone number."""
    qs = CallLog.objects.filter(phone=normalized_phone)
    counts = qs.aggregate(
        inbound_count=Count("id", filter=Q(direction=CallDirection.INBOUND)),
        outbound_count=Count("id", filter=Q(direction=CallDirection.OUTBOUND)),
    )
    latest = (
        qs.order_by("-created_at", "-id")
        .values("created_at", "handled_by")
        .first()
    )
    return {
        "inbound_count": counts["inbound_count"] or 0,
        "outbound_count": counts["outbound_count"] or 0,
        "last_call_at": latest["created_at"] if latest else None,
        "last_handled_by": latest["handled_by"] if latest else "",
    }


def get_call_metrics(raw_phone: str) -> dict[str, Any]:
    """Normalize ``raw_phone`` and return aggregated call metrics."""
    try:
        normalized = normalize_phone(raw_phone)
    except ValueError as exc:
        raise ValidationAppError(str(exc), code="invalid_phone") from exc
    return get_call_metrics_for_normalized(normalized)
