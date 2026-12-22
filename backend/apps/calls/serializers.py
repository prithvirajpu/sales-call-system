"""DRF serializers for call ingestion, status transitions, and recent call logs."""

from rest_framework import serializers

from apps.calls.models import CallLog, CallStatus
from apps.common.services import normalize_phone
from apps.leads.serializers import LeadSerializer


class CallMetricsSerializer(serializers.Serializer):
    """Aggregated call metrics for a phone number."""

    inbound_count = serializers.IntegerField()
    outbound_count = serializers.IntegerField()
    last_call_at = serializers.DateTimeField(allow_null=True)
    last_handled_by = serializers.CharField(allow_blank=True)


class CallLogSerializer(serializers.ModelSerializer):
    """Representation serializer for CallLog records."""

    lead_name = serializers.CharField(source="lead.full_name", read_only=True, default=None)

    class Meta:
        model = CallLog
        fields = [
            "id",
            "lead",
            "lead_name",
            "phone",
            "direction",
            "status",
            "handled_by",
            "duration_sec",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class CallIngestInputSerializer(serializers.Serializer):
    """Input serializer for inbound webhook and outbound call logging endpoints."""

    phone = serializers.CharField(max_length=32)
    handled_by = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    duration_sec = serializers.IntegerField(required=False, min_value=0, default=0)

    def validate_phone(self, value: str) -> str:
        try:
            return normalize_phone(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc


class CallStatusUpdateSerializer(serializers.Serializer):
    """Input serializer for call lifecycle state transitions."""

    status = serializers.ChoiceField(choices=CallStatus.choices)
    handled_by = serializers.CharField(max_length=150, required=False, allow_blank=True)
    duration_sec = serializers.IntegerField(required=False, min_value=0)


def serialize_ingest_result(result: dict) -> dict:
    """Serialize the dict returned by ``ingest_call`` or ``transition_call_status``."""
    lead = result["lead"]
    call = result["call"]
    return {
        "is_new": result["is_new"],
        "phone": result["phone"],
        "status": call.status if call is not None else None,
        "call": CallLogSerializer(call).data if call is not None else None,
        "lead": LeadSerializer(lead).data if lead is not None else None,
        "metrics": CallMetricsSerializer(result["metrics"]).data,
    }
