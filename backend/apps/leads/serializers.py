"""DRF serializers for the Lead domain."""

from rest_framework import serializers

from apps.common.services import normalize_phone
from apps.leads.models import Lead, LeadPipeline


class LeadSerializer(serializers.ModelSerializer):
    """Read/representation serializer for Lead records."""

    class Meta:
        model = Lead
        fields = [
            "id",
            "phone",
            "full_name",
            "location",
            "father_name",
            "mother_name",
            "notes",
            "pipeline",
            "assigned_rep",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]

    def validate_phone(self, value: str) -> str:
        try:
            return normalize_phone(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc


class LeadQuickCreateSerializer(serializers.Serializer):
    """Input serializer for idempotent quick-create (skips UniqueValidator)."""

    phone = serializers.CharField(max_length=32)
    full_name = serializers.CharField(max_length=150)
    location = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    father_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    mother_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    notes = serializers.CharField(required=False, allow_blank=True, default="")
    pipeline = serializers.ChoiceField(
        choices=LeadPipeline.choices,
        required=False,
        default=LeadPipeline.WEBINAR,
    )
    assigned_rep = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")

    def validate_phone(self, value: str) -> str:
        try:
            return normalize_phone(value)
        except ValueError as exc:
            raise serializers.ValidationError(str(exc)) from exc
