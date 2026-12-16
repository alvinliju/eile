import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, CheckCircle2, Sparkles, X } from 'lucide-react'
import Panel from './ui/Panel.jsx'
import { formatObservation } from './catalog.js'
import { getDayState } from './dayIndex.js'
import { saveObservations } from './storage.js'
import { deleteObservation, writeObservation } from './journal.js'

const CHECKIN_CARDS = [
  {
    id: 'energy',
    tag: 'Energy',
    tone: 'amber',
    question: 'Did you feel energetic most of today?',
    yesKind: 'energy_high',
    noKind: 'energy_low',
  },
  {
    id: 'sleep',
    tag: 'Sleep',
    tone: 'indigo',
    question: 'Did you sleep well last night?',
    yesKind: 'sleep_good',
    noKind: 'sleep_poor',
  },
  {
    id: 'cramps',
    tag: 'Body',
    tone: 'rose',
    question: 'Did you have cramps or physical discomfort today?',
    yesKind: 'cramps',
    noKind: null,
  },
  {
    id: 'mood',
    tag: 'Mood',
    tone: 'sage',
    question: 'Did you feel calm and steady today?',
    yesKind: 'mood_calm',
    noKind: 'mood_change',
  },
  {
    id: 'spotting',
    tag: 'Flow',
    tone: 'blush',
    question: 'Did you notice any spotting today?',
    yesKind: 'spotting',
    noKind: null,
  },
]

export default function CheckInModal({
  history,
  dayIndex,
  server,
  onClose,
  onReload,
}) {
  const day = history.date
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState({})
  const [savedKinds, setSavedKinds] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submitting = useRef(false)

  const current = CHECKIN_CARDS[step]
  const isDone = savedKinds !== null

  async function commitAnswers(finalAnswers) {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const existingList = getDayState(dayIndex, day).observations
      const existingByKind = new Map(existingList.map(o => [o.kind, o]))
      const toAdd = new Set()
      const toRemove = new Set()

      for (const card of CHECKIN_CARDS) {
        const ans = finalAnswers[card.id]
        if (ans === undefined || ans === 'skip') continue
        if (ans === 'yes') {
          if (card.yesKind) toAdd.add(card.yesKind)
          if (card.noKind) toRemove.add(card.noKind)
        } else if (ans === 'no') {
          if (card.noKind) toAdd.add(card.noKind)
          if (card.yesKind) toRemove.add(card.yesKind)
        }
      }

      if (server) {
        for (const kind of toRemove) {
          const existing = existingByKind.get(kind)
          if (existing) await deleteObservation(existing)
        }
        for (const kind of toAdd) {
          if (!existingByKind.has(kind)) {
            await writeObservation({ day, kind }, null)
          }
        }
      } else {
        let next = history.observations.filter(
          o => !(o.day === day && toRemove.has(o.kind)),
        )
        for (const kind of toAdd) {
          if (!next.some(o => o.day === day && o.kind === kind)) {
            next = [...next, { day, kind }]
          }
        }
        saveObservations(history, next)
      }

      await onReload()
      setSavedKinds(Array.from(toAdd))
    } catch (err) {
      setError(err.message)
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function answer(choice) {
    if (busy || isDone) return
    const nextAnswers = { ...answers, [current.id]: choice }
    setAnswers(nextAnswers)
    if (step + 1 < CHECKIN_CARDS.length) {
      setStep(step + 1)
    } else {
      commitAnswers(nextAnswers)
    }
  }

  useEffect(() => {
    if (isDone || busy) return
    function onKeyDown(event) {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'y') answer('yes')
      else if (key === 'n') answer('no')
      else if (key === 's' || event.key === 'ArrowRight') answer('skip')
      else if (event.key === 'ArrowLeft' && step > 0) setStep(s => s - 1)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const progressPct = isDone
    ? 100
    : Math.round(((step + 1) / CHECKIN_CARDS.length) * 100)

  return (
    <Panel
      title="Daily check-in"
      subtitle={isDone ? 'Saved for today' : `Question ${step + 1} of ${CHECKIN_CARDS.length}`}
      busy={busy}
      error={error}
      onClose={onClose}
      footer={
        isDone ? (
          <>
            <div className="panel-footer-spacer" />
            <button type="button" className="primary" onClick={onClose}>Done</button>
          </>
        ) : (
          <>
            <button
              type="button"
              disabled={busy || step === 0}
              onClick={() => setStep(s => Math.max(0, s - 1))}
            >
              <ArrowLeft size={15} /> Back
            </button>
            <div className="panel-footer-spacer" />
            <button type="button" disabled={busy} onClick={() => answer('skip')}>
              Skip
            </button>
          </>
        )
      }
    >
      <div className="checkin-progress" aria-hidden="true">
        <span style={{ width: progressPct + '%' }} />
      </div>

      {isDone ? (
        <div className="checkin-done">
          <CheckCircle2 size={36} className="checkin-done-icon" />
          <h3>Check-in complete</h3>
          <p>
            {savedKinds.length > 0
              ? 'Logged to your journal for today:'
              : 'No new observations logged for today.'}
          </p>
          {savedKinds.length > 0 && (
            <div className="obs-chips checkin-summary-chips">
              {savedKinds.map(kind => (
                <span key={kind} className="tag-period">
                  {formatObservation({ kind })}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="checkin-stage">
          <article className={`checkin-card tone-${current.tone}`}>
            <span className="checkin-pill">
              <Sparkles size={13} /> {current.tag}
            </span>
            <h3 className="checkin-question">{current.question}</h3>
            <small className="checkin-keys">Shortcuts: Y · N · S</small>
          </article>

          <div className="checkin-choices">
            <button
              type="button"
              className="checkin-choice no"
              disabled={busy}
              onClick={() => answer('no')}
            >
              <X size={18} />
              <span>No</span>
            </button>
            <button
              type="button"
              className="checkin-choice yes"
              disabled={busy}
              onClick={() => answer('yes')}
            >
              <Check size={18} />
              <span>Yes</span>
            </button>
          </div>
        </div>
      )}
    </Panel>
  )
}
