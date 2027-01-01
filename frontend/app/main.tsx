import React, { lazy, Suspense, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { App as NativeApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { AndroidBackContext, useAndroidBack } from './androidBack'
import { useReminders } from './useReminders'
import {
  ChartNoAxesColumn,
  CalendarDays,
  LockKeyhole,
  MoonStar,
  Plus,
  Settings2,
  Sun,
  type LucideIcon,
} from 'lucide-react'
import TodayView from './TodayView'
import { LearnView, type LearnPage, type OpenLearn } from './LearnCard'
import Calendar from './Calendar'
import HistoryView from './HistoryView'
import { applyProfile } from './profile'
import DataView, { type SettingsPage } from './DataView'
import {
  readHistory,
  readShowEstimates,
  saveShowEstimates,
  type LocalHistoryError,
  type ReadHistoryResult,
} from './storage'
import { buildDayIndex } from './dayIndex'
import { parsePartnerHash, PARTNER_SHARE_EVENT, schedulePartnerSync } from './partnerShare'
import {
  pullVaultUpdate,
  pushVaultUpdate,
  readVaultSyncState,
  VAULT_SYNC_EVENT,
} from './vaultSync'
import type { HistoryState, TabName } from './types'
import SaveToast, { SAVE_NOTICE_DURATION } from './ui/SaveToast'
import './style.css'

const DayPanel = lazy(() => import('./DayPanel'))
const CheckInModal = lazy(() => import('./CheckInModal'))
const CycleHistoryModal = lazy(() => import('./CycleHistoryModal'))
const Onboarding = lazy(() => import('./Onboarding'))
const PartnerReader = lazy(() => import('./PartnerReader'))

const nightModeKey = 'eile.nightMode.v1'
const logTodayWidgetUrl = 'app.eile.tracker://widget/log-today'

function readNightMode() {
  try {
    return localStorage.getItem(nightModeKey) === 'true'
  } catch {
    return false
  }
}

function applyNightMode(enabled: boolean) {
  document.documentElement.toggleAttribute('data-night-mode', enabled)
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    enabled ? '#17141e' : '#fffefa',
  )
}

const tabs: Record<TabName, LucideIcon> = {
  Today: Sun,
  Calendar: CalendarDays,
  Insights: ChartNoAxesColumn,
  Settings: Settings2,
}

type DialogState =
  | { type: 'check-in' }
  | { type: 'daily'; category?: string }
  | { type: 'cycle'; start: string | null }
  | null

interface EditingPeriodsState {
  returnTab: TabName
}

interface PartnerLink {
  id: string
  key: string
}

function isHistoryError(history: ReadHistoryResult): history is LocalHistoryError {
  return typeof history.error === 'string' && history.error.length > 0
}

function needsOnboarding(history: ReadHistoryResult): boolean {
  if (isHistoryError(history)) return false
  if (history.periods.length > 0 || history.observations.length > 0) return false
  try {
    return localStorage.getItem('eile.onboarded.v1') !== 'yes'
  } catch {
    return false
  }
}

function App({ initialNightMode }: { initialNightMode: boolean }) {
  const [history, setHistory] = useState<ReadHistoryResult>(readHistory)
  const [settingsPage, setSettingsPage] = useState<SettingsPage | null>(null)
  const [tab, setTab] = useState<TabName>('Today')
  const [learnPage, setLearnPage] = useState<LearnPage | null>(null)
  const learnReturn = useRef<{ triggerId: string; scroll: number } | null>(null)
  const [selected, select] = useState<string | null>(null)
  const [dialog, open] = useState<DialogState>(null)
  const [editingPeriods, setEditingPeriods] = useState<EditingPeriodsState | null>(null)
  const [editingProfile, setEditingProfile] = useState(false)
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => needsOnboarding(readHistory()))
  const [widgetCheckInPending, setWidgetCheckInPending] = useState(false)
  const [showEstimates, setEstimates] = useState<boolean>(readShowEstimates)
  const [nightMode, setNightMode] = useState(initialNightMode)
  const [partnerLink, setPartnerLink] = useState<PartnerLink | null>(() =>
    parsePartnerHash(window.location.hash),
  )
  const [vaultSynced, setVaultSynced] = useState<boolean>(() => Boolean(readVaultSyncState()))
  const [error, setError] = useState('')
  const [saveNotice, setSaveNotice] = useState('')
  const saveNoticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => {
    if (saveNoticeTimer.current) clearTimeout(saveNoticeTimer.current)
  }, [])
  const skipNextPushRef = useRef(false)
  const pushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pullInFlightRef = useRef(false)
  const dayIndex = useMemo(
    () => (isHistoryError(history) ? new Map() : buildDayIndex(history.periods, history.observations)),
    [history],
  )
  const localSyncFingerprint = useMemo(() => {
    if (isHistoryError(history)) return ''
    return JSON.stringify({
      s: history.snapshot,
      o: history.obsSnapshot,
      n: history.notes,
      c: history.enabledCategories,
      d: history.days,
      e: showEstimates,
    })
  }, [history, showEstimates])
  const lastFingerprintRef = useRef(localSyncFingerprint)
  const currentDate = isHistoryError(history) ? '' : history.date
  const day = selected ?? currentDate
  const setDay = (value: string) => select(value === currentDate ? null : value)
  const reload = useCallback((fromSync = false) => {
    if (fromSync) skipNextPushRef.current = true
    setHistory(readHistory())
    setEstimates(readShowEstimates())
  }, [])
  const close = () => open(null)
  const openLearn: OpenLearn = (page, triggerId) => {
    learnReturn.current = { triggerId, scroll: window.scrollY }
    setLearnPage(page)
  }
  useLayoutEffect(() => {
    if (!learnPage && learnReturn.current) {
      const { triggerId, scroll } = learnReturn.current
      learnReturn.current = null
      document.getElementById(triggerId)?.focus({ preventScroll: true })
      window.scrollTo(0, scroll)
    }
  }, [learnPage])
  function closeLearnPage() {
    setLearnPage(learnPage !== 'topics' && learnPage?.fromTopics ? 'topics' : null)
  }
  function showSaveNotice(message: string) {
    if (saveNoticeTimer.current) clearTimeout(saveNoticeTimer.current)
    setSaveNotice(message)
    saveNoticeTimer.current = setTimeout(() => setSaveNotice(''), SAVE_NOTICE_DURATION)
  }
  const navigate = (name: TabName, page: SettingsPage | null = null) => {
    learnReturn.current = null
    setLearnPage(null)
    setSettingsPage(page)
    setEditingPeriods(null)
    if (name === 'Today') select(null)
    setTab(name)
    window.scrollTo(0, 0)
  }
  function closePeriodEditor() {
    setEditingPeriods(null)
    if (editingPeriods && editingPeriods.returnTab !== 'Calendar') setTab(editingPeriods.returnTab)
  }

  function closePartnerView() {
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    setPartnerLink(null)
  }

  const reminderScheduleError = useReminders(history, showEstimates, () => {
    if (partnerLink) closePartnerView()
    open(null)
    setShowOnboarding(false)
    setEditingProfile(false)
    navigate('Today')
  })

  const registerBackAction = useAndroidBack(() => {
    if (partnerLink) {
      closePartnerView()
      return true
    }
    if (isHistoryError(history)) return false
    if (editingPeriods) {
      closePeriodEditor()
      return true
    }
    if (learnPage) {
      closeLearnPage()
      return true
    }
    if (tab === 'Today') return false
    navigate('Today')
    return true
  }, !partnerLink && !isHistoryError(history) && Boolean(dialog || showOnboarding))

  function toggleNightMode() {
    const enabled = !nightMode
    try {
      localStorage.setItem(nightModeKey, String(enabled))
      setError('')
    } catch {
      setError('Night mode changed for this visit. The setting could not be saved.')
    }
    applyNightMode(enabled)
    setNightMode(enabled)
  }

  useEffect(() => {
    function updateNightMode(event: StorageEvent) {
      if (event.storageArea !== localStorage || (event.key !== nightModeKey && event.key !== null)) return
      const enabled = readNightMode()
      applyNightMode(enabled)
      setNightMode(enabled)
    }
    window.addEventListener('storage', updateNightMode)
    return () => window.removeEventListener('storage', updateNightMode)
  }, [])

  useEffect(() => {
    function resume() {
      if (document.hidden) return
      const fresh = readHistory()
      if (
        isHistoryError(fresh) ||
        isHistoryError(history) ||
        fresh.snapshot !== history.snapshot ||
        fresh.obsSnapshot !== history.obsSnapshot ||
        fresh.days !== history.days ||
        fresh.date !== history.date
      ) {
        open(null)
        if (!isHistoryError(fresh) && selected && selected > fresh.date) select(null)
      }
      setHistory(fresh)
      setEstimates(readShowEstimates())
    }
    const midnight = new Date()
    midnight.setHours(24, 0, 0, 0)
    const timer = setTimeout(resume, Math.max(1000, midnight.getTime() - Date.now()))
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

  const openWidgetCheckIn = useEffectEvent(() => {
    if (document.hidden) return
    if (partnerLink) closePartnerView()
    reload()
    navigate('Today')
    open({ type: 'check-in' })
    setWidgetCheckInPending(false)
  })

  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return
    let active = true
    const listener = NativeApp.addListener('appUrlOpen', ({ url }) => {
      if (active && url === logTodayWidgetUrl) setWidgetCheckInPending(true)
    })
    return () => {
      active = false
      void listener.then(handle => handle.remove())
    }
  }, [])

  useEffect(() => {
    if (!widgetCheckInPending || showOnboarding) return
    // Let the normal foreground refresh run before opening the check-in.
    const openWhenVisible = () => openWidgetCheckIn()
    document.addEventListener('visibilitychange', openWhenVisible)
    openWhenVisible()
    return () => document.removeEventListener('visibilitychange', openWhenVisible)
  }, [showOnboarding, widgetCheckInPending])

  useEffect(() => {
    function onHashChange() {
      setPartnerLink(parsePartnerHash(window.location.hash))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  // Seamlessly re-encrypt & update the same partner blob whenever journal or estimates change.
  useEffect(() => {
    if (partnerLink || isHistoryError(history)) return
    schedulePartnerSync(history, showEstimates)
  }, [history, showEstimates, partnerLink])

  // Keep vault sync sign-in status up to date across tabs and actions.
  useEffect(() => {
    function syncAuthStatus() {
      setVaultSynced(Boolean(readVaultSyncState()))
    }
    window.addEventListener(VAULT_SYNC_EVENT, syncAuthStatus)
    window.addEventListener('storage', syncAuthStatus)
    return () => {
      window.removeEventListener(VAULT_SYNC_EVENT, syncAuthStatus)
      window.removeEventListener('storage', syncAuthStatus)
    }
  }, [])

  const scheduleVaultPush = useCallback(() => {
    if (!readVaultSyncState()) return
    if (pushTimerRef.current) clearTimeout(pushTimerRef.current)
    pushTimerRef.current = setTimeout(async () => {
      pushTimerRef.current = null
      if (!readVaultSyncState()) return
      try {
        const res = await pushVaultUpdate()
        if (res.synced && res.mergedRemote) {
          reload(true)
        }
      } catch {
        // Stay silent in background; user can inspect status or retry in Settings.
      }
    }, 1500)
  }, [reload])

  // Debounced auto-push whenever local journal data or settings change while signed in.
  useEffect(() => {
    const prev = lastFingerprintRef.current
    lastFingerprintRef.current = localSyncFingerprint
    if (!prev || prev === localSyncFingerprint) return
    if (partnerLink || !vaultSynced || !localSyncFingerprint) return
    if (skipNextPushRef.current) {
      skipNextPushRef.current = false
      return
    }
    scheduleVaultPush()
  }, [localSyncFingerprint, vaultSynced, partnerLink, scheduleVaultPush])

  // Also push when Partner Connect link is created, updated, or revoked.
  useEffect(() => {
    if (partnerLink || !vaultSynced) return
    function onPartnerChange() {
      scheduleVaultPush()
    }
    window.addEventListener(PARTNER_SHARE_EVENT, onPartnerChange)
    return () => {
      window.removeEventListener(PARTNER_SHARE_EVENT, onPartnerChange)
    }
  }, [partnerLink, vaultSynced, scheduleVaultPush])

  useEffect(() => {
    return () => {
      if (pushTimerRef.current) clearTimeout(pushTimerRef.current)
    }
  }, [])

  // Auto-pull remote vault updates on mount, tab focus, and every 30s while signed in.
  useEffect(() => {
    if (partnerLink || !vaultSynced) return
    let active = true

    async function runPull() {
      if (!active || pullInFlightRef.current || !readVaultSyncState()) return
      pullInFlightRef.current = true
      try {
        const res = await pullVaultUpdate()
        if (active && 'updated' in res && res.updated) {
          reload(true)
        }
      } catch {
        // Stay silent in background.
      } finally {
        pullInFlightRef.current = false
      }
    }

    function onVisibility() {
      if (!document.hidden) runPull()
    }

    runPull()
    const interval = setInterval(runPull, 30_000)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      active = false
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [partnerLink, vaultSynced, reload])

  if (partnerLink) {
    return (
      <Suspense fallback={<main role="status">Opening partner view…</main>}>
        <PartnerReader
          id={partnerLink.id}
          shareKey={partnerLink.key}
          onClose={closePartnerView}
        />
      </Suspense>
    )
  }

  if (isHistoryError(history)) return <main role="alert">{history.error}</main>
  const appHistory = history as unknown as HistoryState
  const shared = {
    history: appHistory,
    dayIndex,
    day,
    setDay,
    showEstimates,
    toggleEstimates: () => {
      try {
        setEstimates(saveShowEstimates(!showEstimates))
        setError('')
      } catch {
        setError('Could not save your preference. Check device storage.')
      }
    },
    checkIn: () => open({ type: 'check-in' }),
    logPeriod: () => {
      setEditingPeriods({ returnTab: tab })
      setTab('Calendar')
      window.scrollTo(0, 0)
    },
    openCycle: (start: string | null) => open({ type: 'cycle', start }),
    logDay: (category?: string) => open({ type: 'daily', category }),
    navigate,
  }
  const ThemeIcon = nightMode ? Sun : MoonStar
  const nightModeButton = (
    <button
      type="button"
      className="night-mode-button"
      role="switch"
      aria-label="Night mode"
      aria-checked={nightMode}
      title={nightMode ? 'Switch to light mode' : 'Switch to night mode'}
      onClick={toggleNightMode}
    >
      <span aria-hidden="true"><ThemeIcon size={20} /></span>
    </button>
  )

  return (
    <AndroidBackContext.Provider value={registerBackAction}>
      <header className="mast" inert={showOnboarding}>
        <div>
          <button className="wordmark" onClick={() => navigate('Today')}>Eile</button>
          <nav aria-label="Main">
            {(Object.entries(tabs) as [TabName, LucideIcon][]).map(([name, Icon]) => (
              <React.Fragment key={name}>
                {name === 'Insights' && (
                  <button
                    className="track-tab"
                    onClick={() => {
                      if (tab === 'Insights' || tab === 'Settings') select(null)
                      shared.logDay('all')
                    }}
                  >
                    <span><Plus size={22} /></span>Track
                  </button>
                )}
                <button aria-current={tab === name ? 'page' : undefined} onClick={() => navigate(name)}>
                  <Icon size={18} />{name}
                </button>
              </React.Fragment>
            ))}
          </nav>
          <div className="mast-actions">
            {nightModeButton}
            <button className="local" onClick={() => navigate('Settings')}>
              <LockKeyhole size={14} />{vaultSynced ? 'Encrypted sync' : 'On this device'}
            </button>
          </div>
        </div>
      </header>
      <main inert={showOnboarding}>
        {error && <p role="alert">{error}</p>}
        {tab === 'Today' && (learnPage ? (
          <LearnView page={learnPage} onPage={setLearnPage} onBack={closeLearnPage} />
        ) : (
          <TodayView {...shared} nightModeButton={nightModeButton} openLearn={openLearn} />
        ))}
        {tab === 'Calendar' && (
          <Calendar
            key={history.snapshot}
            {...shared}
            editingPeriods={Boolean(editingPeriods)}
            onCancelEditPeriods={closePeriodEditor}
            onSavedPeriods={() => {
              reload()
              closePeriodEditor()
              showSaveNotice('Period changes saved')
            }}
          />
        )}
        {tab === 'Insights' && (
          <>
            <h1>Insights</h1>
            {!history.periods.length && !history.observations.length ? (
              <section className="card welcome">
                <ChartNoAxesColumn size={28} />
                <h2>See how your cycle changes</h2>
                <p>Log two period starts to see your first cycle length. Add symptoms to see which ones come up most often.</p>
                <button className="primary" onClick={() => { select(null); shared.logPeriod() }}>
                  Log period
                </button>
              </section>
            ) : (
              <HistoryView
                history={appHistory}
                showEstimates={showEstimates}
                onSelectDay={date => { setDay(date); shared.logDay() }}
                onOpenCycleHistory={shared.openCycle}
                onLogPeriod={shared.logPeriod}
              />
            )}
          </>
        )}
        {tab === 'Settings' && (
          <DataView
            page={settingsPage}
            onPage={setSettingsPage}
            synced={vaultSynced}
            onCustomize={() => shared.logDay('customize')}
            history={appHistory}
            onReload={reload}
            showEstimates={showEstimates}
            onToggleEstimates={shared.toggleEstimates}
            reminderScheduleError={reminderScheduleError}
            nightMode={nightMode}
            onToggleNightMode={toggleNightMode}
            onOpenOnboarding={() => { setEditingProfile(true); setShowOnboarding(true) }}
          />
        )}
      </main>
      <div className="page-save-notice"><SaveToast message={saveNotice} /></div>
      <Suspense fallback={<span role="status">Opening…</span>}>
        {showOnboarding && (
          <Onboarding
            editing={editingProfile}
            onSaveProfile={(profile, start) => applyProfile(appHistory, profile, editingProfile, start)}
            history={appHistory}
            onCancel={() => setShowOnboarding(false)}
            onComplete={() => {
              reload()
              if (!editingProfile) navigate('Calendar')
              setShowOnboarding(false)
            }}
          />
        )}
        {dialog?.type === 'check-in' && (
          <CheckInModal key={day} day={day} history={appHistory} onClose={close} onSaved={() => {
            reload()
            close()
            showSaveNotice('Check-in saved')
          }} />
        )}
        {dialog?.type === 'daily' && (
          <DayPanel
            history={appHistory}
            day={day}
            dayIndex={dayIndex}
            category={dialog.category}
            showEstimates={showEstimates}
            onSelectDay={setDay}
            onClose={close}
            onReload={reload}
          />
        )}
        {dialog?.type === 'cycle' && (
          <CycleHistoryModal
            history={appHistory}
            showEstimates={showEstimates}
            initialStart={dialog.start}
            onClose={close}
          />
        )}
      </Suspense>
    </AndroidBackContext.Provider>
  )
}

const initialNightMode = readNightMode()
applyNightMode(initialNightMode)
createRoot(document.getElementById('root')!).render(<App initialNightMode={initialNightMode} />)
