import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Activity,
  Ban,
  BatteryCharging,
  BatteryLow,
  BedDouble,
  Bike,
  Check,
  CircleAlert,
  CircleDot,
  Cloud,
  CloudLightning,
  CloudMoon,
  CloudRain,
  ChevronLeft,
  Cookie,
  Droplet,
  Droplets,
  Dumbbell,
  Feather,
  Flame,
  FlaskConical,
  Flower2,
  Footprints,
  Heart,
  Lock,
  Moon,
  PersonStanding,
  Pill,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Smile,
  Sparkles,
  Sun,
  TestTube2,
  Thermometer,
  Trash2,
  Utensils,
  Waves,
  Wind,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import Panel from './ui/Panel'
import SaveToast, { SAVE_NOTICE_DURATION } from './ui/SaveToast'
import SoftIcon, { hasSoftIcon } from './SoftIcons'
import { daysBetween, formatDay, offsetDay } from './dates'
import {
  computeCycleEstimates,
  computeProjectedContinuationDays,
  getCycleFertileWindow,
  getDayState,
  type DayIndexEntry,
} from './dayIndex'
import {
  readNote,
  readShowEstimates,
  saveLocalCategories,
  saveNote,
  saveObservations,
} from './storage'
import type { CatalogItem, HistoryState, Observation } from './types'
import { defaultKindMeta } from './catalog'
import { clotMeasurements, clotPresence, isClotKind } from './clotLog'
import { loadProfile } from './profile'
import './day-panel.css'

const intensity = new Set(['flow_light', 'flow_medium', 'flow_heavy'])
const TILE_CATEGORIES = new Set(['flow', 'mood', 'symptoms', 'sex'])
const WARM_MOODS = new Set(['mood_calm', 'mood_happy', 'mood_energetic', 'mood_grateful'])
const WEEKDAY_LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
const MAX_NOTE_LENGTH = 280

function getTileTone(categoryId: string, kind: string): string {
  if (categoryId === 'flow') return 'tile-rose'
  if (categoryId === 'mood') return WARM_MOODS.has(kind) ? 'tile-amber' : 'tile-plum'
  if (categoryId === 'symptoms' || categoryId === 'sex') return 'tile-plum'
  return 'tile-teal'
}

interface QuickFeeling {
  kind: string
  label: string
  tone: string
  icon: LucideIcon
}

const QUICK_FEELINGS: QuickFeeling[] = [
  { kind: 'mood_calm', label: 'Calm', tone: 'quick-amber', icon: Feather },
  { kind: 'cramps', label: 'Cramps', tone: 'quick-rose', icon: Zap },
  { kind: 'bloating', label: 'Bloating', tone: 'quick-peach', icon: Waves },
  { kind: 'fatigue', label: 'Fatigue', tone: 'quick-teal', icon: BatteryLow },
]

const ITEM_ICONS: Record<string, LucideIcon> = {
  // Flow
  flow_light: Droplet,
  flow_medium: Droplets,
  flow_heavy: Droplets,
  spotting: CircleDot,
  // Symptoms
  cramps: Zap,
  headache: Sparkles,
  fatigue: BatteryLow,
  bloating: Waves,
  tender_breasts: Heart,
  backache: Activity,
  nausea: Wind,
  acne: CircleDot,
  body_ache: Activity,
  hot_flashes: Flame,
  dizziness: RefreshCw,
  // Mood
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
  // Discharge
  discharge_dry: Wind,
  discharge_sticky: CircleDot,
  discharge_creamy: Droplet,
  discharge_egg_white: Sparkles,
  discharge_watery: Droplets,
  discharge_unusual: CircleAlert,
  // Activity
  activity_none: Ban,
  activity_walking: Footprints,
  activity_yoga: PersonStanding,
  activity_running: Activity,
  activity_gym: Dumbbell,
  activity_cycling: Bike,
  activity_swimming: Waves,
  // Sleep & energy
  sleep_good: Moon,
  sleep_poor: CloudMoon,
  sleep_vivid_dreams: Sparkles,
  sleep_nap: BedDouble,
  energy_high: BatteryCharging,
  energy_low: BatteryLow,
  // Digestion
  digestion_normal: Utensils,
  digestion_constipated: CircleDot,
  digestion_diarrhea: Waves,
  digestion_cravings: Cookie,
  // Sex & drive
  sex_protected: ShieldCheck,
  sex_unprotected: ShieldAlert,
  sex_none: Ban,
  libido_high: Flame,
  sex_pain: CircleAlert,
  // Biometrics
  bbt_c: Thermometer,
  // Contraceptives
  oc_on_time: Pill,
  oc_missed: CircleAlert,
  oc_double: Pill,
  bc_condom: ShieldCheck,
  bc_diaphragm: ShieldCheck,
  bc_cervical_cap: ShieldCheck,
  bc_sponge: ShieldCheck,
  bc_spermicide: ShieldCheck,
  bc_withdrawal: ShieldAlert,
  ec_taken: ShieldAlert,
  bc_shot: Pill,
  patch_new: Pill,
  patch_removed: Pill,
  ring_new: Pill,
  ring_removed: Pill,
  iud_new: ShieldCheck,
  iud_strings: ShieldCheck,
  iud_removed: ShieldAlert,
  implant_new: ShieldCheck,
  implant_removed: ShieldAlert,
  // Tests
  lh_positive: TestTube2,
  lh_negative: TestTube2,
  pregnancy_negative: FlaskConical,
  pregnancy_positive: FlaskConical,
}

interface MeasurementProps {
  item: CatalogItem
  draft?: string
  setDraft: (value: string | null) => void
  entry?: Observation
  onChange: (value: number | null) => boolean
}

function Measurement({ item, entry, onChange, draft, setDraft }: MeasurementProps) {
  const value = draft ?? entry?.value ?? ''
  return (
    <form className="num-obs-row" onSubmit={event => {
      event.preventDefault()
      if (onChange(Number(value))) setDraft(null)
    }}>
      <label htmlFor={item.kind}>{item.label}{item.unit && ` (${item.unit})`}</label>
      <div className="num-obs-controls">
        <input id={item.kind} type="number" inputMode="decimal" min={item.min} max={item.max}
          step={item.kind === 'blood_clot_count' ? 1 : 'any'} placeholder={item.placeholder} required value={value}
          onChange={event => setDraft(event.target.value)} />
        <button className="btn-outline" disabled={value === '' || draft == null}>Save</button>
        {entry && (
          <button type="button" className="danger-ghost" aria-label={'Clear ' + item.label}
            onClick={() => { if (onChange(null)) setDraft(null) }}>
            <Trash2 size={16} />
          </button>
        )}
      </div>
    </form>
  )
}

export interface DayPanelProps {
  day: string
  history: HistoryState
  dayIndex: Map<string, DayIndexEntry>
  category?: string
  showEstimates?: boolean
  onSelectDay?: (date: string) => void
  onClose: () => void
  onReload: () => void
}

export default function DayPanel({
  day,
  history,
  dayIndex,
  category,
  showEstimates,
  onSelectDay,
  onClose,
  onReload,
}: DayPanelProps) {
  // Keep unsaved measurements across searches and day changes, scoped to this panel.
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [loggedOnly, setLoggedOnly] = useState(false)
  const [query, setQuery] = useState('')
  const [showAll, setShowAll] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [note, setNote] = useState(() => readNote(day))
  const [savedNote, setSavedNote] = useState(() => readNote(day))
  const { catalog, enabledCategories, observations } = history
  const [preferred] = useState(() => new Set(loadProfile().symptoms))
  const quickFeelings = useMemo(() => {
    const picks = catalog.flatMap(c => c.items)
      .filter(item => preferred.has(item.kind) && item.type !== 'number' && !isClotKind(item.kind))
      .map((item, index) => ({
        kind: item.kind,
        label: item.label,
        icon: ITEM_ICONS[item.kind] ?? Activity,
        tone: QUICK_FEELINGS[index % QUICK_FEELINGS.length].tone,
      }))
    return [...picks, ...QUICK_FEELINGS.filter(item => !preferred.has(item.kind))].slice(0, 4)
  }, [catalog, preferred])
  const estimatesOn = showEstimates ?? readShowEstimates()
  const entries = getDayState(dayIndex, day).observations
  const selectedClotPresence = clotPresence.find(option => entries.some(entry => entry.kind === option.kind))
  const customize = category === 'customize'
  const effectiveCategory = showAll ? 'all' : category
  const isSexBundle = effectiveCategory === 'sex'
  const focused = !isSexBundle ? catalog.find(c => c.id === effectiveCategory) : undefined
  const bundleCats = isSexBundle
    ? catalog.filter(c => c.id === 'sex' || c.id === 'contraceptives')
    : null
  const title = customize
    ? 'Customize daily log'
    : isSexBundle
      ? 'Sex & contraceptives'
      : focused?.label ?? 'All categories'
  const subtitle = customize
    ? 'Choose your shortcuts. Recorded entries stay visible on the day you logged them.'
    : formatDay(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  const filter = query.toLowerCase().trim()
  const matching = bundleCats
    ? bundleCats
    : focused
      ? [focused]
      : [...catalog].sort((a, b) => Number(enabledCategories.includes(b.id)) - Number(enabledCategories.includes(a.id)))
        .map(c => c.label.toLowerCase().includes(filter)
          ? c
          : { ...c, items: c.items.filter(i => i.label.toLowerCase().includes(filter) || (i.group && i.group.toLowerCase().includes(filter))) }
        ).filter(c => c.items.length)
  const visible = loggedOnly
    ? matching.map(c => ({ ...c, items: c.items.filter(i => entries.some(o => o.kind === i.kind)) }))
        .filter(c => c.items.length)
    : matching
  const scopedCats = bundleCats ?? (focused ? [focused] : null)
  const showQuickLog = !scopedCats && !filter && !loggedOnly
  const showSelectionHint = !showQuickLog && visible.some(c => c.items.some(item => item.type !== 'number'))
  const selectionHint = 'Selections save automatically'
  const inFocus = (entry: Observation) => Boolean(entry.day === day && scopedCats?.some(c => c.items.some(i => i.kind === entry.kind)))

  useEffect(() => () => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
  }, [])

  useEffect(() => {
    const next = readNote(day)
    setNote(next)
    setSavedNote(next)
  }, [day])

  const weekDays = useMemo(() => {
    const weekStart = offsetDay(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7))
    return Array.from({ length: 7 }, (_, i) => offsetDay(weekStart, i))
  }, [day])

  const weekEstimates = useMemo(() => {
    const projected = new Set<string>()
    const fertile = new Set<string>()
    const ovulation = new Set<string>()
    if (!estimatesOn || !history.periods?.length) {
      return { projected, fertile, ovulation }
    }
    const proj = computeProjectedContinuationDays(
      history.periods, history.summary, history.date,
      { onlyRecent: true, showNextPeriod: true },
    ).days
    for (const d of proj) projected.add(d)

    const addWindow = (win: ReturnType<typeof getCycleFertileWindow>) => {
      if (!win) return
      ovulation.add(win.ovulationDay)
      const span = daysBetween(win.fertileStart, win.fertileEnd)
      for (let i = 0; i <= span; i++) fertile.add(offsetDay(win.fertileStart, i))
    }
    for (let i = 1; i < history.periods.length; i++) {
      const cycleStart = history.periods[i].start
      const nextStart = history.periods[i - 1].start
      addWindow(getCycleFertileWindow(cycleStart, daysBetween(cycleStart, nextStart)))
    }
    const est = computeCycleEstimates(history.periods, history.date)
    if (est) {
      addWindow(getCycleFertileWindow(history.periods[0].start, est.typicalLength))
      if (est.nextPeriodStart) {
        addWindow(getCycleFertileWindow(est.nextPeriodStart, est.typicalLength))
      }
    }
    return { projected, fertile, ovulation }
  }, [estimatesOn, history.periods, history.summary, history.date])

  function commit(write: () => void, message: string): boolean {
    try {
      write()
      onReload()
      setError('')
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
      setNotice(message)
      noticeTimer.current = setTimeout(() => setNotice(''), SAVE_NOTICE_DURATION)
      return true
    } catch (err) {
      if (noticeTimer.current) clearTimeout(noticeTimer.current)
      setNotice('')
      setError(err instanceof Error ? err.message : String(err))
      return false
    }
  }

  function changeEntry({ kind, label }: Pick<CatalogItem, 'kind' | 'label'>, value: number | null | undefined): boolean {
    const next = observations.filter(o => {
      if (o.day !== day) return true
      if (value !== null && intensity.has(kind) && intensity.has(o.kind)) return false
      return o.kind !== kind
    })
    if (value !== null) {
      next.push(value === undefined ? { day, kind } : { day, kind, value })
    }
    return commit(() => saveObservations(history, next), value === null ? `${label} removed` : `${label} saved`)
  }

  function setClotPresence(kind: string | null) {
    if (kind === selectedClotPresence?.kind) return
    const next = observations.filter(o => o.day !== day || !isClotKind(o.kind))
    if (kind) next.push({ day, kind })
    if (commit(() => saveObservations(history, next), kind ? 'Blood clot entry saved' : 'Blood clot entry cleared')) {
      setDrafts(prev => {
        const nextDrafts = { ...prev }
        for (const measurement of clotMeasurements) delete nextDrafts[`${day}:${measurement}`]
        return nextDrafts
      })
    }
  }

  function renderMeasurement(item: CatalogItem) {
    const key = day + ':' + item.kind
    const entry = entries.find(o => o.kind === item.kind)
    return <Measurement key={key} item={item} entry={entry}
      draft={drafts[key]}
      setDraft={value => setDrafts(prev => {
        const next = { ...prev }
        if (value === null || value === String(entry?.value ?? '')) delete next[key]
        else next[key] = value
        return next
      })}
      onChange={value => changeEntry(item, value)} />
  }

  function persistNote() {
    const trimmed = note.trim().slice(0, MAX_NOTE_LENGTH)
    if (trimmed === savedNote) return true
    if (commit(() => saveNote(day, trimmed), trimmed ? 'Note saved' : 'Note cleared')) {
      setNote(trimmed)
      setSavedNote(trimmed)
      return true
    }
    return false
  }

  function handleClose() {
    if (!persistNote()) return
    if (Object.keys(drafts).length && !window.confirm('Discard unsaved measurements for this session?')) return
    onClose()
  }

  function handleBack() {
    if (!showAll) return handleClose()
    setShowAll(false)
    setQuery('')
    setLoggedOnly(false)
  }

  function toggleCategory(id: string) {
    const next = enabledCategories.includes(id)
      ? enabledCategories.filter(c => c !== id)
      : [...enabledCategories, id]
    commit(() => saveLocalCategories(next), 'Shortcuts updated')
  }

  const noteDirty = note.trim() !== savedNote
  const dailyNote = (
    <section className="daily-note-card" aria-label="Daily note">
      <div className="daily-note-head">
        <label htmlFor="daily-note-input">Daily note</label>
        <span className="note-count">{note.length}/{MAX_NOTE_LENGTH}</span>
      </div>
      <textarea
        id="daily-note-input"
        className="daily-note-textarea"
        rows={2}
        maxLength={MAX_NOTE_LENGTH}
        placeholder="Add a private note for this day…"
        value={note}
        onChange={event => setNote(event.target.value)}
        onBlur={persistNote}
      />
      <div className="daily-note-foot">
        <span className="note-hint"><Lock size={12} aria-hidden="true" /> Stays on this device</span>
        {noteDirty && (
          <button type="button" className="btn-outline daily-note-save" onClick={persistNote}>
            Save note
          </button>
        )}
      </div>
    </section>
  )

  return (
    <Panel title={title} subtitle={subtitle} onClose={handleClose} onBack={handleBack} footerClassName="logging-actions" footer={<>
      <SaveToast message={notice} error={error} />
      {scopedCats && entries.some(o => inFocus(o) && !isClotKind(o.kind)) && !scopedCats.some(c => c.items.some(i => i.type === 'number' && !isClotKind(i.kind))) &&
        <button className="danger-ghost" onClick={() =>
          window.confirm(`Clear the logged ${focused?.id === 'flow' ? 'flow and spotting entries' : 'entries in this category'} for ${formatDay(day, { month: 'long', day: 'numeric' })}?`) &&
          commit(() => saveObservations(history, observations.filter(o => !inFocus(o) || isClotKind(o.kind))), 'Entries cleared')
        }>Clear</button>}
      {!customize && (scopedCats || showAll) && (
        <button type="button" className="btn-outline" onClick={showAll ? handleBack : () => setShowAll(true)}>
          {showAll ? <><ChevronLeft size={16} aria-hidden="true" />Back</> : 'All categories'}
        </button>
      )}
      <div className="panel-footer-spacer" />
      <button className="primary" onClick={handleClose}>Done</button>
    </>}>
      {customize ? (
        <div className="cat-toggle-list">
          {catalog.map(c => {
            const on = enabledCategories.includes(c.id)
            return (
              <button key={c.id} role="switch" aria-checked={on} className="cat-toggle-row"
                onClick={() => toggleCategory(c.id)}>
                <div>
                  <strong>{c.label}</strong>
                  <small>{c.items.slice(0, 4).map(i => i.label).join(', ')}</small>
                </div>
                <span className={on ? 'switch on' : 'switch'} aria-hidden="true" />
              </button>
            )
          })}
        </div>
      ) : (
        <div className="daily-editor">
          {onSelectDay && (
            <div className="track-week-strip" role="group" aria-label="Switch day">
              {weekDays.map((d, idx) => {
                const state = getDayState(dayIndex, d)
                const isRecorded = Boolean(state.period)
                const isProjected = !isRecorded && weekEstimates.projected.has(d)
                const isFertile = !isRecorded && !isProjected && weekEstimates.fertile.has(d)
                const isOvulation = !isRecorded && !isProjected && weekEstimates.ovulation.has(d)
                const hasLogs = state.observations.length > 0 || Boolean(history.notes?.[d])
                const isFuture = d > history.date
                return (
                  <button
                    key={d}
                    type="button"
                    disabled={isFuture}
                    aria-pressed={d === day}
                    aria-current={d === history.date ? 'date' : undefined}
                    aria-label={
                      formatDay(d, { weekday: 'long', month: 'long', day: 'numeric' }) +
                      (hasLogs ? ', has entries' : '') +
                      (isRecorded ? ', period' : '') +
                      (isProjected ? ', estimated period' : '') +
                      (isOvulation ? ', estimated ovulation' : isFertile ? ', estimated fertile' : '')
                    }
                    className={
                      'track-week-day' +
                      (isRecorded ? ' recorded' : '') +
                      (isProjected ? ' projected' : '') +
                      (isFertile ? ' fertile' : '')
                    }
                    onClick={() => {
                      if (d !== day && persistNote()) {
                        setLoggedOnly(false)
                        setQuery('')
                        setNotice('')
                        onSelectDay(d)
                      }
                    }}
                  >
                    <small>{WEEKDAY_LETTERS[idx]}</small>
                    <span className="track-week-pill">
                      {isOvulation && <em className="track-ovulation-dot" aria-hidden="true" />}
                      {Number(d.slice(-2))}
                    </span>
                    <i className={hasLogs ? 'track-week-dot logged' : 'track-week-dot'} aria-hidden="true" />
                  </button>
                )
              })}
            </div>
          )}

          {!scopedCats && (
            <div className="daily-filter" role="group" aria-label="Show entries">
              <button type="button" aria-pressed={!loggedOnly} onClick={() => setLoggedOnly(false)}>All categories</button>
              <button type="button" aria-pressed={loggedOnly} onClick={() => setLoggedOnly(true)}>Logged ({entries.length})</button>
            </div>
          )}

          {!scopedCats && <label className="search-box">
            <Search size={16} />
            <input type="search" aria-label="Search categories and symptoms" placeholder="Search categories and symptoms"
              value={query} onChange={event => setQuery(event.target.value)} />
          </label>}

          {showQuickLog && (
            <section className="quick-feelings-card" aria-label="Quick log">
              <div className="quick-feelings-head">
                <h3>{day === history.date ? 'How are you feeling?' : 'How did you feel?'}</h3>
                <small>{selectionHint}</small>
              </div>
              <div className="quick-feelings-grid">
                {quickFeelings.map(item => {
                  const active = entries.some(o => o.kind === item.kind)
                  const Icon = item.icon
                  return (
                    <button
                      key={item.kind}
                      type="button"
                      aria-pressed={active}
                      className={`quick-feeling-btn ${item.tone}${active ? ' active' : ''}`}
                      onClick={() => changeEntry(item, active ? null : undefined)}
                    >
                      <span className="quick-feeling-circle" aria-hidden="true">
                        {hasSoftIcon(item.kind) ? <SoftIcon kind={item.kind} size={32} /> : <Icon size={19} />}
                        {active && <span className="quick-feeling-badge"><Check size={11} /></span>}
                      </span>
                      <span className="quick-feeling-label">{item.label}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          )}

          {!scopedCats && !filter && dailyNote}

          {showSelectionHint && <small>{selectionHint}</small>}
          {!visible.length && <p className="empty-note" role="status">{filter ? 'No matches. Try another search.' : 'No entries for this day. Choose All categories to log one.'}</p>}
          {visible.map(c => {
            const useTiles = TILE_CATEGORIES.has(c.id)
            const hint = showQuickLog && c.id === 'symptoms' ? selectionHint : c.hint
            const items = c.items.filter(item => !isClotKind(item.kind))
            const showClots = c.items.some(item => isClotKind(item.kind))
            const hasGroups = items.some(item => item.group)
            const sections: Array<[string, CatalogItem[]]> = hasGroups
              ? Array.from(
                  items.reduce((map, item) => {
                    const key = item.group || ''
                    if (!map.has(key)) map.set(key, [])
                    map.get(key)!.push(item)
                    return map
                  }, new Map<string, CatalogItem[]>()),
                )
              : items.length ? [['', items]] : []
            return (
              <section key={c.id} className={`panel-section cat-group-card cat-${c.id}${focused ? ' is-focused' : ''}`}>
                {!focused && (
                  <div className="cat-group-head">
                    <h3>{c.label}</h3>
                    {hint && <small>{hint}</small>}
                  </div>
                )}
                {c.id === 'flow' && <small>Choose one flow level. Spotting and clots can be logged separately.</small>}
                {sections.map(([groupLabel, groupItems]) => (
                  <div key={groupLabel || 'default'} className={groupLabel ? 'cat-subgroup' : undefined}>
                    {groupLabel && <span className="cat-subgroup-label">{groupLabel}</span>}
                    <div
                      className={useTiles ? 'tile-grid' : 'obs-chips'}
                      role="group"
                      aria-label={groupLabel ? `${c.label}: ${groupLabel}` : c.label}
                    >
                      {[...groupItems].sort((a, b) => Number(preferred.has(b.kind)) - Number(preferred.has(a.kind))).map(item => {
                        const entry = entries.find(o => o.kind === item.kind)
                        const Icon = ITEM_ICONS[item.kind]
                        if (item.type === 'number') return renderMeasurement(item)
                        if (useTiles) {
                          const tone = getTileTone(c.id, item.kind)
                          const soft = hasSoftIcon(item.kind)
                          return (
                            <button
                              key={item.kind}
                              type="button"
                              aria-pressed={Boolean(entry)}
                              className={`obs-tile ${tone}${soft ? ' has-soft' : ''}${entry ? ' active' : ''}`}
                              onClick={() => changeEntry(item, entry ? null : undefined)}
                            >
                              <span className="obs-tile-box" aria-hidden="true">
                                {soft
                                  ? <SoftIcon kind={item.kind} size={42} />
                                  : Icon && <Icon size={22} strokeWidth={2.1} />}
                                {entry && (
                                  <span className="obs-tile-check">
                                    <Check size={11} strokeWidth={3} />
                                  </span>
                                )}
                              </span>
                              <span className="obs-tile-label">{item.label}</span>
                            </button>
                          )
                        }
                        const softChip = hasSoftIcon(item.kind)
                        return (
                          <button key={item.kind} type="button" aria-pressed={Boolean(entry)}
                            className={`obs-chip tinted-chip${entry ? ' active' : ''}`}
                            onClick={() => changeEntry(item, entry ? null : undefined)}>
                            {entry
                              ? <Check size={16} strokeWidth={2.4} aria-hidden="true" />
                              : softChip
                                ? <SoftIcon kind={item.kind} size={22} />
                                : Icon && <Icon size={16} strokeWidth={2} aria-hidden="true" />}
                            <span>{item.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
                {showClots && (
                  <section className="panel-section clot-log" aria-labelledby="clot-log-title">
                    <h3 id="clot-log-title">Blood clots</h3>
                    <div className="obs-chips" role="group" aria-label="Did you notice blood clots?">
                      {clotPresence.map(({ kind, label }) => {
                        const active = selectedClotPresence?.kind === kind
                        return (
                          <button key={kind} type="button" aria-pressed={active}
                            className={`obs-chip tinted-chip${active ? ' active' : ''}`}
                            onClick={() => setClotPresence(kind)}>
                            {active && <Check size={16} aria-hidden="true" />}
                            {label}
                          </button>
                        )
                      })}
                    </div>
                    {selectedClotPresence?.kind === 'blood_clots' && (
                      <>
                        <small>Size and count are optional. Use the daily note for more context.</small>
                        {clotMeasurements.map(kind => renderMeasurement(defaultKindMeta[kind]))}
                      </>
                    )}
                    {selectedClotPresence && (
                      <button type="button" className="danger-ghost clot-clear"
                        onClick={() => setClotPresence(null)}>Clear clot entry</button>
                    )}
                  </section>
                )}
              </section>
            )
          })}
          {focused?.id === 'flow' && dailyNote}
        </div>
      )}
    </Panel>
  )
}
