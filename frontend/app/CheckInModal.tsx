import { useState } from 'react'
import {
  BatteryCharging,
  BatteryLow,
  Check,
  Cloud,
  CloudLightning,
  CloudMoon,
  CloudRain,
  Droplet,
  Feather,
  Flame,
  Flower2,
  Heart,
  Lock,
  Moon,
  RefreshCw,
  Smile,
  Sparkles,
  Sun,
  Waves,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import './day-panel.css'
import Panel from './ui/Panel'
import SoftIcon, { hasSoftIcon } from './SoftIcons'
import { formatDay } from './dates'
import { readNote, saveNote, saveObservations } from './storage'
import type { HistoryState, Observation } from './types'

const WARM_MOODS = new Set(['mood_calm', 'mood_happy', 'mood_energetic', 'mood_grateful'])
const SLEEP_EXCLUSIVE = ['sleep_good', 'sleep_poor']
const ENERGY_EXCLUSIVE = ['energy_high', 'energy_low']

const MOOD_KINDS = [
  'mood_calm',
  'mood_happy',
  'mood_energetic',
  'mood_grateful',
  'mood_sensitive',
  'mood_change',
  'mood_irritable',
  'mood_anxious',
  'mood_overwhelmed',
  'mood_low',
]

const SYMPTOM_KINDS = ['cramps', 'headache', 'fatigue', 'bloating', 'tender_breasts', 'spotting']

const KIND_ICONS: Record<string, LucideIcon> = {
  mood_calm: Feather,
  mood_happy: Smile,
  mood_energetic: Sun,
  mood_grateful: Heart,
  mood_sensitive: Flower2,
  mood_change: RefreshCw,
  mood_irritable: Flame,
  mood_anxious: CloudLightning,
  mood_overwhelmed: CloudRain,
  mood_low: Cloud,
  sleep_good: Moon,
  sleep_poor: CloudMoon,
  energy_high: BatteryCharging,
  energy_low: BatteryLow,
  cramps: Zap,
  headache: Sparkles,
  fatigue: BatteryLow,
  bloating: Waves,
  tender_breasts: Heart,
  spotting: Droplet,
}

interface CheckInGroup {
  id: string
  label: string
  hint?: string
  kinds: string[]
  exclusive?: string[]
  layout: 'tiles' | 'pair'
  pairTone?: string
}

const groups: CheckInGroup[] = [
  { id: 'mood', label: 'Mood', hint: 'Tap any that fit right now', kinds: MOOD_KINDS, layout: 'tiles' },
  { id: 'sleep', label: 'Sleep', kinds: SLEEP_EXCLUSIVE, exclusive: SLEEP_EXCLUSIVE, layout: 'pair', pairTone: 'pair-teal' },
  { id: 'energy', label: 'Energy', kinds: ENERGY_EXCLUSIVE, exclusive: ENERGY_EXCLUSIVE, layout: 'pair', pairTone: 'pair-amber' },
  { id: 'symptoms', label: 'Physical symptoms', kinds: SYMPTOM_KINDS, layout: 'tiles' },
]

const fields = new Set(groups.flatMap(g => g.kinds))

export interface CheckInModalProps {
  history: HistoryState
  day: string
  onClose: () => void
  onSaved: () => void
}

export default function CheckInModal({ history, day, onClose, onSaved }: CheckInModalProps) {
  const { observations } = history
  const included = (entry: Observation) => entry.day === day && fields.has(entry.kind)
  const [choices, setChoices] = useState<Set<string>>(() => new Set(observations.filter(included).map(o => o.kind)))
  const [initialChoices] = useState(choices)
  const [initialNote] = useState(() => readNote(day))
  const [note, setNote] = useState(initialNote)

  function requestClose() {
    const changed = note !== initialNote || choices.size !== initialChoices.size ||
      Array.from(choices).some(kind => !initialChoices.has(kind))
    if (!changed || window.confirm('Discard this unsaved check-in?')) onClose()
  }

  const [error, setError] = useState('')
  const labels = new Map(history.catalog.flatMap(c => c.items.map(item => [item.kind, item.label] as const)))

  function toggle(kind: string, exclusive?: string[]) {
    const next = new Set(choices)
    if (next.has(kind)) {
      next.delete(kind)
    } else {
      if (exclusive) exclusive.forEach(k => next.delete(k))
      next.add(kind)
    }
    setChoices(next)
  }

  function save() {
    try {
      saveObservations(history, [
        ...observations.filter(o => !included(o)),
        ...Array.from(choices, kind => ({ day, kind })),
      ])
      saveNote(day, note)
      onSaved()
    } catch (err) { setError(err instanceof Error ? err.message : String(err)) }
  }

  return (
    <Panel
      title="Daily check-in"
      subtitle={formatDay(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
      onClose={requestClose}
      error={error}
      footerClassName="logging-actions"
      footer={<>
        <button className="btn-outline" onClick={requestClose}>Cancel</button>
        <div className="panel-footer-spacer" />
        <button className="primary" onClick={save}>Save check-in</button>
      </>}
    >
      <div className="daily-editor checkin-editor">
        {groups.map(group => (
          <section key={group.id} className="panel-section checkin-section">
            <div className="checkin-section-head">
              <h3>{group.label}</h3>
              {group.hint && <small>{group.hint}</small>}
            </div>
            {group.layout === 'pair' ? (
              <div className="pair-grid" role="group" aria-label={group.label}>
                {group.kinds.map(kind => {
                  const active = choices.has(kind)
                  const Icon = KIND_ICONS[kind]
                  const soft = hasSoftIcon(kind)
                  return (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={active}
                      className={`pair-card ${group.pairTone}${soft ? ' has-soft' : ''}${active ? ' active' : ''}`}
                      onClick={() => toggle(kind, group.exclusive)}
                    >
                      <span className="pair-card-icon" aria-hidden="true">
                        {soft ? <SoftIcon kind={kind} size={30} /> : Icon && <Icon size={18} strokeWidth={2.1} />}
                      </span>
                      <span className="pair-card-label">{labels.get(kind) ?? kind}</span>
                      {active && (
                        <span className="pair-card-check" aria-hidden="true">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="tile-grid" role="group" aria-label={group.label}>
                {group.kinds.map(kind => {
                  const active = choices.has(kind)
                  const Icon = KIND_ICONS[kind]
                  const tileTone = group.id === 'mood'
                    ? (WARM_MOODS.has(kind) ? 'tile-amber' : 'tile-plum')
                    : 'tile-plum'
                  const soft = hasSoftIcon(kind)
                  return (
                    <button
                      key={kind}
                      type="button"
                      aria-pressed={active}
                      className={`obs-tile ${tileTone}${soft ? ' has-soft' : ''}${active ? ' active' : ''}`}
                      onClick={() => toggle(kind, group.exclusive)}
                    >
                      <span className="obs-tile-box" aria-hidden="true">
                        {soft
                          ? <SoftIcon kind={kind} size={42} />
                          : Icon && <Icon size={22} strokeWidth={2.1} />}
                        {active && (
                          <span className="obs-tile-check">
                            <Check size={11} strokeWidth={3} />
                          </span>
                        )}
                      </span>
                      <span className="obs-tile-label">{labels.get(kind) ?? kind}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>
        ))}

        <section className="panel-section private-note-section">
          <div className="checkin-section-head">
            <label htmlFor="checkin-private-note"><h3>Private note</h3></label>
            {note.length > 0 && <small className="note-count">{note.length}/280</small>}
          </div>
          <input
            id="checkin-private-note"
            type="text"
            className="private-note-input"
            maxLength={280}
            placeholder="Optional private note for this day…"
            value={note}
            onChange={event => setNote(event.target.value)}
          />
          <small className="note-hint">
            <Lock size={12} aria-hidden="true" />
            Kept on this device; excluded from summaries by default.
          </small>
        </section>
      </div>
    </Panel>
  )
}
