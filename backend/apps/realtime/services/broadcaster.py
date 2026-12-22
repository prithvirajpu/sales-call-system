"""Broadcaster helpers publishing events to Channels groups over Redis."""

from __future__ import annotations

from typing import Any

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

from apps.realtime.consumers import CALLS_CONSOLE_GROUP


def _send_group_event(
    event_type: str,
    payload: dict[str, Any],
    *,
    channel_layer: Any = None,
) -> None:
    layer = channel_layer if channel_layer is not None else get_channel_layer()
    if layer is None:
        raise RuntimeError("Django Channels layer is not configured.")

    async_to_sync(layer.group_send)(
        CALLS_CONSOLE_GROUP,
        {
            "type": event_type,
            "payload": payload,
        },
    )


def broadcast_incoming_call(
    payload: dict[str, Any],
    *,
    channel_layer: Any = None,
) -> None:
    """Publish an ``incoming_call`` event to the ``calls_console`` group."""
    _send_group_event("incoming_call", payload, channel_layer=channel_layer)


def broadcast_call_status(
    payload: dict[str, Any],
    *,
    channel_layer: Any = None,
) -> None:
    """Publish a ``call_status_updated`` event to the ``calls_console`` group."""
    _send_group_event("call_status_updated", payload, channel_layer=channel_layer)
