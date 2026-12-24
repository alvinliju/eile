import { useState } from 'react'
import { ArrowLeft, Check, Download, HardDrive, Heart, LockKeyhole, Mail, Sparkles } from 'lucide-react'
import SoftIcon from './SoftIcons'
import { offsetDay } from './dates'
import { save, saveLocalCategories, saveShowEstimates } from './storage'
import type { HistoryState, Period } from './types'
import './onboarding.css'

interface ReasonOption {
  id: string
  title: string
  detail: string
  icon: string
}

const REASONS: ReasonOption[] = [
  {
    id: 'period',
    title: 'Know when my period is coming',
    detail: 'Shows transparent calendar estimates on your ring and calendar (always toggleable off).',
    icon: 'flow_medium',
  },
  {
    id: 'patterns',
    title: 'Understand my mood & symptom patterns',
    detail: 'Enables Mood, Symptoms, and Sleep & energy so you can spot what repeats across cycles.',
    icon: 'mood_calm',
  },
  {
    id: 'contraception',
    title: 'Track sex & contraception privately',
    detail: 'Adds Sex & drive and grouped Pill, barrier, and long-term contraceptive options.',
    icon: 'sex_protected',
  },
  {
    id: 'simple',
    title: 'Just keep a simple, private log',
    detail: 'Clean log-only mode without calendar predictions or clutter.',
    icon: 'sleep_good',
  },
]

const ENGINEER_EMAIL = 'alvinliju44@gmail.com'

export interface OnboardingProps {
  history: HistoryState
  onComplete: () => void
}

export default function Onboarding({ history, onComplete }: OnboardingProps) {
  const [step, setStep] = useState(0)
  const [reasons, setReasons] = useState<Set<string>>(() => new Set(['period', 'patterns']))
  const [lastStart, setLastStart] = useState('')
  const [durationDays, setDurationDays] = useState(0)
  const [error, setError] = useState('')

  const totalSteps = 4

  function toggleReason(id: string) {
    setReasons(prev => {
      const next = new Set(prev)
      if (next.has(id)) {
        next.delete(id)
      } else {
        if (id === 'simple') next.delete('period')
        if (id === 'period') next.delete('simple')
        next.add(id)
      }
      return next
    })
  }

  function finish({ skipPrefs = false }: { skipPrefs?: boolean } = {}) {
    try {
      if (!skipPrefs) {
        const wantsSimpleOnly = reasons.has('simple') && !reasons.has('period')
        saveShowEstimates(!wantsSimpleOnly)

        const cats = new Set(['flow', 'symptoms', 'mood'])
        if (reasons.has('patterns')) cats.add('energy')
        if (reasons.has('contraception')) {
          cats.add('sex')
          cats.add('contraceptives')
        }
        saveLocalCategories(Array.from(cats))

        if (lastStart && lastStart <= history.date && history.periods.length === 0) {
          let record: Period = { start: lastStart }
          if (durationDays > 1) {
            const candidateEnd = offsetDay(lastStart, durationDays - 1)
            const clampedEnd = candidateEnd > history.date ? history.date : candidateEnd
            if (clampedEnd > lastStart) record = { start: lastStart, end: clampedEnd }
          }
          save(history, [record])
        }
      }
      try {
        localStorage.setItem('eile.onboarded.v1', 'yes')
      } catch {
        /* Ignore storage errors when marking onboarded */
      }
      onComplete()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const quickDates = [
    { label: 'Today', date: history.date },
    { label: 'Yesterday', date: offsetDay(history.date, -1) },
    { label: '3 days ago', date: offsetDay(history.date, -3) },
    { label: '1 week ago', date: offsetDay(history.date, -7) },
  ]

  return (
    <div className="onboarding-shell" role="dialog" aria-modal="true" aria-label="Welcome to Eile">
      <div className="onboarding-card">
        <header className="onboarding-top">
          {step > 0 ? (
            <button type="button" className="onboarding-back" aria-label="Previous step" onClick={() => setStep(s => s - 1)}>
              <ArrowLeft size={18} />
            </button>
          ) : (
            <span className="onboarding-brand">Eile</span>
          )}
          <div className="onboarding-progress" aria-label={`Step ${step + 1} of ${totalSteps}`}>
            <span style={{ width: `${((step + 1) / totalSteps) * 100}%` }} />
          </div>
          {step < totalSteps - 1 ? (
            <button type="button" className="onboarding-skip" onClick={() => finish({ skipPrefs: true })}>
              Skip
            </button>
          ) : (
            <span className="onboarding-skip-spacer" />
          )}
        </header>

        <div className="onboarding-body">
          {step === 0 && (
            <div className="onboarding-step">
              <div className="onboarding-hero-icon" aria-hidden="true">
                <SoftIcon kind="mood_happy" size={56} />
              </div>
              <h1>What brings you to Eile?</h1>
              <p className="onboarding-sub">Choose all that apply. You can change everything anytime in Settings.</p>
              <div className="reason-list" role="group" aria-label="Reasons for using Eile">
                {REASONS.map(item => {
                  const active = reasons.has(item.id)
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      className={active ? 'reason-card active' : 'reason-card'}
                      onClick={() => toggleReason(item.id)}
                    >
                      <span className="reason-icon" aria-hidden="true">
                        <SoftIcon kind={item.icon} size={32} />
                      </span>
                      <span className="reason-copy">
                        <strong>{item.title}</strong>
                        {active && <small>{item.detail}</small>}
                      </span>
                      <span className={active ? 'reason-check active' : 'reason-check'} aria-hidden="true">
                        {active && <Check size={13} strokeWidth={3} />}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="onboarding-step">
              <div className="onboarding-hero-icon" aria-hidden="true">
                <SoftIcon kind="flow_medium" size={56} />
              </div>
              <h1>When did your last period start?</h1>
              <p className="onboarding-sub">Optional. Skip this if you don’t remember or want to log later on the calendar.</p>

              <div className="onboard-quick-dates">
                {quickDates.map(item => (
                  <button
                    key={item.label}
                    type="button"
                    aria-pressed={lastStart === item.date}
                    className={lastStart === item.date ? 'onboard-chip active' : 'onboard-chip'}
                    onClick={() => setLastStart(lastStart === item.date ? '' : item.date)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <label className="onboard-date-field">
                <span>Or pick a start date</span>
                <input
                  type="date"
                  max={history.date}
                  value={lastStart}
                  onChange={e => setLastStart(e.target.value)}
                />
              </label>

              {lastStart && (
                <div className="onboard-duration">
                  <span>How many days did it last? (optional)</span>
                  <div className="onboard-quick-dates">
                    {[
                      { days: 0, label: 'Start only / ongoing' },
                      { days: 3, label: '3 days' },
                      { days: 4, label: '4 days' },
                      { days: 5, label: '5 days' },
                      { days: 6, label: '6 days' },
                      { days: 7, label: '7 days' },
                    ].map(opt => (
                      <button
                        key={opt.days}
                        type="button"
                        aria-pressed={durationDays === opt.days}
                        className={durationDays === opt.days ? 'onboard-chip active' : 'onboard-chip'}
                        onClick={() => setDurationDays(opt.days)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 2 && (
            <div className="onboarding-step">
              <div className="onboarding-hero-icon" aria-hidden="true">
                <SoftIcon kind="sex_protected" size={56} />
              </div>
              <h1>Private by design, not by subscription</h1>
              <p className="onboarding-sub">Eile works completely offline on this device. No sign-in, no tracking, no paywalls.</p>

              <div className="promise-list">
                <div className="promise-item">
                  <span className="promise-badge teal"><LockKeyhole size={18} /></span>
                  <div>
                    <strong>Zero third-party servers</strong>
                    <p>Your cycle dates, symptoms, moods, and private notes never leave your device.</p>
                  </div>
                </div>
                <div className="promise-item">
                  <span className="promise-badge rose"><HardDrive size={18} /></span>
                  <div>
                    <strong>Honest calendar estimates</strong>
                    <p>Predictions are transparent calendar math (not for contraception) and can be hidden anytime.</p>
                  </div>
                </div>
                <div className="promise-item">
                  <span className="promise-badge amber"><Download size={18} /></span>
                  <div>
                    <strong>Your journal is portable</strong>
                    <p>Export a clean JSON backup or print a one-page appointment summary whenever you need it.</p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="onboarding-step">
              <div className="founder-letter">
                <div className="founder-tag">
                  <Heart size={14} fill="currentColor" aria-hidden="true" />
                  <span>A note from the founder</span>
                </div>
                <h1>Why I built Eile</h1>
                <p>
                  Hi. I'm Alvin. Nobody should have to pay a subscription just to track their own cycle, or trust third parties with their most sensitive health data.
                </p>
                <p>
                  All my life I've built things that nobody really needed. This is different, and worth all the effort.
                </p>
                <p>
                  If you run into any bug, anything confusing, or something you wish Eile did better, write to us from Settings or email{' '}
                  <a href={`mailto:${ENGINEER_EMAIL}?subject=${encodeURIComponent('[Eile] Hi from a new user')}`}>{ENGINEER_EMAIL}</a>.
                  {' '}I can assure you we'll take care of it in <strong>under 7 days</strong>.
                </p>
                <div className="founder-signoff">
                  <Sparkles size={15} aria-hidden="true" />
                  <span>Thank you for trusting Eile on your device.</span>
                </div>
              </div>
            </div>
          )}

          {error && <p role="alert" className="panel-error">{error}</p>}
        </div>

        <footer className="onboarding-footer">
          {step < totalSteps - 1 ? (
            <button type="button" className="primary onboarding-cta" onClick={() => setStep(s => s + 1)}>
              {step === 1 && !lastStart ? 'Skip for now' : 'Continue'}
            </button>
          ) : (
            <div className="onboarding-final-actions">
              <button type="button" className="primary onboarding-cta" onClick={() => finish()}>
                Start using Eile
              </button>
              <a
                className="btn-outline onboarding-mail"
                href={`mailto:${ENGINEER_EMAIL}?subject=${encodeURIComponent('[Eile] Feedback')}`}
              >
                <Mail size={15} /> Write to us anytime
              </a>
            </div>
          )}
        </footer>
      </div>
    </div>
  )
}
