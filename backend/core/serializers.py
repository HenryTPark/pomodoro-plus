from zoneinfo import available_timezones

from dj_rest_auth.serializers import UserDetailsSerializer
from rest_framework import serializers

from core.models import SessionEvent, Template, UserProfile

_AVAILABLE_TIMEZONES = available_timezones()


def normalize_tag(value: str | None) -> str | None:
    """Trim whitespace; empty → null; preserve case; max length enforced by field."""
    if value is None:
        return None
    trimmed = value.strip()
    return trimmed or None


def validate_iana_timezone(value: str) -> str:
    if value not in _AVAILABLE_TIMEZONES:
        raise serializers.ValidationError("Invalid IANA timezone.")
    return value


class UserSerializer(UserDetailsSerializer):
    """Session-auth user payload returned by login and /api/auth/user/."""

    class Meta(UserDetailsSerializer.Meta):
        fields = ("pk", "email", "first_name", "last_name")
        read_only_fields = fields


class UserProfileSerializer(serializers.ModelSerializer):
    focus_minutes = serializers.IntegerField(min_value=1)
    break_minutes = serializers.IntegerField(min_value=1)
    long_break_minutes = serializers.IntegerField(min_value=1)
    cycle = serializers.IntegerField(min_value=1)
    active_tag = serializers.CharField(
        max_length=50, required=True, allow_null=True, allow_blank=True
    )
    timezone = serializers.CharField(max_length=64, required=True)

    class Meta:
        model = UserProfile
        fields = (
            "focus_minutes",
            "break_minutes",
            "long_break_minutes",
            "cycle",
            "active_template_label",
            "active_tag",
            "theme",
            "sound_enabled",
            "timezone",
        )
        extra_kwargs = {
            "active_template_label": {"required": True},
            "theme": {"required": True},
            "sound_enabled": {"required": True},
        }

    def validate_active_tag(self, value: str | None) -> str | None:
        return normalize_tag(value)

    def validate_timezone(self, value: str) -> str:
        return validate_iana_timezone(value)


class TemplateSerializer(serializers.ModelSerializer):
    focus = serializers.IntegerField(min_value=1)
    short_break = serializers.IntegerField(min_value=1)
    long_break = serializers.IntegerField(min_value=1)
    cycle = serializers.IntegerField(min_value=1)

    class Meta:
        model = Template
        fields = (
            "id",
            "label",
            "focus",
            "short_break",
            "long_break",
            "cycle",
            "is_builtin",
        )
        read_only_fields = ("id", "is_builtin")

    def validate_label(self, value: str) -> str:
        if self.instance and self.instance.is_builtin and self.instance.label != value:
            raise serializers.ValidationError("Built-in template labels cannot be renamed.")

        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user is not None and getattr(user, "is_authenticated", False):
            duplicates = Template.objects.filter(user=user, label=value)
            if self.instance is not None:
                duplicates = duplicates.exclude(pk=self.instance.pk)
            if duplicates.exists():
                raise serializers.ValidationError(
                    "A template with this label already exists."
                )
        return value


class SessionEventSerializer(serializers.ModelSerializer):
    tag = serializers.CharField(
        max_length=50, required=False, allow_null=True, allow_blank=True
    )

    class Meta:
        model = SessionEvent
        fields = (
            "id",
            "event_type",
            "mode",
            "template_label",
            "tag",
            "session_count",
            "duration_seconds",
            "minutes_added",
            "extension_count",
            "minutes_extended",
            "planned_seconds",
            "pause_count",
            "paused_seconds",
            "started_at",
            "template_snapshot",
            "client_id",
            "occurred_at",
        )
        read_only_fields = ("id",)

    def validate_tag(self, value: str | None) -> str | None:
        return normalize_tag(value)

    def validate(self, attrs: dict) -> dict:
        event_type = attrs.get("event_type", getattr(self.instance, "event_type", None))
        duration_seconds = attrs.get(
            "duration_seconds",
            getattr(self.instance, "duration_seconds", None),
        )
        minutes_added = attrs.get(
            "minutes_added",
            getattr(self.instance, "minutes_added", None),
        )

        if event_type == SessionEvent.EventType.EXTENDED:
            if minutes_added is None:
                raise serializers.ValidationError(
                    {"minutes_added": "Required for extended sessions."}
                )
        elif duration_seconds is None:
            raise serializers.ValidationError(
                {"duration_seconds": f"Required for {event_type} sessions."}
            )

        return attrs


class SyncTemplateInputSerializer(serializers.Serializer):
    focus = serializers.IntegerField(min_value=1)
    short_break = serializers.IntegerField(min_value=1)
    long_break = serializers.IntegerField(min_value=1)
    cycle = serializers.IntegerField(min_value=1)


class SyncProfileInputSerializer(serializers.Serializer):
    focus_minutes = serializers.IntegerField(min_value=1, required=False)
    break_minutes = serializers.IntegerField(min_value=1, required=False)
    long_break_minutes = serializers.IntegerField(min_value=1, required=False)
    cycle = serializers.IntegerField(min_value=1, required=False)
    active_template_label = serializers.CharField(max_length=100, required=False)
    active_tag = serializers.CharField(
        max_length=50, required=False, allow_null=True, allow_blank=True
    )
    theme = serializers.ChoiceField(choices=UserProfile.Theme.choices, required=False)
    sound_enabled = serializers.BooleanField(required=False)
    timezone = serializers.CharField(max_length=64, required=False)

    def validate_active_tag(self, value: str | None) -> str | None:
        return normalize_tag(value)

    def validate_timezone(self, value: str) -> str:
        return validate_iana_timezone(value)


class SyncSessionInputSerializer(serializers.Serializer):
    event_type = serializers.ChoiceField(choices=SessionEvent.EventType.choices)
    mode = serializers.ChoiceField(choices=SessionEvent.Mode.choices)
    template_label = serializers.CharField(max_length=100)
    tag = serializers.CharField(
        max_length=50, required=False, allow_null=True, allow_blank=True
    )
    session_count = serializers.IntegerField(min_value=0)
    duration_seconds = serializers.IntegerField(min_value=0, required=False, allow_null=True)
    minutes_added = serializers.IntegerField(min_value=1, required=False, allow_null=True)
    extension_count = serializers.IntegerField(min_value=0, required=False, default=0)
    minutes_extended = serializers.IntegerField(min_value=0, required=False, default=0)
    planned_seconds = serializers.IntegerField(min_value=0, required=False, allow_null=True)
    pause_count = serializers.IntegerField(min_value=0, required=False, default=0)
    paused_seconds = serializers.IntegerField(min_value=0, required=False, default=0)
    started_at = serializers.DateTimeField(required=False, allow_null=True)
    template_snapshot = serializers.JSONField(required=False, allow_null=True)
    client_id = serializers.CharField(max_length=100)
    occurred_at = serializers.DateTimeField()

    def validate_tag(self, value: str | None) -> str | None:
        return normalize_tag(value)


class SyncInputSerializer(serializers.Serializer):
    profile = SyncProfileInputSerializer(required=False)
    templates = serializers.DictField(
        child=SyncTemplateInputSerializer(),
        required=False,
    )
    sessions = SyncSessionInputSerializer(many=True, required=False)


class SyncOutputSerializer(serializers.Serializer):
    profile = UserProfileSerializer()
    templates = TemplateSerializer(many=True)
    sessions = SessionEventSerializer(many=True)
