"""Service layer for real-time WebSocket broadcasting."""

from .broadcaster import broadcast_incoming_call

__all__ = ["broadcast_incoming_call"]
