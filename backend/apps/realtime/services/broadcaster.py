"""Broadcaster helpers publishing events to Channels groups over Redis."""

from __future__ import annotations

from typing import Any

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

from apps.realtime.consumers import CALLS_CONSOLE_GROUP


def broadcast_incoming_call(
    payload: dict[str, Any],
    *,
    channel_layer: Any = None,
) -> None:
    """Publish an ``incoming_call`` event to the ``calls_console`` group."""
    layer = channel_layer if channel_layer is not None else get_channel_layer()
    if layer is None:
        raise RuntimeError("Django Channels layer is not configured.")

    async_to_sync(layer.group_send)(
        CALLS_CONSOLE_GROUP,
        {
            "type": "incoming_call",
            "payload": payload,
        },
    )
