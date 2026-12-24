export interface Period {
  id?: string
  start: string
  end?: string | null
  revision?: number
}

export interface Observation {
  id?: string
  day: string
  kind: string
  value?: number | null
  revision?: number
}

export interface CatalogItem {
  kind: string
  label: string
  group?: string
  type?: 'number'
  unit?: string
  min?: number
  max?: number
  step?: number
  placeholder?: string
}

export interface CatalogCategory {
  id: string
  label: string
  hint?: string
  default_enabled: boolean
  items: CatalogItem[]
}

export interface CycleSummary {
  cycle_day: number | null
  last_start: string | null
  recent_gaps_days: number[]
  average_duration_days: number | null
  duration_sample_size: number
  rhythm?: unknown[]
  unlocks?: unknown
}

export interface HistoryState {
  periods: Period[]
  observations: Observation[]
  notes?: Record<string, string>
  catalog: CatalogCategory[]
  enabledCategories: string[]
  summary: CycleSummary
  date: string
  days: number
  snapshot: string | null
  obsSnapshot: string | null
  notesSnapshot?: string | null
  error?: string
}

export interface DayState {
  period: Period | null
  observations: Observation[]
}

export interface PartnerShareOptions {
  includeEstimates: boolean
  includeMood: boolean
  includeSymptoms: boolean
}

export interface PartnerShareRecord {
  id: string
  writeToken: string
  key: string
  revision: number
  expiresAt: number | string | null
  ttlDays: number
  options: PartnerShareOptions
  updatedAt: number | string | null
}

export interface PartnerDateWindow {
  start: string
  end: string
}

export interface PartnerTaggedItem {
  kind: string
  label: string
}

export interface PartnerPayload {
  version: number
  updatedDay: string
  inPeriod: boolean
  cycleDay?: number
  recentPeriods: Period[]
  nextPeriodStart?: string
  fertileWindow?: PartnerDateWindow
  ovulationDay?: string
  pmsWindow?: PartnerDateWindow
  inPmsWindow?: boolean
  phaseLabel?: string
  todayMoods?: PartnerTaggedItem[]
  todaySymptoms?: PartnerTaggedItem[]
  unchanged?: boolean
  _meta?: {
    revision: number | null
    updatedAt: number | string | null
    expiresAt: number | string | null
  }
}

export type TabName = 'Today' | 'Calendar' | 'Insights' | 'Settings'
