import { useRef, useState } from 'react'
import { Download, HardDrive, Cloud, Upload, Trash2 } from 'lucide-react'
import Panel from './ui/Panel.jsx'
import SegmentedControl from './ui/SegmentedControl.jsx'
import ConfirmPanel from './ui/ConfirmPanel.jsx'
import { applyRetention, download, localJournalFile, save, wipe } from './storage.js'
import { api, importJournal, previewImport } from './journal.js'
import { validate, validateObservations } from './dates.js'

const RETENTION_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 365, label: '365 days' },
]

export default function DataView({
  history,
  server,
  showEstimates = true,
  onToggleEstimates,
  onReload,
}) {
  const [days, setDays] = useState(history.days)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(null)
  const submitting = useRef(false)

  async function attempt(action) {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function ask({ title, message, action, periods = null, observations = null, confirmLabel = 'Confirm', danger = true }) {
    setError('')
    setPending({ title, message, action, periods, observations, confirmLabel, danger })
  }

  async function previewServerImport(payload) {
    const preview = await previewImport(payload)
    const dates = preview.import_count
      ? ` Imported starts span ${preview.earliest_start} to ${preview.latest_start}.`
      : ''
    const obsNote = preview.current_observations || preview.import_observations
      ? ` Also replace ${preview.current_observations} synced observations with ${preview.import_observations} imported observations.`
      : ''
    ask({
      title: 'Confirm import',
      message: `Replace ${preview.current_count} synced periods with ${preview.import_count} imported periods?${dates}${obsNote}`,
      confirmLabel: 'Replace synced journal',
      action: async () => {
        await importJournal(payload, preview.revision)
        setNote(`Imported ${preview.import_count} periods.`)
        await onReload()
      },
    })
  }

  function handleImportFile(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    attempt(async () => {
      if (file.size > 2_000_000) throw Error('Choose a JSON file smaller than 2 MB.')
      let payload
      try {
        payload = JSON.parse(await file.text())
      } catch {
        throw Error('This file is not valid JSON.')
      }
      if (server) return previewServerImport(payload)

      const rawPeriods = payload?.version === 1 ? payload.periods : payload
      const rawObs = payload?.version === 1 ? (payload.observations ?? []) : []
      const rows = validate(rawPeriods, history.date, 0)
      const obs = validateObservations(rawObs, history.date, 0)
      const obsMsg = obs.length ? ` and ${obs.length} observations` : ''
      ask({
        title: 'Confirm import',
        message: `Replace all local data with ${rows.length} imported periods${obsMsg}?`,
        confirmLabel: 'Replace local journal',
        action: async () => {
          save(history, rows, obs)
          setNote(`Imported ${rows.length} periods${obsMsg}.`)
          await onReload()
        },
      })
    })
  }

  function handleExport() {
    attempt(async () => {
      if (server) {
        download(await api('/journal/export'), 'eile-journal.json')
      } else {
        download(localJournalFile(), 'eile.json')
      }
      setNote('Exported JSON file.')
    })
  }

  function handlePreviewRetention() {
    if (server) {
      attempt(async () => {
        const settings = { body: JSON.stringify({ days }), headers: { 'Content-Type': 'application/json' } }
        const preview = await api('/journal/retention-preview', { ...settings, method: 'POST' })
        const message = days
          ? `Keep synced records for ${days} days after their last recorded day. Every entry older than ${preview.cutoff} will be deleted.`
          : 'Turn off automatic deletion. All current records will be kept.'
        ask({
          title: 'Confirm auto-delete',
          message,
          periods: preview.periods,
          observations: preview.observations,
          confirmLabel: 'Save retention',
          danger: days > 0 && (preview.periods.length > 0 || preview.observations.length > 0),
          action: async () => {
            const result = await api('/journal/retention', {
              ...settings,
              method: 'PUT',
              headers: { ...settings.headers, 'If-Match': preview.match },
            })
            setNote(
              result.days
                ? `Auto-delete set to ${result.days} days (removed ${result.deleted_count} periods${result.deleted_observations ? `, ${result.deleted_observations} observations` : ''}).`
                : 'Auto-delete is off.',
            )
            await onReload()
          },
        })
      })
      return
    }

    const keptPeriods = validate(history.periods, history.date, days)
    const keptObs = validateObservations(history.observations ?? [], history.date, days)
    const expiredPeriods = history.periods.filter(p => !keptPeriods.some(k => k.start === p.start))
    const expiredObs = (history.observations ?? []).filter(
      o => !keptObs.some(k => k.day === o.day && k.kind === o.kind),
    )

    const applyLocal = async () => {
      applyRetention(history, days)
      await onReload()
      setNote(days ? `Auto-delete set to ${days} days.` : 'Auto-delete is off.')
    }

    if (days > 0) {
      ask({
        title: 'Confirm auto-delete',
        message: `Automatically remove local records older than ${days} days after their last recorded day?`,
        periods: expiredPeriods,
        observations: expiredObs,
        confirmLabel: 'Save retention',
        danger: expiredPeriods.length > 0 || expiredObs.length > 0,
        action: applyLocal,
      })
    } else {
      attempt(applyLocal)
    }
  }

  function handleCopyLocalToServer() {
    attempt(() => {
      const payload = localJournalFile()
      const periodCount = Array.isArray(payload) ? payload.length : payload.periods.length
      const obsCount = Array.isArray(payload) ? 0 : (payload.observations?.length ?? 0)
      if (periodCount === 0 && obsCount === 0) {
        throw Error('There are no records saved on this device.')
      }
      return previewServerImport(payload)
    })
  }

  function handleEraseJournal() {
    if (server) {
      ask({
        title: 'Erase synced journal',
        message: 'Permanently erase all periods and observations from your synced journal? Your account, on-device journal, and exported files will remain.',
        confirmLabel: 'Erase synced journal',
        action: async () => {
          await api('/journal', { method: 'DELETE' })
          setNote('Synced journal erased.')
          await onReload()
        },
      })
    } else {
      ask({
        title: 'Erase local dates',
        message: 'Permanently erase all periods and observations from this browser? Exported files will remain.',
        confirmLabel: 'Erase all dates',
        action: async () => {
          wipe(history)
          setNote('Local journal erased.')
          await onReload()
        },
      })
    }
  }

  function handlePreviewAccountDeletion() {
    attempt(async () => {
      const preview = await api('/me/deletion-preview')
      ask({
        title: 'Delete account',
        message: 'Permanently delete your Eile account, sign-in identity, and all synced periods and observations. You will be signed out on every device. Browser-only records and exported files remain.',
        periods: preview.periods,
        observations: preview.observations,
        confirmLabel: 'Permanently delete account',
        action: async () => {
          await api('/me', { method: 'DELETE', headers: { 'If-Match': preview.match } })
          window.location.replace('/app/')
        },
      })
    })
  }

  return (
    <div className="view-stack">
      {error && <p className="banner-error" role="alert">{error}</p>}
      {note && <p className="banner-note" role="status">{note}</p>}

      <section className="card">
        <div className="card-head">
          <div className="storage-title">
            {server ? <Cloud size={18} /> : <HardDrive size={18} />}
            <div>
              <h2>{server ? 'Synced account journal' : 'On this device'}</h2>
              <small>
                {server
                  ? 'Stored on the Eile server and synced when you sign in on another device. Your browser-only journal stays separate.'
                  : 'Stored unencrypted in this browser profile. Anyone using this browser profile can read it.'}
              </small>
            </div>
          </div>
          {server && (
            <button type="button" className="btn-outline" disabled={busy} onClick={handleCopyLocalToServer}>
              Copy from this device
            </button>
          )}
        </div>
      </section>

      {onToggleEstimates && (
        <section className="card">
          <div className="card-head">
            <div>
              <h2>Calendar estimates</h2>
              <small>
                Show plausible next period, fertile window, and ovulation estimates derived from your logged dates. Estimates are informational and not for contraception.
              </small>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={showEstimates}
              className="estimate-switch-btn"
              onClick={onToggleEstimates}
            >
              <span>{showEstimates ? 'On' : 'Off'}</span>
              <span className={showEstimates ? 'switch on' : 'switch'} aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Auto-delete</h2>
            <small>
              Age counts from the last recorded day.{' '}
              {server
                ? 'The server cleans up expired entries even when Eile is closed.'
                : 'Cleanup runs when you open or resume Eile and at midnight while open.'}
            </small>
          </div>
        </div>
        <div className="card-row">
          <SegmentedControl
            label="Retention window"
            value={days}
            onChange={setDays}
            options={RETENTION_OPTIONS}
          />
          <button
            type="button"
            className="primary"
            disabled={busy || days === history.days}
            onClick={handlePreviewRetention}
          >
            {server ? 'Preview & save' : 'Apply'}
          </button>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div>
            <h2>Portability</h2>
            <small>Export a portable JSON copy or replace this journal from a previous export.</small>
          </div>
        </div>
        <div className="card-row">
          <button type="button" className="btn-outline" disabled={busy} onClick={handleExport}>
            <Download size={15} /> Export JSON
          </button>
          <label className="btn-outline import">
            <Upload size={15} /> Import JSON
            <input type="file" accept=".json,application/json" disabled={busy} onChange={handleImportFile} />
          </label>
        </div>
      </section>

      <section className="card card-danger">
        <div className="card-head">
          <div>
            <h2>Deletion</h2>
            <small>Destructive actions always show what will be removed before confirming.</small>
          </div>
        </div>
        <div className="card-row">
          <button type="button" className="danger-outline" disabled={busy} onClick={handleEraseJournal}>
            <Trash2 size={15} /> {server ? 'Erase synced journal' : 'Erase all local dates'}
          </button>
          {server && (
            <button type="button" className="danger-outline" disabled={busy} onClick={handlePreviewAccountDeletion}>
              Delete account
            </button>
          )}
        </div>
      </section>

      {pending && (
        <Panel
          title={pending.title}
          busy={busy}
          error={error}
          onClose={() => setPending(null)}
        >
          <ConfirmPanel
            message={pending.message}
            periods={pending.periods}
            observations={pending.observations}
            confirmLabel={pending.confirmLabel}
            danger={pending.danger}
            busy={busy}
            onCancel={() => setPending(null)}
            onConfirm={() => {
              const action = pending.action
              setPending(null)
              attempt(action)
            }}
          />
        </Panel>
      )}
    </div>
  )
}
