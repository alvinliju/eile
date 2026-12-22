import { useState } from 'react'
import { ChevronDown, Droplet, Plus, Heart, ClipboardCheck, PencilLine } from 'lucide-react'
import { daysBetween, formatDay } from './dates.js'
import { computeCycleEstimates, getCycleFertileWindow } from './dayIndex.js'

const sweep = 326
const turn = angle => 'rotate(' + angle + ') translate(0 -143)'

function Track({ length, cycleDay, recorded, projected, window }) {
  const step = length ? sweep / length : 0
  const angle = i => step * i
  function arc(first, last, color) {
    if (last < first) return null
    return <circle r="143" pathLength="360" transform={'rotate(' + (angle(first)-90) + ')'}
      stroke={color} strokeDasharray={Math.max(.01, angle(last-first)) + ' 360'}/>
  }
  const marker = length && angle(cycleDay-1)
  return <svg className="ring" viewBox="-170 -170 340 340" aria-hidden="true">
    <g fill="none" strokeLinecap="round" strokeWidth="26">
      <circle r="143" pathLength="360" transform="rotate(-90)" stroke="var(--track)" strokeDasharray="326 360"/>
      {length && window && arc(window.fertileStartIdx, window.fertileEndIdx, 'var(--teal)')}
      {length && projected > recorded && arc(recorded-1, projected-1, 'var(--petal)')}
      {length && arc(0,recorded-1,'var(--rose)')}
    </g>
    <Droplet x="-54" y="-150" width="24" height="26" fill="var(--rose)" stroke="var(--rose)"/>
    {length && length <= 60 && Array.from({length}, (_, i) =>
      <circle key={i} transform={'rotate(' + angle(i) + ')'} cy="-115" r="2.1"
        fill={i < recorded ? 'var(--rose)' : i < projected ? 'var(--petal)' : '#dedbd8'}/>)}
    {length && window && <g transform={turn(angle(window.ovulationIdx))}>
      <circle r="10" fill="#92e4ef"/><circle r="3" cy="-4" fill="var(--teal-ink)"/>
    </g>}
    {length && <g transform={turn(marker)}>
      <circle r="20" fill="var(--paper)" stroke="var(--teal-ink)" strokeWidth="2"/>
      <g transform={'rotate(' + -marker + ')'} textAnchor="middle" fill="var(--ink)" fontWeight="650">
        <text y="-5" fontSize="9">Day</text>
        <text y="12" fontSize={cycleDay>99 ? 13 : 16}>{cycleDay}</text>
      </g>
    </g>}
  </svg>
}

export default function CycleRing({history, day, showEstimates, logPeriod, openCycle, logDay, checkIn}) {
  const [preview, setPreview] = useState(false)
  const { periods, date, summary } = history
  const demo = preview && !periods.length && showEstimates
  const index = periods.findIndex(p => p.start <= day)
  const period = periods[index]
  const cycleDay = demo ? 12 : period && daysBetween(period.start,day)+1
  const recorded = demo ? 3 : period && daysBetween(period.start,period.end ?? period.start)+1
  const estimate = showEstimates && index === 0 && computeCycleEstimates(periods,date)
  const length = demo ? 28 : index > 0 ? daysBetween(period.start,periods[index-1].start)
    : estimate && daysBetween(period.start,date) < estimate.typicalLength ? estimate.typicalLength : null
  const window = length && showEstimates && getCycleFertileWindow(demo ? '2026-08-11' : period.start,length)
  const expected = Math.round(summary.average_duration_days || 5)
  const projected = demo ? 5 : estimate && length && !period.end && daysBetween(period.start,date) < expected
    ? Math.min(length, expected) : recorded
  const selectedPeriod = period && cycleDay <= recorded
  const inWindow = window && cycleDay-1 >= window.fertileStartIdx && cycleDay-1 <= window.fertileEndIdx
  const next = demo ? 'Sep 8' : estimate && estimate.daysUntilNextPeriod >= 0 && formatDay(estimate.nextPeriodStart)
  return <section className="cycle-card" aria-label={demo ? 'Example cycle' : 'Cycle overview'}>
    <div className="dial">
      <Track {...{length,cycleDay,recorded,projected,window}}/>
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
