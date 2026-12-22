"""Unit and integration tests for Channels consumer, broadcaster, and ingest trigger."""

from unittest.mock import AsyncMock, MagicMock, patch

import redis
from asgiref.sync import sync_to_async
from channels.routing import ProtocolTypeRouter, URLRouter
from channels.testing import WebsocketCommunicator
from django.conf import settings
from django.test import SimpleTestCase, TestCase, override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.leads.models import LeadPipeline
from apps.leads.services import create_or_get_lead
from apps.realtime.consumers import CALLS_CONSOLE_GROUP
from apps.realtime.routing import websocket_urlpatterns
from apps.realtime.services import broadcast_call_status, broadcast_incoming_call
from config.asgi import application as asgi_application


class ASGIRoutingTests(SimpleTestCase):
    def test_asgi_application_routes_http_and_websocket(self) -> None:
        self.assertIsInstance(asgi_application, ProtocolTypeRouter)
        self.assertIn("http", asgi_application.application_mapping)
        self.assertIn("websocket", asgi_application.application_mapping)

    def test_redis_channel_layer_disables_socket_timeout(self) -> None:
        hosts = settings.CHANNEL_LAYERS["default"]["CONFIG"]["hosts"]
        self.assertTrue(hosts)
        self.assertIsNone(hosts[0].get("socket_timeout"))


class BroadcasterUnitTests(SimpleTestCase):
    def test_broadcast_incoming_call_sends_to_calls_console_group(self) -> None:
        fake_layer = MagicMock()
        fake_layer.group_send = AsyncMock()
        payload = {"is_new": True, "phone": "+919876543210"}

        broadcast_incoming_call(payload, channel_layer=fake_layer)

        fake_layer.group_send.assert_awaited_once_with(
            CALLS_CONSOLE_GROUP,
            {
                "type": "incoming_call",
                "payload": payload,
            },
        )

    def test_broadcast_raises_when_channel_layer_missing(self) -> None:
        with patch("apps.realtime.services.broadcaster.get_channel_layer", return_value=None):
            with self.assertRaises(RuntimeError):
                broadcast_incoming_call({"phone": "+919876543210"})


class CallsConsoleConsumerTests(TestCase):
    @override_settings(
        CHANNEL_LAYERS={
            "default": {
                "BACKEND": "channels.layers.InMemoryChannelLayer",
            }
        }
    )
    async def test_consumer_acks_connection_and_forwards_incoming_call(self) -> None:
        router = URLRouter(websocket_urlpatterns)
        communicator = WebsocketCommunicator(router, "/ws/calls/")
        connected, _ = await communicator.connect()
        self.assertTrue(connected)

        ack = await communicator.receive_json_from()
        self.assertEqual(ack["type"], "connection_ack")
        self.assertEqual(ack["group"], CALLS_CONSOLE_GROUP)

        payload = {
            "is_new": True,
            "phone": "+919876543210",
            "lead": {"full_name": "Aarav Sharma"},
            "metrics": {"inbound_count": 1, "outbound_count": 0},
        }
        await sync_to_async(broadcast_incoming_call)(payload)

        event = await communicator.receive_json_from()
        self.assertEqual(event, {"type": "incoming_call", "payload": payload})

        await communicator.disconnect()

    async def test_consumer_receives_broadcast_over_live_redis_channel_layer(self) -> None:
        router = URLRouter(websocket_urlpatterns)
        communicator = WebsocketCommunicator(router, "/ws/calls/")
        connected, _ = await communicator.connect()
        self.assertTrue(connected)

        ack = await communicator.receive_json_from()
        self.assertEqual(ack["type"], "connection_ack")

        payload = {"is_new": True, "phone": "+919820112233", "lead": None}
        await sync_to_async(broadcast_incoming_call)(payload)

        event = await communicator.receive_json_from(timeout=3)
        self.assertEqual(event, {"type": "incoming_call", "payload": payload})

        status_payload = {
            "phone": "+919820112233",
            "status": "ANSWERED",
            "previous_status": "RINGING",
        }
        await sync_to_async(broadcast_call_status)(status_payload)

        status_event = await communicator.receive_json_from(timeout=3)
        self.assertEqual(
            status_event,
            {"type": "call_status_updated", "payload": status_payload},
        )

        # Reject and Completed broadcasts must NOT disconnect the /sales socket.
        reject_payload = {
            "phone": "+919820112233",
            "status": "REJECTED",
            "previous_status": "RINGING",
        }
        await sync_to_async(broadcast_call_status)(reject_payload)
        self.assertEqual(
            await communicator.receive_json_from(timeout=3),
            {"type": "call_status_updated", "payload": reject_payload},
        )

        # Heartbeat works without dropping connection.
        await communicator.send_json_to({"type": "ping"})
        self.assertEqual(await communicator.receive_json_from(timeout=3), {"type": "pong"})

        # Second incoming call with a different pipeline arrives on the same socket.
        second_call = {
            "is_new": True,
            "phone": "+919900112233",
            "status": "RINGING",
            "lead": {"pipeline": "META_ADS"},
        }
        await sync_to_async(broadcast_incoming_call)(second_call)
        self.assertEqual(
            await communicator.receive_json_from(timeout=3),
            {"type": "incoming_call", "payload": second_call},
        )

        await communicator.disconnect()


class IngestBroadcastIntegrationTests(APITestCase):
    def _clear_dedup_keys(self) -> None:
        client = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True)
        for key in client.scan_iter(match="calls:dedup:*"):
            client.delete(key)

    def setUp(self) -> None:
        self._clear_dedup_keys()
        self.webhook_url = reverse("calls:incoming-call-webhook")
        self.outbound_url = reverse("calls:outbound-call-create")
        self.lead, _ = create_or_get_lead(
            phone="9876543210",
            full_name="Aarav Sharma",
            location="Jaipur",
            pipeline=LeadPipeline.WEBINAR,
            assigned_rep="Priya Nair",
        )

    def tearDown(self) -> None:
        self._clear_dedup_keys()

    @patch("apps.realtime.services.broadcast_incoming_call")
    def test_incoming_webhook_triggers_broadcast_with_expected_payload_shape(
        self,
        mock_broadcast: MagicMock,
    ) -> None:
        resp = self.client.post(
            self.webhook_url,
            {"phone": "098765-43210", "handled_by": "Priya Nair", "duration_sec": 42},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        mock_broadcast.assert_called_once()

        payload = mock_broadcast.call_args.args[0]
        self.assertTrue(payload["is_new"])
        self.assertEqual(payload["phone"], "+919876543210")
        self.assertEqual(payload["call"]["direction"], "INBOUND")
        self.assertEqual(payload["call"]["handled_by"], "Priya Nair")
        self.assertEqual(payload["call"]["duration_sec"], 42)
        self.assertIsInstance(payload["call"]["created_at"], str)
        self.assertEqual(payload["lead"]["id"], self.lead.id)
        self.assertEqual(payload["lead"]["full_name"], "Aarav Sharma")
        self.assertEqual(payload["metrics"]["inbound_count"], 1)
        self.assertEqual(payload["metrics"]["outbound_count"], 0)
        self.assertIsInstance(payload["metrics"]["last_call_at"], str)
        self.assertEqual(payload["metrics"]["last_handled_by"], "Priya Nair")

        # Rapid duplicate hit must NOT broadcast again.
        dup_resp = self.client.post(
            self.webhook_url,
            {"phone": "+91 98765 43210", "handled_by": "Priya Nair"},
            format="json",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_200_OK)
        self.assertFalse(dup_resp.data["is_new"])
        self.assertEqual(mock_broadcast.call_count, 1)

        # Outbound calls must NOT trigger incoming_call broadcast.
        out_resp = self.client.post(
            self.outbound_url,
            {"phone": "9876543210", "handled_by": "Priya Nair"},
            format="json",
        )
        self.assertEqual(out_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(mock_broadcast.call_count, 1)

    @patch("apps.realtime.services.broadcast_incoming_call")
    def test_incoming_webhook_for_unknown_phone_broadcasts_null_lead(
        self,
        mock_broadcast: MagicMock,
    ) -> None:
        resp = self.client.post(
            self.webhook_url,
            {"phone": "9999900002", "handled_by": "Amit Deshmukh"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        mock_broadcast.assert_called_once()
        payload = mock_broadcast.call_args.args[0]
        self.assertEqual(payload["phone"], "+919999900002")
        self.assertIsNone(payload["lead"])
        self.assertEqual(payload["metrics"]["inbound_count"], 1)

    @patch("apps.realtime.services.broadcast_call_status")
    def test_status_transition_broadcasts_call_status_updated(
        self,
        mock_status_broadcast: MagicMock,
    ) -> None:
        r_in = self.client.post(
            self.webhook_url,
            {"phone": "9876543210", "handled_by": "Priya Nair"},
            format="json",
        )
        call_id = r_in.data["call"]["id"]
        status_url = reverse("calls:call-status-update", kwargs={"call_id": call_id})

        r_ans = self.client.patch(
            status_url,
            {"status": "ANSWERED", "handled_by": "Rohan Kulkarni"},
            format="json",
        )
        self.assertEqual(r_ans.status_code, status.HTTP_200_OK)
        mock_status_broadcast.assert_called_once()
        payload = mock_status_broadcast.call_args.args[0]
        self.assertEqual(payload["status"], "ANSWERED")
        self.assertEqual(payload["previous_status"], "RINGING")
        self.assertEqual(payload["call"]["id"], call_id)
        self.assertEqual(payload["call"]["handled_by"], "Rohan Kulkarni")

        # Repeated identical status must NOT broadcast again.
        r_same = self.client.patch(status_url, {"status": "ANSWERED"}, format="json")
        self.assertEqual(r_same.status_code, status.HTTP_200_OK)
        self.assertEqual(mock_status_broadcast.call_count, 1)
