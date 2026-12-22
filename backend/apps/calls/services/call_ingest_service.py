"""Call ingestion delegating dedup/active-call locks and lifecycle transitions."""

from __future__ import annotations

import logging
from typing import Any

import redis
from django.db import transaction
from django.db.models import QuerySet

from apps.calls.models import CallDirection, CallLog, CallStatus
from apps.calls.services.call_lifecycle_service import (
    ALLOWED_STATUS_TRANSITIONS,
    acquire_dedup_lock,
    build_active_call_key,
    build_dedup_key,
    release_call_locks,
    set_active_call_lock,
    transition_call_status,
    validate_call_status,
)
from apps.calls.services.call_metrics_service import get_call_metrics_for_normalized
from apps.common.exceptions import ValidationAppError
from apps.common.services import normalize_phone
from apps.leads.services import get_by_phone

logger = logging.getLogger(__name__)

_DEFAULT_RECENT_LIMIT = 25
_MAX_RECENT_LIMIT = 100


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
    """Ingest a call event with phone-scoped Redis ``SET NX`` dedup and atomic DB write.

    Outbound calls bypass the inbound webhook dedup key so logging an outbound
    follow-up right after an inbound call always succeeds.
    """
    normalized_phone = _normalize_or_raise(phone)
    validated_direction = _validate_direction(direction)
    cleaned_rep = handled_by.strip() if isinstance(handled_by, str) else ""

    if duration_sec < 0:
        raise ValidationAppError("duration_sec cannot be negative.", code="invalid_duration")

    if status is not None:
        initial_status = validate_call_status(status)
    else:
        initial_status = (
            CallStatus.RINGING
            if validated_direction == CallDirection.INBOUND
            else CallStatus.COMPLETED
        )

    dedup_key = build_dedup_key(normalized_phone)
    if validated_direction == CallDirection.INBOUND:
        is_new = acquire_dedup_lock(
            dedup_key,
            ttl_seconds=dedup_ttl_seconds,
            redis_client=redis_client,
        )
    else:
        is_new = True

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
        if validated_direction == CallDirection.INBOUND and initial_status == CallStatus.RINGING:
            set_active_call_lock(
                normalized_phone,
                call_log.id,
                redis_client=redis_client,
            )
    else:
        lead = get_by_phone(normalized_phone)
        call_log = (
            CallLog.objects.filter(phone=normalized_phone, direction=validated_direction)
            .order_by("-created_at", "-id")
            .first()
        )
        logger.info(
            "Call webhook deduplicated: phone=%s direction=%s key=%s existing_call_id=%s",
            normalized_phone,
            validated_direction,
            dedup_key,
            call_log.id if call_log is not None else None,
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
        logger.info(
            "Call webhook broadcasted: call_id=%s phone=%s pipeline=%s status=%s",
            call_log.id,
            normalized_phone,
            lead.pipeline if lead is not None else "NEW",
            call_log.status,
        )

    return result


def get_active_call() -> dict[str, Any] | None:
    """Return the latest RINGING or ANSWERED call payload dict, or ``None``."""
    call_log = (
        CallLog.objects.select_related("lead")
        .filter(status__in=[CallStatus.RINGING, CallStatus.ANSWERED])
        .order_by("-created_at", "-id")
        .first()
    )
    if call_log is None:
        return None

    metrics = get_call_metrics_for_normalized(call_log.phone)
    return {
        "is_new": False,
        "phone": call_log.phone,
        "call": call_log,
        "lead": call_log.lead,
        "metrics": metrics,
    }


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


__all__ = [
    "ALLOWED_STATUS_TRANSITIONS",
    "acquire_dedup_lock",
    "build_active_call_key",
    "build_dedup_key",
    "get_active_call",
    "ingest_call",
    "list_recent_calls",
    "release_call_locks",
    "set_active_call_lock",
    "transition_call_status",
]
