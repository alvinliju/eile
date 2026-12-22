import csv
import io
import unittest
from contextlib import redirect_stdout
from analyze import report, normalize, PURCHASE


class ReviewTests(unittest.TestCase):
    def test_review_is_counted_once_per_topic_and_low_ratings_only(self):
        rows = [('A','apple','2026-01-01',1,'Ads ads! paid. Paywall.'),
                ('A','apple','2026-01-02',3,'expensive'),
                ('A','apple','2026-01-03',5,'I paid for premium'),
                ('B','play','2026-01-04',2,'crashes')]
        buf = io.StringIO()
        with redirect_stdout(buf):
            report(rows)
        first, second = csv.DictReader(io.StringIO(buf.getvalue()))
        self.assertEqual([first[k] for k in ('n','low_1_2','high_4_5','candidates',
                                             'price_access','ads_prompts')], ['3','1','1','1','1','1'])
        self.assertEqual(second['bugs'], '1')
        self.assertNotIn('premium', buf.getvalue())

    def test_typographic_apostrophe(self):
        self.assertTrue(PURCHASE.search(normalize('I’ve paid for this app')))
