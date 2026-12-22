"""Channels WebSocket consumers for real-time call console updates."""

from channels.generic.websocket import AsyncJsonWebsocketConsumer

CALLS_CONSOLE_GROUP = "calls_console"


class CallsConsoleConsumer(AsyncJsonWebsocketConsumer):
    """WebSocket consumer broadcasting incoming call events to console clients."""

    async def connect(self) -> None:
        if self.channel_layer is not None:
            await self.channel_layer.group_add(CALLS_CONSOLE_GROUP, self.channel_name)
        await self.accept()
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

    async def incoming_call(self, event: dict) -> None:
        """Forward ``incoming_call`` group events to the connected client."""
        await self.send_json(
            {
                "type": "incoming_call",
                "payload": event["payload"],
            }
        )
