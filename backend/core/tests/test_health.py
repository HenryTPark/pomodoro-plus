from django.test import Client, TestCase
from django.urls import reverse
from rest_framework import status


class HealthCheckTests(TestCase):
    def setUp(self):
        self.client = Client()

    def test_health_returns_ok_without_authentication(self):
        response = self.client.get(reverse("health"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        payload = response.json()
        self.assertEqual(payload["status"], "ok")
        self.assertTrue(payload.get("csrfToken"))

    def test_health_sets_csrf_cookie(self):
        response = self.client.get(reverse("health"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn("csrftoken", response.cookies)
        self.assertTrue(response.cookies["csrftoken"].value)
