"""Call ingestion with Redis SET NX deduplication and atomic DB writes."""

from __future__ import annotations

from typing import Any

import redis
from django.conf import settings
from django.db import transaction
from django.db.models import QuerySet

from apps.calls.models import CallDirection, CallLog
from apps.calls.services.call_metrics_service import get_call_metrics_for_normalized
from apps.common.exceptions import ValidationAppError
from apps.common.services import normalize_phone
from apps.leads.services import get_by_phone

_DEFAULT_RECENT_LIMIT = 25
_MAX_RECENT_LIMIT = 100
_redis_client: redis.Redis | None = None


def _get_redis_client() -> redis.Redis:
    global _redis_client
    if _redis_client is None:
        _redis_client = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True)
    return _redis_client


def _normalize_or_raise(raw_phone: str) -> str:
    try:
        return normalize_phone(raw_phone)
    except ValueError as exc:
        raise ValidationAppError(str(exc), code="invalid_phone") from exc


def _validate_direction(direction: str) -> str:
    normalized = direction.strip().upper()
    if normalized not in CallDirection.values:
        allowed = ", ".join(CallDirection.values)
        raise ValidationAppError(
            f"Invalid call direction {direction!r}. Must be one of: {allowed}.",
            code="invalid_direction",
        )
    return normalized


def build_dedup_key(normalized_phone: str, direction: str, handled_by: str) -> str:
    """Build a short-lived Redis key for phone + rep + direction deduplication."""
    rep_slug = handled_by.strip().lower() or "unassigned"
    return f"calls:dedup:{direction}:{normalized_phone}:{rep_slug}"


def acquire_dedup_lock(
    key: str,
    *,
    ttl_seconds: int | None = None,
    redis_client: redis.Redis | None = None,
) -> bool:
    """Acquire a Redis ``SET NX EX`` lock. Returns ``True`` if newly acquired."""
    ttl = settings.CALL_DEDUP_TTL_SECONDS if ttl_seconds is None else ttl_seconds
    if ttl < 1:
        raise ValidationAppError("dedup TTL must be at least 1 second.", code="invalid_ttl")
    client = redis_client if redis_client is not None else _get_redis_client()
    return bool(client.set(key, "1", nx=True, ex=ttl))


def ingest_call(
    *,
    phone: str,
    direction: str,
    handled_by: str = "",
    duration_sec: int = 0,
    dedup_ttl_seconds: int | None = None,
    redis_client: redis.Redis | None = None,
) -> dict[str, Any]:
    """Ingest a call event with Redis ``SET NX`` dedup and atomic DB persistence.

    Returns a dictionary containing ``is_new``, ``phone``, ``call``, ``lead``, and ``metrics``.
    """
    normalized_phone = _normalize_or_raise(phone)
    validated_direction = _validate_direction(direction)
    cleaned_rep = handled_by.strip() if isinstance(handled_by, str) else ""

    if duration_sec < 0:
        raise ValidationAppError("duration_sec cannot be negative.", code="invalid_duration")

    dedup_key = build_dedup_key(normalized_phone, validated_direction, cleaned_rep)
    is_new = acquire_dedup_lock(
        dedup_key,
        ttl_seconds=dedup_ttl_seconds,
        redis_client=redis_client,
    )

    if is_new:
        with transaction.atomic():
            lead = get_by_phone(normalized_phone)
            call_log = CallLog.objects.create(
                lead=lead,
                phone=normalized_phone,
                direction=validated_direction,
                handled_by=cleaned_rep,
                duration_sec=duration_sec,
            )
    else:
        lead = get_by_phone(normalized_phone)
        call_log = (
            CallLog.objects.filter(phone=normalized_phone, direction=validated_direction)
            .order_by("-created_at", "-id")
            .first()
        )

    metrics = get_call_metrics_for_normalized(normalized_phone)
    result = {
        "is_new": is_new,
        "phone": normalized_phone,
        "call": call_log,
        "lead": lead,
        "metrics": metrics,
    }

    if is_new and validated_direction == CallDirection.INBOUND:
        from apps.calls.serializers import serialize_ingest_result
        from apps.realtime.services import broadcast_incoming_call

        broadcast_incoming_call(serialize_ingest_result(result))

    return result


def list_recent_calls(
    *,
    limit: int = _DEFAULT_RECENT_LIMIT,
    direction: str | None = None,
    phone: str | None = None,
) -> QuerySet[CallLog]:
    """Return recent call logs with related Lead preloaded."""
    bounded_limit = max(1, min(limit, _MAX_RECENT_LIMIT))
    qs = CallLog.objects.select_related("lead").all()
    if direction:
        qs = qs.filter(direction=_validate_direction(direction))
    if phone and phone.strip():
        qs = qs.filter(phone=_normalize_or_raise(phone))
    return qs[:bounded_limit]
