"""Business logic and query helpers for the Lead domain."""

from __future__ import annotations

import re

from django.db import transaction
from django.db.models import Q, QuerySet

from apps.common.exceptions import ValidationAppError
from apps.common.services import normalize_phone
from apps.leads.models import Lead, LeadPipeline

_SEARCH_SEPARATORS_RE = re.compile(r"[\s().-]+")


def _normalize_or_raise(raw_phone: str) -> str:
    try:
        return normalize_phone(raw_phone)
    except ValueError as exc:
        raise ValidationAppError(str(exc), code="invalid_phone") from exc


def _validate_pipeline(pipeline: str) -> str:
    normalized = pipeline.strip().upper()
    if normalized not in LeadPipeline.values:
        allowed = ", ".join(LeadPipeline.values)
        raise ValidationAppError(
            f"Invalid pipeline {pipeline!r}. Must be one of: {allowed}.",
            code="invalid_pipeline",
        )
    return normalized


def get_by_phone(raw_phone: str) -> Lead | None:
    """Look up a Lead by any valid raw phone format."""
    normalized = _normalize_or_raise(raw_phone)
    return Lead.objects.filter(phone=normalized).first()


def create_or_get_lead(
    *,
    phone: str,
    full_name: str,
    location: str = "",
    father_name: str = "",
    mother_name: str = "",
    notes: str = "",
    pipeline: str = LeadPipeline.WEBINAR,
    assigned_rep: str = "",
) -> tuple[Lead, bool]:
    """Create a Lead for the normalized phone, or return the existing Lead.

    Returns a ``(lead, created)`` tuple.
    """
    normalized_phone = _normalize_or_raise(phone)
    cleaned_name = full_name.strip() if isinstance(full_name, str) else ""
    if not cleaned_name:
        raise ValidationAppError("full_name is required.", code="invalid_full_name")

    validated_pipeline = _validate_pipeline(pipeline)

    defaults = {
        "full_name": cleaned_name,
        "location": location.strip(),
        "father_name": father_name.strip(),
        "mother_name": mother_name.strip(),
        "notes": notes.strip(),
        "pipeline": validated_pipeline,
        "assigned_rep": assigned_rep.strip(),
    }

    with transaction.atomic():
        lead, created = Lead.objects.get_or_create(
            phone=normalized_phone,
            defaults=defaults,
        )
    return lead, created


def list_leads(
    *,
    pipeline: str | None = None,
    assigned_rep: str | None = None,
) -> QuerySet[Lead]:
    """Return leads optionally filtered by pipeline and/or assigned rep."""
    qs = Lead.objects.all()
    if pipeline:
        qs = qs.filter(pipeline=_validate_pipeline(pipeline))
    if assigned_rep and assigned_rep.strip():
        qs = qs.filter(assigned_rep__iexact=assigned_rep.strip())
    return qs


def search_leads(
    query: str,
    *,
    pipeline: str | None = None,
    assigned_rep: str | None = None,
) -> QuerySet[Lead]:
    """Search leads across name, phone, location, and assigned rep."""
    qs = list_leads(pipeline=pipeline, assigned_rep=assigned_rep)
    cleaned = query.strip() if isinstance(query, str) else ""
    if not cleaned:
        return qs

    compact = _SEARCH_SEPARATORS_RE.sub("", cleaned)
    filters = (
        Q(full_name__icontains=cleaned)
        | Q(location__icontains=cleaned)
        | Q(assigned_rep__icontains=cleaned)
        | Q(phone__icontains=compact)
    )

    try:
        normalized_phone = normalize_phone(cleaned)
    except ValueError:
        pass
    else:
        filters |= Q(phone=normalized_phone)

    return qs.filter(filters)
