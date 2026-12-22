"""URL routes for the Calls app (mounted under /api/)."""

from django.urls import path

from apps.calls.views import (
    ActiveCallView,
    CallStatusUpdateView,
    IncomingCallWebhookView,
    OutboundCallCreateView,
    RecentCallsListView,
)

app_name = "calls"

urlpatterns = [
    path("webhooks/incoming-call/", IncomingCallWebhookView.as_view(), name="incoming-call-webhook"),
    path("calls/outbound/", OutboundCallCreateView.as_view(), name="outbound-call-create"),
    path("calls/active/", ActiveCallView.as_view(), name="active-call"),
    path("calls/recent/", RecentCallsListView.as_view(), name="recent-calls-list"),
    path("calls/<int:call_id>/status/", CallStatusUpdateView.as_view(), name="call-status-update"),
]
