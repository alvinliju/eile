import type { CatalogCategory, CatalogItem, Observation } from './types'

export interface NumericKindBounds {
  min: number
  max: number
  unit?: string
}

/**
 * Bundled fallback matching backend/catalog.py.
 * In synced mode, GET /api/v1/catalog is authoritative.
 */
export const DEFAULT_CATALOG: CatalogCategory[] = [
  {
    id: 'flow',
    label: 'Menstrual flow',
    hint: 'Estimate your daily flow or spotting',
    default_enabled: true,
    items: [
      { kind: 'flow_light', label: 'Light' },
      { kind: 'flow_medium', label: 'Medium' },
      { kind: 'flow_heavy', label: 'Heavy' },
      { kind: 'spotting', label: 'Spotting' },
      { kind: 'blood_clots', label: 'Blood clots' },
      { kind: 'blood_clots_none', label: 'Blood clots: None' },
      { kind: 'blood_clots_unknown', label: 'Blood clots: Not sure' },
      { kind: 'blood_clot_size_mm', label: 'Approximate largest clot', type: 'number', min: 1, max: 300, unit: 'mm' },
      { kind: 'blood_clot_count', label: 'Approximate clot count', type: 'number', min: 1, max: 500 },
    ],
  },
  {
    id: 'symptoms',
    label: 'Symptoms',
    hint: 'Physical symptoms you notice today',
    default_enabled: true,
    items: [
      { kind: 'cramps', label: 'Cramps' },
      { kind: 'headache', label: 'Headache' },
      { kind: 'fatigue', label: 'Fatigue' },
      { kind: 'bloating', label: 'Bloating' },
      { kind: 'tender_breasts', label: 'Tender breasts' },
      { kind: 'backache', label: 'Backache' },
      { kind: 'nausea', label: 'Nausea' },
      { kind: 'acne', label: 'Acne / skin' },
      { kind: 'body_ache', label: 'Joint / muscle ache' },
      { kind: 'hot_flashes', label: 'Hot flashes' },
      { kind: 'dizziness', label: 'Dizziness' },
    ],
  },
  {
    id: 'mood',
    label: 'Mood',
    hint: 'Emotional state and shifts',
    default_enabled: true,
    items: [
      { kind: 'mood_calm', label: 'Calm' },
      { kind: 'mood_happy', label: 'Happy' },
      { kind: 'mood_energetic', label: 'Energetic' },
      { kind: 'mood_grateful', label: 'Grateful' },
      { kind: 'mood_sensitive', label: 'Sensitive' },
      { kind: 'mood_change', label: 'Mood swings' },
      { kind: 'mood_irritable', label: 'Irritable' },
      { kind: 'mood_anxious', label: 'Anxious' },
      { kind: 'mood_overwhelmed', label: 'Overwhelmed' },
      { kind: 'mood_low', label: 'Low' },
    ],
  },
  {
    id: 'discharge',
    label: 'Vaginal discharge',
    hint: 'Cervical fluid texture and changes',
    default_enabled: false,
    items: [
      { kind: 'discharge_dry', label: 'Dry' },
      { kind: 'discharge_sticky', label: 'Sticky' },
      { kind: 'discharge_creamy', label: 'Creamy' },
      { kind: 'discharge_egg_white', label: 'Egg-white' },
      { kind: 'discharge_watery', label: 'Watery' },
      { kind: 'discharge_unusual', label: 'Unusual' },
    ],
  },
  {
    id: 'activity',
    label: 'Physical activity',
    hint: 'Movement and exercise you did today',
    default_enabled: false,
    items: [
      { kind: 'activity_none', label: "Didn't exercise" },
      { kind: 'activity_walking', label: 'Walking' },
      { kind: 'activity_yoga', label: 'Yoga' },
      { kind: 'activity_running', label: 'Running' },
      { kind: 'activity_gym', label: 'Strength / gym' },
      { kind: 'activity_cycling', label: 'Cycling' },
      { kind: 'activity_swimming', label: 'Swimming' },
    ],
  },
  {
    id: 'energy',
    label: 'Sleep & energy',
    hint: 'Rest and daily energy level',
    default_enabled: false,
    items: [
      { kind: 'sleep_good', label: 'Rested' },
      { kind: 'sleep_poor', label: 'Poor sleep' },
      { kind: 'sleep_vivid_dreams', label: 'Vivid dreams' },
      { kind: 'sleep_nap', label: 'Nap' },
      { kind: 'energy_high', label: 'High energy' },
      { kind: 'energy_low', label: 'Low energy' },
    ],
  },
  {
    id: 'digestion',
    label: 'Digestion',
    hint: 'Digestive changes across your cycle',
    default_enabled: false,
    items: [
      { kind: 'digestion_normal', label: 'Normal' },
      { kind: 'digestion_constipated', label: 'Constipated' },
      { kind: 'digestion_diarrhea', label: 'Diarrhea' },
      { kind: 'digestion_cravings', label: 'Cravings' },
    ],
  },
  {
    id: 'sex',
    label: 'Sex & drive',
    hint: 'Optional intimacy and drive tracking',
    default_enabled: false,
    items: [
      { kind: 'sex_protected', label: 'Protected' },
      { kind: 'sex_unprotected', label: 'Unprotected' },
      { kind: 'sex_none', label: "Didn't have sex" },
      { kind: 'libido_high', label: 'High drive' },
      { kind: 'sex_pain', label: 'Pain during sex' },
    ],
  },
  {
    id: 'biometrics',
    label: 'Basal temperature',
    hint: 'Resting waking temperature to spot luteal shifts',
    default_enabled: false,
    items: [
      {
        kind: 'bbt_c',
        label: 'Basal body temp',
        type: 'number',
        unit: '°C',
        min: 34.0,
        max: 42.0,
        step: 0.05,
        placeholder: '36.50',
      },
    ],
  },
  {
    id: 'contraceptives',
    label: 'Contraceptives',
    hint: 'Daily pills, barriers, and long-term methods',
    default_enabled: false,
    items: [
      { kind: 'oc_on_time', label: 'Pill taken on time', group: 'Pill' },
      { kind: 'oc_missed', label: 'Pill late or missed', group: 'Pill' },
      { kind: 'oc_double', label: 'Double pill', group: 'Pill' },
      { kind: 'bc_condom', label: 'Condom', group: 'Daily & barrier' },
      { kind: 'bc_diaphragm', label: 'Diaphragm', group: 'Daily & barrier' },
      { kind: 'bc_cervical_cap', label: 'Cervical cap', group: 'Daily & barrier' },
      { kind: 'bc_sponge', label: 'Sponge', group: 'Daily & barrier' },
      { kind: 'bc_spermicide', label: 'Spermicide', group: 'Daily & barrier' },
      { kind: 'bc_withdrawal', label: 'Pull out', group: 'Daily & barrier' },
      { kind: 'ec_taken', label: 'Emergency contraception', group: 'Daily & barrier' },
      { kind: 'bc_shot', label: 'Contraceptive shot', group: 'Long-term & scheduled' },
      { kind: 'patch_new', label: 'New patch', group: 'Long-term & scheduled' },
      { kind: 'patch_removed', label: 'Patch removed', group: 'Long-term & scheduled' },
      { kind: 'ring_new', label: 'New ring', group: 'Long-term & scheduled' },
      { kind: 'ring_removed', label: 'Ring removed', group: 'Long-term & scheduled' },
      { kind: 'iud_new', label: 'New IUD', group: 'Long-term & scheduled' },
      { kind: 'iud_strings', label: 'Checked IUD strings', group: 'Long-term & scheduled' },
      { kind: 'iud_removed', label: 'IUD removed', group: 'Long-term & scheduled' },
      { kind: 'implant_new', label: 'New implant', group: 'Long-term & scheduled' },
      { kind: 'implant_removed', label: 'Implant removed', group: 'Long-term & scheduled' },
    ],
  },
  {
    id: 'tests',
    label: 'Ovulation & tests',
    hint: 'Optional LH or pregnancy test results',
    default_enabled: false,
    items: [
      { kind: 'lh_positive', label: 'LH test positive' },
      { kind: 'lh_negative', label: 'LH test negative' },
      { kind: 'pregnancy_negative', label: 'Pregnancy test negative' },
      { kind: 'pregnancy_positive', label: 'Pregnancy test positive' },
    ],
  },
]

export const DEFAULT_ENABLED_CATEGORIES: string[] = DEFAULT_CATALOG
  .filter(cat => cat.default_enabled)
  .map(cat => cat.id)

export const VALID_CATEGORY_IDS: Set<string> = new Set(DEFAULT_CATALOG.map(cat => cat.id))

export function buildKindMeta(categories: CatalogCategory[] = DEFAULT_CATALOG): Record<string, CatalogItem> {
  const map: Record<string, CatalogItem> = {}
  for (const cat of categories) {
    for (const item of cat.items) map[item.kind] = item
  }
  return map
}

export function buildKindLabels(categories: CatalogCategory[] = DEFAULT_CATALOG): Record<string, string> {
  const map: Record<string, string> = {}
  for (const cat of categories) {
    for (const item of cat.items) map[item.kind] = item.label
  }
  return map
}

export const defaultKindMeta: Record<string, CatalogItem> = buildKindMeta(DEFAULT_CATALOG)
export const defaultKindLabels: Record<string, string> = buildKindLabels(DEFAULT_CATALOG)
export const VALID_OBSERVATION_KINDS: Set<string> = new Set(Object.keys(defaultKindLabels))
export const NUMERIC_KINDS: Record<string, NumericKindBounds> = Object.fromEntries(
  Object.entries(defaultKindMeta)
    .filter(([, item]) => item.type === 'number')
    .map(([kind, item]) => [kind, { min: item.min ?? 0, max: item.max ?? 0, unit: item.unit }]),
)

export function formatObservation(obs: Pick<Observation, 'kind' | 'value'>): string {
  const meta = defaultKindMeta[obs.kind]
  const label = meta?.label ?? obs.kind
  if (obs.value != null) {
    return `${label} · ${obs.value}${meta?.unit ? ' ' + meta.unit : ''}`
  }
  return label
}
