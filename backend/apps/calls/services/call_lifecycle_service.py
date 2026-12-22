"""Call lifecycle transitions, Redis dedup/active-call locks, and structured logging."""

from __future__ import annotations

import logging
from typing import Any

import redis
from django.conf import settings
from django.db import transaction

from apps.calls.models import CallLog, CallStatus
from apps.calls.services.call_metrics_service import get_call_metrics_for_normalized
from apps.common.exceptions import ConflictError, NotFoundError, ValidationAppError

logger = logging.getLogger(__name__)

TERMINAL_CALL_STATUSES: frozenset[str] = frozenset(
    {
        CallStatus.REJECTED,
        CallStatus.MISSED,
        CallStatus.COMPLETED,
    }
)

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

_ACTIVE_CALL_LOCK_TTL_SECONDS = 300
_redis_client: redis.Redis | None = None


def get_redis_client() -> redis.Redis:
    """Return a shared Redis client configured from ``settings.REDIS_URL``."""
    global _redis_client
    if _redis_client is None:
        _redis_client = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True)
    return _redis_client


def validate_call_status(status_value: str) -> str:
    """Validate and normalize a call status string."""
    normalized = status_value.strip().upper()
    if normalized not in CallStatus.values:
        allowed = ", ".join(CallStatus.values)
        raise ValidationAppError(
            f"Invalid call status {status_value!r}. Must be one of: {allowed}.",
            code="invalid_status",
        )
    return normalized


def build_dedup_key(normalized_phone: str) -> str:
    """Build a short-lived Redis dedup key scoped strictly to normalized phone."""
    return f"calls:dedup:{normalized_phone}"


def build_active_call_key(normalized_phone: str) -> str:
    """Build the Redis key tracking an active ringing/answered call for a phone."""
    return f"calls:active:{normalized_phone}"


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
    client = redis_client if redis_client is not None else get_redis_client()
    return bool(client.set(key, "1", nx=True, ex=ttl))


def set_active_call_lock(
    normalized_phone: str,
    call_id: int,
    *,
    redis_client: redis.Redis | None = None,
) -> None:
    """Record the active call id for a normalized phone in Redis."""
    client = redis_client if redis_client is not None else get_redis_client()
    client.set(
        build_active_call_key(normalized_phone),
        str(call_id),
        ex=_ACTIVE_CALL_LOCK_TTL_SECONDS,
    )


def release_call_locks(
    normalized_phone: str,
    *,
    reason: str = "terminal_status",
    redis_client: redis.Redis | None = None,
) -> None:
    """Release both the short-lived dedup key and active-call lock for a phone."""
    client = redis_client if redis_client is not None else get_redis_client()
    dedup_key = build_dedup_key(normalized_phone)
    active_key = build_active_call_key(normalized_phone)
    deleted = client.delete(dedup_key, active_key)
    logger.info(
        "Released call locks: phone=%s reason=%s deleted_keys=%s",
        normalized_phone,
        reason,
        deleted,
    )


def transition_call_status(
    call_id: int,
    new_status: str,
    *,
    handled_by: str | None = None,
    duration_sec: int | None = None,
    redis_client: redis.Redis | None = None,
) -> dict[str, Any]:
    """Transition a CallLog lifecycle status atomically, release locks, and broadcast."""
    validated_status = validate_call_status(new_status)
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

    if validated_status in TERMINAL_CALL_STATUSES:
        release_call_locks(
            call_log.phone,
            reason=validated_status,
            redis_client=redis_client,
        )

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
        logger.info(
            "Call status broadcasted: call_id=%s phone=%s %s -> %s",
            call_log.id,
            call_log.phone,
            previous_status,
            call_log.status,
        )
    else:
        logger.info(
            "Call status unchanged (idempotent): call_id=%s phone=%s status=%s",
            call_log.id,
            call_log.phone,
            call_log.status,
        )

    return result
