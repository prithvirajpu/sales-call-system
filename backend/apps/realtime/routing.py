"""WebSocket URL routing for Django Channels."""

from django.urls import path

from apps.realtime.consumers import CallsConsoleConsumer

websocket_urlpatterns = [
    path("ws/calls/", CallsConsoleConsumer.as_asgi()),
]
