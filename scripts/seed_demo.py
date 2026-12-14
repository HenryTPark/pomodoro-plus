"""Seed local demo users and print session cookie keys for the archive capture."""

from __future__ import annotations

import json
import os
import sys
from datetime import timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")

import django

django.setup()

from django.contrib.auth import (  # noqa: E402
    BACKEND_SESSION_KEY,
    HASH_SESSION_KEY,
    SESSION_KEY,
    get_user_model,
)
from django.contrib.sessions.backends.db import SessionStore  # noqa: E402
from django.utils import timezone  # noqa: E402

from core.models import SessionEvent, UserProfile  # noqa: E402
from core.services import seed_user_defaults  # noqa: E402
from insights.models import InsightRequest  # noqa: E402

User = get_user_model()
OUT = ROOT / "scripts" / "demo-sessions.json"


def session_key_for(user) -> str:
    store = SessionStore()
    store[SESSION_KEY] = str(user.pk)
    store[BACKEND_SESSION_KEY] = "django.contrib.auth.backends.ModelBackend"
    store[HASH_SESSION_KEY] = user.get_session_auth_hash()
    store.save()
    return store.session_key


def ensure_user(email: str, first: str, last: str, theme: str = "dark"):
    user, created = User.objects.get_or_create(
        username=email,
        defaults={"email": email, "first_name": first, "last_name": last},
    )
    if created:
        user.set_unusable_password()
        user.save()
    user.first_name = first
    user.last_name = last
    user.email = email
    user.save(update_fields=["first_name", "last_name", "email"])
    seed_user_defaults(user)
    profile = UserProfile.objects.get(user=user)
    profile.theme = theme
    profile.sound_enabled = False
    profile.timezone = "America/Los_Angeles"
    profile.active_tag = "Writing"
    profile.save()
    return user


def wipe_sessions(user) -> None:
    SessionEvent.objects.filter(user=user).delete()
    InsightRequest.objects.filter(user=user).delete()


def add_event(user, *, prefix: str, index: int, **kwargs) -> None:
    defaults = {
        "user": user,
        "event_type": SessionEvent.EventType.COMPLETED,
        "mode": SessionEvent.Mode.FOCUS,
        "template_label": "Classic",
        "tag": "Writing",
        "session_count": 1,
        "duration_seconds": 1500,
        "planned_seconds": 1500,
        "pause_count": 0,
        "paused_seconds": 0,
        "extension_count": 0,
        "minutes_extended": 0,
        "client_id": f"{prefix}-{index}",
        "occurred_at": timezone.now(),
    }
    defaults.update(kwargs)
    occurred = defaults["occurred_at"]
    duration = defaults.get("duration_seconds") or 0
    defaults["started_at"] = occurred - timedelta(seconds=duration)
    defaults["template_snapshot"] = {
        "focus": 25 if defaults["template_label"] == "Classic" else 52,
        "short_break": 5,
        "long_break": 15,
        "cycle": 4,
    }
    SessionEvent.objects.create(**defaults)


def seed_rich(user, prefix: str) -> None:
    wipe_sessions(user)
    now = timezone.now()
    presets = [
        ("Classic", "Writing", 1500),
        ("Deep Work", "Algorithms", 3120),
        ("Quick Sprints", "Reading", 900),
        ("Classic", "Email", 1500),
    ]
    for index in range(16):
        label, tag, planned = presets[index % 4]
        days = index % 12
        pauses = 2 if tag == "Email" else (1 if index % 5 == 0 else 0)
        actual = planned if pauses == 0 else max(planned - 90, 60)
        add_event(
            user,
            prefix=prefix,
            index=index,
            template_label=label,
            tag=tag,
            session_count=(index % 4) + 1,
            duration_seconds=actual,
            planned_seconds=planned,
            pause_count=pauses,
            paused_seconds=pauses * 40,
            occurred_at=now - timedelta(days=days, hours=8 + (index % 7)),
        )
    for index, days in enumerate((1, 4, 9)):
        add_event(
            user,
            prefix=f"{prefix}-skip",
            index=index,
            event_type=SessionEvent.EventType.SKIPPED,
            template_label="Classic",
            tag="Email",
            duration_seconds=420,
            planned_seconds=1500,
            occurred_at=now - timedelta(days=days, hours=3),
        )
    for index, days in enumerate((0, 2, 5, 8)):
        add_event(
            user,
            prefix=f"{prefix}-break",
            index=index,
            mode=SessionEvent.Mode.BREAK,
            template_label="Classic",
            tag="Writing",
            duration_seconds=300,
            planned_seconds=300,
            occurred_at=now - timedelta(days=days, hours=7),
        )


def seed_sparse(user, prefix: str) -> None:
    wipe_sessions(user)
    now = timezone.now()
    for index in range(4):
        add_event(
            user,
            prefix=prefix,
            index=index,
            template_label="Classic",
            tag="Reading",
            duration_seconds=1500,
            planned_seconds=1500,
            occurred_at=now - timedelta(days=index + 1, hours=10),
        )


def seed() -> None:
    avery = ensure_user("avery@pomodoro.test", "Avery", "Chen")
    sparse = ensure_user("sparse@pomodoro.test", "Jordan", "Lee")
    film = ensure_user("film@pomodoro.test", "Avery", "Chen")
    seed_rich(avery, "avery")
    seed_sparse(sparse, "sparse")
    seed_rich(film, "film")
    payload = {
        "avery": session_key_for(avery),
        "sparse": session_key_for(sparse),
        "film": session_key_for(film),
    }
    OUT.write_text(json.dumps(payload, indent=2))
    print(json.dumps({key: f"{value[:6]}…" for key, value in payload.items()}))


def set_theme(email: str, theme: str) -> None:
    profile = UserProfile.objects.get(user__email=email)
    profile.theme = theme
    profile.save(update_fields=["theme"])
    print(f"{email} theme={theme}")


def clear_insights(email: str) -> None:
    deleted, _ = InsightRequest.objects.filter(user__email=email).delete()
    print(f"cleared insights for {email}: {deleted}")


if __name__ == "__main__":
    command = sys.argv[1] if len(sys.argv) > 1 else "seed"
    if command == "seed":
        seed()
    elif command == "theme":
        set_theme(sys.argv[2], sys.argv[3])
    elif command == "clear-insights":
        clear_insights(sys.argv[2])
    else:
        raise SystemExit(f"unknown command {command}")
