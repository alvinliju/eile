import type { ReactNode } from 'react'
import moodCalm from './assets/icons/mood_calm.webp'
import moodHappy from './assets/icons/mood_happy.webp'
import moodEnergetic from './assets/icons/mood_energetic.webp'
import moodGrateful from './assets/icons/mood_grateful.webp'
import moodSensitive from './assets/icons/mood_sensitive.webp'
import moodChange from './assets/icons/mood_change.webp'
import moodIrritable from './assets/icons/mood_irritable.webp'
import moodAnxious from './assets/icons/mood_anxious.webp'
import moodOverwhelmed from './assets/icons/mood_overwhelmed.webp'
import moodLow from './assets/icons/mood_low.webp'
import sleepGood from './assets/icons/sleep_good.webp'
import sleepPoor from './assets/icons/sleep_poor.webp'
import energyHigh from './assets/icons/energy_high.webp'
import energyLow from './assets/icons/energy_low.webp'

export const IMAGE_ICONS: Record<string, string> = {
  mood_calm: moodCalm,
  mood_happy: moodHappy,
  mood_energetic: moodEnergetic,
  mood_grateful: moodGrateful,
  mood_sensitive: moodSensitive,
  mood_change: moodChange,
  mood_irritable: moodIrritable,
  mood_anxious: moodAnxious,
  mood_overwhelmed: moodOverwhelmed,
  mood_low: moodLow,
  sleep_good: sleepGood,
  sleep_poor: sleepPoor,
  energy_high: energyHigh,
  energy_low: energyLow,
}

const SVG_ICONS: Record<string, ReactNode> = {
  // Menstrual flow — soft pastel coral/rose matte droplets
  flow_light: (
    <g>
      <path d="M24 10c0 0-9 10.2-9 16.5a9 9 0 0 0 18 0C33 20.2 24 10 24 10Z" fill="#FF9A94" stroke="#E06C68" strokeWidth="1.8" strokeLinejoin="round"/>
      <ellipse cx="20.5" cy="24" rx="2.1" ry="4" transform="rotate(-14 20.5 24)" fill="#FFD6D2" opacity=".9"/>
    </g>
  ),
  flow_medium: (
    <g>
      <path d="M18 14c0 0-7.5 8.5-7.5 13.8a7.5 7.5 0 0 0 15 0C25.5 22.5 18 14 18 14Z" fill="#FF8881" stroke="#D95354" strokeWidth="1.7" strokeLinejoin="round"/>
      <path d="M29.5 10c0 0-8 9.2-8 15a8 8 0 0 0 16 0C37.5 19.2 29.5 10 29.5 10Z" fill="#EE5357" stroke="#C53038" strokeWidth="1.7" strokeLinejoin="round"/>
      <ellipse cx="26.4" cy="22.8" rx="1.8" ry="3.4" transform="rotate(-14 26.4 22.8)" fill="#FFB8B5" opacity=".85"/>
    </g>
  ),
  flow_heavy: (
    <g>
      <path d="M14.5 16c0 0-6 6.8-6 11a6 6 0 0 0 12 0c0-4.2-6-11-6-11Z" fill="#FF8881" stroke="#D44A4F" strokeWidth="1.6"/>
      <path d="M33.5 16c0 0-6 6.8-6 11a6 6 0 0 0 12 0c0-4.2-6-11-6-11Z" fill="#F05B60" stroke="#C7343C" strokeWidth="1.6"/>
      <path d="M24 9c0 0-8 9.5-8 15.6a8 8 0 0 0 16 0C32 18.5 24 9 24 9Z" fill="#E43237" stroke="#A91E29" strokeWidth="1.7"/>
      <ellipse cx="21" cy="22.2" rx="1.8" ry="3.5" transform="rotate(-14 21 22.2)" fill="#FFA8A6" opacity=".8"/>
    </g>
  ),
  spotting: (
    <g>
      <circle cx="17" cy="18" r="5" fill="#FF9A94" stroke="#DC6E6C" strokeWidth="1.6"/>
      <circle cx="31" cy="21" r="4" fill="#F47174" stroke="#CC4A52" strokeWidth="1.6"/>
      <circle cx="22.5" cy="31" r="4.5" fill="#FFB2AC" stroke="#DF7B78" strokeWidth="1.6"/>
      <circle cx="15.5" cy="16.5" r="1.3" fill="#FFE0DC"/>
    </g>
  ),
  blood_clots: (
    <g>
      <path d="M24 9c0 0-10 10.8-10 17.6a10 10 0 0 0 20 0C34 19.8 24 9 24 9Z" fill="#C9465D" stroke="#8E243B" strokeWidth="1.7"/>
      <circle cx="21.5" cy="26.5" r="3" fill="#8C233A"/>
      <circle cx="27.2" cy="23.5" r="2.2" fill="#8C233A"/>
      <ellipse cx="19.5" cy="20.5" rx="1.4" ry="2.8" transform="rotate(-15 19.5 20.5)" fill="#F3A2B1" opacity=".8"/>
    </g>
  ),

  // Sex & drive — sweet warm pastel hearts, shields, cozy cloud
  sex_protected: (
    <g>
      <path d="M24 8 11 13.5v9.8c0 8.2 5.6 13.8 13 16.7 7.4-2.9 13-8.5 13-16.7v-9.8L24 8Z" fill="#BCE8EE" stroke="#368E9E" strokeWidth="1.8" strokeLinejoin="round"/>
      <path d="M24 30.8s-7-4.5-7-9.1a4 4 0 0 1 7-2.6 4 4 0 0 1 7 2.6c0 4.6-7 9.1-7 9.1Z" fill="#FF8A9B" stroke="#C94B63" strokeWidth="1.5" strokeLinejoin="round"/>
    </g>
  ),
  sex_unprotected: (
    <g>
      <path d="M20 33s-9-5.8-9-11.8a5.2 5.2 0 0 1 9-3.4 5.2 5.2 0 0 1 9 3.4C29 27.2 20 33 20 33Z" fill="#FFB3BE" stroke="#D9657A" strokeWidth="1.6" strokeLinejoin="round"/>
      <path d="M29 35s-8.5-5.4-8.5-11a4.9 4.9 0 0 1 8.5-3.2 4.9 4.9 0 0 1 8.5 3.2C37.5 29.6 29 35 29 35Z" fill="#F8788E" stroke="#C3445E" strokeWidth="1.6" strokeLinejoin="round"/>
      <circle cx="26" cy="23.5" r="1.5" fill="#FFD6DE"/>
    </g>
  ),
  sex_none: (
    <g>
      <path d="M31.5 25.5A10.5 10.5 0 0 1 18 12a10.5 10.5 0 1 0 13.5 13.5Z" fill="#D4C7F0" stroke="#8574B3" strokeWidth="1.7" strokeLinejoin="round"/>
      <path d="M13 31.5a4.5 4.5 0 0 1 4.2-4.5 5.8 5.8 0 0 1 11.2 1 4 4 0 0 1 3.6 4c0 2.2-1.8 4-4 4H17a4 4 0 0 1-4-4.5Z" fill="#FFF4EB" stroke="#C9B9AD" strokeWidth="1.6"/>
    </g>
  ),
  libido_high: (
    <g>
      <path d="M24 9c3.5 4.5 9.5 8.5 9.5 16a9.5 9.5 0 1 1-19 0c0-3.5 1.8-7 4-9.5.3 2.3 1.7 3.8 3.2 4.2-.5-4 .5-7.8 2.3-10.7Z" fill="#FF9E6D" stroke="#D95D39" strokeWidth="1.7" strokeLinejoin="round"/>
      <path d="M24 34s-5.2-3.3-5.2-6.8a3 3 0 0 1 5.2-2 3 3 0 0 1 5.2 2C29.2 30.7 24 34 24 34Z" fill="#FFE08C" stroke="#D98A2B" strokeWidth="1.4"/>
    </g>
  ),
  sex_pain: (
    <g>
      <path d="M24 35s-11-7-11-14.2a6.4 6.4 0 0 1 11-4.2 6.4 6.4 0 0 1 11 4.2C35 28 24 35 24 35Z" fill="#FFBEC7" stroke="#CE6175" strokeWidth="1.7" strokeLinejoin="round"/>
      <rect x="14.5" y="21.5" width="19" height="6.8" rx="3.4" transform="rotate(-18 24 25)" fill="#FFE6C4" stroke="#C99664" strokeWidth="1.5"/>
      <circle cx="22.5" cy="24.8" r="1" fill="#C99664"/>
      <circle cx="25.8" cy="23.7" r="1" fill="#C99664"/>
    </g>
  ),

  // Symptoms — soft pastel editorial badges
  cramps: (
    <g>
      <circle cx="24" cy="24" r="14" fill="#FFE3E6" stroke="#E08B97" strokeWidth="1.6"/>
      <path d="M26 11 16.5 25h7l-2 12L32 22.5h-7L26 11Z" fill="#FF7B76" stroke="#C63E42" strokeWidth="1.6" strokeLinejoin="round"/>
    </g>
  ),
  headache: (
    <g>
      <circle cx="23" cy="25" r="12" fill="#E3DAF7" stroke="#8C7BB5" strokeWidth="1.7"/>
      <circle cx="32" cy="15" r="6" fill="#FFAF9E" stroke="#D46555" strokeWidth="1.6"/>
      <circle cx="32" cy="15" r="2.2" fill="#FFF0EC"/>
      <path d="M18.5 24c1.2-1.2 2.8-1.2 4 0m4 0c1.2-1.2 2.8-1.2 4 0" stroke="#6E5D96" strokeWidth="1.7" strokeLinecap="round" fill="none"/>
    </g>
  ),
  fatigue: (
    <g>
      <rect x="10" y="16" width="25" height="16" rx="4.5" fill="#FDE1E8" stroke="#CE7A91" strokeWidth="1.7"/>
      <rect x="35" y="21" width="3.5" height="6" rx="1.6" fill="#CE7A91"/>
      <rect x="13.5" y="19.5" width="6.5" height="9" rx="2" fill="#F27E9B"/>
    </g>
  ),
  bloating: (
    <g>
      <ellipse cx="24" cy="21" rx="11.5" ry="12.5" fill="#E6C9F5" stroke="#9B6BB5" strokeWidth="1.7"/>
      <path d="M24 33.5c0 3 2.2 4.5 1 6.5" stroke="#9B6BB5" strokeWidth="1.7" strokeLinecap="round" fill="none"/>
      <ellipse cx="19.5" cy="17.5" rx="2.4" ry="4" transform="rotate(-18 19.5 17.5)" fill="#F7EAFE"/>
    </g>
  ),
  tender_breasts: (
    <g>
      <circle cx="17" cy="25" r="9" fill="#FFDAD6" stroke="#D9837D" strokeWidth="1.6"/>
      <circle cx="31" cy="25" r="9" fill="#FFDAD6" stroke="#D9837D" strokeWidth="1.6"/>
      <path d="M24 11v4m-4.5-2.5 1.8 3m7.2-3-1.8 3" stroke="#E06D72" strokeWidth="1.7" strokeLinecap="round"/>
    </g>
  ),
  backache: (
    <g>
      <path d="M21 11c-4.5 5-4.5 10.5 0 15.5 3.5 4 3.5 7.5 0 10.5" stroke="#A66B8B" strokeWidth="4.2" strokeLinecap="round" fill="none"/>
      <circle cx="28" cy="25" r="7" fill="#FFB29E" stroke="#D66853" strokeWidth="1.6"/>
      <circle cx="28" cy="25" r="2.6" fill="#FFF1EC"/>
    </g>
  ),
  nausea: (
    <g>
      <circle cx="24" cy="24" r="14" fill="#D5EFE7" stroke="#5EA693" strokeWidth="1.7"/>
      <path d="M16 25c2-3 4-3 6 0s4 3 6 0 4-3 6 0" stroke="#3B8271" strokeWidth="2.1" strokeLinecap="round" fill="none"/>
      <circle cx="19" cy="18.5" r="1.6" fill="#3B8271"/>
      <circle cx="29" cy="18.5" r="1.6" fill="#3B8271"/>
    </g>
  ),
  acne: (
    <g>
      <circle cx="24" cy="24" r="14" fill="#FFE7D6" stroke="#D99B72" strokeWidth="1.7"/>
      <circle cx="19" cy="21" r="2.6" fill="#F27D82"/>
      <circle cx="28.5" cy="20" r="2" fill="#F27D82"/>
      <circle cx="24.5" cy="28.5" r="2.4" fill="#F59699"/>
    </g>
  ),
  body_ache: (
    <g>
      <circle cx="24" cy="24" r="14" fill="#FFE7E2" stroke="#DE8C7E" strokeWidth="1.6"/>
      <circle cx="24" cy="24" r="8.5" fill="#FFC4B8" stroke="#D97362" strokeWidth="1.6"/>
      <circle cx="24" cy="24" r="3.5" fill="#E85A4F"/>
    </g>
  ),
  hot_flashes: (
    <g>
      <circle cx="24" cy="24" r="9.5" fill="#FFBC75" stroke="#DC7633" strokeWidth="1.7"/>
      <path d="M24 8v3.5M24 36.5V40M8 24h3.5M36.5 24H40M13 13l2.5 2.5M32.5 32.5 35 35M35 13l-2.5 2.5M15.5 32.5 13 35" stroke="#E8803B" strokeWidth="2.2" strokeLinecap="round"/>
    </g>
  ),
  dizziness: (
    <g>
      <circle cx="24" cy="24" r="14" fill="#E3E6FA" stroke="#7E88C7" strokeWidth="1.6"/>
      <path d="M24 24c0-2 2-3 3.5-2 2 1.2 1.8 4.4-.5 5.6-3 1.5-6.6-.4-7.4-3.7-1-4.2 2.2-8.2 6.5-8.4" stroke="#5A66AD" strokeWidth="2.1" strokeLinecap="round" fill="none"/>
      <circle cx="33.5" cy="14.5" r="2" fill="#F7C95C"/>
    </g>
  ),

  // Contraceptives — Pill
  oc_on_time: (
    <g>
      <rect x="10" y="18" width="24" height="12" rx="6" transform="rotate(-35 22 24)" fill="#BDE5FA" stroke="#3E8DB8" strokeWidth="1.7"/>
      <path d="M18.5 20.5 25.5 27.5" stroke="#3E8DB8" strokeWidth="1.6"/>
      <circle cx="34" cy="33" r="6.5" fill="#A6E6D4" stroke="#2D8C75" strokeWidth="1.5"/>
      <path d="M31.2 33.2 33 35l3.8-4" stroke="#1E6B58" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    </g>
  ),
  oc_missed: (
    <g>
      <rect x="10" y="18" width="24" height="12" rx="6" transform="rotate(-35 22 24)" fill="#D3ECFA" stroke="#5698BE" strokeWidth="1.7"/>
      <path d="M18.5 20.5 25.5 27.5" stroke="#5698BE" strokeWidth="1.6"/>
      <circle cx="34" cy="33" r="6.5" fill="#FFCCB8" stroke="#D16345" strokeWidth="1.5"/>
      <path d="M34 30v3.2" stroke="#B5472A" strokeWidth="1.9" strokeLinecap="round"/>
      <circle cx="34" cy="35.8" r="1.1" fill="#B5472A"/>
    </g>
  ),
  oc_double: (
    <g>
      <rect x="8" y="16" width="22" height="11" rx="5.5" transform="rotate(-32 19 21.5)" fill="#BDE5FA" stroke="#3E8DB8" strokeWidth="1.6"/>
      <rect x="18" y="22" width="22" height="11" rx="5.5" transform="rotate(-32 29 27.5)" fill="#B5EBDC" stroke="#348F78" strokeWidth="1.6"/>
    </g>
  ),

  // Contraceptives — Daily & barrier
  bc_condom: (
    <g>
      <rect x="11" y="11" width="26" height="26" rx="6" fill="#C4ECF2" stroke="#3790A1" strokeWidth="1.7"/>
      <circle cx="24" cy="24" r="7.5" fill="#E8FAFC" stroke="#4BA4B5" strokeWidth="1.6"/>
      <circle cx="24" cy="24" r="3" fill="#8CD4E0"/>
    </g>
  ),
  bc_diaphragm: (
    <g>
      <path d="M11 29c0-8.5 5.8-14.5 13-14.5S37 20.5 37 29" fill="#DDD4F7" stroke="#7E6DB3" strokeWidth="1.8" strokeLinecap="round"/>
      <ellipse cx="24" cy="29.5" rx="13.5" ry="4" fill="#EFE9FC" stroke="#7E6DB3" strokeWidth="1.7"/>
    </g>
  ),
  bc_cervical_cap: (
    <g>
      <path d="M15 31c0-9 4-16 9-16s9 7 9 16" fill="#CFE2FA" stroke="#5382BA" strokeWidth="1.8"/>
      <ellipse cx="24" cy="31" rx="10" ry="3.6" fill="#EAF2FE" stroke="#5382BA" strokeWidth="1.7"/>
    </g>
  ),
  bc_sponge: (
    <g>
      <rect x="10" y="14" width="28" height="20" rx="9" fill="#FFE2B8" stroke="#CF8E44" strokeWidth="1.7"/>
      <circle cx="18" cy="22" r="2.1" fill="#F2B974"/>
      <circle cx="26" cy="20" r="1.7" fill="#F2B974"/>
      <circle cx="29" cy="27" r="2.2" fill="#F2B974"/>
      <circle cx="19" cy="28" r="1.4" fill="#F2B974"/>
    </g>
  ),
  bc_spermicide: (
    <g>
      <path d="M19 11h10v6l4 15a5 5 0 0 1-4.8 6H19.8A5 5 0 0 1 15 32l4-15v-6Z" fill="#C8F0E3" stroke="#3D947B" strokeWidth="1.7" strokeLinejoin="round"/>
      <circle cx="22.5" cy="27" r="2.1" fill="#7AD1B8"/>
      <circle cx="27" cy="31" r="1.5" fill="#7AD1B8"/>
      <rect x="18" y="9" width="12" height="3.5" rx="1.7" fill="#82D4BC" stroke="#3D947B" strokeWidth="1.4"/>
    </g>
  ),
  bc_withdrawal: (
    <g>
      <circle cx="24" cy="24" r="14" fill="#E6EEF7" stroke="#6B8BAE" strokeWidth="1.6"/>
      <path d="M29 30v-6.5a5.5 5.5 0 0 0-11 0V28" stroke="#3D6894" strokeWidth="2.3" strokeLinecap="round" fill="none"/>
      <path d="M14.5 24.5 18 28.5l3.5-4" stroke="#3D6894" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    </g>
  ),
  ec_taken: (
    <g>
      <circle cx="23" cy="25" r="12.5" fill="#FFD1DC" stroke="#C94B6D" strokeWidth="1.7"/>
      <path d="M15.5 25h15" stroke="#C94B6D" strokeWidth="1.6" strokeLinecap="round"/>
      <path d="M35 10l1.5 3.5L40 15l-3.5 1.5L35 20l-1.5-3.5L30 15l3.5-1.5L35 10Z" fill="#FFCA62" stroke="#C9881E" strokeWidth="1.2" strokeLinejoin="round"/>
    </g>
  ),

  // Contraceptives — Long-term & scheduled
  bc_shot: (
    <g>
      <path d="m14 34 6-6" stroke="#4D8CA8" strokeWidth="2.2" strokeLinecap="round"/>
      <rect x="17" y="16" width="17" height="10" rx="3" transform="rotate(-45 25.5 21)" fill="#C6ECFA" stroke="#3B87A8" strokeWidth="1.7"/>
      <path d="m30 12 6 6m-3-3 3-3" stroke="#3B87A8" strokeWidth="2" strokeLinecap="round"/>
    </g>
  ),
  patch_new: (
    <g>
      <rect x="11" y="11" width="26" height="26" rx="7" fill="#FFE0C2" stroke="#CC8348" strokeWidth="1.7"/>
      <rect x="18" y="18" width="12" height="12" rx="3" fill="#FFF2E3" stroke="#D99B66" strokeWidth="1.4"/>
      <circle cx="15" cy="15" r="1" fill="#CC8348"/>
      <circle cx="33" cy="15" r="1" fill="#CC8348"/>
      <circle cx="15" cy="33" r="1" fill="#CC8348"/>
      <circle cx="33" cy="33" r="1" fill="#CC8348"/>
    </g>
  ),
  patch_removed: (
    <g>
      <path d="M11 18a7 7 0 0 1 7-7h12a7 7 0 0 1 7 7v8l-11 11h-8a7 7 0 0 1-7-7V18Z" fill="#FFE7D1" stroke="#CC8852" strokeWidth="1.7" strokeLinejoin="round"/>
      <path d="M26 37v-7a4 4 0 0 1 4-4h7" fill="#FFF5EB" stroke="#CC8852" strokeWidth="1.6" strokeLinejoin="round"/>
    </g>
  ),
  ring_new: (
    <g>
      <circle cx="24" cy="24" r="12" fill="none" stroke="#6AC7D6" strokeWidth="5.5"/>
      <circle cx="24" cy="24" r="12" fill="none" stroke="#2D8B9C" strokeWidth="1.5"/>
      <circle cx="34.5" cy="13.5" r="3" fill="#FFCA62"/>
    </g>
  ),
  ring_removed: (
    <g>
      <circle cx="24" cy="24" r="12" fill="none" stroke="#A6D9E2" strokeWidth="5.5" strokeDasharray="56 18"/>
      <circle cx="34.5" cy="33" r="5.5" fill="#FFE0D6" stroke="#CC644B" strokeWidth="1.4"/>
      <path d="M32 33h5" stroke="#B34A32" strokeWidth="1.8" strokeLinecap="round"/>
    </g>
  ),
  iud_new: (
    <g>
      <circle cx="24" cy="24" r="14.5" fill="#E3F2FC" stroke="#7EB4D9" strokeWidth="1.5"/>
      <path d="M16 17.5c2.8-2 5.5-2 8-1 2.5-1 5.2-1 8 1M24 16.5V32" stroke="#2F79A8" strokeWidth="2.8" strokeLinecap="round" fill="none"/>
      <circle cx="24" cy="34" r="1.6" fill="#E06D75"/>
    </g>
  ),
  iud_strings: (
    <g>
      <circle cx="24" cy="24" r="14.5" fill="#E0F5F2" stroke="#6AB8AC" strokeWidth="1.5"/>
      <path d="M18 16.5c2.2-1.5 4.2-1.5 6-.8 1.8-.7 3.8-.7 6 .8M24 16v11" stroke="#2C8278" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
      <path d="M22.5 27.5c-.8 2.5-1 4.5-.5 6.5m3.5-6.5c.8 2.5 1 4.5.5 6.5" stroke="#2C8278" strokeWidth="1.6" strokeLinecap="round" fill="none"/>
    </g>
  ),
  iud_removed: (
    <g>
      <circle cx="24" cy="24" r="14.5" fill="#FCEBE8" stroke="#DC998B" strokeWidth="1.5"/>
      <path d="M17 19c2.4-1.6 4.8-1.6 7-.8 2.2-.8 4.6-.8 7 .8M24 18.5V32" stroke="#B85B49" strokeWidth="2.5" strokeLinecap="round" fill="none"/>
      <path d="M31 12v6m-2.5-3.5L31 12l2.5 2.5" stroke="#B85B49" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
    </g>
  ),
  implant_new: (
    <g>
      <circle cx="24" cy="24" r="14.5" fill="#E2F4F7" stroke="#76BECB" strokeWidth="1.5"/>
      <rect x="13" y="21.5" width="22" height="5" rx="2.5" transform="rotate(-28 24 24)" fill="#5EB7C7" stroke="#287B8A" strokeWidth="1.5"/>
      <circle cx="33" cy="14" r="2.6" fill="#FFCA62"/>
    </g>
  ),
  implant_removed: (
    <g>
      <circle cx="24" cy="24" r="14.5" fill="#FBECE8" stroke="#DA9A8B" strokeWidth="1.5"/>
      <rect x="13" y="21.5" width="22" height="5" rx="2.5" transform="rotate(-28 24 24)" fill="#EFA89A" stroke="#B55C4B" strokeWidth="1.5"/>
    </g>
  ),
}

export function hasSoftIcon(kind: string): boolean {
  return Boolean(IMAGE_ICONS[kind] || SVG_ICONS[kind])
}

export interface SoftIconProps {
  kind: string
  size?: number
  className?: string
}

export default function SoftIcon({ kind, size = 38, className = '' }: SoftIconProps) {
  if (IMAGE_ICONS[kind]) {
    return (
      <img
        src={IMAGE_ICONS[kind]}
        alt=""
        width={size}
        height={size}
        className={`soft-icon-img ${className}`.trim()}
        draggable={false}
        aria-hidden="true"
      />
    )
  }
  if (SVG_ICONS[kind]) {
    return (
      <svg
        viewBox="0 0 48 48"
        width={size}
        height={size}
        className={`soft-icon-svg ${className}`.trim()}
        aria-hidden="true"
      >
        {SVG_ICONS[kind]}
      </svg>
    )
  }
  return null
}
