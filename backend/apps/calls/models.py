"""Call logging domain models."""

from django.db import models


class CallDirection(models.TextChoices):
    """Direction of a sales call."""

    INBOUND = "INBOUND", "Inbound"
    OUTBOUND = "OUTBOUND", "Outbound"


class CallLog(models.Model):
    """Immutable log record for an inbound or outbound call."""

    lead = models.ForeignKey(
        "leads.Lead",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="calls",
    )
    phone = models.CharField(max_length=20, db_index=True)
    direction = models.CharField(
        max_length=16,
        choices=CallDirection.choices,
        db_index=True,
    )
    handled_by = models.CharField(max_length=150, blank=True, default="")
    duration_sec = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(
                fields=["phone", "created_at"],
                name="calls_phone_created_idx",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.direction} {self.phone} ({self.created_at:%Y-%m-%d %H:%M:%S})"
