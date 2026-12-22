"""Service layer for Call ingestion and metrics aggregation."""

from .call_ingest_service import (
    acquire_dedup_lock,
    build_dedup_key,
    ingest_call,
    list_recent_calls,
)
from .call_metrics_service import (
    get_call_metrics,
    get_call_metrics_for_normalized,
)

__all__ = [
    "acquire_dedup_lock",
    "build_dedup_key",
    "get_call_metrics",
    "get_call_metrics_for_normalized",
    "ingest_call",
    "list_recent_calls",
]
