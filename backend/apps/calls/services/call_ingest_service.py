"""Call ingestion with Redis SET NX deduplication, state transitions, and broadcasts."""

from __future__ import annotations

from typing import Any

import redis
from django.conf import settings
from django.db import transaction
from django.db.models import QuerySet

from apps.calls.models import CallDirection, CallLog, CallStatus
from apps.calls.services.call_metrics_service import get_call_metrics_for_normalized
from apps.common.exceptions import ConflictError, NotFoundError, ValidationAppError
from apps.common.services import normalize_phone
from apps.leads.services import get_by_phone

_DEFAULT_RECENT_LIMIT = 25
_MAX_RECENT_LIMIT = 100
_redis_client: redis.Redis | None = None

ALLOWED_STATUS_TRANSITIONS: dict[str, set[str]] = {
    CallStatus.RINGING: {
        CallStatus.ANSWERED,
        CallStatus.REJECTED,
        CallStatus.MISSED,
        CallStatus.COMPLETED,
    },
    CallStatus.ANSWERED: {
        CallStatus.COMPLETED,
    },
    CallStatus.REJECTED: set(),
    CallStatus.MISSED: set(),
    CallStatus.COMPLETED: set(),
}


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


def _validate_status(status_value: str) -> str:
    normalized = status_value.strip().upper()
    if normalized not in CallStatus.values:
        allowed = ", ".join(CallStatus.values)
        raise ValidationAppError(
            f"Invalid call status {status_value!r}. Must be one of: {allowed}.",
            code="invalid_status",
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
    status: str | None = None,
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

    if status is not None:
        initial_status = _validate_status(status)
    else:
        initial_status = (
            CallStatus.RINGING
            if validated_direction == CallDirection.INBOUND
            else CallStatus.COMPLETED
        )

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
                status=initial_status,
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


def transition_call_status(
    call_id: int,
    new_status: str,
    *,
    handled_by: str | None = None,
    duration_sec: int | None = None,
) -> dict[str, Any]:
    """Transition a CallLog lifecycle status atomically and broadcast over Channels."""
    validated_status = _validate_status(new_status)
    if duration_sec is not None and duration_sec < 0:
        raise ValidationAppError("duration_sec cannot be negative.", code="invalid_duration")

    changed = False
    previous_status = ""

    with transaction.atomic():
        call_log = (
            CallLog.objects.select_for_update(of=("self",))
            .select_related("lead")
            .filter(pk=call_id)
            .first()
        )
        if call_log is None:
            raise NotFoundError(f"CallLog {call_id} not found.")

        previous_status = call_log.status
        if call_log.status != validated_status:
            allowed = ALLOWED_STATUS_TRANSITIONS.get(call_log.status, set())
            if validated_status not in allowed:
                raise ConflictError(
                    f"Cannot transition call from {call_log.status} to {validated_status}.",
                    code="invalid_transition",
                )
            call_log.status = validated_status
            update_fields = ["status", "updated_at"]

            if handled_by is not None and handled_by.strip():
                call_log.handled_by = handled_by.strip()
                update_fields.append("handled_by")

            if duration_sec is not None:
                call_log.duration_sec = duration_sec
                update_fields.append("duration_sec")

            call_log.save(update_fields=update_fields)
            changed = True

    metrics = get_call_metrics_for_normalized(call_log.phone)
    result = {
        "is_new": False,
        "phone": call_log.phone,
        "call": call_log,
        "lead": call_log.lead,
        "metrics": metrics,
        "previous_status": previous_status,
        "changed": changed,
    }

    if changed:
        from apps.calls.serializers import serialize_ingest_result
        from apps.realtime.services import broadcast_call_status

        payload = serialize_ingest_result(result)
        payload["status"] = call_log.status
        payload["previous_status"] = previous_status
        broadcast_call_status(payload)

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
