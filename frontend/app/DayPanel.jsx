import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronLeft, ChevronRight, Search, SlidersHorizontal, Trash2 } from 'lucide-react'
import Panel from './ui/Panel.jsx'
import { DEFAULT_CATALOG, DEFAULT_ENABLED_CATEGORIES } from './catalog.js'
import { daysBetween } from './dates.js'
import { getDayState } from './dayIndex.js'
import { saveLocalCategories, saveObservations } from './storage.js'
import { deleteObservation, saveCategories, writeObservation } from './journal.js'

function addDays(isoDay, offset) {
  const d = new Date(isoDay + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

function formatHeading(isoDay, today) {
  if (isoDay === today) return 'Today'
  return new Date(isoDay + 'T00:00:00Z').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

export default function DayPanel({
  day,
  history,
  dayIndex,
  server,
  onSelectDay,
  onClose,
  onReload,
}) {
  const state = getDayState(dayIndex, day)
  const dayObservations = state.observations
  const catalog = history.catalog ?? DEFAULT_CATALOG
  const enabledCategories = history.enabledCategories ?? DEFAULT_ENABLED_CATEGORIES

  const [query, setQuery] = useState('')
  const [editingCategories, setEditingCategories] = useState(false)
  const [numDrafts, setNumDrafts] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submitting = useRef(false)

  useEffect(() => {
    setNumDrafts({})
    setError('')
  }, [day])

  const cycleSubtitle = useMemo(() => {
    const latestBefore = history.periods.find(p => p.start <= day)
    if (!latestBefore) return day
    return `Cycle day ${daysBetween(latestBefore.start, day) + 1} · ${day}`
  }, [history.periods, day])

  const visibleCategories = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q) {
      return catalog
        .map(cat => ({
          ...cat,
          items: cat.items.filter(item => item.label.toLowerCase().includes(q)),
        }))
        .filter(cat => cat.items.length > 0)
    }
    const enabledSet = new Set(enabledCategories)
    return catalog.filter(cat => enabledSet.has(cat.id))
  }, [catalog, enabledCategories, query])

  async function run(action) {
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

  function toggleObservation(kind) {
    const existing = dayObservations.find(obs => obs.kind === kind)
    run(async () => {
      if (server) {
        if (existing) await deleteObservation(existing)
        else await writeObservation({ day, kind }, null)
      } else {
        const next = existing
          ? history.observations.filter(o => !(o.day === day && o.kind === kind))
          : [...history.observations, { day, kind }]
        saveObservations(history, next)
      }
      await onReload()
    })
  }

  function saveNumericObservation(item) {
    const existing = dayObservations.find(obs => obs.kind === item.kind)
    const raw = numDrafts[item.kind] ?? (existing?.value != null ? String(existing.value) : '')
    const parsed = Number(raw)
    if (raw === '' || !Number.isFinite(parsed)) {
      setError(`Enter a valid number for ${item.label.toLowerCase()}.`)
      return
    }
    run(async () => {
      if (server) {
        await writeObservation({ day, kind: item.kind, value: parsed }, existing ?? null)
      } else {
        const next = [
          ...history.observations.filter(o => !(o.day === day && o.kind === item.kind)),
          { day, kind: item.kind, value: parsed },
        ]
        saveObservations(history, next)
      }
      setNumDrafts(prev => {
        const copy = { ...prev }
        delete copy[item.kind]
        return copy
      })
      await onReload()
    })
  }

  function clearNumericObservation(kind) {
    const existing = dayObservations.find(obs => obs.kind === kind)
    if (!existing) return
    run(async () => {
      if (server) {
        await deleteObservation(existing)
      } else {
        const next = history.observations.filter(o => !(o.day === day && o.kind === kind))
        saveObservations(history, next)
      }
      setNumDrafts(prev => {
        const copy = { ...prev }
        delete copy[kind]
        return copy
      })
      await onReload()
    })
  }

  function toggleCategory(categoryId) {
    const enabledSet = new Set(enabledCategories)
    if (enabledSet.has(categoryId)) enabledSet.delete(categoryId)
    else enabledSet.add(categoryId)
    const next = catalog.map(c => c.id).filter(id => enabledSet.has(id))
    run(async () => {
      if (server) {
        await saveCategories(next)
      } else {
        saveLocalCategories(next)
      }
      await onReload()
    })
  }

  const canGoNext = day < history.date

  const footer = editingCategories ? null : (
    <>
      <div className="panel-footer-spacer" />
      <button type="button" className="primary" disabled={busy} onClick={onClose}>Done</button>
    </>
  )

  return (
    <Panel
      title={editingCategories ? 'Edit categories' : formatHeading(day, history.date)}
      subtitle={editingCategories ? 'Choose which symptom categories appear' : cycleSubtitle}
      busy={busy}
      error={error}
      onClose={onClose}
      footer={footer}
    >
      {editingCategories ? (
        <section className="cat-editor">
          <button
            type="button"
            className="btn-outline cat-back"
            onClick={() => setEditingCategories(false)}
          >
            <ArrowLeft size={15} /> Back to {formatHeading(day, history.date)}
          </button>

          <div className="cat-toggle-list">
            {catalog.map(cat => {
              const on = enabledCategories.includes(cat.id)
              return (
                <button
                  key={cat.id}
                  type="button"
                  role="switch"
                  aria-checked={on}
                  className="cat-toggle-row"
                  onClick={() => toggleCategory(cat.id)}
                >
                  <div>
                    <strong>{cat.label}</strong>
                    <small>{cat.items.map(i => i.label).slice(0, 4).join(', ')}</small>
                  </div>
                  <span className={on ? 'switch on' : 'switch'} aria-hidden="true" />
                </button>
              )
            })}
          </div>
        </section>
      ) : (
        <>
          <div className="day-toolbar">
            <div className="day-stepper" role="group" aria-label="Change day">
              <button
                type="button"
                className="btn-outline"
                aria-label="Previous day"
                onClick={() => onSelectDay(addDays(day, -1))}
              >
                <ChevronLeft size={16} /> Prev day
              </button>
              <button
                type="button"
                className="btn-outline"
                aria-label="Next day"
                disabled={!canGoNext}
                onClick={() => onSelectDay(addDays(day, 1))}
              >
                Next day <ChevronRight size={16} />
              </button>
            </div>

            <label className="search-box">
              <Search size={15} />
              <input
                type="search"
                placeholder="Search symptoms…"
                value={query}
                onChange={event => setQuery(event.target.value)}
              />
            </label>
          </div>

          <section className="panel-section">
            <div className="section-head">
              <h3>Categories</h3>
              <button
                type="button"
                className="edit-cats-btn"
                onClick={() => setEditingCategories(true)}
              >
                <SlidersHorizontal size={13} /> Edit
              </button>
            </div>

            {visibleCategories.length > 0 ? (
              <div className="cat-cards">
                {visibleCategories.map(cat => (
                  <article key={cat.id} className="cat-card">
                    <div className="cat-card-head">
                      <strong>{cat.label}</strong>
                      {cat.hint && <small>{cat.hint}</small>}
                    </div>
                    <div className="obs-chips" role="group" aria-label={cat.label}>
                      {cat.items.map(item => {
                        const existing = dayObservations.find(obs => obs.kind === item.kind)
                        if (item.type === 'number') {
                          const draft = numDrafts[item.kind] ?? (existing?.value != null ? String(existing.value) : '')
                          return (
                            <div key={item.kind} className="num-obs-row">
                              <label htmlFor={'obs-' + item.kind}>{item.label}</label>
                              <div className="num-obs-controls">
                                <input
                                  id={'obs-' + item.kind}
                                  type="number"
                                  min={item.min}
                                  max={item.max}
                                  step={item.step}
                                  placeholder={item.placeholder}
                                  value={draft}
                                  onChange={event =>
                                    setNumDrafts(prev => ({ ...prev, [item.kind]: event.target.value }))
                                  }
                                />
                                {item.unit && <span className="num-obs-unit">{item.unit}</span>}
                                <button
                                  type="button"
                                  className="primary-subtle"
                                  disabled={busy || draft === ''}
                                  onClick={() => saveNumericObservation(item)}
                                >
                                  Save
                                </button>
                                {existing && (
                                  <button
                                    type="button"
                                    className="danger-ghost"
                                    aria-label={'Clear ' + item.label}
                                    disabled={busy}
                                    onClick={() => clearNumericObservation(item.kind)}
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </div>
                            </div>
                          )
                        }
                        const active = Boolean(existing)
                        return (
                          <button
                            key={item.kind}
                            type="button"
                            aria-pressed={active}
                            className={active ? 'obs-chip active' : 'obs-chip'}
                            onClick={() => toggleObservation(item.kind)}
                          >
                            {active && <Check size={14} />}
                            <span>{item.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="empty-note">
                {query.trim()
                  ? `No symptoms matching "${query.trim()}".`
                  : 'All categories are hidden. Click Edit to enable categories.'}
              </p>
            )}
          </section>
        </>
      )}
    </Panel>
  )
}
