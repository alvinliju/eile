"""Fetch one bounded snapshot. Retain no author, profile, or developer reply."""
import hashlib
import json
import os
import sqlite3
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import urlopen

from google_play_scraper import Sort, reviews

APPS = {
    'Flo': ('1038369065', 'org.iggymedia.periodtracker'),
    'Clue': ('657189652', 'com.clue.android'),
    'Stardust': ('1495829322', 'com.stardust.app'),
}


def apple(app):
    for page in range(1, 11):
        url = f'https://itunes.apple.com/us/rss/customerreviews/page={page}/id={app}/sortby=mostrecent/json'
        with urlopen(url, timeout=25) as response:
            entries = json.load(response)['feed'].get('entry', [])
        if not entries:
            break
        for row in entries:
            if 'im:rating' in row:
                yield (row['id']['label'], row['updated']['label'][:10],
                       int(row['im:rating']['label']), row['title']['label'] + ' ' + row['content']['label'])
        if len(entries) < 50:
            break
        time.sleep(1)


def play(app):
    rows, _ = reviews(app, lang='en', country='us', sort=Sort.NEWEST, count=500)
    for row in rows:
        yield row['reviewId'], row['at'].date().isoformat(), row['score'], row['content']


def main():
    os.umask(0o077)
    os.environ['TZ'] = 'UTC'
    time.tzset()
    Path('data').mkdir(exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    path = Path(f'data/{stamp}.partial')
    with sqlite3.connect(path) as db:
        db.execute('CREATE TABLE reviews (app, store, key, day, stars INTEGER CHECK(stars BETWEEN 1 AND 5), body TEXT, PRIMARY KEY(app,store,key))')
        for name, ids in APPS.items():
            for source, app in zip((apple, play), ids):
                before = db.total_changes
                for uid, day, score, body in source(app):
                    if body and body.strip():
                        key = hashlib.sha256(uid.encode()).hexdigest()
                        db.execute('INSERT OR REPLACE INTO reviews VALUES (?,?,?,?,?,?)',
                                   (name, source.__name__, key, day, score, body.strip()))
                print(name, source.__name__, db.total_changes - before, flush=True)
                if db.total_changes == before:
                    raise RuntimeError('Empty feed, refusing to publish incomplete snapshot')
                db.commit()
    db.close()
    path.rename(path.with_suffix('.sqlite'))
    print(path.with_suffix('.sqlite'))


if __name__ == '__main__':
    main()
