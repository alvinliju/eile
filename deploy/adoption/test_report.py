from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest

import report


class MonthlyReportTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.directory = Path(tmp.name)
        self.now = datetime(2027, 1, 2, 8, 30, tzinfo=timezone.utc)

    def test_rust_counts_only_users_and_keeps_capture_date(self):
        raw = b"""{"users":{"user-a":{"email":"private@example.test"},"user-b":{}},
                  "sessions":{"secret-session":{}}}"""
        report.generate(self.directory, "rust", BytesIO(raw), self.now)
        dest = self.directory / "2026-12.md"
        self.assertEqual(dest.stat().st_mode & 0o777, 0o600)
        data = dest.read_text()
        self.assertIn("2027-01-02 08:30:00 UTC", data)
        self.assertIn("| Rust sync service | 2 |", data)
        self.assertIn("| PostgreSQL journal_accounts | Unavailable |", data)
        self.assertIn("First Time Downloads · Unavailable", data)
        self.assertIn("New users · Unavailable", data)
        for marker in ("private@example.test", "secret-session", "user-a", "user-b"):
            self.assertNotIn(marker, data)
        self.assertEqual(list(self.directory.iterdir()), [dest])

    def test_zero_and_retry_preserve_the_first_snapshot(self):
        report.generate(self.directory, "rust", BytesIO(b'{"users":{}}'), self.now)
        dest = self.directory / "2026-12.md"
        self.assertIn("| Rust sync service | 0 |", dest.read_text())
        before = dest.read_bytes()
        report.generate(self.directory, "rust", BytesIO(b'{"users":{"a":{}}}'), self.now.replace(day=9))
        self.assertEqual(before, dest.read_bytes())

    def test_postgres_aggregate_and_leap_year(self):
        now = datetime(2028, 3, 1, 9, 15, tzinfo=timezone.utc)
        report.generate(self.directory, "journal", BytesIO(b"42\n"), now)
        data = (self.directory / "2028-02.md").read_text()
        self.assertIn("| PostgreSQL journal_accounts | 42 |", data)
        self.assertIn("| Rust sync service | Unavailable |", data)

    def test_bad_input_never_writes_a_zero_or_leaks_to_logs(self):
        for source, raw in [
            ("rust", b'{"sessions":{}}'), ("rust", b'{"users":[]}'),
            ("rust", b'{"users":{"a":null}}'), ("rust", b'{"users":{"secret":'),
            ("journal", b"secret\n"), ("journal", b"1\n2\n"), ("journal", b"-1"), ("journal", b""),
        ]:
            with self.subTest(source=source, raw=raw):
                proc = subprocess.run(
                    [sys.executable, report.__file__, source, str(self.directory)],
                    input=raw, capture_output=True,
                )
                self.assertNotEqual(proc.returncode, 0)
                self.assertEqual(proc.stdout, b"")
                self.assertNotIn(b"secret", proc.stderr)
                self.assertNotIn(b"Traceback", proc.stderr)
                self.assertFalse(list(self.directory.iterdir()))


if __name__ == "__main__":
    unittest.main()
