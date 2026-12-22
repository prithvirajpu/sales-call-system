"""DRF API views for webhooks, call logging, status transitions, and recent calls."""

from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.calls.models import CallDirection
from apps.calls.serializers import (
    CallIngestInputSerializer,
    CallLogSerializer,
    CallStatusUpdateSerializer,
    serialize_ingest_result,
)
from apps.calls.services import (
    get_active_call,
    ingest_call,
    list_recent_calls,
    transition_call_status,
)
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


class CallStatusUpdateView(APIView):
    """Transition call status (ANSWERED, REJECTED, MISSED, COMPLETED) and broadcast."""

    def patch(self, request: Request, call_id: int) -> Response:
        serializer = CallStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)

        result = transition_call_status(
            call_id,
            serializer.validated_data["status"],
            handled_by=serializer.validated_data.get("handled_by"),
            duration_sec=serializer.validated_data.get("duration_sec"),
        )
        payload = serialize_ingest_result(result)
        payload["previous_status"] = result["previous_status"]
        return Response(payload, status=status.HTTP_200_OK)


class ActiveCallView(APIView):
    """Return the latest RINGING or ANSWERED call payload for /sales hydration, or null."""

    def get(self, request: Request) -> Response:
        result = get_active_call()
        if result is None:
            return Response(None, status=status.HTTP_200_OK)
        return Response(serialize_ingest_result(result), status=status.HTTP_200_OK)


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
