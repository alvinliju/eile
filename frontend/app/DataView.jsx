import { useEffect, useRef, useState } from 'react'
import { CalendarDays, Download, HardDrive, TimerReset, Upload, Trash2 } from 'lucide-react'
import Panel from './ui/Panel.jsx'
import SegmentedControl from './ui/SegmentedControl.jsx'
import ConfirmPanel from './ui/ConfirmPanel.jsx'
import { applyRetention, download, localJournalFile, save, wipe } from './storage.js'
import { daysBetween, validate, validateObservations } from './dates.js'
import './settings.css'

const RETENTION_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 365, label: '365 days' },
]

function counts(periods, observations) {
  return `${periods.length} period${periods.length === 1 ? '' : 's'} and ${observations.length} observation${observations.length === 1 ? '' : 's'}`
}

function Setting({ icon: Icon, title, detail, children }) {
  return <section className="setting">
    <Icon size={19} aria-hidden="true" />
    <div>
      <h2>{title}</h2>
      <p>{detail}</p>
    </div>
    <div className="setting-controls">{children}</div>
  </section>
}

export default function DataView({ history, showEstimates, onToggleEstimates, onReload }) {
  const [days, setDays] = useState(history.days)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [pending, setPending] = useState(null)
  const submitting = useRef(false)
  const { periods, observations, date } = history
  useEffect(() => setDays(history.days), [history.days])

  async function attempt(action) {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setError('')
    setNote('')
    try {
      await action()
    } catch (err) {
      setError(err.message)
    } finally {
      submitting.current = false
      setBusy(false)
    }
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
      const rows = validate(payload?.version === 1 ? payload.periods : payload, date, 0)
      const obs = validateObservations(payload?.version === 1 ? (payload.observations ?? []) : [], date, 0)
      const notes = payload?.version === 1 && payload.notes && typeof payload.notes === 'object' ? payload.notes : {}
      const dates = rows.map(p => p.start).concat(obs.map(o => o.day)).sort()
      const range = dates.length ? ` Dates run from ${dates[0]} to ${dates.at(-1)}.` : ' This file is empty.'
      setPending({
        title: 'Replace your journal?',
        message: `Replace ${counts(periods, observations)} on this device with ${counts(rows, obs)} from the file?${range}`,
        confirmLabel: 'Replace journal',
        danger: Boolean(periods.length || observations.length),
        action: () => {
          save(history, rows, obs, notes)
          setNote(`Imported ${counts(rows, obs)}.`)
          onReload()
        },
      })
    })
  }

  function handleRetention() {
    const apply = () => {
      applyRetention(history, days)
      onReload()
      setNote(days ? `Auto-delete set to ${days} days.` : 'Auto-delete is off.')
    }
    if (!days) return attempt(apply)

    const expiredPeriods = periods.filter(p => daysBetween(p.end ?? p.start, date) > days)
    const expiredObs = observations.filter(o => daysBetween(o.day, date) > days)
    setPending({
      title: 'Confirm auto-delete',
      message: `Eile will permanently remove entries older than ${days} days, starting now.`,
      periods: expiredPeriods,
      observations: expiredObs,
      confirmLabel: 'Apply auto-delete',
      danger: Boolean(expiredPeriods.length || expiredObs.length),
      action: apply,
    })
  }

  function handleEraseJournal() {
    setPending({
      title: 'Erase your journal?',
      message: 'This permanently removes all periods and daily logs on this device. Your settings and exported files will stay.',
      periods,
      observations,
      confirmLabel: 'Erase journal',
      action: () => {
        wipe(history)
        setNote('Journal erased.')
        onReload()
      },
    })
  }

  return (
    <div className="view-stack settings">
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      <div className="card">
        <Setting icon={HardDrive} title="On this device"
          detail="Your journal is stored here without encryption. Anyone with access to this browser profile can read it. Clearing site data or losing this device can erase your journal.">
          <span>{counts(periods, observations)}</span>
        </Setting>
        <Setting icon={CalendarDays} title="Calendar estimates"
          detail="Use logged dates to estimate your next period, fertile window and ovulation. These estimates are not for contraception.">
          <button type="button" role="switch" aria-label="Calendar estimates" aria-checked={showEstimates}
            className="estimate-switch-btn" onClick={onToggleEstimates}>
            {showEstimates ? 'On' : 'Off'}
            <span className={showEstimates ? 'switch on' : 'switch'} aria-hidden="true" />
          </button>
        </Setting>
      </div>

      <div className="card">
        <Setting icon={Download} title="Export and import"
          detail="Save a backup or replace your journal from a file. Keep exported JSON files private.">
          <button type="button" className="btn-outline" disabled={busy} onClick={() => attempt(() => {
            download(localJournalFile())
            setNote('Export started. Check your downloads for eile.json.')
          })}>
            <Download size={15} /> Export JSON
          </button>
          <label className="btn-outline import">
            <Upload size={15} /> Import JSON
            <input type="file" accept=".json,application/json" disabled={busy} onChange={handleImportFile} />
          </label>
        </Setting>
        <Setting icon={TimerReset} title="Auto-delete"
          detail="Remove older entries based on their last recorded day. Eile checks when you open or resume the app and at midnight while open.">
          <SegmentedControl label="Retention window" value={days} onChange={setDays} options={RETENTION_OPTIONS} />
          {days !== history.days && <button type="button" className="primary" disabled={busy} onClick={handleRetention}>
            {days ? 'Preview' : 'Turn off'}
          </button>}
        </Setting>
        <Setting icon={Trash2} title="Erase journal" detail="Review your periods and daily logs before deleting them.">
          <button type="button" className="danger-outline" disabled={busy || (!periods.length && !observations.length)} onClick={handleEraseJournal}>
            Erase journal
          </button>
        </Setting>
      </div>

      {pending && (
        <Panel title={pending.title} busy={busy} onClose={() => setPending(null)}>
          <ConfirmPanel
            message={pending.message}
            periods={pending.periods}
            observations={pending.observations}
            confirmLabel={pending.confirmLabel}
            danger={pending.danger}
            busy={busy}
            onCancel={() => setPending(null)}
            onConfirm={() => {
              setPending(null)
              attempt(pending.action)
            }}
          />
        </Panel>
      )}
    </div>
  )
}
