"""Lead domain models."""

from django.db import models


class LeadPipeline(models.TextChoices):
    """Acquisition pipelines for sales leads."""

    WEBINAR = "WEBINAR", "Webinar"
    SEMINAR = "SEMINAR", "Seminar"
    META_ADS = "META_ADS", "Meta Ads"
    COLLEGE_ADMISSION = "COLLEGE_ADMISSION", "College Admission"


class Lead(models.Model):
    """Prospective student/customer lead uniquely identified by normalized E.164 phone."""

    phone = models.CharField(max_length=20, unique=True, db_index=True)
    full_name = models.CharField(max_length=150)
    location = models.CharField(max_length=150, blank=True, default="")
    father_name = models.CharField(max_length=150, blank=True, default="")
    mother_name = models.CharField(max_length=150, blank=True, default="")
    notes = models.TextField(blank=True, default="")
    pipeline = models.CharField(
        max_length=32,
        choices=LeadPipeline.choices,
        default=LeadPipeline.WEBINAR,
        db_index=True,
    )
    assigned_rep = models.CharField(max_length=150, blank=True, default="", db_index=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "id"]

    def __str__(self) -> str:
        return f"{self.full_name} ({self.phone})"
