"""URL routes for the Calls app (mounted under /api/)."""

from django.urls import path

from apps.calls.views import (
    CallStatusUpdateView,
    IncomingCallWebhookView,
    OutboundCallCreateView,
    RecentCallsListView,
)

app_name = "calls"

urlpatterns = [
    path("webhooks/incoming-call/", IncomingCallWebhookView.as_view(), name="incoming-call-webhook"),
    path("calls/outbound/", OutboundCallCreateView.as_view(), name="outbound-call-create"),
    path("calls/recent/", RecentCallsListView.as_view(), name="recent-calls-list"),
    path("calls/<int:call_id>/status/", CallStatusUpdateView.as_view(), name="call-status-update"),
]
