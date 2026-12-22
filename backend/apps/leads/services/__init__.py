"""Service layer for Lead operations."""

from .lead_service import (
    create_or_get_lead,
    get_by_phone,
    list_leads,
    search_leads,
)

__all__ = [
    "create_or_get_lead",
    "get_by_phone",
    "list_leads",
    "search_leads",
]
