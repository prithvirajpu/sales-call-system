"""Service layer for Call ingestion, lifecycle locking/transitions, and metrics."""

from .call_ingest_service import get_active_call, ingest_call, list_recent_calls
from .call_lifecycle_service import (
    ALLOWED_STATUS_TRANSITIONS,
    TERMINAL_CALL_STATUSES,
    acquire_dedup_lock,
    build_active_call_key,
    build_dedup_key,
    release_call_locks,
    set_active_call_lock,
    transition_call_status,
)
from .call_metrics_service import (
    get_call_metrics,
    get_call_metrics_for_normalized,
)

__all__ = [
    "ALLOWED_STATUS_TRANSITIONS",
    "TERMINAL_CALL_STATUSES",
    "acquire_dedup_lock",
    "build_active_call_key",
    "build_dedup_key",
    "get_active_call",
    "get_call_metrics",
    "get_call_metrics_for_normalized",
    "ingest_call",
    "list_recent_calls",
    "release_call_locks",
    "set_active_call_lock",
    "transition_call_status",
]
