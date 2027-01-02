"""Create one private Eile adoption report for the last complete month."""

import argparse
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys
from tempfile import NamedTemporaryFile


def account_count(source, stream):
    if source == "journal":
        # Accept exactly one SQL aggregate. Never accept a table export.
        value = stream.read(22)
        if not value.removesuffix(b"\n").isdigit() or len(value) > 21:
            raise ValueError
        return int(value)

    data = json.load(stream)
    if not isinstance(data, dict) or not isinstance(data.get("users"), dict):
        raise ValueError
    users = data["users"]
    if not all(isinstance(record, dict) for record in users.values()):
        raise ValueError
    return len(users)


def render(month, captured, source, count):
    rust = count if source == "rust" else "Unavailable"
    journal = count if source == "journal" else "Unavailable"
    return f"""# Eile adoption · {month}

## Store metrics

| Store | First downloads or installs during the month | Active devices | Installed devices |
| --- | --- | --- | --- |
| App Store, iOS (UTC) | First Time Downloads · Unavailable | Active Devices · Unavailable | — |
| Google Play, Android (Pacific time) | New users · Unavailable | Unavailable | Install base · Unavailable |

Apple counts devices with a session among users who share usage data.
Google's install base is a month-end snapshot of devices turned on in the
previous 30 days. An installed device may never have opened Eile.
No store export was available at generation time. Unavailable does not mean zero.

## Registered sync accounts

Snapshot taken {captured:%Y-%m-%d %H:%M:%S} UTC.

| Source | Total accounts at collection |
| --- | ---: |
| Rust sync service | {rust} |
| PostgreSQL journal_accounts | {journal} |

This snapshot includes existing registrations regardless of activity. It cannot
measure monthly sign-ups or establish the number of people using Eile.
Offline activity, web use and sideloaded installs have no reliable coverage.
A person can use multiple devices, stores or accounts. Keep each count separate.
"""


def generate(directory, source, stream, now):
    month = (now.date().replace(day=1) - timedelta(days=1)).strftime("%Y-%m")
    dest = directory / f"{month}.md"
    if dest.exists():
        return
    total = account_count(source, stream)
    # Publish a complete 0600 file atomically. A retry or competing run must
    # preserve the original capture time and any store totals entered later.
    with NamedTemporaryFile(dir=directory, mode="w", encoding="utf-8") as tmp:
        tmp.write(render(month, now, source, total))
        tmp.flush()
        os.fsync(tmp.fileno())
        try:
            os.link(tmp.name, dest)
        except FileExistsError:
            pass


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", choices=["rust", "journal"])
    parser.add_argument("directory", type=Path)
    args = parser.parse_args()
    try:
        generate(args.directory, args.source, sys.stdin.buffer, datetime.now(timezone.utc))
    except (ValueError, OSError, RecursionError):
        # Do not propagate parser errors or source contents to the journal.
        sys.exit("Adoption report failed. Check the aggregate source and output directory.")


if __name__ == "__main__":
    main()
