"""Admin registration for Lead models."""

from django.contrib import admin

from apps.leads.models import Lead


@admin.register(Lead)
class LeadAdmin(admin.ModelAdmin):
    list_display = ("full_name", "phone", "pipeline", "location", "assigned_rep", "updated_at")
    list_filter = ("pipeline", "assigned_rep")
    search_fields = ("full_name", "phone", "location", "assigned_rep")
    readonly_fields = ("created_at", "updated_at")
