import { useLayoutEffect, useEffect, useEffectEvent, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { App } from '@capacitor/app'
import type { PermissionState } from '@capacitor/core'
import {
  ArrowLeft, ChevronDown, ChevronRight, Cloud, HeartHandshake, ShieldCheck, SlidersHorizontal,
  Bell,
  CalendarDays,
  Check,
  Copy,
  Download,
  HardDrive,
  Lock,
  Mail,
  MessageSquareHeart,
  MoonStar,
  Sprout,
  TimerReset,
  Upload,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { readPartnerShare } from './partnerShare'
import { clearProfile, loadProfile } from './profile'
import {
  isReminderTime, readReminderPreferences, reminderPreferencesKey, writeReminderPreferences, type ReminderPreferences,
} from './reminders'
import { checkReminderPermission, reminderPlatform, requestReminderPermission, supportsReminderPermission } from './reminderPermission'
import Panel from './ui/Panel'
import { useAndroidBackAction } from './androidBack'
import SegmentedControl from './ui/SegmentedControl'
import ConfirmPanel from './ui/ConfirmPanel'
import PartnerConnectCard from './PartnerConnectCard'
import VaultSyncCard from './VaultSyncCard'
import { applyRetention, download, localJournalFile, save, wipe, type LocalHistory } from './storage'
import { daysBetween, validate, validateObservations } from './dates'
import type { HistoryState, Observation, Period } from './types'
import './settings.css'

const ENGINEER_EMAIL = 'alvinliju44@gmail.com'
const FEEDBACK_TOPICS = ['Bug report', 'Feature idea', 'Design feedback', 'Question']

const RETENTION_OPTIONS = [
  { value: 0, label: 'Off' },
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 365, label: '365 days' },
]

const REMINDER_FREQUENCIES = {
  'expected-start': 'Period due date only',
  'period-days': 'Due date + days I log my period',
} satisfies Record<ReminderPreferences['frequency'], string>

interface SettingProps {
  icon: LucideIcon
  title: string
  detail: string
  className?: string
  children?: ReactNode
}

interface PendingAction {
  title: string
  message: string
  periods?: Period[]
  observations?: Observation[]
  confirmLabel: string
  danger?: boolean
  action: () => void | Promise<void>
}

const titles = {
  profile: 'Personalize Eile',
  tracking: 'Cycle & tracking',
  reminders: 'Period reminders',
  backup: 'Backup & import',
  privacy: 'Privacy & data',
  sync: 'Encrypted sync',
  partner: 'Partner Connect',
  help: 'Help & about',
}
export type SettingsPage = keyof typeof titles

export interface DataViewProps {
  page: SettingsPage | null
  onPage: (page: SettingsPage | null) => void
  onCustomize: () => void
  synced: boolean
  history: HistoryState
  showEstimates: boolean
  onToggleEstimates: () => void
  reminderScheduleError: boolean
  nightMode: boolean
  onToggleNightMode: () => void
  onReload: (fromSync?: boolean) => void
  onOpenOnboarding?: () => void
}

function counts(periods: Period[], observations: Observation[]): string {
  return `${periods.length} period${periods.length === 1 ? '' : 's'} and ${observations.length} observation${observations.length === 1 ? '' : 's'}`
}

function Setting({ icon: Icon, title, detail, className, children }: SettingProps) {
  return (
    <section className={className ? `setting ${className}` : 'setting'}>
      <Icon size={19} aria-hidden="true" />
      <div>
        <h2>{title}</h2>
        <p>{detail}</p>
      </div>
      <div className="setting-controls">{children}</div>
    </section>
  )
}

export default function DataView({
  page, onPage, onCustomize, synced,
  history,
  showEstimates,
  onToggleEstimates,
  reminderScheduleError,
  nightMode,
  onToggleNightMode,
  onReload,
  onOpenOnboarding,
}: DataViewProps) {
  const [days, setDays] = useState<number>(history.days)
  const [reminders, setReminders] = useState(readReminderPreferences)
  const [frequencyPickerOpen, setFrequencyPickerOpen] = useState(false)
  const [reminderPermission, setReminderPermission] = useState<PermissionState | null>(null)
  const [requestingPermission, setRequestingPermission] = useState(false)
  const permissionRequest = useRef(false)
  const permissionCheck = useRef(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [pending, setPending] = useState<PendingAction | null>(null)
  const [topic, setTopic] = useState<string>(FEEDBACK_TOPICS[0])
  const [feedback, setFeedback] = useState('')
  const [includeEnv, setIncludeEnv] = useState(false)
  const [copiedFeedback, setCopiedFeedback] = useState(false)
  const profile = loadProfile()
  const personalized = Boolean(profile.nickname || profile.age || profile.goals.length ||
    profile.symptoms.length || profile.duration || profile.regularity)
  const submitting = useRef(false)
  const { periods, observations, date } = history
  useEffect(() => setDays(history.days), [history.days])

  useEffect(() => {
    function updateReminders(event: StorageEvent) {
      if (event.storageArea === localStorage && (event.key === reminderPreferencesKey || event.key === null)) {
        setReminders(readReminderPreferences())
      }
    }
    window.addEventListener('storage', updateReminders)
    return () => window.removeEventListener('storage', updateReminders)
  }, [])

  function saveReminders(change: Partial<ReminderPreferences>) {
    try {
      setReminders(writeReminderPreferences(change))
      setError('')
    } catch {
      setError('Could not save your reminder preferences on this device.')
    }
  }

  const refreshReminderPermission = useEffectEvent(async () => {
    if (permissionRequest.current) return
    const check = ++permissionCheck.current
    try {
      const permission = await checkReminderPermission()
      if (check !== permissionCheck.current) return
      setReminderPermission(permission)
      if (permission !== 'granted' && readReminderPreferences().status !== 'off') {
        saveReminders({ status: 'off' })
      }
    } catch {
      if (check === permissionCheck.current) setReminderPermission(null)
    }
  })

  useEffect(() => {
    if (!supportsReminderPermission) return
    void refreshReminderPermission()
    const listener = App.addListener('resume', () => void refreshReminderPermission())
    return () => {
      permissionCheck.current++
      void listener.then(subscription => subscription.remove()).catch(() => {})
    }
  }, [])

  const effectiveReminderStatus = reminderPermission === 'granted' ? reminders.status : 'off'
  const remindersEnabled = effectiveReminderStatus !== 'off'
  const reminderStatus = { off: 'Off', on: 'On', paused: 'Paused' }[effectiveReminderStatus]
  const reminderPermissionDenied = reminderPermission === 'denied' || reminderPermission === 'prompt-with-rationale'

  async function toggleReminders() {
    if (!supportsReminderPermission || permissionRequest.current) return
    if (remindersEnabled) {
      saveReminders({ status: 'off' })
      return
    }

    permissionRequest.current = true
    permissionCheck.current++
    setRequestingPermission(true)
    setError('')
    try {
      const permission = await requestReminderPermission()
      setReminderPermission(permission)
      if (permission === 'granted') saveReminders({ status: 'on' })
      else if (readReminderPreferences().status !== 'off') saveReminders({ status: 'off' })
    } catch {
      setError('Could not check notification permission. Try again.')
    } finally {
      permissionRequest.current = false
      setRequestingPermission(false)
    }
  }

  async function attempt(action: () => void | Promise<void>) {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setError('')
    setNote('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function handleImportFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    attempt(async () => {
      if (file.size > 2_000_000) throw Error('Choose a JSON file smaller than 2 MB.')
      let payload: any
      try {
        payload = JSON.parse(await file.text())
      } catch {
        throw Error('This file is not valid JSON.')
      }
      const rows: Period[] = validate(payload?.version === 1 ? payload.periods : payload, date, 0)
      const obs: Observation[] = validateObservations(
        payload?.version === 1 ? (payload.observations ?? []) : [],
        date,
        0,
      )
      const notes: Record<string, string> =
        payload?.version === 1 && payload.notes && typeof payload.notes === 'object' ? payload.notes : {}
      const dates = rows.map(p => p.start).concat(obs.map(o => o.day)).sort()
      const range = dates.length ? ` Dates run from ${dates[0]} to ${dates.at(-1)}.` : ' This file is empty.'
      setPending({
        title: 'Replace your journal?',
        message: `Replace ${counts(periods, observations)} on this device with ${counts(rows, obs)} from the file?${range}`,
        confirmLabel: 'Replace journal',
        danger: Boolean(periods.length || observations.length),
        action: () => {
          save(history as unknown as LocalHistory, rows, obs, notes)
          setNote(`Imported ${counts(rows, obs)}.`)
          onReload()
        },
      })
    })
  }

  function handleRetention() {
    const apply = () => {
      applyRetention(history as unknown as LocalHistory, days)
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
        wipe(history as unknown as LocalHistory)
        setNote('Journal erased.')
        onReload()
      },
    })
  }

  const heading = useRef<HTMLHeadingElement>(null)
  const lastPage = useRef<SettingsPage | null>(null)
  const scroll = useRef(0)
  useLayoutEffect(() => {
    if (page) {
      lastPage.current = page
      window.scrollTo(0, 0)
      heading.current?.focus({ preventScroll: true })
    } else if (lastPage.current) {
      document.getElementById('settings-' + lastPage.current)?.focus({ preventScroll: true })
      window.scrollTo(0, scroll.current)
    }
  }, [page])

  function navigate(next: SettingsPage | null) {
    if (next) scroll.current = window.scrollY
    setError('')
    setNote('')
    setDays(history.days)
    onPage(next)
  }

  useAndroidBackAction(Boolean(page), () => navigate(null), 'screen')

  function row(id: SettingsPage, Icon: LucideIcon, detail: string) {
    return (
      <button key={id} id={'settings-' + id} className="settings-link" onClick={() => navigate(id)}>
        <span className="settings-symbol"><Icon size={20} aria-hidden="true" /></span>
        <span>{titles[id]}<small>{detail}</small></span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    )
  }

  return (
    <div className="view-stack settings">
      <div className="settings-heading">
        {page && <button aria-label="Back to settings" onClick={() => navigate(null)}><ArrowLeft size={22} /></button>}
        <h1 ref={heading} tabIndex={-1}>{page ? titles[page] : 'Settings'}</h1>
      </div>
      {error && <p role="alert">{error}</p>}
      {note && <p role="status">{note}</p>}
      {!page && <>
        <section aria-label="Preferences" className="card settings-menu">
          {row('profile', Sprout, personalized ? 'Edit your profile, goals and favorites' : 'Choose what you want to track')}
          {row('tracking', CalendarDays, 'Calendar estimates ' + (showEstimates ? 'on' : 'off') + ' · Daily log shortcuts')}
          {row('reminders', Bell, reminderStatus)}
          <button role="switch" aria-label="Night mode" aria-checked={nightMode} className="settings-link" onClick={onToggleNightMode}>
            <span className="settings-symbol"><MoonStar size={20} aria-hidden="true" /></span>
            Night mode
            <span className={nightMode ? 'switch on' : 'switch'} aria-hidden="true" />
          </button>
        </section>
        <section aria-labelledby="data-heading">
          <h2 className="settings-group" id="data-heading">Your data</h2>
          <div className="card settings-menu">
            {row('backup', Download, 'Export or restore a journal file')}
            {row('sync', Cloud, synced ? 'Connected · Manage account' : 'On this device · Set up sync')}
            {row('privacy', ShieldCheck, history.days ? 'Auto-delete after ' + history.days + ' days' : 'Local storage · Auto-delete off')}
            {row('partner', HeartHandshake, readPartnerShare() ? 'Manage sharing' : 'Set up private sharing')}
          </div>
        </section>
        <div className="card settings-menu">
          {row('help', MessageSquareHeart, 'Send feedback · A note from Alvin')}
        </div>
      </>}
      {page === 'profile' && <div className="card">
        {onOpenOnboarding && (
          <Setting
            icon={Sprout}
            title="Personalize Eile"
            detail={personalized
              ? 'Review your goals and favorite symptoms. Your answers stay on this device.'
              : 'Choose what you want to track. You can skip any question.'}
          >
            <button type="button" className="btn-outline" onClick={onOpenOnboarding}>
              {personalized ? 'Edit preferences' : 'Get started'}
            </button>
            {personalized && (
              <button type="button" className="btn-outline" onClick={() => setPending({
                title: 'Clear your answers?',
                message: 'Remove your personal answers and symptom favorites from this device. Your journal, tracking categories and calendar settings will stay.',
                confirmLabel: 'Clear answers',
                danger: true,
                action: () => {
                  clearProfile(history)
                  setNote('Personal answers cleared.')
                  onReload()
                },
              })}>Clear answers</button>
            )}
          </Setting>
        )}
      </div>}
      {page === 'tracking' && <div className="card">
        <Setting
          icon={CalendarDays}
          title="Calendar estimates"
          detail="Use logged dates to estimate your next period, fertile window and ovulation. These estimates are not for contraception."
        >
          <button
            type="button"
            role="switch"
            aria-label="Calendar estimates"
            aria-checked={showEstimates}
            className="setting-switch-btn"
            onClick={onToggleEstimates}
          >
            {showEstimates ? 'On' : 'Off'}
            <span className={showEstimates ? 'switch on' : 'switch'} aria-hidden="true" />
          </button>
        </Setting>
        <Setting icon={SlidersHorizontal} title="Daily log shortcuts" detail="Show your preferred categories first. All categories stay available.">
          <button className="btn-outline" onClick={onCustomize}>Choose categories</button>
        </Setting>
      </div>}
      {page === 'reminders' && <div className="card">
        <Setting icon={Bell} title="Reminders" detail="Eile sends these reminders on this device.">
          <button
            type="button"
            role="switch"
            aria-label="Period reminders"
            aria-checked={remindersEnabled}
            aria-describedby={reminderPermissionDenied ? 'reminder-permission-help' : undefined}
            className="setting-switch-btn"
            disabled={requestingPermission || !supportsReminderPermission}
            onClick={toggleReminders}
          >
            {reminderStatus}
            <span className={remindersEnabled ? 'switch on' : 'switch'} aria-hidden="true" />
          </button>
          {remindersEnabled && (
            <button type="button" className="btn-outline" onClick={() => saveReminders({ status: reminders.status === 'paused' ? 'on' : 'paused' })}>
              {reminders.status === 'paused' ? 'Resume' : 'Pause'} reminders
            </button>
          )}
        </Setting>
        {reminderPermissionDenied && (
          <p id="reminder-permission-help" className="reminder-permission-help" role="status">
            Reminders are off. In {reminderPlatform === 'ios'
              ? 'Settings → Notifications → Eile, turn on Allow Notifications'
              : 'Settings → Apps → Eile → Notifications, allow notifications'}. Then return here and turn on reminders.
          </p>
        )}
        {!supportsReminderPermission && (
          <p className="reminder-permission-help">Turn on reminders in the Eile app for iOS or Android.</p>
        )}
        {reminderScheduleError && (
          <p className="reminder-permission-help" role="alert">Could not update notifications. Eile will try again when you reopen the app.</p>
        )}
        <Setting icon={TimerReset} title="Time" detail="Use the local time on this device.">
          <input
            type="time"
            aria-label="Reminder time"
            className="reminder-field"
            required
            value={reminders.time}
            onChange={event => {
              if (isReminderTime(event.target.value)) saveReminders({ time: event.target.value })
            }}
          />
        </Setting>
        <Setting icon={CalendarDays} title="Frequency" detail="Choose an estimated start reminder or include days recorded as part of your period.">
          <button
            type="button"
            aria-label={`Reminder frequency: ${REMINDER_FREQUENCIES[reminders.frequency]}`}
            aria-haspopup="dialog"
            aria-expanded={frequencyPickerOpen}
            className="reminder-field reminder-frequency-trigger"
            onClick={event => {
              event.currentTarget.focus()
              setFrequencyPickerOpen(true)
            }}
          >
            <span>{REMINDER_FREQUENCIES[reminders.frequency]}</span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </Setting>
        {frequencyPickerOpen && (
          <Panel title="Reminder frequency" centered onClose={() => setFrequencyPickerOpen(false)}>
            <div className="reminder-frequency-options">
              {(['expected-start', 'period-days'] as const).map(frequency => (
                <button
                  type="button"
                  key={frequency}
                  aria-pressed={reminders.frequency === frequency}
                  onClick={() => {
                    if (reminders.frequency !== frequency) saveReminders({ frequency })
                    setFrequencyPickerOpen(false)
                  }}
                >
                  <span>{REMINDER_FREQUENCIES[frequency]}</span>
                  {reminders.frequency === frequency && <Check size={18} aria-hidden="true" />}
                </button>
              ))}
            </div>
          </Panel>
        )}
      </div>}
      {page === 'backup' && <div className="card">
        <Setting
          icon={Download}
          title="Export and import"
          detail="Save a backup or replace your journal from a file. Keep exported JSON files private."
        >
          <button
            type="button"
            className="btn-outline"
            disabled={busy}
            onClick={() =>
              attempt(() => {
                download(localJournalFile())
                setNote('Export started. Check your downloads for eile.json.')
              })
            }
          >
            <Download size={15} /> Export JSON
          </button>
          <label className="btn-outline import">
            <Upload size={15} /> Import JSON
            <input type="file" accept=".json,application/json" disabled={busy} onChange={handleImportFile} />
          </label>
        </Setting>
      </div>}
      {page === 'privacy' && <>
        <div className="card">
        <Setting
          icon={HardDrive}
          title="On this device"
          detail="Your journal is stored here without encryption. Anyone with access to this browser profile can read it. Clearing site data or losing this device can erase your journal."
        >
          <span>{counts(periods, observations)}</span>
        </Setting>
        <Setting
          icon={TimerReset}
          title="Auto-delete"
          detail="Remove older entries based on their last recorded day. Eile checks when you open or resume the app and at midnight while open."
        >
          <SegmentedControl label="Retention window" value={days} onChange={setDays} options={RETENTION_OPTIONS} />
          {days !== history.days && (
            <button type="button" className="primary" disabled={busy} onClick={handleRetention}>
              {days ? 'Preview' : 'Turn off'}
            </button>
          )}
        </Setting>
        </div>
        <div className="card">
        <Setting icon={Trash2} title="Erase journal" detail="Review your periods and daily logs before deleting them.">
          <button
            type="button"
            className="danger-outline"
            disabled={busy || (!periods.length && !observations.length)}
            onClick={handleEraseJournal}
          >
            Erase journal
          </button>
        </Setting>
        </div>
      </>}
      {page === 'sync' && <VaultSyncCard onReload={onReload} />}
      {page === 'partner' && <PartnerConnectCard history={history} showEstimates={showEstimates} />}
      {page === 'help' && (
        <section className="card feedback-card" aria-label="Write to the engineers">
          <div className="feedback-head">
            <span className="feedback-icon" aria-hidden="true"><MessageSquareHeart size={19} /></span>
            <div>
              <h2>Write to the engineers</h2>
              <p>Found a bug, confusing screen, or feature you wish existed? Write straight to the people building Eile.</p>
            </div>
          </div>

          <div className="feedback-topics" role="group" aria-label="Feedback topic">
            {FEEDBACK_TOPICS.map(item => (
              <button
                key={item}
                type="button"
                aria-pressed={topic === item}
                className={topic === item ? 'feedback-topic active' : 'feedback-topic'}
                onClick={() => { setTopic(item); setCopiedFeedback(false) }}
              >
                {item}
              </button>
            ))}
          </div>

          <textarea
            className="feedback-textarea"
            rows={4}
            maxLength={2000}
            aria-label="Message to the engineers"
            placeholder="Tell us what happened or what you'd like to see in Eile…"
            value={feedback}
            onChange={e => { setFeedback(e.target.value); setCopiedFeedback(false) }}
          />

          <label className="feedback-check">
            <input
              type="checkbox"
              checked={includeEnv}
              onChange={e => setIncludeEnv(e.target.checked)}
            />
            <span>Include screen size &amp; browser info (never includes your cycle data)</span>
          </label>

          <div className="feedback-actions">
            <a
              className={`primary feedback-send${!feedback.trim() ? ' is-empty' : ''}`}
              href={(() => {
                const subject = `[Eile · ${topic}]`
                const envBlock = includeEnv
                  ? `\n\n---\nViewport: ${window.innerWidth}x${window.innerHeight}\nBrowser: ${navigator.userAgent}`
                  : ''
                const body = (feedback.trim() || 'Hi Eile team,\n\n') + envBlock
                return `mailto:${ENGINEER_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
              })()}
            >
              <Mail size={16} /> Send email
            </a>
            <button
              type="button"
              className="btn-outline"
              onClick={async () => {
                const envBlock = includeEnv
                  ? `\n\n---\nViewport: ${window.innerWidth}x${window.innerHeight}\nBrowser: ${navigator.userAgent}`
                  : ''
                const formatted = `To: ${ENGINEER_EMAIL}\nSubject: [Eile · ${topic}]\n\n${feedback.trim()}${envBlock}`
                try {
                  await navigator.clipboard.writeText(formatted)
                  setCopiedFeedback(true)
                  setTimeout(() => setCopiedFeedback(false), 2400)
                } catch {
                  setError(`Copy unavailable. You can email ${ENGINEER_EMAIL} directly.`)
                }
              }}
            >
              {copiedFeedback ? <Check size={15} /> : <Copy size={15} />}
              {copiedFeedback ? 'Copied' : 'Copy message'}
            </button>
          </div>

          <small className="feedback-privacy">
            <Lock size={12} aria-hidden="true" />
            Sends via your own mail app to {ENGINEER_EMAIL}. Your cycle logs and private notes are never attached.
          </small>
          <details className="about-eile">
            <summary>About Eile · A note from Alvin</summary>
            <p>Hi. I’m Alvin. Nobody should have to pay a subscription just to track their own cycle, or trust third parties with their most sensitive health data.</p>
            <p>All my life I’ve built things that nobody really needed. This is different, and worth all the effort.</p>
            <p>Thank you for trusting Eile on your device.</p>
          </details>
        </section>
      )}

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
