# Monthly adoption report

Eile can count first downloads, some active devices and registered sync accounts.
There is no count of everyone who uses Eile. One person can use several devices
or accounts, share a device, switch stores or use the app entirely offline.
Never add these figures together or treat them as unique people.

## What to record

Use the previous **complete calendar month** for store data. Select Eile
(`app.eile.tracker`), the indicated platform and all territories. Record one
aggregate per metric. Keep unavailable, suppressed or incomplete results marked
**Unavailable**. Only enter zero when the source reports zero.

| Source and metric | Unit and window | Coverage |
| --- | --- | --- |
| App Store Connect Analytics · First Time Downloads | First downloads of the iOS app during the calendar month, UTC | Excludes redownloads. A download does not establish an app open. |
| App Store Connect Analytics · Active Devices | Devices with a qualifying session during the selected month, UTC | Usage sharing is opt-in. Apple applies a minimum of five active devices for usage data. Use the range total once. |
| Google Play Console Statistics · User acquisitions filtered to New users | Play users installing for the first time during the calendar month, Pacific time | Excludes returning installers. One user may have several devices. This is the Play counterpart to first downloads, with different counting rules. |
| Google Play Console Statistics · Install base | Last day of the month, Pacific time. Devices with Eile installed that were turned on in the preceding 30 days | Device activity can occur without opening Eile. Keep this figure in its own column. |
| Google Play Console Statistics · Monthly Active Users | Play users opening the app in the rolling 28 days ending on the selected date | Different unit and interval. Do not enter it as active devices. Leave Android app-active devices unavailable unless the console supplies that exact metric and its window. |
| Eile sync service · Registered accounts | Current total at the recorded UTC instant | Includes inactive registrations. Deletions can decrease the total. Monthly differences cannot measure new registrations. |

Apple defines a session as at least two seconds of use. Its **Active in Last
30 Days** figure differs from a selected calendar month. See Apple's
[metric definitions](https://developer.apple.com/help/app-store-connect-analytics/reference/metrics-definitions/)
and [reporting time zones](https://developer.apple.com/help/app-store-connect/measure-app-performance/differences-in-reporting-tools).
Some Play statistics use aggregate sharing and estimates, and recent values
can be preliminary. See [Google Play statistics](https://support.google.com/googleplay/android-developer/answer/139628?hl=en).
Avoid summing daily unique counts or snapshots. Use finalized whole-period
values and record the export date and window with any manual correction.

There is no store export connected to this job. Both stores start as
**Unavailable**. An operator with access can enter verified aggregates into
the private report later and replace its availability note. Never attach
raw store exports, identifiers or individual account records.

## Account source

Production on Hetzner runs the Rust service. Its account store atomically
replaces `accounts.json` in `EILE_BLOB_DIR`. The report counts entries in
the top-level `users` map. The only measured values written are the snapshot
time and total. It never queries vaults, session activity, journals, web logs,
IP addresses or health entries. A missing or malformed store fails the job.

The separate Python journal uses PostgreSQL. Only on a deployment where
that journal is the account source, supply the single aggregate below using
a read-only connection. Use a private output directory outside the repository.
Never combine the two backends or substitute a development database.

```sh
set -eo pipefail
umask 077
mkdir -p "$HOME/eile-reports"
psql -XqAt -v ON_ERROR_STOP=1 -c 'SELECT COUNT(*) FROM public.journal_accounts' |
  python3 -I -B deploy/adoption/report.py journal "$HOME/eile-reports"
```

## Private operation on NixOS

The [host module](../deploy/adoption/module.nix) is opt-in. Copy it and
[report.py](../deploy/adoption/report.py) together into
`/etc/nixos/adoption/` and import `./adoption/module.nix` in the host's
NixOS modules list alongside `eile.nixosModules.eile`. Verify that
`services.eile.dataDir` matches the service's effective `EILE_BLOB_DIR`.
Review a dry activation before switching. The host copy is independent of
the web deploy. To update it, copy both reviewed files and rebuild again.

The persistent systemd timer runs on the first at **09:15 UTC**, after the
Pacific month ends. It creates `/var/lib/eile-adoption/YYYY-MM.md` with
mode 0600 in a private 0700 directory. The month names the store window.
The separate UTC timestamp records when the account snapshot was actually
taken. A late run creates only the latest report, with no historical estimates.
Reruns preserve existing reports, including any manually added store counts.

```sh
sudo systemctl start eile-adoption.service
systemctl list-timers eile-adoption.timer
systemctl show eile-adoption.service -p Result -p ExecMainStatus
sudo ls -l /var/lib/eile-adoption/
```

If a capture fails, check the input path and format, repair the source and
retry the service. Inspect only the aggregate report. The job uses a temporary
service identity, an input file descriptor and a private network namespace.
Keep the report out of Git, web roots, build artifacts and public issues.
For a second reader, use an approved private read-only destination containing
only the finished reports. Never grant sync storage or administrator access
to read a report. Disable collection by removing the host import and rebuilding.

## Limits

The web app, offline activity and sideloaded builds (including GitHub APKs)
lack reliable usage coverage. A release asset download can be repeated,
automated or never installed. Store statistics omit users outside their
coverage and may omit even a frequent user. Sync is optional. No analytics
SDKs, identifiers, usage events or network calls are added to the client.
Any future telemetry requires a separate privacy decision.

Run the synthetic tests with `python3 -B -m unittest discover -s deploy/adoption -v`.
