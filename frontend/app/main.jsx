import React, { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { ChartNoAxesColumn, CalendarDays, LockKeyhole, Plus, Settings2, Sun } from 'lucide-react'
import TodayView from './TodayView.jsx'
import Calendar from './Calendar.jsx'
import HistoryView from './HistoryView.jsx'
import DataView from './DataView.jsx'
import { readHistory, readShowEstimates, saveShowEstimates } from './storage.js'
import { buildDayIndex } from './dayIndex.js'
import { parsePartnerHash, schedulePartnerSync } from './partnerShare.js'
import './style.css'

const DayPanel = lazy(() => import('./DayPanel.jsx'))
const CheckInModal = lazy(() => import('./CheckInModal.jsx'))
const CycleHistoryModal = lazy(() => import('./CycleHistoryModal.jsx'))
const Onboarding = lazy(() => import('./Onboarding.jsx'))
const PartnerReader = lazy(() => import('./PartnerReader.jsx'))
const tabs = { Today: Sun, Calendar: CalendarDays, Insights: ChartNoAxesColumn, Settings: Settings2 }

function needsOnboarding(history) {
  if (history.periods.length > 0 || history.observations.length > 0) return false
  try {
    return localStorage.getItem('eile.onboarded.v1') !== 'yes'
  } catch {
    return false
  }
}

function App() {
  const [history, setHistory] = useState(readHistory)
  const [tab, setTab] = useState('Today')
  const [selected, select] = useState(null)
  const [dialog, open] = useState(null)
  const [editingPeriods, setEditingPeriods] = useState(null)
  const [showOnboarding, setShowOnboarding] = useState(() => needsOnboarding(readHistory()))
  const [showEstimates, setEstimates] = useState(readShowEstimates)
  const [partnerLink, setPartnerLink] = useState(() => parsePartnerHash(window.location.hash))
  const [error, setError] = useState('')
  const dayIndex = useMemo(() => buildDayIndex(history.periods, history.observations), [history])
  const day = selected ?? history.date
  const setDay = value => select(value === history.date ? null : value)
  const reload = () => setHistory(readHistory())
  const close = () => open(null)
  const navigate = name => {
    setEditingPeriods(null)
    if (name === 'Today') select(null)
    setTab(name)
    window.scrollTo(0, 0)
  }

  useEffect(() => {
    function resume() {
      if (document.hidden) return
      const fresh = readHistory()
      if (fresh.snapshot !== history.snapshot || fresh.obsSnapshot !== history.obsSnapshot ||
        fresh.days !== history.days || fresh.error || fresh.date !== history.date) {
        open(null)
        if (selected > fresh.date) select(null)
      }
      setHistory(fresh)
      setEstimates(readShowEstimates())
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
  }, [history, selected])

  useEffect(() => {
    function onHashChange() {
      setPartnerLink(parsePartnerHash(window.location.hash))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // Seamlessly re-encrypt & update the same partner blob whenever journal or estimates change.
  useEffect(() => {
    if (partnerLink || history.error) return
    schedulePartnerSync(history, showEstimates)
  }, [history, showEstimates, partnerLink])

  if (partnerLink) {
    return (
      <Suspense fallback={<main role="status">Opening partner view…</main>}>
        <PartnerReader
          id={partnerLink.id}
          shareKey={partnerLink.key}
          onClose={() => {
            if (window.location.hash) {
              window.history.replaceState(null, '', window.location.pathname + window.location.search)
            }
            setPartnerLink(null)
          }}
        />
      </Suspense>
    )
  }

  if (history.error) return <main role="alert">{history.error}</main>
  const shared = {
    history, dayIndex, day, setDay, showEstimates,
    toggleEstimates: () => {
      try { setEstimates(saveShowEstimates(!showEstimates)); setError('') }
      catch { setError('Could not save your preference. Check device storage.') }
    },
    checkIn: () => open({ type: 'check-in' }),
    logPeriod: () => {
      setEditingPeriods({ returnTab: tab })
      setTab('Calendar')
      window.scrollTo(0, 0)
    },
    openCycle: start => open({ type: 'cycle', start }),
    logDay: category => open({ type: 'daily', category }),
    navigate,
  }
  return (
    <>
      <header className="mast">
        <div>
          <button className="wordmark" onClick={() => navigate('Today')}>Eile</button>
          <nav aria-label="Main">
            {Object.entries(tabs).map(([name, Icon]) => <React.Fragment key={name}>
              {name === 'Insights' && <button className="track-tab" onClick={() => {
                if (tab === 'Insights' || tab === 'Settings') select(null)
                shared.logDay('all')
              }}>
                <span><Plus size={22}/></span>Track
              </button>}
              <button aria-current={tab === name ? 'page' : undefined} onClick={() => navigate(name)}>
                <Icon size={18} />{name}
              </button>
            </React.Fragment>)}
          </nav>
          <button className="local" onClick={() => navigate('Settings')}><LockKeyhole size={14}/>On this device</button>
        </div>
      </header>
      <main>
        {error && <p role="alert">{error}</p>}
        {tab === 'Today' && <TodayView {...shared} />}
        {tab === 'Calendar' && <Calendar key={history.snapshot} {...shared}
          editingPeriods={Boolean(editingPeriods)}
          onCancelEditPeriods={() => {
            const ret = editingPeriods?.returnTab
            setEditingPeriods(null)
            if (ret && ret !== 'Calendar') setTab(ret)
          }}
          onSavedPeriods={() => {
            reload()
            const ret = editingPeriods?.returnTab
            setEditingPeriods(null)
            if (ret && ret !== 'Calendar') setTab(ret)
          }} />}
        {tab === 'Insights' && <>
          <h1>Insights</h1>
          {!history.periods.length && !history.observations.length
            ? <section className="card welcome">
              <ChartNoAxesColumn size={28}/>
              <h2>See how your cycle changes</h2>
              <p>Log two period starts to see your first cycle length. Add symptoms to see which ones come up most often.</p>
              <button className="primary" onClick={() => { select(null); shared.logPeriod() }}>Log period</button>
            </section>
            : <HistoryView history={history} showEstimates={showEstimates}
              onSelectDay={date => { setDay(date); shared.logDay() }}
              onOpenCycleHistory={shared.openCycle}
              onLogPeriod={shared.logPeriod} />}
        </>}
        {tab === 'Settings' && <>
          <h1>Settings</h1>
          <DataView history={history} onReload={reload} showEstimates={showEstimates}
            onToggleEstimates={shared.toggleEstimates}
            onOpenOnboarding={() => setShowOnboarding(true)} />
        </>}
      </main>
      <Suspense fallback={<span role="status">Opening…</span>}>
        {showOnboarding && <Onboarding history={history} onComplete={() => {
          reload()
          setEstimates(readShowEstimates())
          setShowOnboarding(false)
        }} />}
        {dialog?.type === 'check-in' && <CheckInModal day={day} history={history} onClose={close} onReload={reload}/>}
        {dialog?.type === 'daily' && <DayPanel history={history} day={day} dayIndex={dayIndex}
          category={dialog.category} showEstimates={showEstimates} onSelectDay={setDay}
          onClose={close} onReload={reload} />}
        {dialog?.type === 'cycle' && <CycleHistoryModal history={history} showEstimates={showEstimates}
          initialStart={dialog.start} onClose={close} />}
      </Suspense>
    </>
  )
}

createRoot(document.getElementById('root')).render(<App />)
