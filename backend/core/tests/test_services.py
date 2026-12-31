from datetime import datetime, timezone as dt_timezone

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone

from core.defaults import BUILTIN_TEMPLATES
from core.models import SessionEvent, Template, UserProfile
from core.services import merge_local_snapshot, seed_user_defaults

User = get_user_model()


class MergeLocalSnapshotTests(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(
            username="alice@example.com",
            email="alice@example.com",
        )
        seed_user_defaults(self.user)

    def test_empty_snapshot_returns_current_state(self):
        merged = merge_local_snapshot(self.user, {})

        self.assertEqual(merged["profile"].user, self.user)
        self.assertEqual(merged["templates"].count(), len(BUILTIN_TEMPLATES))
        self.assertEqual(merged["sessions"].count(), 0)

    def test_creates_profile_when_missing(self):
        user = User.objects.create_user(
            username="noprofile@example.com",
            email="noprofile@example.com",
        )

        merged = merge_local_snapshot(user, {"profile": {"focus_minutes": 40}})

        self.assertTrue(UserProfile.objects.filter(user=user).exists())
        self.assertEqual(merged["profile"].focus_minutes, 40)

    def test_equal_template_values_do_not_create_conflict_copy(self):
        merge_local_snapshot(
            self.user,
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
        )

        self.assertFalse(
            Template.objects.filter(user=self.user, label="Classic (local)").exists()
        )
        self.assertEqual(
            Template.objects.filter(user=self.user, label="Classic").count(),
            1,
        )

    def test_second_conflict_uses_numbered_local_suffix(self):
        Template.objects.create(
            user=self.user,
            label="Classic (local)",
            focus=10,
            short_break=2,
            long_break=8,
            cycle=3,
            is_builtin=False,
        )

        merge_local_snapshot(
            self.user,
            {
                "templates": {
                    "Classic": {
                        "focus": 99,
                        "short_break": 9,
                        "long_break": 19,
                        "cycle": 5,
                    }
                }
            },
        )

        conflict = Template.objects.get(user=self.user, label="Classic (local 2)")
        self.assertEqual(conflict.focus, 99)
        self.assertFalse(conflict.is_builtin)
        classic = Template.objects.get(user=self.user, label="Classic")
        self.assertEqual(classic.focus, 25)

    def test_new_custom_template_is_created(self):
        merge_local_snapshot(
            self.user,
            {
                "templates": {
                    "Side Project": {
                        "focus": 20,
                        "short_break": 5,
                        "long_break": 15,
                        "cycle": 4,
                    }
                }
            },
        )

        template = Template.objects.get(user=self.user, label="Side Project")
        self.assertFalse(template.is_builtin)
        self.assertEqual(template.focus, 20)

    def test_skips_existing_session_client_id(self):
        SessionEvent.objects.create(
            user=self.user,
            event_type=SessionEvent.EventType.COMPLETED,
            mode=SessionEvent.Mode.FOCUS,
            template_label="Classic",
            session_count=1,
            duration_seconds=1500,
            client_id="keep-1",
            occurred_at=datetime(2026, 6, 22, 10, 0, tzinfo=dt_timezone.utc),
        )

        merge_local_snapshot(
            self.user,
            {
                "sessions": [
                    {
                        "event_type": "stopped",
                        "mode": "focus",
                        "template_label": "Classic",
                        "session_count": 1,
                        "duration_seconds": 12,
                        "client_id": "keep-1",
                        "occurred_at": datetime(
                            2026, 6, 22, 11, 0, tzinfo=dt_timezone.utc
                        ),
                    }
                ]
            },
        )

        event = SessionEvent.objects.get(user=self.user, client_id="keep-1")
        self.assertEqual(event.event_type, SessionEvent.EventType.COMPLETED)
        self.assertEqual(event.duration_seconds, 1500)
        self.assertEqual(SessionEvent.objects.filter(user=self.user).count(), 1)

    def test_makes_naive_datetimes_aware(self):
        naive = datetime(2026, 6, 22, 10, 0)

        merge_local_snapshot(
            self.user,
            {
                "sessions": [
                    {
                        "event_type": "completed",
                        "mode": "focus",
                        "template_label": "Classic",
                        "session_count": 1,
                        "duration_seconds": 1500,
                        "client_id": "naive-1",
                        "occurred_at": naive,
                        "started_at": naive,
                    }
                ]
            },
        )

        event = SessionEvent.objects.get(user=self.user, client_id="naive-1")
        self.assertTrue(timezone.is_aware(event.occurred_at))
        self.assertTrue(timezone.is_aware(event.started_at))

    def test_same_client_id_is_isolated_per_user(self):
        other = User.objects.create_user(
            username="other@example.com",
            email="other@example.com",
        )
        seed_user_defaults(other)
        payload = {
            "sessions": [
                {
                    "event_type": "completed",
                    "mode": "focus",
                    "template_label": "Classic",
                    "session_count": 1,
                    "duration_seconds": 1500,
                    "client_id": "shared-sync",
                    "occurred_at": datetime(2026, 6, 22, 10, 0, tzinfo=dt_timezone.utc),
                }
            ]
        }

        merge_local_snapshot(self.user, payload)
        merge_local_snapshot(other, payload)

        self.assertEqual(
            SessionEvent.objects.filter(client_id="shared-sync").count(),
            2,
        )
