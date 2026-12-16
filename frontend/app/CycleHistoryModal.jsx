import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowLeft, CheckCircle2, ChevronRight, CircleDot, Droplet, Sparkles } from 'lucide-react'
import Panel from './ui/Panel.jsx'
import SegmentedControl from './ui/SegmentedControl.jsx'
import { formatObservation } from './catalog.js'
import { daysBetween } from './dates.js'
import { computeCycleEstimates, getCycleFertileWindow } from './dayIndex.js'

function addDays(isoDay, offset) {
  const d = new Date(isoDay + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + offset)
  return d.toISOString().slice(0, 10)
}

function formatShort(isoDay) {
  return new Date(isoDay + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function buildAllCycles(periods = [], today) {
  return periods.map((period, idx) => {
    const nextNewer = idx > 0 ? periods[idx - 1] : null
    const durationDays = period.end ? daysBetween(period.start, period.end) + 1 : 1
    const cycleLengthDays = nextNewer
      ? daysBetween(period.start, nextNewer.start)
      : daysBetween(period.start, today) + 1
    const cycleEnd = nextNewer ? addDays(nextNewer.start, -1) : today
    return {
      start: period.start,
      end: period.end ?? null,
      hasKnownEnd: period.end != null,
      durationDays,
      cycleLengthDays: Math.max(durationDays, cycleLengthDays),
      cycleEnd,
      year: period.start.slice(0, 4),
      isCurrent: idx === 0,
    }
  })
}

function StatusBadge({ ok, okLabel, warnLabel }) {
  return (
    <span className={ok ? 'status-badge ok' : 'status-badge warn'}>
      {ok ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
      <span>{ok ? okLabel : warnLabel}</span>
    </span>
  )
}

export default function CycleHistoryModal({
  history,
  showEstimates = true,
  initialStart = null,
  onClose,
}) {
  const [scope, setScope] = useState('recent')
  const [selectedStart, setSelectedStart] = useState(initialStart)

  const allCycles = useMemo(
    () => buildAllCycles(history.periods, history.date),
    [history.periods, history.date],
  )

  const visibleCycles = scope === 'recent' ? allCycles.slice(0, 3) : allCycles

  const groupedByYear = useMemo(() => {
    const groups = new Map()
    for (const row of visibleCycles) {
      if (!groups.has(row.year)) groups.set(row.year, [])
      groups.get(row.year).push(row)
    }
    return Array.from(groups.entries())
  }, [visibleCycles])

  const detail = selectedStart
    ? allCycles.find(c => c.start === selectedStart) ?? null
    : null

  const currentEstimates = useMemo(
    () => (showEstimates ? computeCycleEstimates(history.periods, history.date) : null),
    [showEstimates, history.periods, history.date],
  )

  const detailFertile = useMemo(() => {
    if (!detail || !showEstimates) return null
    if (detail.isCurrent && currentEstimates?.ovulationDay) {
      return {
        fertileStart: currentEstimates.fertileStart,
        fertileEnd: currentEstimates.fertileEnd,
        ovulationDay: currentEstimates.ovulationDay,
        nextPeriodStart: currentEstimates.nextPeriodStart,
      }
    }
    return !detail.isCurrent ? getCycleFertileWindow(detail.start, detail.cycleLengthDays) : null
  }, [detail, showEstimates, currentEstimates])

  const ongoingPeriodDays =
    detail && detail.isCurrent && !detail.hasKnownEnd && detail.cycleLengthDays <= 7
      ? detail.cycleLengthDays
      : null

  const cycleObservations = useMemo(() => {
    if (!detail) return []
    return (history.observations ?? []).filter(
      o => o.day >= detail.start && o.day <= detail.cycleEnd,
    )
  }, [detail, history.observations])

  return (
    <Panel
      title={detail ? 'Cycle details' : 'Cycle history'}
      subtitle={
        detail
          ? detail.isCurrent
            ? `Started ${formatShort(detail.start)} · ongoing`
            : `${formatShort(detail.start)} – ${formatShort(detail.cycleEnd)}`
          : `${allCycles.length} recorded ${allCycles.length === 1 ? 'cycle' : 'cycles'}`
      }
      onClose={onClose}
      footer={
        <>
          {detail && (
            <button
              type="button"
              className="btn-outline"
              onClick={() => setSelectedStart(null)}
            >
              <ArrowLeft size={15} /> All cycles
            </button>
          )}
          <div className="panel-footer-spacer" />
          <button type="button" className="primary" onClick={onClose}>Done</button>
        </>
      }
    >
      {detail ? (
        <div className="detail-stack">
          {/* Top dot strip card */}
          <section className="detail-card">
            <strong className="detail-range">
              {detail.isCurrent
                ? `Started ${formatShort(detail.start)} (Day ${detail.cycleLengthDays})`
                : `${formatShort(detail.start)} – ${formatShort(detail.cycleEnd)}`}
            </strong>
            <div className="dot-strip" aria-hidden="true">
              {Array.from({ length: Math.min(detail.cycleLengthDays, 45) }, (_, i) => {
                let cls = 'cycle-dot'
                if (i < detail.durationDays) cls = 'cycle-dot bleed'
                else if (detailFertile && i === detailFertile.ovulationIdx) cls = 'cycle-dot ovulation'
                else if (detailFertile && i >= detailFertile.fertileStartIdx && i <= detailFertile.fertileEndIdx) cls = 'cycle-dot fertile'
                return <i key={i} className={cls} />
              })}
              {detail.cycleLengthDays > 45 && (
                <span className="dot-overflow">+{detail.cycleLengthDays - 45}d</span>
              )}
            </div>
          </section>

          {/* Cycle length card */}
          <section className="detail-card">
            <div className="detail-metric-head">
              <div>
                <span className="metric-label">Cycle length</span>
                <strong className="detail-big">
                  {detail.isCurrent
                    ? `Day ${detail.cycleLengthDays} (ongoing)`
                    : `${detail.cycleLengthDays} ${detail.cycleLengthDays === 1 ? 'day' : 'days'}`}
                </strong>
              </div>
              {detail.isCurrent ? (
                <span className="status-badge neutral">Ongoing cycle</span>
              ) : (
                <StatusBadge
                  ok={detail.cycleLengthDays >= 21 && detail.cycleLengthDays <= 35}
                  okLabel="Typical"
                  warnLabel="Outside 21–35d"
                />
              )}
            </div>
            <p className="detail-explain">
              {detail.isCurrent
                ? `Started ${formatShort(detail.start)} (${detail.cycleLengthDays} ${detail.cycleLengthDays === 1 ? 'day' : 'days'} elapsed so far). Final length is set when your next period starts.`
                : detail.cycleLengthDays >= 21 && detail.cycleLengthDays <= 35
                  ? 'The length of this cycle was within the typical reference range (21–35 days).'
                  : 'The length of this cycle was outside the typical reference range (21–35 days).'}
            </p>
          </section>

          {/* Period length card */}
          <section className="detail-card">
            <div className="detail-metric-head">
              <div>
                <span className="metric-label">Period length</span>
                <strong className="detail-big">
                  {detail.hasKnownEnd
                    ? `${detail.durationDays} ${detail.durationDays === 1 ? 'day' : 'days'}`
                    : ongoingPeriodDays
                      ? `Day ${ongoingPeriodDays} (ongoing)`
                      : '1 day logged'}
                </strong>
              </div>
              {detail.hasKnownEnd ? (
                <StatusBadge
                  ok={detail.durationDays >= 2 && detail.durationDays <= 7}
                  okLabel="Typical"
                  warnLabel="Outside 2–7d"
                />
              ) : ongoingPeriodDays ? (
                <span className="status-badge neutral">Ongoing period</span>
              ) : null}
            </div>
            <p className="detail-explain">
              {detail.hasKnownEnd
                ? detail.durationDays >= 2 && detail.durationDays <= 7
                  ? 'The length of this period was within the typical reference range (2–7 days).'
                  : 'The length of this period was outside the typical reference range (2–7 days).'
                : ongoingPeriodDays
                  ? `Started ${formatShort(detail.start)} (${ongoingPeriodDays} ${ongoingPeriodDays === 1 ? 'day' : 'days'} since start). Mark the remaining days in Log period once it ends.`
                  : `Started ${formatShort(detail.start)} with no end date logged yet. Use Log period to mark the rest of your period days.`}
            </p>
          </section>

          {/* Logged facts summary */}
          <section className="detail-card detail-facts">
            <div className="detail-fact-row">
              <span className="fact-icon rose"><Droplet size={16} /></span>
              <span>
                {detail.hasKnownEnd
                  ? `Your period lasted from ${formatShort(detail.start)} to ${formatShort(detail.end)}.`
                  : `Your period started on ${formatShort(detail.start)}.`}
              </span>
            </div>

            {detailFertile && (
              <>
                <div className="detail-fact-row">
                  <span className="fact-icon teal-soft"><CircleDot size={16} /></span>
                  <span>
                    Plausible fertile window: <strong>{formatShort(detailFertile.fertileStart)} – {formatShort(detailFertile.fertileEnd)}</strong> (calendar estimate).
                  </span>
                </div>
                <div className="detail-fact-row">
                  <span className="fact-icon teal"><CircleDot size={16} /></span>
                  <span>
                    Plausible ovulation day: <strong>{formatShort(detailFertile.ovulationDay)}</strong> (calendar estimate · not for contraception).
                  </span>
                </div>
                {detailFertile.nextPeriodStart && (
                  <div className="detail-fact-row">
                    <span className="fact-icon rose"><Droplet size={16} /></span>
                    <span>
                      Next period est.: <strong>{formatShort(detailFertile.nextPeriodStart)}</strong> (calendar estimate).
                    </span>
                  </div>
                )}
              </>
            )}

            <div className="detail-fact-row">
              <span className="fact-icon neutral"><Sparkles size={16} /></span>
              {cycleObservations.length > 0 ? (
                <div className="detail-obs-wrap">
                  <span>Logged during this cycle ({cycleObservations.length}):</span>
                  <div className="obs-chips">
                    {cycleObservations.slice(0, 12).map(o => (
                      <span key={o.day + o.kind} className="tag-obs">
                        {formatShort(o.day)} · {formatObservation(o)}
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <span>No symptoms or observations logged during this cycle.</span>
              )}
            </div>
          </section>

          <small className="metric-footnote">
            Reference ranges are general guidelines. Eile is not a diagnostic tool.
          </small>
        </div>
      ) : (
        <div className="history-modal-stack">
          <div className="history-modal-bar">
            <SegmentedControl
              label="Cycle history range"
              value={scope}
              onChange={setScope}
              options={[
                { value: 'all', label: 'All', count: allCycles.length },
                { value: 'recent', label: 'Last 3 cycles' },
              ]}
            />
            <div className="history-modal-legend">
              <i className="cycle-dot bleed" /> Period
              {showEstimates && (
                <>
                  <i className="cycle-dot fertile" /> Fertile (est.)
                  <i className="cycle-dot ovulation" /> Ovulation (est.)
                </>
              )}
            </div>
          </div>

          {groupedByYear.length > 0 ? (
            groupedByYear.map(([year, rows]) => (
              <section key={year} className="year-group">
                <h3>{year}</h3>
                <div className="dot-history-list in-modal">
                  {rows.map(row => {
                    const shownTotal = Math.min(row.cycleLengthDays, 42)
                    const overflow = row.cycleLengthDays - shownTotal
                    const fertile = showEstimates && !row.isCurrent
                      ? getCycleFertileWindow(row.start, row.cycleLengthDays)
                      : null
                    return (
                      <button
                        key={row.start}
                        type="button"
                        className="dot-history-row"
                        onClick={() => setSelectedStart(row.start)}
                      >
                        <div className="dot-history-top">
                          <div>
                            <strong>
                              {row.isCurrent
                                ? `Current cycle: ${row.cycleLengthDays} ${row.cycleLengthDays === 1 ? 'day' : 'days'}`
                                : `${row.cycleLengthDays} days`}
                            </strong>
                            <small>
                              {row.isCurrent
                                ? `Started ${formatShort(row.start)}`
                                : `${formatShort(row.start)} – ${formatShort(row.cycleEnd)}`}
                            </small>
                          </div>
                          <ChevronRight size={16} className="row-chevron" />
                        </div>

                        <div className="dot-strip" aria-hidden="true">
                          {Array.from({ length: shownTotal }, (_, i) => {
                            let cls = 'cycle-dot'
                            if (i < row.durationDays) cls = 'cycle-dot bleed'
                            else if (fertile && i === fertile.ovulationIdx) cls = 'cycle-dot ovulation'
                            else if (fertile && i >= fertile.fertileStartIdx && i <= fertile.fertileEndIdx) cls = 'cycle-dot fertile'
                            return <i key={i} className={cls} />
                          })}
                          {overflow > 0 && <span className="dot-overflow">+{overflow}d</span>}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </section>
            ))
          ) : (
            <p className="empty-note">No cycles logged yet.</p>
          )}
        </div>
      )}
    </Panel>
  )
}
