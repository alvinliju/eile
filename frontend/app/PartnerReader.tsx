import { useCallback, useEffect, useRef, useState } from 'react'
import { CalendarDays, Lock, ShieldAlert, X } from 'lucide-react'
import SoftIcon, { hasSoftIcon } from './SoftIcons'
import { daysBetween, formatDay } from './dates'
import { fetchPartnerShare } from './partnerShare'
import type { PartnerPayload, Period } from './types'
import './settings.css'

export interface PartnerReaderProps {
  id: string
  shareKey: string
  onClose: () => void
}

function formatPeriodRange(period: Period): string {
  if (!period?.start) return ''
  const startText = formatDay(period.start, { month: 'short', day: 'numeric', year: 'numeric' })
  if (!period.end || period.end === period.start) return startText
  const sameYear = period.start.slice(0, 4) === period.end.slice(0, 4)
  const endText = formatDay(
    period.end,
    sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' },
  )
  const length = daysBetween(period.start, period.end) + 1
  return `${formatDay(period.start, { month: 'short', day: 'numeric' })} – ${endText} (${length} ${length === 1 ? 'day' : 'days'})`
}

export default function PartnerReader({ id, shareKey, onClose }: PartnerReaderProps) {
  const [payload, setPayload] = useState<PartnerPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState('')
  const revRef = useRef<number | null>(null)

  const load = useCallback(async ({ silent = false }: { silent?: boolean } = {}) => {
    if (!silent) {
      setLoading(true)
      setError('')
      setNotFound(false)
    }
    try {
      const data = await fetchPartnerShare(
        id,
        shareKey,
        silent ? revRef.current : null,
      )
      if (!data || data.unchanged) return
      const nextPayload = data as PartnerPayload
      revRef.current = nextPayload._meta?.revision ?? null
      setPayload(nextPayload)
      setError('')
      setNotFound(false)
    } catch (err) {
      const shareErr = err as { code?: string; message?: string } | null
      if (shareErr?.code === 'NOT_FOUND') {
        revRef.current = null
        setPayload(null)
        setNotFound(true)
      } else if (!silent) {
        setPayload(null)
        setError(shareErr?.message || 'Could not open this shared snapshot.')
      }
    } finally {
      if (!silent) setLoading(false)
    }
  }, [id, shareKey])

  useEffect(() => {
    revRef.current = null
    load({ silent: false })
  }, [load])

  // Seamless automatic refresh: lightweight 304 If-None-Match check every 2.5s while visible + instant on focus.
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === 'visible') load({ silent: true })
    }
    const timer = setInterval(tick, 2500)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [load])

  const recentPeriods = Array.isArray(payload?.recentPeriods) ? payload.recentPeriods.slice(0, 6) : []
  const todayMoods = Array.isArray(payload?.todayMoods) ? payload.todayMoods : null
  const todaySymptoms = Array.isArray(payload?.todaySymptoms) ? payload.todaySymptoms : null

  return (
    <div className="partner-reader-shell">
      <header className="partner-reader-bar">
        <div className="partner-reader-bar-inner">
          <div className="partner-reader-brand">
            <span className="partner-reader-wordmark">Eile</span>
            <span className="partner-reader-sep" aria-hidden="true">·</span>
            <span className="partner-reader-subtitle">Partner view</span>
          </div>
          <div className="partner-reader-bar-actions">
            <button type="button" className="btn-outline partner-bar-btn" onClick={onClose}>
              <X size={15} />
              <span>Close</span>
            </button>
          </div>
        </div>
      </header>

      <main className="partner-reader-main">
        {loading && !payload && (
          <section className="card partner-reader-state" role="status">
            <Lock size={24} className="partner-state-icon teal" aria-hidden="true" />
            <h1>Decrypting snapshot…</h1>
            <p>Unlocking this read-only view locally on your device.</p>
          </section>
        )}

        {!loading && notFound && (
          <section className="card partner-reader-state" role="status">
            <ShieldAlert size={28} className="partner-state-icon muted" aria-hidden="true" />
            <h1>This share has ended or expired.</h1>
            <p>Ask your partner for a new encrypted link if they still want to share updates.</p>
            <button type="button" className="primary" onClick={onClose}>
              Open Eile
            </button>
          </section>
        )}

        {!loading && error && (
          <section className="card partner-reader-state" role="alert">
            <ShieldAlert size={28} className="partner-state-icon danger" aria-hidden="true" />
            <h1>Could not open share</h1>
            <p>{error}</p>
            <div className="partner-state-actions">
              <button type="button" className="primary" onClick={() => load()}>Try again</button>
              <button type="button" className="btn-outline" onClick={onClose}>Close</button>
            </div>
          </section>
        )}

        {payload && (
          <div className="partner-reader-stack">
            <section className="card partner-hero" aria-label="Cycle snapshot">
              <div className="partner-hero-top">
                <span className="partner-hero-eyebrow">
                  {payload.updatedDay
                    ? `Updated ${formatDay(payload.updatedDay, { weekday: 'short', month: 'short', day: 'numeric' })}`
                    : 'Shared snapshot'}
                </span>
                <div className="partner-hero-badges">
                  {payload.inPeriod && (
                    <span className="partner-pill rose">On period</span>
                  )}
                  {payload.phaseLabel && (
                    <span className={payload.phaseLabel === 'Menstrual' ? 'partner-pill rose-soft' : 'partner-pill teal'}>
                      {payload.phaseLabel}
                    </span>
                  )}
                </div>
              </div>

              <h1 className="partner-hero-day">
                {payload.cycleDay != null ? `Cycle day ${payload.cycleDay}` : 'No period logged yet'}
              </h1>

              {(payload.nextPeriodStart || payload.fertileWindow || payload.ovulationDay || payload.pmsWindow) && (
                <div className="partner-estimate-box">
                  <div className="partner-windows-grid">
                    {payload.nextPeriodStart && (
                      <div className="partner-window-row">
                        <span className="pw-dot rose" aria-hidden="true" />
                        <span className="pw-label">Est. next period</span>
                        <strong>{formatDay(payload.nextPeriodStart, { weekday: 'short', month: 'short', day: 'numeric' })}</strong>
                      </div>
                    )}
                    {payload.fertileWindow && (
                      <div className="partner-window-row">
                        <span className="pw-dot teal" aria-hidden="true" />
                        <span className="pw-label">Est. fertile window</span>
                        <strong>
                          {formatDay(payload.fertileWindow.start, { month: 'short', day: 'numeric' })} – {formatDay(payload.fertileWindow.end, { month: 'short', day: 'numeric' })}
                        </strong>
                      </div>
                    )}
                    {payload.ovulationDay && (
                      <div className="partner-window-row">
                        <span className="pw-dot ovulation" aria-hidden="true" />
                        <span className="pw-label">Est. ovulation</span>
                        <strong>{formatDay(payload.ovulationDay, { weekday: 'short', month: 'short', day: 'numeric' })}</strong>
                      </div>
                    )}
                    {payload.pmsWindow && (
                      <div className="partner-window-row">
                        <span className="pw-dot pms" aria-hidden="true" />
                        <span className="pw-label">Est. PMS days</span>
                        <strong>
                          {formatDay(payload.pmsWindow.start, { month: 'short', day: 'numeric' })} – {formatDay(payload.pmsWindow.end, { month: 'short', day: 'numeric' })}
                        </strong>
                      </div>
                    )}
                  </div>
                  <small>Calendar estimates · Not for contraception</small>
                </div>
              )}
            </section>

            {todayMoods && (
              <section className="card partner-mood-card" aria-label="Today's mood">
                <h2>Today&apos;s mood</h2>
                {todayMoods.length > 0 ? (
                  <div className="partner-icon-grid">
                    {todayMoods.map(m => (
                      <div key={m.kind} className="partner-mood-chip">
                        {hasSoftIcon(m.kind) && <SoftIcon kind={m.kind} size={32} />}
                        <span>{m.label}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="partner-empty-note">No mood logged for today yet.</p>
                )}
              </section>
            )}

            {todaySymptoms && (
              <section className="card partner-symptom-card" aria-label="Today's energy and physical symptoms">
                <h2>Today&apos;s energy &amp; symptoms</h2>
                {todaySymptoms.length > 0 ? (
                  <div className="partner-icon-grid">
                    {todaySymptoms.map(s => (
                      <div key={s.kind} className="partner-symptom-chip">
                        {hasSoftIcon(s.kind) && <SoftIcon kind={s.kind} size={28} />}
                        <span>{s.label}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="partner-empty-note">No energy or physical symptoms logged for today yet.</p>
                )}
              </section>
            )}

            <section className="card partner-periods-card" aria-label="Recent period dates">
              <div className="partner-periods-head">
                <CalendarDays size={17} aria-hidden="true" />
                <h2>Recent periods</h2>
              </div>
              {recentPeriods.length > 0 ? (
                <ul className="partner-periods-list">
                  {recentPeriods.map(p => (
                    <li key={p.start}>
                      <span className="partner-period-dot" aria-hidden="true" />
                      <span>{formatPeriodRange(p)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="partner-empty-note">No period dates shared yet.</p>
              )}
            </section>
          </div>
        )}

        <footer className="partner-reader-footer">
          <Lock size={13} aria-hidden="true" />
          <span>Decrypted locally on your device. Read-only.</span>
        </footer>
      </main>
    </div>
  )
}
