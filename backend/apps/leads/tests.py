"""Tests for Lead model, service layer, API endpoints, and seed command."""

from io import StringIO

from django.core.management import call_command
from django.db import IntegrityError
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from apps.common.exceptions import ValidationAppError
from apps.leads.models import Lead, LeadPipeline
from apps.leads.services import (
    create_or_get_lead,
    get_by_phone,
    list_leads,
    search_leads,
)


class LeadModelAndServiceTests(TestCase):
    def test_phone_uniqueness_constraint(self) -> None:
        Lead.objects.create(phone="+919876543210", full_name="First Lead")
        with self.assertRaises(IntegrityError):
            Lead.objects.create(phone="+919876543210", full_name="Duplicate Lead")

    def test_create_or_get_lead_normalizes_and_is_idempotent(self) -> None:
        lead1, created1 = create_or_get_lead(
            phone="098765-43210",
            full_name="Aarav Sharma",
            location="Jaipur",
            father_name="Rajesh Sharma",
            pipeline=LeadPipeline.META_ADS,
            assigned_rep="Priya Nair",
        )
        lead2, created2 = create_or_get_lead(
            phone="+91 98765 43210",
            full_name="Different Name",
            pipeline=LeadPipeline.SEMINAR,
        )
        self.assertTrue(created1)
        self.assertFalse(created2)
        self.assertEqual(lead1.id, lead2.id)
        self.assertEqual(lead1.phone, "+919876543210")
        self.assertEqual(lead2.full_name, "Aarav Sharma")
        self.assertEqual(str(lead1), "Aarav Sharma (+919876543210)")

    def test_create_or_get_lead_rejects_invalid_phone_and_pipeline(self) -> None:
        with self.assertRaises(ValidationAppError):
            create_or_get_lead(phone="abc123", full_name="Bad Phone")
        with self.assertRaises(ValidationAppError):
            create_or_get_lead(
                phone="9876543210",
                full_name="Bad Pipeline",
                pipeline="UNKNOWN",
            )

    def test_get_by_phone_accepts_format_variants(self) -> None:
        created, _ = create_or_get_lead(
            phone="+91 98201 12233",
            full_name="Ananya Iyer",
        )
        self.assertEqual(get_by_phone("09820112233"), created)
        self.assertEqual(get_by_phone("919820112233"), created)
        self.assertEqual(get_by_phone("98201-12233"), created)
        self.assertIsNone(get_by_phone("9811199999"))

    def test_list_and_search_leads(self) -> None:
        l1, _ = create_or_get_lead(
            phone="9876543210",
            full_name="Aarav Sharma",
            location="Jaipur",
            pipeline=LeadPipeline.WEBINAR,
            assigned_rep="Priya Nair",
        )
        l2, _ = create_or_get_lead(
            phone="9811122334",
            full_name="Sneha Verma",
            location="Lucknow",
            pipeline=LeadPipeline.SEMINAR,
            assigned_rep="Amit Deshmukh",
        )

        self.assertEqual(list(list_leads(pipeline=LeadPipeline.WEBINAR)), [l1])
        self.assertEqual(list(list_leads(assigned_rep="amit deshmukh")), [l2])
        self.assertEqual(list(search_leads("jaipur")), [l1])
        self.assertEqual(list(search_leads("098765 43210")), [l1])
        self.assertEqual(list(search_leads("Sneha")), [l2])
        self.assertEqual(list(search_leads("Priya", pipeline=LeadPipeline.WEBINAR)), [l1])
        self.assertEqual(list(search_leads("Priya", pipeline=LeadPipeline.SEMINAR)), [])

    def test_seed_leads_command_is_idempotent_across_all_pipelines(self) -> None:
        out1 = StringIO()
        call_command("seed_leads", stdout=out1)
        first_count = Lead.objects.count()
        self.assertGreaterEqual(first_count, 4)
        self.assertEqual(
            set(Lead.objects.values_list("pipeline", flat=True)),
            set(LeadPipeline.values),
        )
        self.assertIn(f"{first_count} created, 0 already existed", out1.getvalue())

        out2 = StringIO()
        call_command("seed_leads", stdout=out2)
        self.assertEqual(Lead.objects.count(), first_count)
        self.assertIn(f"0 created, {first_count} already existed", out2.getvalue())


class LeadAPITests(APITestCase):
    def setUp(self) -> None:
        self.list_create_url = reverse("leads:lead-list-create")
        self.lookup_url = reverse("leads:lead-lookup")
        self.lead, _ = create_or_get_lead(
            phone="9876543210",
            full_name="Aarav Sharma",
            location="Jaipur",
            pipeline=LeadPipeline.WEBINAR,
            assigned_rep="Priya Nair",
        )

    def test_lookup_by_phone_variants(self) -> None:
        resp = self.client.get(self.lookup_url, {"phone": "098765-43210"})
        self.assertEqual(resp.status_code, status.HTTP_200_OK)
        self.assertEqual(resp.data["id"], self.lead.id)
        self.assertEqual(resp.data["phone"], "+919876543210")

    def test_lookup_missing_invalid_and_not_found(self) -> None:
        missing = self.client.get(self.lookup_url)
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(missing.data["error"]["code"], "missing_phone")

        invalid = self.client.get(self.lookup_url, {"phone": "invalid"})
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(invalid.data["error"]["code"], "invalid_phone")

        not_found = self.client.get(self.lookup_url, {"phone": "9999988888"})
        self.assertEqual(not_found.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(not_found.data["error"]["code"], "not_found")

    def test_list_and_search_endpoint(self) -> None:
        create_or_get_lead(
            phone="9811122334",
            full_name="Sneha Verma",
            location="Lucknow",
            pipeline=LeadPipeline.COLLEGE_ADMISSION,
            assigned_rep="Amit Deshmukh",
        )
        all_resp = self.client.get(self.list_create_url)
        self.assertEqual(all_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(len(all_resp.data), 2)

        filtered = self.client.get(
            self.list_create_url,
            {"pipeline": LeadPipeline.COLLEGE_ADMISSION},
        )
        self.assertEqual(filtered.status_code, status.HTTP_200_OK)
        self.assertEqual([item["full_name"] for item in filtered.data], ["Sneha Verma"])

        searched = self.client.get(self.list_create_url, {"q": "098765 43210"})
        self.assertEqual(searched.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in searched.data], [self.lead.id])

    def test_quick_create_creates_and_returns_existing_on_duplicate(self) -> None:
        payload = {
            "phone": "098860-77889",
            "full_name": "Pooja Patel",
            "location": "Ahmedabad",
            "father_name": "Mahesh Patel",
            "pipeline": LeadPipeline.COLLEGE_ADMISSION,
            "assigned_rep": "Rohan Kulkarni",
        }
        created_resp = self.client.post(self.list_create_url, payload, format="json")
        self.assertEqual(created_resp.status_code, status.HTTP_201_CREATED)
        self.assertEqual(created_resp.data["phone"], "+919886077889")
        self.assertEqual(created_resp.data["full_name"], "Pooja Patel")

        dup_resp = self.client.post(
            self.list_create_url,
            {"phone": "+91 98860 77889", "full_name": "Another Name"},
            format="json",
        )
        self.assertEqual(dup_resp.status_code, status.HTTP_200_OK)
        self.assertEqual(dup_resp.data["id"], created_resp.data["id"])
        self.assertEqual(dup_resp.data["full_name"], "Pooja Patel")

    def test_quick_create_rejects_invalid_phone(self) -> None:
        resp = self.client.post(
            self.list_create_url,
            {"phone": "123", "full_name": "Short Phone"},
            format="json",
        )
        self.assertEqual(resp.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("error", resp.data)
        self.assertIn("phone", resp.data["error"]["details"])
