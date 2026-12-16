/**
 * Bundled fallback matching backend/catalog.py.
 * In synced mode, GET /api/v1/catalog is authoritative.
 */
export const DEFAULT_CATALOG = [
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
      { kind: 'mood_change', label: 'Mood change' },
      { kind: 'mood_irritable', label: 'Irritable' },
      { kind: 'mood_anxious', label: 'Anxious' },
      { kind: 'mood_low', label: 'Low' },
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
    hint: 'Hormonal pill timing context',
    default_enabled: false,
    items: [
      { kind: 'oc_on_time', label: 'Pill taken on time' },
      { kind: 'oc_missed', label: 'Pill late or missed' },
      { kind: 'ec_taken', label: 'Emergency contraception' },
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

export const DEFAULT_ENABLED_CATEGORIES = DEFAULT_CATALOG
  .filter(cat => cat.default_enabled)
  .map(cat => cat.id)

export const VALID_CATEGORY_IDS = new Set(DEFAULT_CATALOG.map(cat => cat.id))

export function buildKindMeta(categories = DEFAULT_CATALOG) {
  const map = {}
  for (const cat of categories) {
    for (const item of cat.items) map[item.kind] = item
  }
  return map
}

export function buildKindLabels(categories = DEFAULT_CATALOG) {
  const map = {}
  for (const cat of categories) {
    for (const item of cat.items) map[item.kind] = item.label
  }
  return map
}

export const defaultKindMeta = buildKindMeta(DEFAULT_CATALOG)
export const defaultKindLabels = buildKindLabels(DEFAULT_CATALOG)
export const VALID_OBSERVATION_KINDS = new Set(Object.keys(defaultKindLabels))
export const NUMERIC_KINDS = Object.fromEntries(
  Object.entries(defaultKindMeta)
    .filter(([, item]) => item.type === 'number')
    .map(([kind, item]) => [kind, { min: item.min, max: item.max, unit: item.unit }]),
)

export function formatObservation(obs) {
  const meta = defaultKindMeta[obs.kind]
  const label = meta?.label ?? obs.kind
  if (obs.value != null) {
    return `${label} · ${obs.value}${meta?.unit ? ' ' + meta.unit : ''}`
  }
  return label
}
