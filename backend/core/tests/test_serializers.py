from django.test import SimpleTestCase
from rest_framework.exceptions import ValidationError

from core.serializers import normalize_tag, validate_iana_timezone


class NormalizeTagTests(SimpleTestCase):
    def test_none_stays_none(self):
        self.assertIsNone(normalize_tag(None))

    def test_blank_and_whitespace_become_none(self):
        self.assertIsNone(normalize_tag(""))
        self.assertIsNone(normalize_tag("   "))

    def test_trims_and_preserves_case(self):
        self.assertEqual(normalize_tag("  Deep Work  "), "Deep Work")


class TimezoneValidationTests(SimpleTestCase):
    def test_accepts_iana_timezone(self):
        self.assertEqual(validate_iana_timezone("America/Los_Angeles"), "America/Los_Angeles")
        self.assertEqual(validate_iana_timezone("UTC"), "UTC")

    def test_rejects_unknown_timezone(self):
        with self.assertRaises(ValidationError):
            validate_iana_timezone("Not/A_Timezone")
