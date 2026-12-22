"""Call logging domain models."""

from django.db import models


class CallDirection(models.TextChoices):
    """Direction of a sales call."""

    INBOUND = "INBOUND", "Inbound"
    OUTBOUND = "OUTBOUND", "Outbound"


class CallStatus(models.TextChoices):
    """Lifecycle status of a call synced across caller and salesperson views."""

    RINGING = "RINGING", "Ringing"
    ANSWERED = "ANSWERED", "Answered"
    REJECTED = "REJECTED", "Rejected"
    MISSED = "MISSED", "Missed"
    COMPLETED = "COMPLETED", "Completed"


class CallLog(models.Model):
    """Log record for an inbound or outbound call and its lifecycle status."""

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
    status = models.CharField(
        max_length=16,
        choices=CallStatus.choices,
        default=CallStatus.RINGING,
        db_index=True,
    )
    handled_by = models.CharField(max_length=150, blank=True, default="")
    duration_sec = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(
                fields=["phone", "created_at"],
                name="calls_phone_created_idx",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.direction} [{self.status}] {self.phone} ({self.created_at:%Y-%m-%d %H:%M:%S})"
