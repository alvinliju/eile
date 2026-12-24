import { useMemo, useState } from 'react'
import { Check, Copy, Lock, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react'
import SegmentedControl from './ui/SegmentedControl'
import {
  buildShareUrl,
  createPartnerShare,
  DEFAULT_SHARE_OPTIONS,
  readPartnerShare,
  revokePartnerShare,
  syncPartnerShare,
} from './partnerShare'
import type { HistoryState, PartnerShareOptions, PartnerShareRecord } from './types'

export interface PartnerConnectCardProps {
  history: HistoryState
  showEstimates: boolean
}

const EXPIRY_OPTIONS = [
  { value: 30, label: '30 days' },
  { value: 90, label: '90 days' },
  { value: 0, label: 'Until I revoke' },
]

function formatTimestamp(ts: number | string | null | undefined): string {
  if (!ts) return ''
  const value = typeof ts === 'number' && ts < 1e12 ? ts * 1000 : ts
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

export default function PartnerConnectCard({ history, showEstimates }: PartnerConnectCardProps) {
  const [record, setRecord] = useState<PartnerShareRecord | null>(readPartnerShare)
  const [options, setOptions] = useState<PartnerShareOptions>(
    () => record?.options ?? DEFAULT_SHARE_OPTIONS,
  )
  const [ttlDays, setTtlDays] = useState<number>(() => record?.ttlDays ?? 30)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [copied, setCopied] = useState(false)
  const [confirmRevoke, setConfirmRevoke] = useState(false)

  const shareUrl = useMemo(
    () => (record ? buildShareUrl(record.id, record.key) : ''),
    [record],
  )

  const hasUnsyncedChanges = Boolean(
    record && (
      record.ttlDays !== ttlDays ||
      record.options.includeEstimates !== options.includeEstimates ||
      record.options.includeMood !== options.includeMood ||
      record.options.includeSymptoms !== options.includeSymptoms
    ),
  )

  function toggleOption(key: keyof PartnerShareOptions) {
    const next: PartnerShareOptions = { ...options, [key]: !options[key] }
    setOptions(next)
    setError('')
    setStatus('')
    if (record && !busy) {
      setBusy(true)
      syncPartnerShare(history, showEstimates, next, ttlDays)
        .then(updated => {
          if (updated) {
            setRecord(updated)
            setStatus('Synced automatically.')
          }
        })
        .catch(err => {
          setRecord(readPartnerShare())
          setError(err instanceof Error && err.message ? err.message : 'Could not sync changes.')
        })
        .finally(() => setBusy(false))
    }
  }

  async function handleCreate() {
    if (busy) return
    setBusy(true)
    setError('')
    setStatus('')
    setConfirmRevoke(false)
    try {
      const { record: created } = await createPartnerShare(history, options, ttlDays, showEstimates)
      setRecord(created)
      setStatus('Encrypted share link created. Copy and send it privately to your partner.')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not create an encrypted share link.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSync() {
    if (busy || !record) return
    setBusy(true)
    setError('')
    setStatus('')
    setConfirmRevoke(false)
    try {
      const updated = await syncPartnerShare(history, showEstimates, options, ttlDays)
      if (updated) {
        setRecord(updated)
        setStatus('Encrypted snapshot synced.')
      }
    } catch (err) {
      setRecord(readPartnerShare())
      setError(err instanceof Error && err.message ? err.message : 'Could not sync your encrypted snapshot.')
    } finally {
      setBusy(false)
    }
  }

  async function handleCopy() {
    if (!shareUrl) return
    setError('')
    try {
      await navigator.clipboard.writeText(shareUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2400)
    } catch {
      setError('Copy unavailable — select the link above to copy it manually.')
    }
  }

  async function handleRevoke() {
    if (busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await revokePartnerShare()
      setRecord(null)
      setConfirmRevoke(false)
      setCopied(false)
      setStatus('Share revoked. The link no longer works.')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not revoke this share right now.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="card partner-card" aria-label="Partner Connect">
      <div className="partner-head">
        <span className="partner-icon" aria-hidden="true">
          <ShieldCheck size={20} />
        </span>
        <div className="partner-head-copy">
          <div className="partner-title-row">
            <h2>Partner Connect (Encrypted)</h2>
            {record && (
              <span className="partner-status-badge">
                <Lock size={11} aria-hidden="true" /> Active · Encrypted
              </span>
            )}
          </div>
          <p>
            Share a read-only snapshot with a partner. Encrypted on your device — the server never sees your dates or moods.
          </p>
        </div>
      </div>

      {error && <p className="partner-alert" role="alert">{error}</p>}
      {status && <p className="partner-note" role="status">{status}</p>}

      <fieldset className="partner-options" disabled={busy}>
        <legend className="partner-section-label">What to include</legend>

        <label className="partner-check is-locked">
          <input type="checkbox" checked disabled readOnly />
          <span>Period dates &amp; current cycle day</span>
          <small className="partner-core-tag">Core</small>
        </label>

        <label className="partner-check">
          <input
            type="checkbox"
            checked={options.includeEstimates}
            onChange={() => toggleOption('includeEstimates')}
          />
          <span>
            Estimated next period &amp; cycle phase
            {!showEstimates && options.includeEstimates && (
              <small className="partner-inline-hint"> (turn on Calendar estimates above to include)</small>
            )}
          </span>
        </label>

        <label className="partner-check">
          <input
            type="checkbox"
            checked={options.includeMood}
            onChange={() => toggleOption('includeMood')}
          />
          <span>Today&apos;s mood</span>
        </label>

        <label className="partner-check">
          <input
            type="checkbox"
            checked={options.includeSymptoms}
            onChange={() => toggleOption('includeSymptoms')}
          />
          <span>Today&apos;s energy &amp; physical symptoms</span>
        </label>

        <small className="partner-lock-note">
          <Lock size={12} aria-hidden="true" />
          Private daily notes, sex, and contraceptives are never shared.
        </small>
      </fieldset>

      <div className="partner-expiry">
        <span className="partner-section-label">Link expiry</span>
        <SegmentedControl
          label="Link expiry"
          value={ttlDays}
          onChange={(value: number) => {
            setTtlDays(value)
            setError('')
            setStatus('')
          }}
          options={EXPIRY_OPTIONS}
        />
      </div>

      {!record ? (
        <div className="partner-actions">
          <button type="button" className="primary" disabled={busy} onClick={handleCreate}>
            <Lock size={15} />
            {busy ? 'Encrypting…' : 'Create encrypted share link'}
          </button>
        </div>
      ) : (
        <div className="partner-active-box">
          <div className="partner-link-box">
            <input
              type="text"
              className="partner-link-input"
              aria-label="Encrypted partner share link"
              value={shareUrl}
              readOnly
              onFocus={e => e.target.select()}
            />
          </div>

          <div className="partner-meta-row">
            {record.updatedAt && <span>Last synced {formatTimestamp(record.updatedAt)}</span>}
            {record.expiresAt
              ? <span>Expires {formatTimestamp(record.expiresAt)}</span>
              : <span>Active until revoked</span>}
          </div>

          {hasUnsyncedChanges && (
            <small className="partner-sync-hint">
              Share options changed — tap Sync now to update your partner&apos;s view.
            </small>
          )}

          <div className="partner-actions">
            <button type="button" className="primary" disabled={busy} onClick={handleCopy}>
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'Copied' : 'Copy link'}
            </button>
            <button type="button" className="btn-outline" disabled={busy} onClick={handleSync}>
              <RefreshCw size={15} />
              {busy ? 'Syncing…' : 'Sync now'}
            </button>
            {!confirmRevoke && (
              <button
                type="button"
                className="danger-outline"
                disabled={busy}
                onClick={() => {
                  setConfirmRevoke(true)
                  setError('')
                  setStatus('')
                }}
              >
                <Trash2 size={15} /> Revoke share
              </button>
            )}
          </div>

          {confirmRevoke && (
            <div className="partner-revoke-confirm" role="region" aria-label="Confirm revoke share">
              <span>Revoke this link immediately? Your partner will no longer be able to open it.</span>
              <div className="partner-revoke-buttons">
                <button type="button" className="danger-outline" disabled={busy} onClick={handleRevoke}>
                  {busy ? 'Revoking…' : 'Confirm revoke'}
                </button>
                <button type="button" className="btn-outline" disabled={busy} onClick={() => setConfirmRevoke(false)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
