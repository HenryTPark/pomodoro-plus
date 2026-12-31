from datetime import datetime, timezone as dt_timezone

from django.contrib.auth import get_user_model
from django.test import TestCase, TransactionTestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APIClient

from core.defaults import BUILTIN_TEMPLATES
from core.models import SessionEvent, Template, UserProfile
from core.services import merge_local_snapshot, seed_user_defaults

User = get_user_model()


class ApiTestCase(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="alice@example.com",
            email="alice@example.com",
        )
        seed_user_defaults(self.user)
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)


class ProfileApiTests(ApiTestCase):
    def test_get_profile(self):
        response = self.client.get(reverse("profile"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["active_template_label"], "Classic")
        self.assertIsNone(response.data["active_tag"])
        self.assertEqual(response.data["theme"], "dark")
        self.assertEqual(response.data["timezone"], "UTC")

    def test_put_profile(self):
        response = self.client.put(
            reverse("profile"),
            {
                "focus_minutes": 30,
                "break_minutes": 6,
                "long_break_minutes": 20,
                "cycle": 3,
                "active_template_label": "Classic",
                "active_tag": "Deep Work",
                "theme": "light",
                "sound_enabled": False,
                "timezone": "America/Los_Angeles",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile = UserProfile.objects.get(user=self.user)
        self.assertEqual(profile.focus_minutes, 30)
        self.assertEqual(profile.active_tag, "Deep Work")
        self.assertEqual(profile.theme, "light")
        self.assertFalse(profile.sound_enabled)
        self.assertEqual(profile.timezone, "America/Los_Angeles")

    def test_put_profile_rejects_invalid_timezone(self):
        response = self.client.put(
            reverse("profile"),
            {
                "focus_minutes": 25,
                "break_minutes": 5,
                "long_break_minutes": 15,
                "cycle": 4,
                "active_template_label": "Classic",
                "active_tag": None,
                "theme": "dark",
                "sound_enabled": True,
                "timezone": "Not/A_Timezone",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("timezone", response.data)
        profile = UserProfile.objects.get(user=self.user)
        self.assertEqual(profile.timezone, "UTC")

    def test_put_profile_normalizes_blank_active_tag_to_null(self):
        response = self.client.put(
            reverse("profile"),
            {
                "focus_minutes": 25,
                "break_minutes": 5,
                "long_break_minutes": 15,
                "cycle": 4,
                "active_template_label": "Classic",
                "active_tag": "   ",
                "theme": "dark",
                "sound_enabled": True,
                "timezone": "UTC",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile = UserProfile.objects.get(user=self.user)
        self.assertIsNone(profile.active_tag)
        self.assertIsNone(response.data["active_tag"])

    def test_put_profile_requires_full_payload(self):
        response = self.client.put(
            reverse("profile"),
            {"focus_minutes": 40},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        profile = UserProfile.objects.get(user=self.user)
        self.assertEqual(profile.focus_minutes, 25)

    def test_put_profile_rejects_zero_durations(self):
        response = self.client.put(
            reverse("profile"),
            {
                "focus_minutes": 0,
                "break_minutes": 5,
                "long_break_minutes": 15,
                "cycle": 4,
                "active_template_label": "Classic",
                "active_tag": None,
                "theme": "dark",
                "sound_enabled": True,
                "timezone": "UTC",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("focus_minutes", response.data)


class TemplateApiTests(ApiTestCase):
    def test_list_templates_includes_builtins(self):
        response = self.client.get(reverse("template-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), len(BUILTIN_TEMPLATES))

    def test_create_custom_template(self):
        response = self.client.post(
            reverse("template-list"),
            {
                "label": "Custom",
                "focus": 20,
                "short_break": 4,
                "long_break": 12,
                "cycle": 5,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        template = Template.objects.get(user=self.user, label="Custom")
        self.assertFalse(template.is_builtin)

    def test_create_duplicate_template_returns_400(self):
        payload = {
            "label": "Custom",
            "focus": 20,
            "short_break": 4,
            "long_break": 12,
            "cycle": 5,
        }
        first = self.client.post(reverse("template-list"), payload, format="json")
        second = self.client.post(reverse("template-list"), payload, format="json")

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Template.objects.filter(user=self.user, label="Custom").count(), 1)

    def test_create_template_rejects_zero_durations(self):
        response = self.client.post(
            reverse("template-list"),
            {
                "label": "Zero",
                "focus": 0,
                "short_break": 5,
                "long_break": 15,
                "cycle": 4,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("focus", response.data)

    def test_update_template_accepts_full_put_payload(self):
        created = self.client.post(
            reverse("template-list"),
            {
                "label": "Custom",
                "focus": 20,
                "short_break": 4,
                "long_break": 12,
                "cycle": 5,
            },
            format="json",
        )
        response = self.client.put(
            reverse("template-detail", args=[created.data["id"]]),
            {
                "label": "Custom",
                "focus": 30,
                "short_break": 6,
                "long_break": 18,
                "cycle": 3,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        template = Template.objects.get(pk=created.data["id"])
        self.assertEqual(template.focus, 30)

    def test_cannot_delete_builtin_template(self):
        template = Template.objects.get(user=self.user, label="Classic")

        response = self.client.delete(reverse("template-detail", args=[template.pk]))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(Template.objects.filter(pk=template.pk).exists())

    def test_cannot_rename_builtin_template(self):
        template = Template.objects.get(user=self.user, label="Deep Work")

        response = self.client.put(
            reverse("template-detail", args=[template.pk]),
            {
                "label": "Deep Work Renamed",
                "focus": template.focus,
                "short_break": template.short_break,
                "long_break": template.long_break,
                "cycle": template.cycle,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        template.refresh_from_db()
        self.assertEqual(template.label, "Deep Work")

    def test_templates_scoped_to_user(self):
        other = User.objects.create_user(username="other@example.com", email="other@example.com")
        seed_user_defaults(other)

        response = self.client.get(reverse("template-list"))

        labels = {item["label"] for item in response.data}
        self.assertIn("Classic", labels)
        self.assertEqual(len(labels), len(BUILTIN_TEMPLATES))


class SessionApiTests(ApiTestCase):
    def test_create_completed_session(self):
        response = self.client.post(
            reverse("session-list"),
            {
                "event_type": "completed",
                "mode": "focus",
                "template_label": "Classic",
                "session_count": 1,
                "duration_seconds": 1500,
                "client_id": "local-1",
                "occurred_at": "2026-06-22T10:00:00Z",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(SessionEvent.objects.filter(user=self.user).count(), 1)
        event = SessionEvent.objects.get(user=self.user, client_id="local-1")
        self.assertIsNone(event.tag)
        self.assertIsNone(response.data["tag"])

        duplicate = self.client.post(
            reverse("session-list"),
            {
                "event_type": "completed",
                "mode": "focus",
                "template_label": "Classic",
                "session_count": 1,
                "duration_seconds": 1500,
                "client_id": "local-1",
                "occurred_at": "2026-06-22T10:00:00Z",
            },
            format="json",
        )
        self.assertEqual(duplicate.status_code, status.HTTP_200_OK)
        self.assertEqual(SessionEvent.objects.filter(user=self.user).count(), 1)
        self.assertEqual(duplicate.data["client_id"], "local-1")

    def test_create_session_with_tag(self):
        response = self.client.post(
            reverse("session-list"),
            {
                "event_type": "completed",
                "mode": "break",
                "template_label": "Classic",
                "tag": "Deep Work",
                "session_count": 1,
                "duration_seconds": 300,
                "client_id": "tagged-session-1",
                "occurred_at": "2026-06-22T10:05:00Z",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        event = SessionEvent.objects.get(user=self.user, client_id="tagged-session-1")
        self.assertEqual(event.tag, "Deep Work")
        self.assertEqual(response.data["tag"], "Deep Work")

    def test_create_stopped_session_with_unified_fields(self):
        response = self.client.post(
            reverse("session-list"),
            {
                "event_type": "stopped",
                "mode": "focus",
                "template_label": "Classic",
                "session_count": 1,
                "duration_seconds": 420,
                "extension_count": 2,
                "minutes_extended": 10,
                "planned_seconds": 1500,
                "pause_count": 1,
                "paused_seconds": 30,
                "started_at": "2026-06-22T09:50:00Z",
                "template_snapshot": {
                    "focusMinutes": 25,
                    "breakMinutes": 5,
                    "longBreakMinutes": 15,
                    "cycle": 4,
                },
                "client_id": "stopped-1",
                "occurred_at": "2026-06-22T10:00:00Z",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        event = SessionEvent.objects.get(user=self.user, client_id="stopped-1")
        self.assertEqual(event.event_type, SessionEvent.EventType.STOPPED)
        self.assertEqual(event.extension_count, 2)
        self.assertEqual(event.minutes_extended, 10)
        self.assertEqual(event.planned_seconds, 1500)
        self.assertEqual(event.pause_count, 1)
        self.assertEqual(event.paused_seconds, 30)
        self.assertEqual(event.started_at, datetime(2026, 6, 22, 9, 50, tzinfo=dt_timezone.utc))
        self.assertEqual(
            event.template_snapshot,
            {
                "focusMinutes": 25,
                "breakMinutes": 5,
                "longBreakMinutes": 15,
                "cycle": 4,
            },
        )
        self.assertEqual(response.data["event_type"], "stopped")
        self.assertEqual(response.data["extension_count"], 2)
        self.assertEqual(response.data["planned_seconds"], 1500)

    def test_stopped_session_requires_duration_seconds(self):
        response = self.client.post(
            reverse("session-list"),
            {
                "event_type": "stopped",
                "mode": "focus",
                "template_label": "Classic",
                "session_count": 1,
                "client_id": "stopped-no-duration",
                "occurred_at": "2026-06-22T10:00:00Z",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("duration_seconds", response.data)

    def test_filter_sessions_by_event_type(self):
        SessionEvent.objects.create(
            user=self.user,
            event_type=SessionEvent.EventType.COMPLETED,
            mode=SessionEvent.Mode.FOCUS,
            template_label="Classic",
            session_count=1,
            duration_seconds=1500,
            client_id="completed-1",
            occurred_at=datetime(2026, 6, 22, 10, 0, tzinfo=dt_timezone.utc),
        )
        SessionEvent.objects.create(
            user=self.user,
            event_type=SessionEvent.EventType.SKIPPED,
            mode=SessionEvent.Mode.BREAK,
            template_label="Classic",
            session_count=1,
            duration_seconds=300,
            client_id="skipped-1",
            occurred_at=datetime(2026, 6, 22, 11, 0, tzinfo=dt_timezone.utc),
        )

        response = self.client.get(reverse("session-list"), {"event_type": "completed"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]["event_type"], "completed")


class SyncApiTests(ApiTestCase):
    def test_sync_merges_profile_templates_and_sessions(self):
        response = self.client.post(
            reverse("sync"),
            {
                "profile": {
                    "focus_minutes": 30,
                    "theme": "system",
                    "active_tag": "Deep Work",
                    "timezone": "America/New_York",
                },
                "templates": {
                    "Side Project": {
                        "focus": 20,
                        "short_break": 5,
                        "long_break": 15,
                        "cycle": 4,
                    }
                },
                "sessions": [
                    {
                        "event_type": "completed",
                        "mode": "focus",
                        "template_label": "Classic",
                        "tag": "Deep Work",
                        "session_count": 1,
                        "duration_seconds": 1500,
                        "client_id": "sync-1",
                        "occurred_at": "2026-06-22T10:00:00Z",
                    }
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile = UserProfile.objects.get(user=self.user)
        self.assertEqual(profile.focus_minutes, 30)
        self.assertEqual(profile.theme, "system")
        self.assertEqual(profile.active_tag, "Deep Work")
        self.assertEqual(profile.timezone, "America/New_York")
        self.assertTrue(Template.objects.filter(user=self.user, label="Side Project").exists())
        self.assertEqual(SessionEvent.objects.filter(user=self.user).count(), 1)
        event = SessionEvent.objects.get(user=self.user, client_id="sync-1")
        self.assertEqual(event.tag, "Deep Work")
        self.assertEqual(response.data["profile"]["active_tag"], "Deep Work")
        self.assertEqual(response.data["profile"]["timezone"], "America/New_York")
        synced = next(s for s in response.data["sessions"] if s["client_id"] == "sync-1")
        self.assertEqual(synced["tag"], "Deep Work")
        self.assertIn("profile", response.data)
        self.assertIn("templates", response.data)
        self.assertIn("sessions", response.data)

    def test_sync_defaults_missing_tag_fields_to_null(self):
        response = self.client.post(
            reverse("sync"),
            {
                "profile": {
                    "focus_minutes": 30,
                },
                "sessions": [
                    {
                        "event_type": "completed",
                        "mode": "longBreak",
                        "template_label": "Classic",
                        "session_count": 4,
                        "duration_seconds": 900,
                        "client_id": "sync-no-tag",
                        "occurred_at": "2026-06-22T10:00:00Z",
                    }
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile = UserProfile.objects.get(user=self.user)
        self.assertIsNone(profile.active_tag)
        event = SessionEvent.objects.get(user=self.user, client_id="sync-no-tag")
        self.assertIsNone(event.tag)
        synced = next(s for s in response.data["sessions"] if s["client_id"] == "sync-no-tag")
        self.assertIsNone(synced["tag"])

    def test_sync_dedups_sessions_by_client_id(self):
        payload = {
            "sessions": [
                {
                    "event_type": "completed",
                    "mode": "focus",
                    "template_label": "Classic",
                    "session_count": 1,
                    "duration_seconds": 1500,
                    "client_id": "dup-1",
                    "occurred_at": "2026-06-22T10:00:00Z",
                }
            ]
        }

        self.client.post(reverse("sync"), payload, format="json")
        self.client.post(reverse("sync"), payload, format="json")

        self.assertEqual(SessionEvent.objects.filter(user=self.user, client_id="dup-1").count(), 1)

    def test_sync_creates_stopped_session_with_unified_fields(self):
        response = self.client.post(
            reverse("sync"),
            {
                "sessions": [
                    {
                        "event_type": "stopped",
                        "mode": "focus",
                        "template_label": "Classic",
                        "session_count": 1,
                        "duration_seconds": 420,
                        "extension_count": 2,
                        "minutes_extended": 10,
                        "planned_seconds": 1500,
                        "pause_count": 1,
                        "paused_seconds": 30,
                        "started_at": "2026-06-22T09:50:00Z",
                        "template_snapshot": {
                            "focusMinutes": 25,
                            "breakMinutes": 5,
                            "longBreakMinutes": 15,
                            "cycle": 4,
                        },
                        "client_id": "sync-stopped-1",
                        "occurred_at": "2026-06-22T10:00:00Z",
                    }
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        event = SessionEvent.objects.get(user=self.user, client_id="sync-stopped-1")
        self.assertEqual(event.event_type, SessionEvent.EventType.STOPPED)
        self.assertEqual(event.extension_count, 2)
        self.assertEqual(event.minutes_extended, 10)
        self.assertEqual(event.planned_seconds, 1500)
        self.assertEqual(event.pause_count, 1)
        self.assertEqual(event.paused_seconds, 30)
        self.assertEqual(event.started_at, datetime(2026, 6, 22, 9, 50, tzinfo=dt_timezone.utc))
        self.assertEqual(
            event.template_snapshot,
            {
                "focusMinutes": 25,
                "breakMinutes": 5,
                "longBreakMinutes": 15,
                "cycle": 4,
            },
        )
        synced = next(s for s in response.data["sessions"] if s["client_id"] == "sync-stopped-1")
        self.assertEqual(synced["event_type"], "stopped")
        self.assertEqual(synced["extension_count"], 2)
        self.assertEqual(synced["paused_seconds"], 30)

    def test_sync_keeps_remote_template_on_label_conflict(self):
        classic = Template.objects.get(user=self.user, label="Classic")

        merge_local_snapshot(
            self.user,
            {
                "templates": {
                    "Classic": {
                        "focus": 99,
                        "short_break": 99,
                        "long_break": 99,
                        "cycle": 99,
                    }
                }
            },
        )

        classic.refresh_from_db()
        self.assertEqual(classic.focus, 25)
        conflict = Template.objects.get(user=self.user, label="Classic (local)")
        self.assertEqual(conflict.focus, 99)


class PermissionTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_profile_requires_authentication(self):
        response = self.client.get(reverse("profile"))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_sync_requires_authentication(self):
        response = self.client.post(reverse("sync"), {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_templates_require_authentication(self):
        response = self.client.get(reverse("template-list"))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_sessions_require_authentication(self):
        response = self.client.get(reverse("session-list"))
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_cannot_access_other_users_template(self):
        owner = User.objects.create_user(username="owner@example.com", email="owner@example.com")
        other = User.objects.create_user(username="other@example.com", email="other@example.com")
        seed_user_defaults(owner)
        seed_user_defaults(other)

        template = Template.objects.get(user=owner, label="Classic")
        self.client.force_authenticate(user=other)

        response = self.client.get(reverse("template-detail", args=[template.pk]))
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_profile_put_requires_authentication(self):
        response = self.client.put(reverse("profile"), {}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_template_create_requires_authentication(self):
        response = self.client.post(
            reverse("template-list"),
            {
                "label": "Custom",
                "focus": 20,
                "short_break": 4,
                "long_break": 12,
                "cycle": 5,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_session_create_requires_authentication(self):
        response = self.client.post(
            reverse("session-list"),
            {
                "event_type": "completed",
                "mode": "focus",
                "template_label": "Classic",
                "session_count": 1,
                "duration_seconds": 1500,
                "client_id": "anon-1",
                "occurred_at": "2026-06-22T10:00:00Z",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_cannot_update_or_delete_other_users_template(self):
        owner = User.objects.create_user(username="owner2@example.com", email="owner2@example.com")
        other = User.objects.create_user(username="other2@example.com", email="other2@example.com")
        seed_user_defaults(owner)
        seed_user_defaults(other)
        template = Template.objects.create(
            user=owner,
            label="Secret",
            focus=20,
            short_break=4,
            long_break=12,
            cycle=3,
        )
        self.client.force_authenticate(user=other)

        update = self.client.patch(
            reverse("template-detail", args=[template.pk]),
            {"focus": 99},
            format="json",
        )
        delete = self.client.delete(reverse("template-detail", args=[template.pk]))

        self.assertEqual(update.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(delete.status_code, status.HTTP_404_NOT_FOUND)
        template.refresh_from_db()
        self.assertEqual(template.focus, 20)


class ProfileApiEdgeTests(ApiTestCase):
    def test_get_profile_seeds_defaults_when_missing(self):
        user = User.objects.create_user(
            username="fresh@example.com",
            email="fresh@example.com",
        )
        self.client.force_authenticate(user=user)

        response = self.client.get(reverse("profile"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(UserProfile.objects.filter(user=user).exists())
        self.assertEqual(response.data["active_template_label"], "Classic")
        self.assertEqual(response.data["focus_minutes"], 25)

    def test_put_profile_rejects_invalid_theme(self):
        response = self.client.put(
            reverse("profile"),
            {
                "focus_minutes": 25,
                "break_minutes": 5,
                "long_break_minutes": 15,
                "cycle": 4,
                "active_template_label": "Classic",
                "active_tag": None,
                "theme": "neon",
                "sound_enabled": True,
                "timezone": "UTC",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("theme", response.data)

    def test_put_profile_rejects_negative_focus_minutes(self):
        response = self.client.put(
            reverse("profile"),
            {
                "focus_minutes": -1,
                "break_minutes": 5,
                "long_break_minutes": 15,
                "cycle": 4,
                "active_template_label": "Classic",
                "active_tag": None,
                "theme": "dark",
                "sound_enabled": True,
                "timezone": "UTC",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("focus_minutes", response.data)
        profile = UserProfile.objects.get(user=self.user)
        self.assertEqual(profile.focus_minutes, 25)

    def test_put_profile_omitted_fields_return_400(self):
        response = self.client.put(
            reverse("profile"),
            {"focus_minutes": 30},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        profile = UserProfile.objects.get(user=self.user)
        self.assertEqual(profile.focus_minutes, 25)
        self.assertEqual(profile.break_minutes, 5)
        self.assertEqual(profile.theme, "dark")


class TemplateApiEdgeTests(ApiTestCase):
    def test_update_custom_template(self):
        created = self.client.post(
            reverse("template-list"),
            {
                "label": "Custom",
                "focus": 20,
                "short_break": 4,
                "long_break": 12,
                "cycle": 5,
            },
            format="json",
        )
        template_id = created.data["id"]

        response = self.client.patch(
            reverse("template-detail", args=[template_id]),
            {"focus": 22, "cycle": 3},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        template = Template.objects.get(pk=template_id)
        self.assertEqual(template.focus, 22)
        self.assertEqual(template.cycle, 3)
        self.assertEqual(template.label, "Custom")

    def test_cannot_rename_builtin_template(self):
        template = Template.objects.get(user=self.user, label="Classic")

        response = self.client.patch(
            reverse("template-detail", args=[template.pk]),
            {"label": "Classic Plus"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        template.refresh_from_db()
        self.assertEqual(template.label, "Classic")

    def test_can_update_builtin_durations(self):
        template = Template.objects.get(user=self.user, label="Classic")

        response = self.client.patch(
            reverse("template-detail", args=[template.pk]),
            {"focus": 30, "short_break": 6},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        template.refresh_from_db()
        self.assertEqual(template.focus, 30)
        self.assertEqual(template.short_break, 6)
        self.assertTrue(template.is_builtin)
        self.assertEqual(template.label, "Classic")

    def test_delete_custom_template(self):
        created = self.client.post(
            reverse("template-list"),
            {
                "label": "Disposable",
                "focus": 20,
                "short_break": 4,
                "long_break": 12,
                "cycle": 5,
            },
            format="json",
        )

        response = self.client.delete(
            reverse("template-detail", args=[created.data["id"]])
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            Template.objects.filter(user=self.user, label="Disposable").exists()
        )

    def test_create_rejects_negative_focus(self):
        response = self.client.post(
            reverse("template-list"),
            {
                "label": "Negative",
                "focus": -1,
                "short_break": 5,
                "long_break": 15,
                "cycle": 4,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("focus", response.data)


class SessionApiEdgeTests(ApiTestCase):
    def _payload(self, **overrides):
        payload = {
            "event_type": "completed",
            "mode": "focus",
            "template_label": "Classic",
            "session_count": 1,
            "duration_seconds": 1500,
            "client_id": "edge-1",
            "occurred_at": "2026-06-22T10:00:00Z",
        }
        payload.update(overrides)
        return payload

    def test_extended_session_requires_minutes_added(self):
        response = self.client.post(
            reverse("session-list"),
            self._payload(event_type="extended", duration_seconds=None, client_id="ext-missing"),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("minutes_added", response.data)

    def test_create_extended_session(self):
        response = self.client.post(
            reverse("session-list"),
            self._payload(
                event_type="extended",
                duration_seconds=None,
                minutes_added=5,
                client_id="ext-1",
            ),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        event = SessionEvent.objects.get(user=self.user, client_id="ext-1")
        self.assertEqual(event.minutes_added, 5)

    def test_sessions_are_scoped_to_user(self):
        other = User.objects.create_user(
            username="other-sessions@example.com",
            email="other-sessions@example.com",
        )
        SessionEvent.objects.create(
            user=other,
            event_type=SessionEvent.EventType.COMPLETED,
            mode=SessionEvent.Mode.FOCUS,
            template_label="Classic",
            session_count=1,
            duration_seconds=1500,
            client_id="other-session",
            occurred_at=datetime(2026, 6, 22, 10, 0, tzinfo=dt_timezone.utc),
        )
        self.client.post(
            reverse("session-list"),
            self._payload(client_id="mine-session"),
            format="json",
        )

        response = self.client.get(reverse("session-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        client_ids = {item["client_id"] for item in response.data}
        self.assertEqual(client_ids, {"mine-session"})

    def test_invalid_event_type_is_rejected(self):
        response = self.client.post(
            reverse("session-list"),
            self._payload(event_type="paused", client_id="bad-type"),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("event_type", response.data)

    def test_invalid_mode_is_rejected(self):
        response = self.client.post(
            reverse("session-list"),
            self._payload(mode="sprint", client_id="bad-mode"),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("mode", response.data)

    def test_blank_tag_is_normalized_to_null(self):
        response = self.client.post(
            reverse("session-list"),
            self._payload(tag="   ", client_id="blank-tag"),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        event = SessionEvent.objects.get(user=self.user, client_id="blank-tag")
        self.assertIsNone(event.tag)
        self.assertIsNone(response.data["tag"])

    def test_filter_unknown_event_type_returns_empty(self):
        self.client.post(
            reverse("session-list"),
            self._payload(client_id="filter-1"),
            format="json",
        )

        response = self.client.get(reverse("session-list"), {"event_type": "unknown"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_session_detail_is_not_exposed(self):
        created = self.client.post(
            reverse("session-list"),
            self._payload(client_id="detail-1"),
            format="json",
        )

        response = self.client.get(f"/api/sessions/{created.data['id']}/")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class SyncApiEdgeTests(ApiTestCase):
    def test_empty_sync_returns_current_snapshot(self):
        response = self.client.post(reverse("sync"), {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["profile"]["active_template_label"], "Classic")
        self.assertEqual(len(response.data["templates"]), len(BUILTIN_TEMPLATES))
        self.assertEqual(response.data["sessions"], [])

    def test_sync_rejects_invalid_timezone(self):
        response = self.client.post(
            reverse("sync"),
            {"profile": {"timezone": "Not/A_Timezone"}},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("timezone", response.data["profile"])

    def test_sync_rejects_invalid_theme(self):
        response = self.client.post(
            reverse("sync"),
            {"profile": {"theme": "neon"}},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("theme", response.data["profile"])

    def test_sync_rejects_zero_template_focus(self):
        response = self.client.post(
            reverse("sync"),
            {
                "templates": {
                    "Broken": {
                        "focus": 0,
                        "short_break": 5,
                        "long_break": 15,
                        "cycle": 4,
                    }
                }
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_sync_merges_preferences_and_settings(self):
        response = self.client.post(
            reverse("sync"),
            {
                "profile": {
                    "break_minutes": 8,
                    "long_break_minutes": 18,
                    "cycle": 3,
                    "active_template_label": "Deep Work",
                    "theme": "light",
                    "sound_enabled": False,
                }
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile = UserProfile.objects.get(user=self.user)
        self.assertEqual(profile.break_minutes, 8)
        self.assertEqual(profile.long_break_minutes, 18)
        self.assertEqual(profile.cycle, 3)
        self.assertEqual(profile.active_template_label, "Deep Work")
        self.assertEqual(profile.theme, "light")
        self.assertFalse(profile.sound_enabled)

    def test_sync_normalizes_blank_tags(self):
        response = self.client.post(
            reverse("sync"),
            {
                "profile": {"active_tag": "   "},
                "sessions": [
                    {
                        "event_type": "completed",
                        "mode": "focus",
                        "template_label": "Classic",
                        "tag": "  ",
                        "session_count": 1,
                        "duration_seconds": 1500,
                        "client_id": "sync-blank-tag",
                        "occurred_at": "2026-06-22T10:00:00Z",
                    }
                ],
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        profile = UserProfile.objects.get(user=self.user)
        self.assertIsNone(profile.active_tag)
        event = SessionEvent.objects.get(user=self.user, client_id="sync-blank-tag")
        self.assertIsNone(event.tag)

    def test_sync_dedups_duplicate_client_ids_in_one_payload(self):
        session = {
            "event_type": "completed",
            "mode": "focus",
            "template_label": "Classic",
            "session_count": 1,
            "duration_seconds": 1500,
            "client_id": "same-payload",
            "occurred_at": "2026-06-22T10:00:00Z",
        }

        response = self.client.post(
            reverse("sync"),
            {"sessions": [session, session]},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            SessionEvent.objects.filter(user=self.user, client_id="same-payload").count(),
            1,
        )

    def test_sync_does_not_overwrite_existing_session(self):
        SessionEvent.objects.create(
            user=self.user,
            event_type=SessionEvent.EventType.COMPLETED,
            mode=SessionEvent.Mode.FOCUS,
            template_label="Classic",
            session_count=1,
            duration_seconds=1500,
            client_id="immutable-1",
            occurred_at=datetime(2026, 6, 22, 10, 0, tzinfo=dt_timezone.utc),
        )

        response = self.client.post(
            reverse("sync"),
            {
                "sessions": [
                    {
                        "event_type": "stopped",
                        "mode": "break",
                        "template_label": "Classic",
                        "session_count": 1,
                        "duration_seconds": 12,
                        "client_id": "immutable-1",
                        "occurred_at": "2026-06-22T11:00:00Z",
                    }
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        event = SessionEvent.objects.get(user=self.user, client_id="immutable-1")
        self.assertEqual(event.event_type, SessionEvent.EventType.COMPLETED)
        self.assertEqual(event.duration_seconds, 1500)

    def test_sync_rejects_missing_session_client_id(self):
        response = self.client.post(
            reverse("sync"),
            {
                "sessions": [
                    {
                        "event_type": "completed",
                        "mode": "focus",
                        "template_label": "Classic",
                        "session_count": 1,
                        "duration_seconds": 1500,
                        "occurred_at": "2026-06-22T10:00:00Z",
                    }
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_sync_creates_builtin_template_when_missing(self):
        Template.objects.filter(user=self.user, label="Animedoro").delete()

        response = self.client.post(
            reverse("sync"),
            {
                "templates": {
                    "Animedoro": {
                        "focus": 40,
                        "short_break": 20,
                        "long_break": 30,
                        "cycle": 3,
                    }
                }
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        template = Template.objects.get(user=self.user, label="Animedoro")
        self.assertTrue(template.is_builtin)

    def test_sync_equal_builtin_values_keep_single_template(self):
        response = self.client.post(
            reverse("sync"),
            {
                "templates": {
                    "Classic": {
                        "focus": 25,
                        "short_break": 5,
                        "long_break": 15,
                        "cycle": 4,
                    }
                }
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            Template.objects.filter(user=self.user, label="Classic").count(),
            1,
        )
        self.assertFalse(
            Template.objects.filter(user=self.user, label="Classic (local)").exists()
        )

    def test_sync_rejects_invalid_session_mode(self):
        response = self.client.post(
            reverse("sync"),
            {
                "sessions": [
                    {
                        "event_type": "completed",
                        "mode": "sprint",
                        "template_label": "Classic",
                        "session_count": 1,
                        "duration_seconds": 1500,
                        "client_id": "bad-sync-mode",
                        "occurred_at": "2026-06-22T10:00:00Z",
                    }
                ]
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(
            SessionEvent.objects.filter(user=self.user, client_id="bad-sync-mode").exists()
        )


class DuplicateWriteApiTests(TransactionTestCase):
    """Duplicate POSTs are rejected or treated as idempotent retries."""

    def setUp(self):
        self.user = User.objects.create_user(
            username="dup@example.com",
            email="dup@example.com",
        )
        seed_user_defaults(self.user)
        self.client = APIClient()
        self.client.force_authenticate(user=self.user)

    def test_duplicate_template_label_does_not_create_second_row(self):
        response = self.client.post(
            reverse("template-list"),
            {
                "label": "Classic",
                "focus": 20,
                "short_break": 4,
                "long_break": 12,
                "cycle": 5,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            Template.objects.filter(user=self.user, label="Classic").count(),
            1,
        )
        classic = Template.objects.get(user=self.user, label="Classic")
        self.assertEqual(classic.focus, 25)

    def test_duplicate_session_client_id_does_not_create_second_row(self):
        payload = {
            "event_type": "completed",
            "mode": "focus",
            "template_label": "Classic",
            "session_count": 1,
            "duration_seconds": 1500,
            "client_id": "dup-session",
            "occurred_at": "2026-06-22T10:00:00Z",
        }
        first = self.client.post(reverse("session-list"), payload, format="json")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)

        duplicate = self.client.post(
            reverse("session-list"),
            {**payload, "duration_seconds": 12},
            format="json",
        )

        self.assertEqual(duplicate.status_code, status.HTTP_200_OK)
        self.assertEqual(duplicate.data["client_id"], "dup-session")
        events = SessionEvent.objects.filter(user=self.user, client_id="dup-session")
        self.assertEqual(events.count(), 1)
        self.assertEqual(events.get().duration_seconds, 1500)
