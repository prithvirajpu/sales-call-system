"""Admin registration for CallLog."""

from django.contrib import admin

from apps.calls.models import CallLog


@admin.register(CallLog)
class CallLogAdmin(admin.ModelAdmin):
    list_display = ("phone", "direction", "status", "lead", "handled_by", "duration_sec", "created_at")
    list_filter = ("direction", "status", "handled_by")
    search_fields = ("phone", "handled_by", "lead__full_name")
    readonly_fields = ("created_at", "updated_at")
