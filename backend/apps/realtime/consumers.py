"""Channels WebSocket consumers for real-time call console updates."""

import logging
from typing import Any

from channels.generic.websocket import AsyncJsonWebsocketConsumer

logger = logging.getLogger(__name__)

CALLS_CONSOLE_GROUP = "calls_console"


class CallsConsoleConsumer(AsyncJsonWebsocketConsumer):
    """WebSocket consumer broadcasting call events and status transitions.

    Status broadcasts (including REJECTED, MISSED, and COMPLETED) never close
    the socket or remove the client from ``calls_console``.
    """

    async def connect(self) -> None:
        if self.channel_layer is not None:
            await self.channel_layer.group_add(CALLS_CONSOLE_GROUP, self.channel_name)
        await self.accept()
        logger.info("WebSocket connected: channel=%s group=%s", self.channel_name, CALLS_CONSOLE_GROUP)
        await self.send_json(
            {
                "type": "connection_ack",
                "group": CALLS_CONSOLE_GROUP,
                "message": "Connected to calls console.",
            }
        )

    async def disconnect(self, close_code: int) -> None:
        if self.channel_layer is not None:
            await self.channel_layer.group_discard(CALLS_CONSOLE_GROUP, self.channel_name)
        logger.info("WebSocket disconnected: channel=%s code=%s", self.channel_name, close_code)

    async def receive_json(self, content: Any, **kwargs: Any) -> None:
        """Handle optional client heartbeats without disconnecting on unknown frames."""
        if isinstance(content, dict) and content.get("type") == "ping":
            await self.send_json({"type": "pong"})

    async def incoming_call(self, event: dict[str, Any]) -> None:
        """Forward ``incoming_call`` group events without dropping the socket."""
        payload = event.get("payload")
        try:
            await self.send_json({"type": "incoming_call", "payload": payload})
        except Exception:
            logger.exception("Failed forwarding incoming_call on channel=%s", self.channel_name)

    async def call_status_updated(self, event: dict[str, Any]) -> None:
        """Forward ``call_status_updated`` group events without dropping the socket."""
        payload = event.get("payload")
        try:
            await self.send_json({"type": "call_status_updated", "payload": payload})
        except Exception:
            logger.exception(
                "Failed forwarding call_status_updated on channel=%s",
                self.channel_name,
            )
