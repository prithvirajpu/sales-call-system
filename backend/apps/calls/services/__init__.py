"""Service layer for Call ingestion, status transitions, and metrics aggregation."""

from .call_ingest_service import (
    ALLOWED_STATUS_TRANSITIONS,
    acquire_dedup_lock,
    build_dedup_key,
    ingest_call,
    list_recent_calls,
    transition_call_status,
)
from .call_metrics_service import (
    get_call_metrics,
    get_call_metrics_for_normalized,
)

__all__ = [
    "ALLOWED_STATUS_TRANSITIONS",
    "acquire_dedup_lock",
    "build_dedup_key",
    "get_call_metrics",
    "get_call_metrics_for_normalized",
    "ingest_call",
    "list_recent_calls",
    "transition_call_status",
]
