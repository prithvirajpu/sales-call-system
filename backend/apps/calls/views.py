"""DRF API views for incoming webhooks, outbound call logging, and recent calls."""

from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.calls.models import CallDirection
from apps.calls.serializers import (
    CallIngestInputSerializer,
    CallLogSerializer,
    serialize_ingest_result,
)
from apps.calls.services import ingest_call, list_recent_calls
from apps.common.exceptions import ValidationAppError


class IncomingCallWebhookView(APIView):
    """Ingest an incoming call webhook with Redis SET NX deduplication."""

    def post(self, request: Request) -> Response:
        serializer = CallIngestInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = ingest_call(
            direction=CallDirection.INBOUND,
            **serializer.validated_data,
        )
        http_status = status.HTTP_201_CREATED if result["is_new"] else status.HTTP_200_OK
        return Response(serialize_ingest_result(result), status=http_status)


class OutboundCallCreateView(APIView):
    """Log an outbound call and return updated lead + metrics payload."""

    def post(self, request: Request) -> Response:
        serializer = CallIngestInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = ingest_call(
            direction=CallDirection.OUTBOUND,
            **serializer.validated_data,
        )
        http_status = status.HTTP_201_CREATED if result["is_new"] else status.HTTP_200_OK
        return Response(serialize_ingest_result(result), status=http_status)


class RecentCallsListView(APIView):
    """List recent call logs with optional ``limit``, ``direction``, and ``phone`` filters."""

    def get(self, request: Request) -> Response:
        raw_limit = request.query_params.get("limit", "25")
        try:
            limit = int(raw_limit)
        except ValueError as exc:
            raise ValidationAppError(
                "Query parameter 'limit' must be an integer.",
                code="invalid_limit",
            ) from exc

        direction = request.query_params.get("direction")
        phone = request.query_params.get("phone")
        calls = list_recent_calls(limit=limit, direction=direction, phone=phone)
        return Response(CallLogSerializer(calls, many=True).data, status=status.HTTP_200_OK)
