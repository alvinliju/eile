"""Aggregate review mentions. Candidate excerpts only appear with --inspect."""
import argparse
import csv
import re
import sqlite3
import sys
from itertools import groupby
from pathlib import Path

TOPICS = {
    'price_access': r'\b(pay\w*|paid|premium|subscri\w*|expensive|cost\w*|price\w*|afford\w*|purchase\w*|money|pricing|overpriced)\b|\$\d',
    'ads_prompts': r'\b(ads?|adverts?|advertis\w*|pop.?ups?|spam\w*|nag\w*|upsell\w*)\b',
    'billing': r'\b(charg\w*|refund\w*|renew\w*|cancel\w*|billing|billed)\b',
    'bugs': r'\b(crash\w*|bug[s]?|glitch\w*|freez\w*|frozen|lag\w*|loading|load|broken)\b',
    'prediction': r'\b(predict\w*|accur\w*|inaccur\w*|estimate\w*)\b',
    'sync_history': r'\b(sync\w*|backup|back up|restore\w*|lost|history|transfer\w*|export\w*)\b',
    'partner': r'\b(partner\w*|boyfriend|husband|girlfriend|spouse)\b',
    'privacy': r'\b(privac\w*|private|secur\w*|sell\w* (?:my|our) data)\b',
}
PURCHASE = re.compile(r"\b(?:i |we |i've |i have |i'm |been |i am |i also |i just |i actually |i even |i already |i did |i do |i was )(?:paid|pay\b|paying|bought|purchased|subscribed|upgraded|renewed|have premium|got premium)|\b(?:worth (?:every|paying|the (?:price|money|subscription|cost))|premium (?:user|member|subscriber)|paid (?:user|member|subscriber)|my subscription|worth it.{0,25}premium|premium.{0,35}worth it)\b")


def normalize(body):
    return ' '.join(body.lower().replace('’', "'").split())


def report(rows, inspect=False):
    writer = csv.writer(sys.stdout, lineterminator='\n')
    writer.writerow(['app','store','from','to','n','low_1_2','high_4_5','candidates',*TOPICS])
    for (app, store), group in groupby(rows, lambda row: row[:2]):
        items = list(group)
        low = [normalize(body) for _, _, _, stars, body in items if stars <= 2]
        candidates = 0
        for i, (_, _, _, stars, body) in enumerate(items):
            body = normalize(body)
            match = PURCHASE.search(body)
            if match:
                candidates += 1
                if inspect:
                    start = max(0, match.start()-45)
                    print(app[0:2], store[0], i, stars, body[start:match.end()+145], file=sys.stderr)
        writer.writerow([app,store,items[0][2],items[-1][2],len(items),len(low),
                         sum(r[3]>=4 for r in items), candidates,
                         *(sum(bool(re.search(p,t)) for t in low) for p in TOPICS.values())])


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('snapshot', type=Path)
    parser.add_argument('--inspect', action='store_true')
    args = parser.parse_args()
    with sqlite3.connect(args.snapshot.resolve().as_uri()+'?mode=ro', uri=True) as db:
        report(db.execute('SELECT app,store,day,stars,body FROM reviews ORDER BY app,store,day,key'), args.inspect)
