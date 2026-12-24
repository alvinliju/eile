import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, ClipboardCopy, Eye, Link2, Lock, ShieldCheck, Trash2, Users } from 'lucide-react'
import {
  acceptPartnerInvite,
  createPartnerShare,
  listPartnerShares,
  revokePartnerShare,
  updatePartnerSharePeriods,
} from './journal'
import type { HistoryState, Period } from './types'

interface OutgoingPartnerShare {
  id: string
  state: string
  revision: number
  period_ids: string[]
}

interface IncomingPartnerShare {
  id: string
  periods: Period[]
}

interface PartnerSharesResponse {
  outgoing: OutgoingPartnerShare[]
  incoming: IncomingPartnerShare[]
}

interface CreatedPartnerInvite {
  id: string
  invite_url?: string
}

export interface PartnerViewProps {
  history: HistoryState
  server: boolean
  pendingInviteToken?: string
  onClearPendingInvite?: () => void
}

function formatShort(isoDay: string): string {
  return new Date(isoDay + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

function extractToken(raw: string): string {
  const trimmed = raw.trim()
  const marker = '#partner-invite='
  const idx = trimmed.indexOf(marker)
  if (idx !== -1) return trimmed.slice(idx + marker.length).trim()
  return trimmed
}

export default function PartnerView({
  history,
  server,
  pendingInviteToken = '',
  onClearPendingInvite,
}: PartnerViewProps) {
  const recentPeriods = useMemo(() => history.periods.slice(0, 6), [history.periods])
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(
    () => new Set(recentPeriods.slice(0, 3).map(p => p.id ?? p.start)),
  )
  const [shares, setShares] = useState<PartnerSharesResponse>({ outgoing: [], incoming: [] })
  const [loading, setLoading] = useState(server)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [createdInvite, setCreatedInvite] = useState<CreatedPartnerInvite | null>(null)
  const [copied, setCopied] = useState(false)
  const [inviteInput, setInviteInput] = useState(pendingInviteToken)
  const submitting = useRef(false)

  useEffect(() => {
    if (pendingInviteToken) setInviteInput(pendingInviteToken)
  }, [pendingInviteToken])

  async function refreshShares() {
    if (!server) return
    try {
      const data: PartnerSharesResponse = await listPartnerShares()
      setShares(data)
      if (data.outgoing.length > 0) {
        setSelectedKeys(new Set(data.outgoing[0].period_ids))
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    refreshShares()
  }, [server])

  async function run(action: () => Promise<void> | void) {
    if (submitting.current) return
    submitting.current = true
    setBusy(true)
    setError('')
    setNote('')
    try {
      await action()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function togglePeriod(key: string) {
    setSelectedKeys(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const activeOutgoing = shares.outgoing[0] ?? null
  const sharedPreview = recentPeriods.filter(p => selectedKeys.has(p.id ?? p.start))
  const selectedIds = sharedPreview.map(p => p.id).filter((id): id is string => Boolean(id))

  function handleCreateInvite() {
    run(async () => {
      const created: CreatedPartnerInvite = await createPartnerShare(selectedIds)
      setCreatedInvite(created)
      setNote('Single-use invite link created (valid for 24 hours).')
      await refreshShares()
    })
  }

  function handleUpdateShare(share: OutgoingPartnerShare) {
    run(async () => {
      await updatePartnerSharePeriods(share.id, selectedIds, share.revision)
      setNote('Updated shared period dates.')
      await refreshShares()
    })
  }

  function handleRevoke(shareId: string, isIncoming = false) {
    run(async () => {
      await revokePartnerShare(shareId)
      if (createdInvite?.id === shareId) setCreatedInvite(null)
      setNote(isIncoming ? 'Left shared view.' : 'Partner share revoked immediately.')
      await refreshShares()
    })
  }

  function handleAcceptInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const token = extractToken(inviteInput)
    if (!token) return
    run(async () => {
      await acceptPartnerInvite(token)
      setInviteInput('')
      onClearPendingInvite?.()
      setNote('Invite accepted. Read-only partner view is now active.')
      await refreshShares()
    })
  }

  async function handleCopyInvite(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Clipboard unavailable
    }
  }

  return (
    <div className="view-stack">
      {error && <p className="banner-error" role="alert">{error}</p>}
      {note && <p className="banner-note" role="status">{note}</p>}

      <section className="card">
        <div className="card-head">
          <div className="storage-title">
            <Users size={18} />
            <div>
              <h2>Partner Connect</h2>
              <small>
                Share a read-only view of selected period dates with one trusted account.
                Observations, symptoms, BBT, and predictions are never included.
              </small>
            </div>
          </div>
          {!server ? (
            <a
              className="primary partner-signin"
              href={'/api/v1/auth/login?tz=' + encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}
            >
              Sign in to share
            </a>
          ) : (
            <span className="milestone unlocked">
              <Lock size={12} /> {activeOutgoing ? `Share ${activeOutgoing.state}` : 'Ready to share'}
            </span>
          )}
        </div>

        <div className="partner-rules">
          <div><ShieldCheck size={15} /><span>Read-only · partner cannot edit or request extra fields</span></div>
          <div><Eye size={15} /><span>Owner-approved allowlist · only dates you pick below</span></div>
          <div><Lock size={15} /><span>Instant revoke · deleting a period automatically removes it from partner views</span></div>
        </div>
      </section>

      {/* Owner sharing controls */}
      <div className="partner-grid">
        <section className="card">
          <div className="card-head">
            <div>
              <h2>1. Choose dates to share</h2>
              <small>Select from your recent recorded periods.</small>
            </div>
          </div>

          {recentPeriods.length > 0 ? (
            <div className="obs-chips" role="group" aria-label="Periods to include in partner share">
              {recentPeriods.map(period => {
                const key = period.id ?? period.start
                const active = selectedKeys.has(key)
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    className={active ? 'obs-chip active' : 'obs-chip'}
                    onClick={() => togglePeriod(key)}
                  >
                    {active && <Check size={14} />}
                    <span>
                      {formatShort(period.start)}
                      {period.end ? ` – ${formatShort(period.end)}` : ' (start only)'}
                    </span>
                  </button>
                )
              })}
            </div>
          ) : (
            <p className="empty-note">Log a period on Today to share or preview dates.</p>
          )}
        </section>

        <section className="card partner-preview">
          <div className="card-head">
            <div>
              <h2>2. Partner read-only view</h2>
              <small>Exact dates your partner can see — nothing else.</small>
            </div>
          </div>

          {sharedPreview.length > 0 ? (
            <ul className="partner-preview-list">
              {sharedPreview.map(period => (
                <li key={period.id ?? period.start}>
                  <strong>{period.start}</strong>
                  <span>{period.end ? `to ${period.end}` : 'Start recorded'}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="empty-note">No dates selected. Your partner view is empty.</p>
          )}

          <div className="card-row">
            {!server ? (
              <small>Sign in to generate a single-use invite link.</small>
            ) : activeOutgoing ? (
              <>
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() => handleUpdateShare(activeOutgoing)}
                >
                  Save shared dates
                </button>
                <button
                  type="button"
                  className="danger-outline"
                  disabled={busy}
                  onClick={() => handleRevoke(activeOutgoing.id, false)}
                >
                  <Trash2 size={14} /> Revoke access
                </button>
              </>
            ) : (
              <button
                type="button"
                className="primary"
                disabled={busy || loading}
                onClick={handleCreateInvite}
              >
                <Link2 size={15} /> Create invite link
              </button>
            )}
          </div>

          {createdInvite?.invite_url && (
            <div className="invite-box">
              <small>Single-use invite link (valid 24h, shown once):</small>
              <div className="invite-copy-row">
                <input type="text" readOnly value={createdInvite.invite_url} aria-label="Invite link" />
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => handleCopyInvite(createdInvite.invite_url!)}
                >
                  {copied ? <Check size={14} /> : <ClipboardCopy size={14} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Recipient: accept invite + active incoming views */}
      {server && (
        <section className="card" aria-label="Shared with you">
          <div className="card-head">
            <div>
              <h2>Shared with you</h2>
              <small>Accept a partner invite link or view dates shared with your account.</small>
            </div>
          </div>

          <form className="invite-accept-form" onSubmit={handleAcceptInvite}>
            <input
              type="text"
              placeholder="Paste invite link or code…"
              value={inviteInput}
              onChange={event => setInviteInput(event.target.value)}
              aria-label="Partner invite link or code"
            />
            <button type="submit" className="primary" disabled={busy || !inviteInput.trim()}>
              Accept invite
            </button>
          </form>

          {shares.incoming.length > 0 ? (
            <div className="incoming-list">
              {shares.incoming.map(share => (
                <article key={share.id} className="incoming-card">
                  <div className="card-head">
                    <div>
                      <strong>Partner calendar (read-only)</strong>
                      <small>{share.periods.length} shared {share.periods.length === 1 ? 'period' : 'periods'}</small>
                    </div>
                    <button
                      type="button"
                      className="danger-ghost"
                      disabled={busy}
                      onClick={() => handleRevoke(share.id, true)}
                    >
                      Leave
                    </button>
                  </div>

                  {share.periods.length > 0 ? (
                    <ul className="partner-preview-list">
                      {share.periods.map(p => (
                        <li key={p.start}>
                          <strong>{p.start}</strong>
                          <span>{p.end ? `to ${p.end}` : 'Start recorded'}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="empty-note">No period dates are currently shared.</p>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="empty-note">No active partner views shared with you yet.</p>
          )}
        </section>
      )}
    </div>
  )
}
