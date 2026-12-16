# Eile

Eile is a local period calendar named after [Eileithyia](https://www.theoi.com/Ouranios/Eileithyia.html), the Greek goddess of childbirth. It uses Snabbdom, TypeScript, Tailwind CSS and Vite.

## Run

Use Node 24 and pnpm 10.6.1. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [the landing page](http://127.0.0.1:5173/) or go straight to [the tracker](http://127.0.0.1:5173/app/). Edit the landing page text directly in `ui/site/index.html`.

Pick a date to record a period. Select a logged date or a history entry to edit the end date or delete it. Cycle day counts from the last recorded start, inclusive. The app makes no forecasts.

## Layout

- `ui/site` contains the browser UI, styles, local assets and storage.
- `ui/cycle` contains date logic, validation and tests. It has no DOM or framework dependency.

Run `pnpm test` for the date tests, `pnpm check` for type checking, and `pnpm build` to type-check and build static files into `ui/site/dist`. Serve that directory at the site root with directory indexes enabled for `/app/`.

## Data

Use fictional data during development. Dates live unencrypted in this browser's local storage under `orbit.periods.v1`. Changing browser profiles, hostname or port changes which records you see. Clearing site data deletes them. There is no account, analytics, API or automatic backup.

**Your data** downloads a plain JSON array as `eile.json`. Earlier `orbit.json` exports still work. Restore replaces all records. An omitted end date means the duration is unknown.

```json
[{"start":"2025-03-05"},{"start":"2025-02-05","end":"2025-02-09"}]
```
