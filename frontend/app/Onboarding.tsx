import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, LockKeyhole, NotebookPen } from 'lucide-react'
import { useAndroidBackAction } from './androidBack'
import SoftIcon from './SoftIcons'
import { DEFAULT_CATALOG } from './catalog'
import { offsetDay, validDate } from './dates'
import { loadProfile, type Profile } from './profile'
import type { HistoryState } from './types'
import './onboarding.css'

const goals = [
  ['period', 'Track my cycle', 'flow_medium'],
  ['patterns', 'Notice symptoms', 'cramps'],
  ['mood', 'Mood & sleep', 'mood_calm'],
  ['contraception', 'Contraception', 'oc_on_time'],
  ['sex', 'Sexual health', 'sex_protected'],
  ['simple', 'Private journal', ''],
]
const ages = ['Under 18', '18–24', '25–34', '35–44', '45–54', '55+']
const noPeriods = 'No current periods'
const regularities = ['Very regular', 'Mostly regular', 'Irregular', 'I’m not sure', noPeriods]

function toggle(list: string[], id: string) {
  return list.includes(id) ? list.filter(value => value !== id) : [...list, id]
}

function Bloom() {
  return <svg className="setup-bloom" viewBox="0 0 280 202" aria-hidden="true">
    <circle cx="140" cy="106" r="94" fill="#fae6ca"/>
    <path d="M142 195Q153 124 126 78M145 170Q150 126 207 90M143 184Q130 153 85 143" stroke="#226b63" strokeWidth="4" fill="none"/>
    <path d="M146 177Q172 119 232 135Q211 183 146 177M142 155Q78 149 76 101Q130 103 142 155" fill="#458579"/>
    <path d="M139 186Q73 192 48 142Q115 137 139 186M169 127Q160 81 198 61Q201 102 169 127" fill="#94b99b"/>
    <g transform="translate(121 70) rotate(-18)">
      {[0,60,120,180,240,300].map(angle => <ellipse key={angle} transform={`rotate(${angle})`} cy="-25" rx="19" ry="28" fill="#f58976"/>)}
      <circle r="19" fill="#b94839"/><circle r="11" fill="#ffd37c"/>
    </g>
    <path d="M200 101Q182 57 210 80Q224 42 228 81Q260 67 229 99Q213 109 200 101" fill="#e49e36"/>
    <path d="M51 61v20m-10-10h20m146-47v12m-6-6h12" stroke="#c77d33" strokeWidth="3" strokeLinecap="round"/>
  </svg>
}

export interface OnboardingProps {
  history: HistoryState
  onComplete: () => void
  onCancel: () => void
  editing?: boolean
  onSaveProfile: (p: Profile, start?: string) => void
}

export default function Onboarding({ history, onComplete, onCancel, editing = false, onSaveProfile }: OnboardingProps) {
  const [profile, setProfile] = useState<Profile>(loadProfile)
  const [start, setStart] = useState('')
  const [error, setError] = useState('')
  const [requestedStep, setStep] = useState(editing ? 'nickname' : 'welcome')
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)

  useLayoutEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])


  const has = (goal: string) => profile.goals.includes(goal)
  const cycle = has('period') && profile.regularity !== noPeriods
  const canLog = cycle && !editing && !history.periods.length
  const choices = DEFAULT_CATALOG.flatMap(({ id, items }) => {
    if (has('patterns') && id === 'flow') return items.filter(item => ['flow_heavy', 'blood_clots'].includes(item.kind))
    if (has('patterns') && ['symptoms', 'discharge'].includes(id)) return items
    if (has('mood') && ['mood', 'energy'].includes(id)) return items
    return []
  })
  const steps = [
    ...editing ? [] : ['welcome', 'privacy'],
    'nickname', 'age', 'goals',
    ...has('period') ? ['regularity'] : [],
    ...canLog ? ['start'] : [],
    ...cycle ? ['duration'] : [],
    ...choices.length ? ['symptoms'] : [],
    'summary',
  ]
  // A background vault restore may remove the date question while it is open.
  const step = steps.includes(requestedStep) ? requestedStep : 'summary'
  const index = steps.indexOf(step)
  useLayoutEffect(() => { title.current?.focus({ preventScroll: true }) }, [step])
  const change = (patch: Partial<Profile>) => setProfile(p => ({ ...p, ...patch }))
  const go = (next: string) => { setError(''); setStep(next) }
  const goBack = () => {
    if (index > 0) go(steps[index - 1])
    else onCancel()
  }
  useAndroidBackAction(true, goBack)
  const nickname = profile.nickname.trim()
  const dateError = start && (!validDate(start) || start > history.date)
  const screens: Record<string, [string, string]> = {
    welcome: ['Hello, I’m Eile.', 'A little more understanding of your body, every day.'],
    privacy: ['Your body. Your data.', 'Eile is open source. No ads, no tracking, no account required.'],
    nickname: ['What should we call you?', 'Optional. Your nickname stays on this device.'],
    age: ['What’s your age range?', 'Optional. This is for your local profile only. It won’t change your estimates.'],
    goals: [nickname ? `What brings you here, ${nickname}?` : 'What brings you to Eile?', 'Choose any that fit. You can change these later in Settings.'],
    regularity: ['How predictable are your periods?', 'Choose the closest match for your profile.'],
    start: ['When did your last period start?', 'You can review this date before adding it to your calendar.'],
    duration: ['How long does your period usually last?', 'For your profile only. This won’t add an end date to your calendar.'],
    symptoms: ['What would you like to keep an eye on?', 'Pick your favorites for daily logging. This won’t record any symptoms.'],
    summary: [nickname ? `All set, ${nickname}?` : 'All set?', 'Tap a row to make changes before saving.'],
  }
  const summary: Record<string, [string, string]> = {
    nickname: ['Nickname', nickname],
    age: ['Age range', profile.age],
    goals: ['Goals', goals.filter(([id]) => has(id)).map(([,label]) => label).join(', ')],
    regularity: ['Cycle', profile.regularity],
    start: ['Add period start', start],
    duration: ['Usual duration', profile.duration ? `${profile.duration} ${profile.duration === 1 ? 'day' : 'days'}` : ''],
    symptoms: ['Favorites', choices.filter(c => profile.symptoms.includes(c.kind)).map(c => c.label).join(', ')],
  }

  function finish(skip: boolean) {
    try {
      if (!skip) {
        onSaveProfile({
          ...profile, nickname,
          regularity: has('period') ? profile.regularity : '',
          duration: cycle ? profile.duration : null,
          symptoms: profile.symptoms.filter(id => choices.some(c => c.kind === id)),
        }, canLog && start && !dateError ? start : undefined)
      }
      if (!editing) {
        try { localStorage.setItem('eile.onboarded.v1', 'yes') } catch { /* Allow offline setup to close. */ }
      }
      onComplete()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  const single = (options: string[], key: 'age' | 'regularity') => <div className="setup-options">
    {options.map(option => <button key={option} aria-pressed={profile[key] === option}
      onClick={() => change({ [key]: profile[key] === option ? '' : option })}>{option}</button>)}
  </div>
  const review = step === 'summary'
  const next = () => go(steps[index + 1])
  return <dialog className="onboarding-shell" ref={dialog} aria-labelledby="setup-title"
    onCancel={e => { e.preventDefault(); if (index || editing) goBack() }}>
    <div className="onboarding-card">
      <header className="onboarding-top">
        {index ? <button className="onboarding-back" aria-label="Previous step" onClick={goBack}><ArrowLeft size={20}/></button>
          : <span className="onboarding-brand">Eile</span>}
        <progress aria-label="Setup progress" value={index + 1} max={steps.length}/>
        <button className="onboarding-skip" onClick={() => finish(true)}>{editing ? 'Cancel' : 'Skip setup'}</button>
      </header>
      <div key={step} className="onboarding-body">
        {(step === 'welcome' || review) && <Bloom/>}
        {step === 'privacy' && <LockKeyhole className="setup-lock" size={48}/>}
        <h1 id="setup-title" tabIndex={-1} ref={title}>{screens[step][0]}</h1>
        <p>{screens[step][1]}</p>
        {step === 'privacy' && <div className="setup-info">
          <strong>Works offline</strong><p>Your nickname and age range stay here. Optional encrypted sync includes tracking settings.</p>
          <strong>Keep a backup</strong><p>Clearing local data can erase your journal. Export a copy in Settings.</p>
        </div>}
        {step === 'nickname' && <input autoComplete="off" aria-label="Nickname" maxLength={32}
          placeholder="Your nickname" value={profile.nickname} onChange={e => change({ nickname: e.target.value })}
          onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) next() }}/>}
        {step === 'age' && single(ages, 'age')}
        {step === 'regularity' && single(regularities, 'regularity')}
        {step === 'goals' && <div className="setup-options setup-goals">
          {goals.map(([id,label,icon]) => <button key={id} aria-pressed={has(id)} onClick={() => {
            const selected = id === 'simple' ? profile.goals.filter(x => x !== 'period')
              : id === 'period' ? profile.goals.filter(x => x !== 'simple') : profile.goals
            change({ goals: toggle(selected, id) })
          }}>
            {icon ? <SoftIcon kind={icon} size={44}/> : <NotebookPen size={36}/>}
            {label}{has(id) && <Check size={18}/>}
          </button>)}
        </div>}
        {step === 'start' && <>
          <input type="date" aria-label="Period start" max={history.date} value={start} onChange={e => setStart(e.target.value)}/>
          {dateError && <p role="alert">Choose today or an earlier date.</p>}
          <div className="setup-options">{['Today', 'Yesterday'].map((label, i) => {
            const date = offsetDay(history.date, -i)
            return <button key={label} aria-pressed={start === date} onClick={() => setStart(date)}>{label}</button>
          })}</div>
        </>}
        {step === 'duration' && <div className="setup-options">
          {Array.from({ length: 14 }, (_, i) => i + 1).map(n => <button key={n} aria-pressed={profile.duration === n}
            onClick={() => change({ duration: n })}>{n} {n === 1 ? 'day' : 'days'}</button>)}
          <button aria-pressed={profile.duration === null} onClick={() => change({ duration: null })}>It varies / unsure</button>
        </div>}
        {step === 'symptoms' && <div className="setup-options">
          {choices.map(({kind,label}) => <button key={kind} aria-pressed={profile.symptoms.includes(kind)}
            onClick={() => change({ symptoms: toggle(profile.symptoms, kind) })}>{kind.startsWith('discharge_') ? 'Discharge · ' : ''}{label}</button>)}
        </div>}
        {review && <div className="setup-summary">
          {steps.filter(id => summary[id]).map(id => <button key={id} onClick={() => go(id)}>
            <strong>{summary[id][0]}</strong><span>{summary[id][1] || 'Skipped'}</span><ChevronRight size={16}/>
          </button>)}
        </div>}
      </div>
      <footer className="onboarding-footer">
        {error && <p role="alert">{error}</p>}
        {summary[step] && <button className="setup-clear" onClick={() => {
          if (step === 'start') setStart('')
          else if (step === 'goals') {
            change({ goals: [] })
            return go('summary')
          } else if (step === 'regularity' && !cycle) {
            change({ regularity: '' })
            return go(!editing && !history.periods.length ? 'start' : 'duration')
          } else if (step === 'symptoms') change({ [step]: [] })
          else if (step === 'duration') change({ duration: null })
          else change({ [step]: '' })
          next()
        }}>{summary[step][1] ? 'Clear and skip' : 'Skip question'}</button>}
        <button className="primary onboarding-cta" disabled={step === 'start' && !!dateError}
          onClick={() => review ? finish(false) : next()}>
          {review ? editing ? 'Save changes' : canLog && start ? 'Save period start & finish' : 'Finish setup'
            : step === 'welcome' ? 'Get started' : 'Continue'}
        </button>
      </footer>
    </div>
  </dialog>
}
