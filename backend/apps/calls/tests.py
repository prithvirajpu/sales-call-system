"""Tests for CallLog model, Redis dedup/lifecycle locks, metrics, and APIs."""

import redis
from django.conf import settings
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.calls.models import CallDirection, CallLog, CallStatus
from apps.calls.services import (
    build_active_call_key,
    build_dedup_key,
    get_call_metrics,
    ingest_call,
    list_recent_calls,
    transition_call_status,
)
from apps.common.exceptions import ValidationAppError
from apps.leads.models import LeadPipeline
from apps.leads.services import create_or_get_lead


class _RedisCleanupMixin:
    def _clear_call_keys(self) -> None:
        client = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True)
        for pattern in ("calls:dedup:*", "calls:active:*"):
            for key in client.scan_iter(match=pattern):
                client.delete(key)


class CallMetricsAndIngestServiceTests(_RedisCleanupMixin, TestCase):
    def setUp(self) -> None:
        self._clear_call_keys()
        self.lead, _ = create_or_get_lead(
            phone="9876543210",
            full_name="Aarav Sharma",
            location="Jaipur",
            pipeline=LeadPipeline.WEBINAR,
            assigned_rep="Priya Nair",
        )
        self.meta_lead, _ = create_or_get_lead(
            phone="9900112233",
            full_name="Siddharth Joshi",
            location="Pune",
            pipeline=LeadPipeline.META_ADS,
            assigned_rep="Amit Deshmukh",
        )

    def tearDown(self) -> None:
        self._clear_call_keys()

    def test_composite_index_exists(self) -> None:
        index_fields = [idx.fields for idx in CallLog._meta.indexes]
        self.assertIn(["phone", "created_at"], index_fields)

    def test_metrics_aggregation_empty_and_populated(self) -> None:
        empty_metrics = get_call_metrics("098765 43210")
        self.assertEqual(empty_metrics["inbound_count"], 0)
        self.assertEqual(empty_metrics["outbound_count"], 0)
        self.assertIsNone(empty_metrics["last_call_at"])
        self.assertEqual(empty_metrics["last_handled_by"], "")

        CallLog.objects.create(
            lead=self.lead,
            phone="+919876543210",
            direction=CallDirection.INBOUND,
            handled_by="Priya Nair",
            duration_sec=45,
        )
        CallLog.objects.create(
            lead=self.lead,
            phone="+919876543210",
            direction=CallDirection.OUTBOUND,
            handled_by="Rohan Kulkarni",
            duration_sec=120,
        )
        last_call = CallLog.objects.create(
            lead=self.lead,
            phone="+919876543210",
            direction=CallDirection.INBOUND,
            handled_by="Neha Kapoor",
            duration_sec=30,
        )

        metrics = get_call_metrics("919876543210")
        self.assertEqual(metrics["inbound_count"], 2)
        self.assertEqual(metrics["outbound_count"], 1)
        self.assertEqual(metrics["last_call_at"], last_call.created_at)
        self.assertEqual(metrics["last_handled_by"], "Neha Kapoor")

    def test_ingest_call_deduplicates_by_normalized_phone_and_logs(self) -> None:
        with self.assertLogs("apps.calls.services.call_ingest_service", level="INFO") as logs:
            first = ingest_call(
                phone="098765-43210",
                direction=CallDirection.INBOUND,
                handled_by="Priya Nair",
                duration_sec=60,
            )
            # Rapid duplicate hit with different format and rep shares phone-scoped dedup key.
            duplicate = ingest_call(
                phone="+91 98765 43210",
                direction=CallDirection.INBOUND,
                handled_by="Rohan Kulkarni",
                duration_sec=60,
            )

        self.assertTrue(first["is_new"])
        self.assertEqual(first["phone"], "+919876543210")
        self.assertEqual(first["lead"].id, self.lead.id)
        self.assertEqual(first["metrics"]["inbound_count"], 1)
        self.assertFalse(duplicate["is_new"])
        self.assertEqual(duplicate["call"].id, first["call"].id)
        self.assertEqual(duplicate["metrics"]["inbound_count"], 1)
        self.assertEqual(CallLog.objects.count(), 1)

        joined_logs = "\n".join(logs.output)
        self.assertIn("Call webhook broadcasted", joined_logs)
        self.assertIn("Call webhook deduplicated", joined_logs)

        # Verify phone-scoped dedup key TTL and active-call lock exist in Redis.
        client = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True)
        dedup_key = build_dedup_key("+919876543210")
        active_key = build_active_call_key("+919876543210")
        ttl = client.ttl(dedup_key)
        self.assertEqual(dedup_key, "calls:dedup:+919876543210")
        self.assertGreater(ttl, 0)
        self.assertLessEqual(ttl, settings.CALL_DEDUP_TTL_SECONDS)
        self.assertEqual(client.get(active_key), str(first["call"].id))

        # Outbound follow-up bypasses inbound dedup key immediately.
        outbound = ingest_call(
            phone="9876543210",
            direction=CallDirection.OUTBOUND,
            handled_by="Priya Nair",
        )
        self.assertTrue(outbound["is_new"])
        self.assertEqual(CallLog.objects.count(), 2)
        self.assertEqual(outbound["metrics"]["inbound_count"], 1)
        self.assertEqual(outbound["metrics"]["outbound_count"], 1)

    def test_reject_and_end_release_locks_for_back_to_back_calls(self) -> None:
        client = redis.Redis.from_url(settings.REDIS_URL, decode_responses=True)

        # Call #1 (WEBINAR) -> REJECTED releases dedup + active locks immediately.
        first = ingest_call(
            phone="+91 98765 43210",
            direction=CallDirection.INBOUND,
            handled_by="Priya Nair",
        )
        self.assertTrue(first["is_new"])
        self.assertTrue(client.exists(build_active_call_key("+919876543210")))

        transition_call_status(first["call"].id, CallStatus.REJECTED)
        self.assertFalse(client.exists(build_dedup_key("+919876543210")))
        self.assertFalse(client.exists(build_active_call_key("+919876543210")))

        # Immediate Call #2 (META_ADS, different pipeline) succeeds without waiting for TTL.
        second = ingest_call(
            phone="9900112233",
            direction=CallDirection.INBOUND,
            handled_by="Amit Deshmukh",
        )
        self.assertTrue(second["is_new"])
        self.assertEqual(second["lead"].pipeline, LeadPipeline.META_ADS)

        # Immediate re-dial on Call #1's phone also succeeds because lock was released on reject.
        redial = ingest_call(
            phone="9876543210",
            direction=CallDirection.INBOUND,
            handled_by="Priya Nair",
        )
        self.assertTrue(redial["is_new"])
        self.assertNotEqual(redial["call"].id, first["call"].id)

        # Completing Call #2 releases its locks too.
        transition_call_status(second["call"].id, CallStatus.ANSWERED)
        self.assertTrue(client.exists(build_active_call_key("+919900112233")))
        transition_call_status(second["call"].id, CallStatus.COMPLETED, duration_sec=25)
        self.assertFalse(client.exists(build_dedup_key("+919900112233")))
        self.assertFalse(client.exists(build_active_call_key("+919900112233")))

    def test_ingest_call_unknown_phone_and_validation(self) -> None:
        result = ingest_call(
            phone="9999900001",
            direction=CallDirection.INBOUND,
            handled_by="Amit Deshmukh",
        )
        self.assertTrue(result["is_new"])
        self.assertIsNone(result["lead"])
        self.assertIsNone(result["call"].lead)

        with self.assertRaises(ValidationAppError):
            ingest_call(phone="bad", direction=CallDirection.INBOUND)
        with self.assertRaises(ValidationAppError):
            ingest_call(phone="9876543210", direction="SIDEWAYS")
        with self.assertRaises(ValidationAppError):
            ingest_call(phone="9876543210", direction=CallDirection.INBOUND, duration_sec=-5)

    def test_list_recent_calls_filters(self) -> None:
        ingest_call(phone="9876543210", direction=CallDirection.INBOUND, handled_by="Rep A")
        ingest_call(phone="9811122334", direction=CallDirection.OUTBOUND, handled_by="Rep B")

        self.assertEqual(len(list_recent_calls(limit=1)), 1)
        self.assertEqual(
            list(list_recent_calls(direction=CallDirection.OUTBOUND).values_list("phone", flat=True)),
            ["+919811122334"],
        )
        self.assertEqual(
            list(list_recent_calls(phone="098765-43210").values_list("phone", flat=True)),
            ["+919876543210"],
        )


class CallsAPITests(_RedisCleanupMixin, APITestCase):
    def setUp(self) -> None:
        self._clear_call_keys()
        self.webhook_url = reverse("calls:incoming-call-webhook")
        self.outbound_url = reverse("calls:outbound-call-create")
        self.recent_url = reverse("calls:recent-calls-list")
        self.lead, _ = create_or_get_lead(
            phone="9876543210",
            full_name="Aarav Sharma",
            location="Jaipur",
            pipeline=LeadPipeline.META_ADS,
            assigned_rep="Priya Nair",
        )

    def tearDown(self) -> None:
        self._clear_call_keys()

    def test_incoming_webhook_creates_and_deduplicates(self) -> None:
        payload = {"phone": "098765-43210", "handled_by": "Priya Nair", "duration_sec": 35}
        r1 = self.client.post(self.webhook_url, payload, format="json")
        self.assertEqual(r1.status_code, status.HTTP_201_CREATED)
        self.assertTrue(r1.data["is_new"])
        self.assertEqual(r1.data["lead"]["id"], self.lead.id)
        self.assertEqual(r1.data["metrics"]["inbound_count"], 1)
        self.assertEqual(r1.data["metrics"]["outbound_count"], 0)
        self.assertEqual(r1.data["metrics"]["last_handled_by"], "Priya Nair")

        r2 = self.client.post(
            self.webhook_url,
            {"phone": "+91 98765 43210", "handled_by": "Priya Nair"},
            format="json",
        )
        self.assertEqual(r2.status_code, status.HTTP_200_OK)
        self.assertFalse(r2.data["is_new"])
        self.assertEqual(r2.data["call"]["id"], r1.data["call"]["id"])
        self.assertEqual(CallLog.objects.count(), 1)

    def test_outbound_call_and_recent_calls_endpoints(self) -> None:
        r_in = self.client.post(
            self.webhook_url,
            {"phone": "9876543210", "handled_by": "Priya Nair"},
            format="json",
        )
        self.assertEqual(r_in.status_code, status.HTTP_201_CREATED)

        r_out = self.client.post(
            self.outbound_url,
            {"phone": "+91 98765 43210", "handled_by": "Priya Nair", "duration_sec": 95},
            format="json",
        )
        self.assertEqual(r_out.status_code, status.HTTP_201_CREATED)
        self.assertTrue(r_out.data["is_new"])
        self.assertEqual(r_out.data["metrics"]["inbound_count"], 1)
        self.assertEqual(r_out.data["metrics"]["outbound_count"], 1)
        self.assertEqual(r_out.data["call"]["duration_sec"], 95)

        recent = self.client.get(self.recent_url, {"limit": 10})
        self.assertEqual(recent.status_code, status.HTTP_200_OK)
        self.assertEqual(len(recent.data), 2)
        self.assertEqual(recent.data[0]["direction"], CallDirection.OUTBOUND)
        self.assertEqual(recent.data[0]["lead_name"], "Aarav Sharma")

        bad_limit = self.client.get(self.recent_url, {"limit": "abc"})
        self.assertEqual(bad_limit.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(bad_limit.data["error"]["code"], "invalid_limit")

    def test_incoming_webhook_unknown_caller_returns_null_lead_and_metrics(self) -> None:
        resp = self.client.post(
            self.webhook_url,
            {"phone": "+91 90000 12345", "handled_by": "Rohan Kulkarni", "duration_sec": 20},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_201_CREATED)
        self.assertTrue(resp.data["is_new"])
        self.assertEqual(resp.data["phone"], "+919000012345")
        self.assertIsNone(resp.data["lead"])
        self.assertEqual(resp.data["call"]["lead"], None)
        self.assertEqual(resp.data["call"]["lead_name"], None)
        self.assertEqual(resp.data["metrics"]["inbound_count"], 1)
        self.assertEqual(resp.data["metrics"]["outbound_count"], 0)
        self.assertEqual(resp.data["metrics"]["last_handled_by"], "Rohan Kulkarni")
        self.assertIsNotNone(resp.data["metrics"]["last_call_at"])

        recent = self.client.get(self.recent_url, {"phone": "090000-12345"})
        self.assertEqual(recent.status_code, status.HTTP_200_OK)
        self.assertEqual(len(recent.data), 1)
        self.assertIsNone(recent.data[0]["lead"])
        self.assertIsNone(recent.data[0]["lead_name"])

    def test_invalid_phone_returns_structured_400(self) -> None:
        resp = self.client.post(self.webhook_url, {"phone": "invalid"}, format="json")
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("error", resp.data)
        self.assertIn("phone", resp.data["error"]["details"])

    def test_call_status_transitions_answer_complete_reject_missed_and_conflict(self) -> None:
        r_in = self.client.post(
            self.webhook_url,
            {"phone": "9876543210", "handled_by": "Priya Nair"},
            format="json",
        )
        self.assertEqual(r_in.status_code, status.HTTP_201_CREATED)
        self.assertEqual(r_in.data["status"], "RINGING")
        self.assertEqual(r_in.data["call"]["status"], "RINGING")
        call_id = r_in.data["call"]["id"]

        status_url = reverse("calls:call-status-update", kwargs={"call_id": call_id})

        # Accept call: RINGING -> ANSWERED
        r_ans = self.client.patch(
            status_url,
            {"status": "ANSWERED", "handled_by": "Rohan Kulkarni"},
            format="json",
        )
        self.assertEqual(r_ans.status_code, status.HTTP_200_OK)
        self.assertEqual(r_ans.data["previous_status"], "RINGING")
        self.assertEqual(r_ans.data["status"], "ANSWERED")
        self.assertEqual(r_ans.data["call"]["handled_by"], "Rohan Kulkarni")

        # End call: ANSWERED -> COMPLETED
        r_done = self.client.patch(
            status_url,
            {"status": "COMPLETED", "duration_sec": 84},
            format="json",
        )
        self.assertEqual(r_done.status_code, status.HTTP_200_OK)
        self.assertEqual(r_done.data["previous_status"], "ANSWERED")
        self.assertEqual(r_done.data["status"], "COMPLETED")
        self.assertEqual(r_done.data["call"]["duration_sec"], 84)

        # Idempotent same-status update succeeds cleanly.
        r_same = self.client.patch(status_url, {"status": "COMPLETED"}, format="json")
        self.assertEqual(r_same.status_code, status.HTTP_200_OK)

        # Invalid transition from terminal state returns 409 conflict.
        r_bad = self.client.patch(status_url, {"status": "ANSWERED"}, format="json")
        self.assertEqual(r_bad.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(r_bad.data["error"]["code"], "invalid_transition")

        # Outbound call defaults to COMPLETED.
        r_out = self.client.post(
            self.outbound_url,
            {"phone": "9876543210", "handled_by": "Priya Nair", "duration_sec": 12},
            format="json",
        )
        self.assertEqual(r_out.data["status"], "COMPLETED")

        # Reject and Missed transitions on fresh ringing calls.
        r_rej_in = self.client.post(
            self.webhook_url,
            {"phone": "9811122334", "handled_by": "Rep A"},
            format="json",
        )
        rej_url = reverse("calls:call-status-update", kwargs={"call_id": r_rej_in.data["call"]["id"]})
        r_rej = self.client.patch(rej_url, {"status": "REJECTED"}, format="json")
        self.assertEqual(r_rej.status_code, status.HTTP_200_OK)
        self.assertEqual(r_rej.data["status"], "REJECTED")

        r_miss_in = self.client.post(
            self.webhook_url,
            {"phone": "9820112233", "handled_by": "Rep B"},
            format="json",
        )
        miss_url = reverse("calls:call-status-update", kwargs={"call_id": r_miss_in.data["call"]["id"]})
        r_miss = self.client.patch(miss_url, {"status": "MISSED"}, format="json")
        self.assertEqual(r_miss.status_code, status.HTTP_200_OK)
        self.assertEqual(r_miss.data["status"], "MISSED")

        # Missing call returns 404.
        r_404 = self.client.patch(
            reverse("calls:call-status-update", kwargs={"call_id": 999999}),
            {"status": "ANSWERED"},
            format="json",
        )
        self.assertEqual(r_404.status_code, status.HTTP_404_NOT_FOUND)

    def test_active_call_endpoint_returns_latest_ringing_or_answered_or_null(self) -> None:
        active_url = reverse("calls:active-call")

        empty = self.client.get(active_url)
        self.assertEqual(empty.status_code, status.HTTP_200_OK)
        self.assertIsNone(empty.data)

        # First RINGING call
        r1 = self.client.post(
            self.webhook_url,
            {"phone": "9876543210", "handled_by": "Priya Nair"},
            format="json",
        )
        active1 = self.client.get(active_url)
        self.assertEqual(active1.status_code, status.HTTP_200_OK)
        self.assertEqual(active1.data["call"]["id"], r1.data["call"]["id"])
        self.assertEqual(active1.data["status"], "RINGING")
        self.assertEqual(active1.data["lead"]["id"], self.lead.id)
        self.assertEqual(active1.data["metrics"]["inbound_count"], 1)

        # Newer RINGING call wins as latest active
        r2 = self.client.post(
            self.webhook_url,
            {"phone": "9900112233", "handled_by": "Amit Deshmukh"},
            format="json",
        )
        active2 = self.client.get(active_url)
        self.assertEqual(active2.data["call"]["id"], r2.data["call"]["id"])
        self.assertEqual(active2.data["status"], "RINGING")

        # Transitioning r2 to ANSWERED keeps it active
        self.client.patch(
            reverse("calls:call-status-update", kwargs={"call_id": r2.data["call"]["id"]}),
            {"status": "ANSWERED"},
            format="json",
        )
        active_ans = self.client.get(active_url)
        self.assertEqual(active_ans.data["call"]["id"], r2.data["call"]["id"])
        self.assertEqual(active_ans.data["status"], "ANSWERED")

        # Completing r2 falls back to still-RINGING r1
        self.client.patch(
            reverse("calls:call-status-update", kwargs={"call_id": r2.data["call"]["id"]}),
            {"status": "COMPLETED", "duration_sec": 10},
            format="json",
        )
        active_fallback = self.client.get(active_url)
        self.assertEqual(active_fallback.data["call"]["id"], r1.data["call"]["id"])

        # Rejecting r1 leaves no active calls -> null
        self.client.patch(
            reverse("calls:call-status-update", kwargs={"call_id": r1.data["call"]["id"]}),
            {"status": "REJECTED"},
            format="json",
        )
        after_all = self.client.get(active_url)
        self.assertEqual(after_all.status_code, status.HTTP_200_OK)
        self.assertIsNone(after_all.data)
