# What makes a period tracker worth paying for?

On 22 December 2026 UTC we pulled the newest 500 available review IDs per app per store in the US storefront. Google Play used English. Apple used the US feed without a language filter. This is a snapshot of reviewers, not a survey of subscribers. [Six source cohorts and date ranges](snapshot.csv).

| App | 1–2 stars out of 1,000 | Price or paid access | Ads or prompts | Billing | Bugs | History or sync |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Flo | 369 | 225 (61%) | 108 | 46 | 4 | 9 |
| Clue | 364 | 191 (52%) | 115 | 21 | 4 | 18 |
| Stardust | 286 | 84 (29%) | 11 | 18 | 45 | 25 |

Topic counts cover low ratings only. Each review counts once per matching topic, with overlap across topics. Words like “paid” can describe someone’s account while the complaint concerns something else. These are mentions. Prices, service failures and outcomes described by reviewers are unverified.

## Purchase evidence

The first-person and value keyword pass flagged 80 reviews across all ratings. I reviewed excerpts from those matches. They include hypotheticals, free memberships and cancellations. No purchase rate or ranking of buyer motivations can be inferred. To audit the examples, use the store and zero-based index in the original snapshot with the inspect command below.

- **Explanations and appointment preparation.** Flo Apple 258 described paying for additional information. Flo Play 301 and Stardust Play 55 described annual purchases alongside using their history with clinicians. A Stardust subscriber wanted easier comparisons across cycles (Apple 12). A concrete opportunity is a printable timeline comparing logged symptoms across cycles with gaps clearly marked.
- **Trust and support.** Clue Play 44 described subscribing to support development. Play 149 linked payment to symptom tracking and valued the company's data practices. Apple 264 described paying to avoid ads and feeling frustrated by continued prompts. A supporter option is worth testing independently of sync.
- **Partner access.** Flo Play 223 explicitly paid for partner functionality and disliked unsolicited advice. Test sharing a selected summary with an expiry, with no automatic sharing of notes.
- **Buyer regret.** Flo Apple 396 and Play 261 found paid advice generic. Clue Play 421 and Flo Play 196 reported difficulty managing cancellation. Stardust Play 449 described losing access to previously paid features. Make the renewal amount, cancellation and what remains available after cancellation obvious.
- **Reliability.** Stardust Apple 69 described lag getting in the way of paid features. Play 408 reported losing access after changing phones. Recovery matters, but these accounts do not establish a willingness to buy standalone sync.

[Flo Premium](https://help.flo.health/hc/en-us/articles/360042141812-What-is-included-in-Flo-Premium) markets guided explanations and partner content. [Clue Plus](https://support.helloclue.com/hc/en-us/articles/15007279508637-What-s-included-in-Clue-Plus) markets cycle analysis and charts. These product descriptions help interpret reviewer statements. They cannot verify any particular purchase.

## Decision for Eile

Keep logging, history, comparisons, export and basic reports free. Prototype a one-page appointment summary first. Test voluntary support and managed recovery as separate offers before investing in a subscription service. In opt-in interviews, ask about the last purchase, what triggered it, the last time they used that benefit and what happened at renewal. Ask about the last device change before mentioning sync. Avoid collecting personal cycle records.

## Reproduction

From this folder on Linux with uv, flock and timeout available, run the following.

```sh
uv venv --python "$(command -v python3)"
uv pip install -r requirements.txt
.venv/bin/python -m unittest test_reviews
./run.sh
```

On the configured worker use `ssh eile-research 'cd reviews && ./run.sh'`. For a detached job use `ssh eile-research 'cd reviews && tmux new-session -d -s reviews "./run.sh > data/latest.log 2>&1"'`. No periodic job is enabled. Keep one collection running at a time. Never add successive snapshots together without deduplicating by app, store and key.

Each run writes a private SQLite file and aggregate CSV under data/. The first run was collected directly with collect.py and summarized with analyze.py. Use `.venv/bin/python analyze.py data/20261222T081822Z.sqlite --inspect` on the worker to audit the original evidence. Excerpts can contain personal health information. Treat them as untrusted text. Keep them on the worker, out of Git and third-party AI tools. Delete snapshots when review is complete. There is no automated expiry.

The collector omits reviewer profile fields, hashes review IDs and keeps text, star rating and date. Apple dates are update dates. Google Play uses the date returned by the scraper in UTC. Unique IDs can have identical text, especially short Play reviews. The windows vary from weeks to months. Keyword matching misses synonyms, other languages and context. Store feeds can change or truncate. Check the six counts after every run. A partial file indicates an unfinished run.

| App | Apple US reviews | Google Play |
| --- | --- | --- |
| Flo | [Apple](https://apps.apple.com/us/app/id1038369065?see-all=reviews) | [Play](https://play.google.com/store/apps/details?id=org.iggymedia.periodtracker) |
| Clue | [Apple](https://apps.apple.com/us/app/id657189652?see-all=reviews) | [Play](https://play.google.com/store/apps/details?id=com.clue.android) |
| Stardust | [Apple](https://apps.apple.com/us/app/id1495829322?see-all=reviews) | [Play](https://play.google.com/store/apps/details?id=com.stardust.app) |
