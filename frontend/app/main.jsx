import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Activity, CalendarDays, Droplet, LockKeyhole, User, Users } from 'lucide-react'
import TodayView from './TodayView.jsx'
import HistoryView from './HistoryView.jsx'
import PartnerView from './PartnerView.jsx'
import DataView from './DataView.jsx'
import { api, loadJournal, writePeriod } from './journal.js'
import { readHistory, readShowEstimates, save, saveShowEstimates } from './storage.js'
import { daysBetween } from './dates.js'
import { buildDayIndex } from './dayIndex.js'
import './style.css'

const DayPanel = lazy(() => import('./DayPanel.jsx'))
const PeriodCalendarSheet = lazy(() => import('./PeriodCalendarSheet.jsx'))
const CheckInModal = lazy(() => import('./CheckInModal.jsx'))
const CycleHistoryModal = lazy(() => import('./CycleHistoryModal.jsx'))

const NAV_ITEMS = [
  [CalendarDays, 'Today'],
  [Activity, 'Insights'],
  [Users, 'Partner'],
  [User, 'Account'],
]

function readInviteFromHash() {
  const hash = window.location.hash || ''
  const prefix = '#partner-invite='
  if (hash.startsWith(prefix)) {
    const token = decodeURIComponent(hash.slice(prefix.length)).trim()
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    if (token) sessionStorage.setItem('eile.pendingInvite', token)
    return token
  }
  return sessionStorage.getItem('eile.pendingInvite') || ''
}

function CalendarApp({ server = false, initialHistory, signOut, sessionExpired }) {
  const [pendingInvite, setPendingInvite] = useState(() => readInviteFromHash())
  const [history, setHistory] = useState(() => initialHistory ?? readHistory())
  const [tab, setTab] = useState(() => (readInviteFromHash() ? 'Partner' : 'Today'))
  const [selectedDay, setSelectedDay] = useState(null)
  const [calendarOpen, setCalendarOpen] = useState(false)
  const [checkInOpen, setCheckInOpen] = useState(false)
  const [cycleHistoryState, setCycleHistoryState] = useState(null)
  const [showEstimates, setShowEstimates] = useState(() => readShowEstimates())
  const [syncError, setSyncError] = useState('')
  const [quickBusy, setQuickBusy] = useState(false)

  function handleToggleEstimates() {
    setShowEstimates(prev => saveShowEstimates(!prev))
  }

  const reload = async () => setHistory(server ? await loadJournal() : readHistory())

  const dayIndex = useMemo(
    () => (history.error ? new Map() : buildDayIndex(history.periods, history.observations)),
    [history],
  )

  useEffect(() => {
    if (!server || selectedDay || calendarOpen || checkInOpen) return
    let active = true
    async function refresh() {
      if (document.hidden) return
      try {
        const fresh = await loadJournal()
        if (active) {
          setHistory(fresh)
          setSyncError('')
        }
      } catch (error) {
        if (active) {
          if (error.status === 401) sessionExpired()
          else setSyncError(error.message)
        }
      }
    }
    refresh()
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    const interval = setInterval(refresh, 10000)
    return () => {
      active = false
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
      clearInterval(interval)
    }
  }, [server, selectedDay, calendarOpen, checkInOpen])

  useEffect(() => {
    if (server) return
    function resume() {
      if (document.hidden) return
      const fresh = readHistory()
      if (
        fresh.snapshot !== history.snapshot ||
        fresh.obsSnapshot !== history.obsSnapshot ||
        fresh.days !== history.days ||
        fresh.error
      ) {
        setSelectedDay(null)
        setCalendarOpen(false)
        setCheckInOpen(false)
      }
      setHistory(fresh)
    }
    const midnight = new Date()
    midnight.setHours(24, 0, 0, 0)
    const timer = setTimeout(resume, Math.max(1000, midnight - Date.now()))
    window.addEventListener('storage', resume)
    window.addEventListener('pageshow', resume)
    document.addEventListener('visibilitychange', resume)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('storage', resume)
      window.removeEventListener('pageshow', resume)
      document.removeEventListener('visibilitychange', resume)
    }
  }, [history, server])

  async function handleQuickEndPeriod(period) {
    setQuickBusy(true)
    setSyncError('')
    try {
      const updated = { start: period.start, end: history.date }
      if (server) {
        await writePeriod(updated, period)
      } else {
        save(history, [...history.periods.filter(p => p !== period), updated])
      }
      await reload()
    } catch (error) {
      setSyncError(error.message)
    } finally {
      setQuickBusy(false)
    }
  }

  if (history.error) return <main role="alert">{history.error}</main>

  const { periods, date } = history
  const cycleTitle = periods.length
    ? 'Cycle day ' + (daysBetween(periods[0].start, date) + 1)
    : 'Your cycle'

  const screenTitle = tab === 'Today' ? cycleTitle : tab

  return (
    <>
      <aside className="sidebar">
        <div className="sidebar-top">
          <a className="brand" href="/">Eile</a>
          <span className="brand-badge">{server ? 'Synced' : 'Local'}</span>
        </div>

        <nav aria-label="Workspace">
          {NAV_ITEMS.map(([Icon, name]) => (
            <button
              key={name}
              type="button"
              aria-pressed={!calendarOpen && tab === name}
              onClick={() => { setCalendarOpen(false); setTab(name) }}
            >
              <Icon size={17} />
              <span>{name}</span>
            </button>
          ))}
        </nav>

        <div className="account-controls">
          <small><LockKeyhole size={13} /> {server ? 'Synced journal' : 'On this device'}</small>
          {server ? (
            <button type="button" onClick={() => signOut().catch(error => setSyncError(error.message))}>
              Sign out
            </button>
          ) : (
            <a href={'/api/v1/auth/login?tz=' + encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}>
              Sign in
            </a>
          )}
        </div>
      </aside>

      <main className={calendarOpen ? 'main-cal' : ''}>
        {syncError && <p className="banner-error" role="alert">{syncError}</p>}

        {calendarOpen ? (
          <Suspense fallback={<p role="status">Opening calendar…</p>}>
            <PeriodCalendarSheet
              history={history}
              server={server}
              showEstimates={showEstimates}
              onClose={() => setCalendarOpen(false)}
              onReload={reload}
            />
          </Suspense>
        ) : (
          <>
            <header className="summary">
              <div>
                <small>
                  {new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    timeZone: 'UTC',
                  })}
                </small>
                <h1>{screenTitle}</h1>
              </div>

              {(tab === 'Today' || tab === 'Insights') && (
                <button
                  type="button"
                  className="primary"
                  onClick={() => setCalendarOpen(true)}
                >
                  <Droplet size={15} />
                  <span>Log period</span>
                </button>
              )}
            </header>

            {tab === 'Today' && (
              <TodayView
                history={history}
                dayIndex={dayIndex}
                showEstimates={showEstimates}
                onSelectDay={setSelectedDay}
                onOpenPeriodCalendar={() => setCalendarOpen(true)}
                onOpenCheckIn={() => setCheckInOpen(true)}
                onOpenCycleHistory={start => setCycleHistoryState({ start })}
                onQuickEndPeriod={handleQuickEndPeriod}
                onOpenInsights={() => setTab('Insights')}
                quickBusy={quickBusy}
              />
            )}

            {tab === 'Insights' && (
              <HistoryView
                history={history}
                showEstimates={showEstimates}
                onSelectDay={setSelectedDay}
                onOpenCycleHistory={start => setCycleHistoryState({ start })}
              />
            )}

            {tab === 'Partner' && (
              <PartnerView
                history={history}
                server={server}
                pendingInviteToken={pendingInvite}
                onClearPendingInvite={() => {
                  sessionStorage.removeItem('eile.pendingInvite')
                  setPendingInvite('')
                }}
              />
            )}

            {tab === 'Account' && (
              <DataView
                history={history}
                server={server}
                showEstimates={showEstimates}
                onToggleEstimates={handleToggleEstimates}
                onReload={reload}
              />
            )}

            <footer className="app-footer">
              <small>{server ? 'Saved to your account' : 'Local · Unencrypted'}</small>
            </footer>
          </>
        )}
      </main>

      {checkInOpen && (
        <Suspense fallback={<span className="service-status" role="status">Opening…</span>}>
          <CheckInModal
            history={history}
            dayIndex={dayIndex}
            server={server}
            onClose={() => setCheckInOpen(false)}
            onReload={reload}
          />
        </Suspense>
      )}

      {cycleHistoryState && (
        <Suspense fallback={<span className="service-status" role="status">Opening…</span>}>
          <CycleHistoryModal
            history={history}
            showEstimates={showEstimates}
            initialStart={cycleHistoryState.start}
            onClose={() => setCycleHistoryState(null)}
          />
        </Suspense>
      )}

      {selectedDay && (
        <Suspense fallback={<span className="service-status" role="status">Opening…</span>}>
          <DayPanel
            day={selectedDay}
            history={history}
            dayIndex={dayIndex}
            server={server}
            onSelectDay={setSelectedDay}
            onClose={() => setSelectedDay(null)}
            onReload={reload}
          />
        </Suspense>
      )}
    </>
  )
}

function App() {
  const [session, setSession] = useState({ loading: true })

  useEffect(() => {
    loadJournal()
      .then(history => setSession({ history }))
      .catch(error => {
        setSession(
          error.status === 401
            ? {}
            : { error: 'The sync server is unavailable. You can still use this device’s journal.' },
        )
      })
  }, [])

  if (session.loading) return <main><p role="status">Opening Eile…</p></main>
  if (session.history) {
    return (
      <CalendarApp
        key="synced"
        server
        initialHistory={session.history}
        sessionExpired={() => setSession({})}
        signOut={async () => {
          const result = await api('/auth/logout', { method: 'POST' })
          window.location.assign(result.redirect)
        }}
      />
    )
  }
  return (
    <>
      {session.error && <p className="service-status" role="status">{session.error}</p>}
      <CalendarApp key="local" />
    </>
  )
}

createRoot(document.getElementById('root')).render(<App />)
