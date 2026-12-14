"""Local stand-in for the OpenAI Responses API used only to record the archive demo.

The real client, Celery task, and Insights UI run unchanged. This process answers
POST /v1/responses with a stats-grounded JSON insight after a short delay so the
generating state is visible. It does not call OpenAI.
"""

from __future__ import annotations

import json
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


DELAY_SECONDS = 5


def _as_stats(payload: dict) -> dict:
    raw = payload.get("input")
    if isinstance(raw, str):
        try:
            parsed = json.loads(raw)
        except json.JSONDecodeError:
            return {}
        return parsed if isinstance(parsed, dict) else {}
    if isinstance(raw, dict):
        return raw
    return {}


def _pct(rate) -> str:
    if rate is None:
        return "n/a"
    return f"{round(float(rate) * 100)}%"


def _hour_label(hour: int) -> str:
    suffix = "am" if hour < 12 else "pm"
    display = hour % 12 or 12
    return f"{display}{suffix}"


def build_insight(stats: dict) -> dict:
    counts = stats.get("session_counts") or {}
    focus_completed = int(counts.get("focus_completed") or 0)
    focus_total = int(counts.get("focus_total") or 0)
    skipped = int(counts.get("skipped") or 0)
    stopped = int(counts.get("stopped") or 0)
    completion = _pct(stats.get("completion_rate"))
    templates = list(stats.get("by_template") or [])
    tags = [row for row in (stats.get("by_tag") or []) if row.get("tag")]
    hours = list(stats.get("abandonment_by_hour") or [])
    pauses = stats.get("pause_behavior") or {}
    streaks = stats.get("streaks") or {}
    range_key = stats.get("range_key") or "this range"

    ranked_templates = sorted(
        templates,
        key=lambda row: (row.get("completion_rate") or 0, row.get("completed") or 0),
        reverse=True,
    )
    top_template = ranked_templates[0] if ranked_templates else None
    top_tag = max(tags, key=lambda row: row.get("completed") or 0, default=None)
    abandoned_hours = [row for row in hours if (row.get("abandoned") or 0) > 0]
    worst_hour = max(
        abandoned_hours,
        key=lambda row: (row.get("abandonment_rate") or 0, row.get("abandoned") or 0),
        default=None,
    )

    template_name = (top_template or {}).get("template_label") or "your main template"
    template_rate = _pct((top_template or {}).get("completion_rate"))
    tag_name = (top_tag or {}).get("tag")
    current_streak = streaks.get("current") or 0

    summary = (
        f"In the {range_key} window you finished {focus_completed} of {focus_total} focus sessions, "
        f"and {completion} of everything you logged reached a completed outcome. "
        f"{template_name} is the strongest preset in this sample ({template_rate} completed). "
    )
    if tag_name:
        summary += (
            f"Most of that finished work is tagged {tag_name}, so the pattern is concentrated "
            f"rather than spread evenly across every kind of task."
        )
    else:
        summary += "Tags are sparse, so the habit signal is clearer than the task-type signal."

    patterns = [
        {
            "title": "Finished focus clusters on one preset",
            "evidence": (
                f"{template_name} accounts for the highest completion rate "
                f"({template_rate}) among {len(templates) or 'the'} logged templates, "
                f"with {focus_completed} focus sessions completed overall."
            ),
            "confidence": "high" if focus_completed >= 10 else "medium",
        }
    ]
    if tag_name:
        patterns.append(
            {
                "title": f"{tag_name} carries the finished work",
                "evidence": (
                    f"The {tag_name} tag has {top_tag.get('completed')} completed segments "
                    f"out of {top_tag.get('total')} tagged {tag_name} "
                    f"({_pct(top_tag.get('completion_rate'))})."
                ),
                "confidence": "medium",
            }
        )
    if worst_hour is not None:
        patterns.append(
            {
                "title": "Drop-offs bunch at a particular hour",
                "evidence": (
                    f"At {_hour_label(int(worst_hour['hour']))}, "
                    f"{worst_hour.get('abandoned')} of {worst_hour.get('total')} focus segments "
                    f"were skipped or stopped ({_pct(worst_hour.get('abandonment_rate'))})."
                ),
                "confidence": "medium" if (worst_hour.get("total") or 0) >= 2 else "low",
            }
        )
    mean_pauses = pauses.get("mean_pause_count")
    if mean_pauses:
        patterns.append(
            {
                "title": "Pauses are occasional, not constant",
                "evidence": (
                    f"Focus segments average {mean_pauses} pauses. "
                    f"Skipped segments: {skipped}. Stopped segments: {stopped}."
                ),
                "confidence": "low",
            }
        )

    recommendations = []
    for row in ranked_templates[:3]:
        label = row.get("template_label") or "Template"
        recommendations.append(
            {
                "template_label": label,
                "reason": (
                    f"{label} shows {row.get('completed')} completed of {row.get('total')} "
                    f"segments ({_pct(row.get('completion_rate'))}) in this range."
                ),
                "suggested_experiment": (
                    f"Use {label} for your next three deep-work blocks and log a tag every time, "
                    f"then compare completion against this {range_key} baseline."
                ),
            }
        )
    if not recommendations:
        recommendations.append(
            {
                "template_label": "Classic",
                "reason": "There is not enough per-template data to prefer a preset yet.",
                "suggested_experiment": "Run ten Classic focus sessions this week and generate again.",
            }
        )

    warnings = []
    if focus_completed < 30:
        warnings.append(
            f"Sample is still modest ({focus_completed} completed focus sessions). "
            "Treat hour-of-day patterns as hints, not rules."
        )
    if skipped + stopped == 0:
        warnings.append("Almost nothing was skipped or stopped, so abandonment patterns are weak.")
    if not warnings:
        warnings.append("Stats are aggregated; a single unusual day can move a small-range rate.")

    steps = [
        f"Protect a daily {template_name} block before opening anything tagged as admin or email.",
        "When a focus segment starts after the hour that usually drops off, set a smaller preset instead of pushing through.",
        "Keep the sticky tag on every segment this week so the next insight can compare tags with more confidence.",
    ]
    if current_streak:
        steps.append(
            f"You are on a {current_streak}-day streak of completed focus. Try to extend it by one more day."
        )

    return {
        "summary": summary.strip(),
        "patterns": patterns[:4],
        "template_recommendations": recommendations,
        "warnings": warnings,
        "next_steps": steps[:5],
    }


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(raw.decode("utf-8"))
        except json.JSONDecodeError:
            payload = {}

        stats = _as_stats(payload if isinstance(payload, dict) else {})
        insight = build_insight(stats)
        time.sleep(DELAY_SECONDS)
        body = {
            "id": "resp_archive_demo",
            "object": "response",
            "created_at": time.time(),
            "status": "completed",
            "model": payload.get("model") if isinstance(payload, dict) else "gpt-4o-mini",
            "output": [
                {
                    "id": "msg_archive_demo",
                    "type": "message",
                    "status": "completed",
                    "role": "assistant",
                    "content": [
                        {
                            "type": "output_text",
                            "text": json.dumps(insight),
                            "annotations": [],
                        }
                    ],
                }
            ],
            "parallel_tool_calls": True,
            "tool_choice": "none",
            "tools": [],
            "error": None,
            "incomplete_details": None,
            "usage": {
                "input_tokens": 900,
                "input_tokens_details": {
                    "cache_write_tokens": 0,
                    "cached_tokens": 0,
                },
                "output_tokens": 420,
                "output_tokens_details": {"reasoning_tokens": 0},
                "total_tokens": 1320,
            },
        }
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def log_message(self, fmt: str, *args) -> None:
        print(f"[openai-mock] {self.address_string()} {fmt % args}", flush=True)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
    print("openai mock listening on http://127.0.0.1:8765/v1/responses", flush=True)
    server.serve_forever()
