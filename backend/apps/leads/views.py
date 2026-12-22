"""DRF API views for Lead lookup, listing/search, and quick-create."""

from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.common.exceptions import NotFoundError, ValidationAppError
from apps.leads.serializers import LeadQuickCreateSerializer, LeadSerializer
from apps.leads.services import (
    create_or_get_lead,
    get_by_phone,
    list_leads,
    search_leads,
)


class LeadLookupView(APIView):
    """Look up a single lead by normalized phone number via ``?phone=``."""

    def get(self, request: Request) -> Response:
        raw_phone = request.query_params.get("phone", "")
        if not raw_phone.strip():
            raise ValidationAppError(
                "Query parameter 'phone' is required.",
                code="missing_phone",
            )

        lead = get_by_phone(raw_phone)
        if lead is None:
            raise NotFoundError("No lead found for the provided phone number.")

        return Response(LeadSerializer(lead).data, status=status.HTTP_200_OK)


class LeadListCreateView(APIView):
    """List/search leads (GET) and idempotently quick-create a lead (POST)."""

    def get(self, request: Request) -> Response:
        pipeline = request.query_params.get("pipeline")
        assigned_rep = request.query_params.get("assigned_rep")
        query = request.query_params.get("q", "")

        if query.strip():
            leads = search_leads(query, pipeline=pipeline, assigned_rep=assigned_rep)
        else:
            leads = list_leads(pipeline=pipeline, assigned_rep=assigned_rep)

        serializer = LeadSerializer(leads, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def post(self, request: Request) -> Response:
        serializer = LeadQuickCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        lead, created = create_or_get_lead(**serializer.validated_data)
        response_status = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(LeadSerializer(lead).data, status=response_status)
