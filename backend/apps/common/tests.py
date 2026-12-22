"""Unit tests for shared common utilities and exception handling."""

from django.test import SimpleTestCase
from rest_framework import status
from rest_framework.exceptions import NotFound, ValidationError

from apps.common.exceptions import (
    ConflictError,
    NotFoundError,
    ValidationAppError,
    custom_exception_handler,
)
from apps.common.services import normalize_phone


class NormalizePhoneTests(SimpleTestCase):
    def test_indian_formatting_variants_normalize_to_e164(self) -> None:
        variants = [
            "9876543210",
            "  9876543210  ",
            "98765 43210",
            "98765-43210",
            "(987) 654-3210",
            "987.654.3210",
            "09876543210",
            "09876-543210",
            "0 (98765) 43210",
            "919876543210",
            "91 98765 43210",
            "91-98765-43210",
            "+919876543210",
            "+91 98765 43210",
            "+91 (987) 654-3210",
            "+91-98765-43210",
            "+91.98765.43210",
        ]
        for raw in variants:
            with self.subTest(raw=raw):
                self.assertEqual(normalize_phone(raw), "+919876543210")

    def test_indian_landline_with_leading_zero(self) -> None:
        self.assertEqual(normalize_phone("022-2345-6789"), "+912223456789")

    def test_international_e164_variants(self) -> None:
        cases = [
            ("+1 (415) 555-2671", "+14155552671"),
            ("+44 7700 900077", "+447700900077"),
            ("+65 9123 4567", "+6591234567"),
            ("+12345678", "+12345678"),
            ("+123456789012345", "+123456789012345"),
        ]
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(normalize_phone(raw), expected)

    def test_invalid_inputs_raise_value_error(self) -> None:
        invalid_values = [
            None,
            9876543210,
            "",
            "   ",
            "abc",
            "98765abc10",
            "+91 98765 43210 ext 12",
            "98765#43210",
            "98765",
            "98765432101",
            "9876543210123",
            "0000000000",
            "009876543210",
            "00919876543210",
            "910987654321",
            "+910987654321",
            "+9109876543210",
            "+9198765",
            "+9198765432101",
            "++919876543210",
            "+91+9876543210",
            "+0123456789",
            "+1234567",
            "+1234567890123456",
            "+",
        ]
        for raw in invalid_values:
            with self.subTest(raw=raw):
                with self.assertRaises(ValueError):
                    normalize_phone(raw)  # type: ignore[arg-type]


class CustomExceptionHandlerTests(SimpleTestCase):
    def test_handles_app_errors(self) -> None:
        cases = [
            (ValidationAppError("Bad phone."), status.HTTP_400_BAD_REQUEST, "validation_error"),
            (NotFoundError("Lead not found."), status.HTTP_404_NOT_FOUND, "not_found"),
            (ConflictError("Duplicate lead."), status.HTTP_409_CONFLICT, "conflict"),
        ]
        for exc, expected_status, expected_code in cases:
            with self.subTest(exc=type(exc).__name__):
                response = custom_exception_handler(exc, {})
                self.assertIsNotNone(response)
                self.assertEqual(response.status_code, expected_status)
                self.assertEqual(
                    response.data,
                    {
                        "error": {
                            "code": expected_code,
                            "message": exc.message,
                            "details": None,
                        }
                    },
                )

    def test_handles_drf_not_found(self) -> None:
        response = custom_exception_handler(NotFound("Resource missing."), {})
        self.assertIsNotNone(response)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(
            response.data,
            {
                "error": {
                    "code": "not_found",
                    "message": "Resource missing.",
                    "details": None,
                }
            },
        )

    def test_handles_drf_field_validation_error(self) -> None:
        exc = ValidationError({"phone": ["Invalid phone number."]})
        response = custom_exception_handler(exc, {})
        self.assertIsNotNone(response)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["error"]["code"], "invalid")
        self.assertEqual(response.data["error"]["message"], "Validation failed.")
        self.assertIn("phone", response.data["error"]["details"])

    def test_handles_drf_list_validation_error(self) -> None:
        exc = ValidationError(["Invalid payload."])
        response = custom_exception_handler(exc, {})
        self.assertIsNotNone(response)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["error"]["message"], "Invalid payload.")
        self.assertEqual(len(response.data["error"]["details"]), 1)

    def test_returns_none_for_unhandled_exceptions(self) -> None:
        self.assertIsNone(custom_exception_handler(RuntimeError("boom"), {}))
