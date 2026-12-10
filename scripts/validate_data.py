#!/usr/bin/env python3
"""Validate and sort data/events.json and data/history.json."""
import json
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EVENTS_PATH = ROOT / "data" / "events.json"
HISTORY_PATH = ROOT / "data" / "history.json"
VALID_CATEGORIES = {"survey", "youtube", "quiz"}
REQUIRED_FIELDS = {
    "id",
    "title",
    "organizer",
    "organizerType",
    "category",
    "deadline",
    "prize",
    "summary",
    "applyUrl",
}


def validate_date(value: str, field: str, event_id: str) -> None:
    try:
        datetime.strptime(value, "%Y-%m-%d")
    except ValueError as exc:
        raise ValueError(f"[{event_id}] Invalid {field} '{value}' (expected YYYY-MM-DD)") from exc


def main() -> int:
    data = json.loads(EVENTS_PATH.read_text(encoding="utf-8"))
    events = data.get("events", [])
    seen_ids = set()
    seen_urls = set()

    for ev in events:
        ev_id = ev.get("id", "<missing>")
        missing = REQUIRED_FIELDS - set(ev.keys())
        if missing:
            raise ValueError(f"[{ev_id}] Missing required fields: {sorted(missing)}")
        if ev_id in seen_ids:
            raise ValueError(f"Duplicate event id: {ev_id}")
        seen_ids.add(ev_id)

        url = ev["applyUrl"].strip()
        if not url.startswith(("http://", "https://")):
            raise ValueError(f"[{ev_id}] Invalid applyUrl: {url}")
        if url in seen_urls:
            raise ValueError(f"[{ev_id}] Duplicate applyUrl: {url}")
        seen_urls.add(url)

        if ev["category"] not in VALID_CATEGORIES:
            raise ValueError(f"[{ev_id}] Invalid category: {ev['category']}")
        validate_date(ev["deadline"], "deadline", ev_id)
        if ev.get("startDate"):
            validate_date(ev["startDate"], "startDate", ev_id)
        if ev.get("announceDate"):
            validate_date(ev["announceDate"], "announceDate", ev_id)

    events.sort(key=lambda item: (item["deadline"], item["title"]))
    data["events"] = events
    EVENTS_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    history = json.loads(HISTORY_PATH.read_text(encoding="utf-8"))
    assert "reportedEvents" in history and "userApplied" in history, "Invalid history.json structure"

    hub_path = ROOT / "data" / "hub.json"
    if hub_path.exists():
        hub = json.loads(hub_path.read_text(encoding="utf-8"))
        for section in ("attend", "trials", "gov24", "refundSources"):
            assert isinstance(hub.get(section), list), f"Invalid hub.json section: {section}"
        for section in ("attend", "trials", "gov24"):
            for item in hub[section]:
                assert item.get("id") and item.get("title") and item.get("url"), f"Invalid {section} item: {item}"
                if item.get("deadline"):
                    validate_date(item["deadline"], "deadline", item["id"])

    candidates_path = ROOT / "data" / "candidates.json"
    if candidates_path.exists():
        cand_data = json.loads(candidates_path.read_text(encoding="utf-8"))
        assert isinstance(cand_data.get("candidates"), list), "Invalid candidates.json candidates list"
        assert isinstance(cand_data.get("snapshots"), dict), "Invalid candidates.json snapshots dict"

    print(f"OK: {len(events)} events validated and sorted by deadline.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
