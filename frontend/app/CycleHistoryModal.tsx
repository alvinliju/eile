import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import Panel from './ui/Panel'
import { formatObservation } from './catalog'
import { daysBetween, formatDay, offsetDay } from './dates'
import { computeCycleEstimates, getCycleFertileWindow } from './dayIndex'
import type { HistoryState } from './types'

export interface CycleHistoryModalProps {
  history: HistoryState
  showEstimates?: boolean
  initialStart?: string | null
  onClose: () => void
}

function duration(length: number): string {
  return length === 1 ? '1 day' : length + ' days'
}

export default function CycleHistoryModal({
  history,
  showEstimates,
  initialStart,
  onClose,
}: CycleHistoryModalProps) {
  const { periods, date, observations } = history
  const [index, select] = useState<number>(() =>
    Math.max(0, periods.findIndex(p => p.start === initialStart)),
  )
  const period = periods[index]
  if (!period) return null
  const { start, end } = period
  const cycleEnd = index ? offsetDay(periods[index - 1].start, -1) : date
  const length = daysBetween(start, cycleEnd) + 1
  const estimates = showEstimates
    ? (index ? getCycleFertileWindow(start, length) : computeCycleEstimates(periods, date))
    : null
  const logs = observations.filter(o => o.day >= start && o.day <= cycleEnd)
  return (
    <Panel
      title={index ? 'Cycle details' : 'Current cycle'}
      subtitle={
        formatDay(start, { month: 'short', day: 'numeric', year: 'numeric' }) +
        ' – ' +
        (index ? formatDay(cycleEnd, { month: 'short', day: 'numeric', year: 'numeric' }) : 'Today')
      }
      onClose={onClose}
      footer={
        <>
          <button
            className="btn-outline"
            aria-label="Previous cycle"
            disabled={index >= periods.length - 1}
            onClick={() => select(index + 1)}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            className="btn-outline"
            aria-label="Next cycle"
            disabled={!index}
            onClick={() => select(index - 1)}
          >
            <ChevronRight size={16} />
          </button>
          <div className="panel-footer-spacer" />
          <button className="primary" onClick={onClose}>
            Done
          </button>
        </>
      }
    >
      <dl className="cycle-data">
        <div>
          <dt>Cycle length</dt>
          <dd>
            {duration(length)}
            {!index && ' so far'}
          </dd>
        </div>
        <div>
          <dt>Period start</dt>
          <dd>{formatDay(start)}</dd>
        </div>
        <div>
          <dt>Period end</dt>
          <dd>{end ? formatDay(end) : 'Not logged'}</dd>
        </div>
        {end && (
          <div>
            <dt>Period length</dt>
            <dd>{duration(daysBetween(start, end) + 1)}</dd>
          </div>
        )}
      </dl>
      {estimates && (
        <section className="detail-card">
          <h3>Calendar estimates</h3>
          <small>
            These estimates are not for contraception. Rose marks logged period days, pink shows
            estimated continuation and teal shows the estimated fertile window. The small blue
            circle marks estimated ovulation.
          </small>
          {!index && 'isPersonal' in estimates && (
            <small>
              {estimates.isPersonal
                ? 'Based on the median of up to six recent gaps between period starts, with a 21-day minimum.'
                : 'Using a 28-day guide until you log a second period start.'}
            </small>
          )}
          <dl className="cycle-data">
            {estimates.fertileStart && estimates.fertileEnd && (
              <div>
                <dt>Fertile window</dt>
                <dd>
                  {formatDay(estimates.fertileStart)} – {formatDay(estimates.fertileEnd)}
                </dd>
              </div>
            )}
            {estimates.ovulationDay && (
              <div>
                <dt>Ovulation</dt>
                <dd>{formatDay(estimates.ovulationDay)}</dd>
              </div>
            )}
            {'nextPeriodStart' in estimates && estimates.nextPeriodStart && (
              <div>
                <dt>Next period</dt>
                <dd>{formatDay(estimates.nextPeriodStart)}</dd>
              </div>
            )}
          </dl>
        </section>
      )}
      <section className="detail-card">
        <h3>Daily log</h3>
        {logs.length ? (
          <dl className="cycle-data">
            {logs.map(o => (
              <div key={o.day + o.kind}>
                <dt>{formatDay(o.day)}</dt>
                <dd>{formatObservation(o)}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <small>No entries during this cycle.</small>
        )}
      </section>
    </Panel>
  )
}
