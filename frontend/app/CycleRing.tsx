import { useState } from 'react'
import { ChevronDown, Droplet, Plus, Heart, ClipboardCheck, PencilLine } from 'lucide-react'
import { daysBetween, formatDay } from './dates'
import { computeCycleEstimates, getCycleFertileWindow } from './dayIndex'
import type { HistoryState } from './types'

const sweep = 326
const turn = (angle: number) => 'rotate(' + angle + ') translate(0 -143)'

interface FertileWindow {
  ovulationIdx: number
  fertileStartIdx: number
  fertileEndIdx: number
  ovulationDay?: string
  fertileStart?: string
  fertileEnd?: string
}

interface TrackProps {
  length: number | null
  cycleDay: number | undefined
  recorded: number | undefined
  projected: number | undefined
  window: FertileWindow | null
}

function Track({ length, cycleDay, recorded, projected, window }: TrackProps) {
  const step = length ? sweep / length : 0
  const angle = (i: number) => step * i
  function arc(first: number, last: number, color: string) {
    if (last < first) return null
    return <circle r="143" pathLength="360" transform={'rotate(' + (angle(first) - 90) + ')'}
      stroke={color} strokeDasharray={Math.max(.01, angle(last - first)) + ' 360'}/>
  }
  const marker = length && cycleDay != null ? angle(cycleDay - 1) : 0
  return <svg className="ring" viewBox="-170 -170 340 340" aria-hidden="true">
    <g fill="none" strokeLinecap="round" strokeWidth="26">
      <circle r="143" pathLength="360" transform="rotate(-90)" stroke="var(--track)" strokeDasharray="326 360"/>
      {length && window && arc(window.fertileStartIdx, window.fertileEndIdx, 'var(--teal)')}
      {length && projected != null && recorded != null && projected > recorded && arc(recorded - 1, projected - 1, 'var(--petal)')}
      {length && recorded != null && arc(0, recorded - 1, 'var(--rose)')}
    </g>
    <Droplet x="-54" y="-150" width="24" height="26" fill="var(--rose)" stroke="var(--rose)"/>
    {length && length <= 60 && Array.from({ length }, (_, i) =>
      <circle key={i} transform={'rotate(' + angle(i) + ')'} cy="-115" r="2.1"
        fill={recorded != null && i < recorded ? 'var(--rose)' : projected != null && i < projected ? 'var(--petal)' : 'var(--night-ring-mark, #dedbd8)'}/>)}
    {length && window && <g transform={turn(angle(window.ovulationIdx))}>
      <circle r="10" fill="#92e4ef"/><circle r="3" cy="-4" fill="var(--teal-ink)"/>
    </g>}
    {length && cycleDay != null && <g transform={turn(marker)}>
      <circle r="20" fill="var(--paper)" stroke="var(--teal-ink)" strokeWidth="2"/>
      <g transform={'rotate(' + -marker + ')'} textAnchor="middle" fill="var(--ink)" fontWeight="650">
        <text y="-5" fontSize="9">Day</text>
        <text y="12" fontSize={cycleDay > 99 ? 13 : 16}>{cycleDay}</text>
      </g>
    </g>}
  </svg>
}

export interface CycleRingProps {
  history: HistoryState
  day: string
  showEstimates: boolean
  logPeriod: () => void
  openCycle: (start: string) => void
  logDay: (category?: string) => void
  checkIn: () => void
}

export default function CycleRing({ history, day, showEstimates, logPeriod, openCycle, logDay, checkIn }: CycleRingProps) {
  const [preview, setPreview] = useState(false)
  const { periods, date, summary } = history
  const demo = preview && !periods.length && showEstimates
  const index = periods.findIndex(p => p.start <= day)
  const period = periods[index]
  const cycleDay = demo ? 12 : period ? daysBetween(period.start, day) + 1 : undefined
  const recorded = demo ? 3 : period ? daysBetween(period.start, period.end ?? period.start) + 1 : undefined
  const estimate = showEstimates && index === 0 ? computeCycleEstimates(periods, date) : null
  const length = demo ? 28 : index > 0 ? daysBetween(period.start, periods[index - 1].start)
    : estimate && daysBetween(period.start, date) < estimate.typicalLength ? estimate.typicalLength : null
  const window = length && showEstimates ? getCycleFertileWindow(demo ? '2026-08-11' : period.start, length) : null
  const expected = Math.round(summary.average_duration_days || 5)
  const projected = demo ? 5 : estimate && length && period && !period.end && daysBetween(period.start, date) < expected
    ? Math.min(length, expected) : recorded
  const selectedPeriod = Boolean(period && cycleDay != null && recorded != null && cycleDay <= recorded)
  const inWindow = Boolean(window && cycleDay != null && cycleDay - 1 >= window.fertileStartIdx && cycleDay - 1 <= window.fertileEndIdx)
  const next = demo ? 'Sep 8' : estimate && estimate.daysUntilNextPeriod >= 0 ? formatDay(estimate.nextPeriodStart) : false
  return <section className="cycle-card" aria-label={demo ? 'Example cycle' : 'Cycle overview'}>
    <div className="dial">
      <Track {...{ length, cycleDay, recorded, projected, window }}/>
      {length && next && <span className="sr-cycle">Cycle day {cycleDay}</span>}
      <div className="cycle-copy">
        <small>{demo ? 'Example · Aug 22' : (day === date ? 'Today, ' : '') + formatDay(day)}</small>
        <h2>{next ? <>Your next period is<br/>due {next}</> : period ? 'Cycle day ' + cycleDay : 'Your cycle'}</h2>
        {period ? <button className="cycle-link" onClick={() => openCycle(period.start)}>
          {selectedPeriod ? 'Period day ' + cycleDay : inWindow ? 'Est. fertile window' : 'Cycle details'}
          <ChevronDown size={15}/>
        </button> : demo ? <button className="cycle-link" onClick={() => setPreview(false)}>Close example</button> :
          <p>{periods.length ? 'No period logged here' : 'When did your last period start?'}</p>}
      </div>
    </div>
    {window || next ? <small className="ring-guide">
      {demo ? 'Example only · ' : ''}{estimate && !estimate.isPersonal ? '28-day guide · ' : ''}Calendar estimates · Not for contraception
    </small> : !periods.length && showEstimates ?
      <button className="example-link" onClick={() => setPreview(true)}>See an example</button> : null}
    <div className="quick-actions" role="group" aria-label={'Track for ' + formatDay(day)}>
      <button onClick={logPeriod}>
        <span>{selectedPeriod ? <PencilLine/> : <Droplet/>}</span>
        {selectedPeriod ? 'Edit period' : 'Log period'}
      </button>
      <button onClick={() => logDay('symptoms')}><span><Plus/></span>Symptoms</button>
      <button onClick={() => logDay('sex')}><span><Heart/></span>Sex</button>
      <button onClick={checkIn}><span><ClipboardCheck/></span>Check-in</button>
    </div>
  </section>
}
