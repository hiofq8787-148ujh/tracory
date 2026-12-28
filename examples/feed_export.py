"""A file connector for Research Routes. No network, account or external package."""
from pathlib import Path
from tempfile import NamedTemporaryFile
from datetime import datetime, timezone
import argparse
import json
import os


def snapshot(items, output, name="Notebook"):
    """Write a full snapshot. A failure must leave the previous file intact."""
    output = Path(output)
    if not output.name.endswith(".feed.json") or output.is_symlink():
        raise ValueError("Choose a dedicated .feed.json file, not a symlink")
    if not isinstance(items, list) or len(items) > 500:
        raise ValueError("Supply at most 500 items")
    ids = set()
    for item in items:
        key = item.get("id")
        if (not isinstance(key, str) or not key.strip() or key.strip() != key
                or key in ids or len(key.encode("utf-8")) > 1024):
            raise ValueError("Choose distinct non-empty IDs")
        if not isinstance(item.get("title"), str) or not item["title"].strip():
            raise ValueError("Give each item a title")
        ids.add(key)
        links = item.get("parents", []) + item.get("refs", [])
        if len(links) > 128 or key in links:
            raise ValueError("Check self-links and the limit of 128 links per item")
    doc = {"format": "research-routes.feed/v1", "name": name, "items": items}
    data = json.dumps(doc, ensure_ascii=False, indent=2, allow_nan=False).encode("utf-8")
    if len(data) > 4 * 1024 * 1024:
        raise ValueError("The snapshot exceeds 4 MiB")
    if output.exists():
        old = json.loads(output.read_text(encoding="utf-8"))
        if not isinstance(old,dict) or old.get("format") != doc["format"]:
            raise ValueError("Select a dedicated plugin file")
    tmp = None
    try:
        with NamedTemporaryFile(mode="wb", dir=output.parent, delete=False) as f:
            tmp = Path(f.name)
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        tmp.replace(output)
    finally:
        if tmp is not None:
            tmp.unlink(missing_ok=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Export a small teaching example")
    parser.add_argument("output", type=Path)
    dest = parser.parse_args().output
    ts = datetime.now(timezone.utc).isoformat()
    records = [
        {"id": "baseline", "title": "Record the reference reading", "date": ts,
         "text": "Illustrative data only.", "details": {"kind": "experiment", "data": "Reference = 20 °C"}},
        {"id": "reading", "title": "Compare sensor and reference", "date": ts,
         "parents": ["baseline"], "text": "Example, not a real measurement.",
         "details": {"kind": "result", "data": "Reference = 20 °C\nSensor = 21 °C",
                     "body": r"$$\Delta T = T_s - T_r$$", "result": "The difference is 1 °C.",
                     "next": "Repeat at a different temperature."}}
    ]
    snapshot(records, dest, "Sensor example")
