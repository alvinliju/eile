import { useEffect, useState, type FormEvent } from 'react'
import {
  Check,
  Cloud,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { generateRecoveryPassphrase } from './crypto'
import {
  deleteSyncAccount,
  initializeVault,
  logoutSync,
  pullVaultUpdate,
  pushVaultUpdate,
  readVaultSyncState,
  requestLoginCode,
  unlockAndPullVault,
  VAULT_SYNC_EVENT,
  verifyLoginCode,
  type VaultSyncState,
} from './vaultSync'

export interface VaultSyncCardProps {
  onReload: (fromSync?: boolean) => void
}

type AuthStep = 'email' | 'code' | 'passphrase'

interface VerifiedSession {
  sessionToken: string
  email: string
  plan: string
  hasVault: boolean
  vaultRevision: number
}

function formatSyncTime(ts: number | string | null | undefined): string {
  if (!ts) return ''
  const value = typeof ts === 'number' && ts < 1e12 ? ts * 1000 : ts
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export default function VaultSyncCard({ onReload }: VaultSyncCardProps) {
  const [syncState, setSyncState] = useState<VaultSyncState | null>(readVaultSyncState)
  const [step, setStep] = useState<AuthStep>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [devCode, setDevCode] = useState('')
  const [verified, setVerified] = useState<VerifiedSession | null>(null)
  const [passphrase, setPassphrase] = useState('')
  const [copiedPassphrase, setCopiedPassphrase] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [status, setStatus] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    function refresh() {
      setSyncState(readVaultSyncState())
    }
    window.addEventListener(VAULT_SYNC_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(VAULT_SYNC_EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  async function handleRequestCode(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const trimmed = email.trim()
    if (!trimmed || !trimmed.includes('@')) {
      setError('Enter a valid email address.')
      return
    }
    setBusy(true)
    setError('')
    setStatus('')
    setDevCode('')
    try {
      const res = await requestLoginCode(trimmed)
      setStep('code')
      setCode('')
      if (res.dev_code) {
        setDevCode(res.dev_code)
      }
      setStatus(`Sign-in code sent to ${trimmed}.`)
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not send a sign-in code.')
    } finally {
      setBusy(false)
    }
  }

  async function handleVerifyCode(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const cleaned = code.trim()
    if (!cleaned) {
      setError('Enter the 6-digit code from your email.')
      return
    }
    setBusy(true)
    setError('')
    setStatus('')
    try {
      const res = await verifyLoginCode(email, cleaned)
      setVerified({
        sessionToken: res.session_token,
        email: res.user.email,
        plan: res.user.plan,
        hasVault: res.has_vault,
        vaultRevision: res.vault_revision,
      })
      setPassphrase('')
      setCopiedPassphrase(false)
      setStep('passphrase')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Invalid or expired sign-in code.')
    } finally {
      setBusy(false)
    }
  }

  async function handleCompleteVault(e: FormEvent) {
    e.preventDefault()
    if (busy || !verified) return
    const trimmed = passphrase.trim()
    if (trimmed.length < 8) {
      setError('Choose a backup password with at least 8 characters.')
      return
    }
    setBusy(true)
    setError('')
    setStatus('')
    try {
      if (!verified.hasVault) {
        const next = await initializeVault(verified.sessionToken, verified.email, verified.plan, trimmed)
        setSyncState(next)
        setStatus('Private backup is on. Your cycle history is safely backed up.')
      } else {
        const { state: next, mergedLocal } = await unlockAndPullVault(
          verified.sessionToken,
          verified.email,
          verified.plan,
          trimmed,
        )
        setSyncState(next)
        onReload(true)
        setStatus(
          mergedLocal
            ? 'Backup unlocked and merged with the entries on this device.'
            : 'Backup unlocked and restored to this device.',
        )
      }
      setPassphrase('')
      setVerified(null)
      setStep('email')
      setCode('')
      setDevCode('')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not set up encrypted sync.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSyncNow() {
    if (busy || !syncState) return
    setBusy(true)
    setError('')
    setStatus('')
    setConfirmDelete(false)
    try {
      const pulled = await pullVaultUpdate()
      if ('updated' in pulled && pulled.updated) {
        onReload(true)
      }
      const pushed = await pushVaultUpdate()
      if (pushed.synced && pushed.mergedRemote) {
        onReload(true)
      }
      const latest = readVaultSyncState()
      setSyncState(latest)
      setStatus('Backup is up to date.')
    } catch (err) {
      setSyncState(readVaultSyncState())
      setError(err instanceof Error && err.message ? err.message : 'Could not sync right now.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSignOut() {
    if (busy) return
    setBusy(true)
    setError('')
    setStatus('')
    setConfirmDelete(false)
    try {
      await logoutSync()
      setSyncState(null)
      setStep('email')
      setStatus('Signed out on this device. Your local journal is untouched.')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not sign out right now.')
    } finally {
      setBusy(false)
    }
  }

  async function handleDeleteAccount() {
    if (busy) return
    setBusy(true)
    setError('')
    setStatus('')
    try {
      await deleteSyncAccount()
      setSyncState(null)
      setConfirmDelete(false)
      setStep('email')
      setStatus('Cloud backup and sync account deleted. Everything on this device stays untouched.')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not delete your cloud backup.')
    } finally {
      setBusy(false)
    }
  }

  async function handleCopyPassphrase() {
    if (!passphrase) return
    try {
      await navigator.clipboard.writeText(passphrase)
      setCopiedPassphrase(true)
      setTimeout(() => setCopiedPassphrase(false), 2400)
    } catch {
      setError('Copy unavailable. Select the password above to copy it manually.')
    }
  }

  return (
    <section className="card vault-sync-card" aria-label="Private backup and sync">
      <div className="partner-head">
        <span className="partner-icon" aria-hidden="true">
          <Cloud size={20} />
        </span>
        <div className="partner-head-copy">
          <div className="partner-title-row">
            <h2>Private backup &amp; sync</h2>
            <span className="vault-beta-badge">Beta</span>
            {syncState && (
              <span className="partner-status-badge">
                <Lock size={11} aria-hidden="true" /> Backed up
              </span>
            )}
          </div>
          <p>
            Keep your cycle history and Partner Connect synced across devices. Locked on your device with your own password before upload, so even we cannot read it.
          </p>
        </div>
      </div>

      {error && <p className="partner-alert" role="alert">{error}</p>}
      {status && <p className="partner-note" role="status">{status}</p>}

      {!syncState ? (
        <div className="vault-flow">
          {step === 'email' && (
            <form className="vault-form" onSubmit={handleRequestCode}>
              <label className="vault-field">
                <span className="partner-section-label">Email address</span>
                <input
                  type="email"
                  className="vault-input"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  disabled={busy}
                  onChange={e => {
                    setEmail(e.target.value)
                    setError('')
                  }}
                />
              </label>
              <div className="partner-actions">
                <button type="submit" className="primary" disabled={busy || !email.trim()}>
                  <Mail size={15} />
                  {busy ? 'Sending…' : 'Send sign-in code'}
                </button>
              </div>
            </form>
          )}

          {step === 'code' && (
            <form className="vault-form" onSubmit={handleVerifyCode}>
              <label className="vault-field">
                <span className="partner-section-label">6-digit sign-in code for {email.trim()}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={12}
                  className="vault-input vault-code-input"
                  placeholder="123456"
                  value={code}
                  disabled={busy}
                  onChange={e => {
                    setCode(e.target.value)
                    setError('')
                  }}
                />
              </label>
              {devCode && (
                <small className="vault-dev-hint">
                  Local dev code: <code>{devCode}</code>
                </small>
              )}
              <div className="partner-actions">
                <button type="submit" className="primary" disabled={busy || !code.trim()}>
                  <KeyRound size={15} />
                  {busy ? 'Verifying…' : 'Verify code'}
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  disabled={busy}
                  onClick={() => {
                    setStep('email')
                    setCode('')
                    setDevCode('')
                    setError('')
                    setStatus('')
                  }}
                >
                  Change email
                </button>
              </div>
            </form>
          )}

          {step === 'passphrase' && verified && (
            <form className="vault-form" onSubmit={handleCompleteVault}>
              <div className="vault-step-head">
                <strong>
                  {verified.hasVault
                    ? 'Enter your backup password'
                    : 'Choose a backup password'}
                </strong>
                <small className="vault-hint">
                  {verified.hasVault
                    ? `Signed in as ${verified.email}. Enter the private password you set on your first device.`
                    : `Signed in as ${verified.email}. Pick a password only you know to lock your backup. Save it somewhere safe, because Eile cannot reset it.`}
                </small>
              </div>

              <label className="vault-field">
                <span className="partner-section-label">Backup password</span>
                <input
                  type={verified.hasVault ? 'password' : 'text'}
                  className="vault-input"
                  autoComplete={verified.hasVault ? 'current-password' : 'new-password'}
                  placeholder={verified.hasVault ? 'Enter your backup password' : 'At least 8 characters'}
                  value={passphrase}
                  disabled={busy}
                  onChange={e => {
                    setPassphrase(e.target.value)
                    setError('')
                    setCopiedPassphrase(false)
                  }}
                />
              </label>

              {!verified.hasVault && (
                <div className="vault-passphrase-tools">
                  <button
                    type="button"
                    className="btn-outline"
                    disabled={busy}
                    onClick={() => {
                      setPassphrase(generateRecoveryPassphrase())
                      setCopiedPassphrase(false)
                      setError('')
                    }}
                  >
                    <Sparkles size={15} /> Suggest strong password
                  </button>
                  {passphrase && (
                    <button
                      type="button"
                      className="btn-outline"
                      disabled={busy}
                      onClick={handleCopyPassphrase}
                    >
                      {copiedPassphrase ? <Check size={15} /> : <Copy size={15} />}
                      {copiedPassphrase ? 'Copied' : 'Copy password'}
                    </button>
                  )}
                </div>
              )}

              <small className="partner-lock-note">
                <Lock size={12} aria-hidden="true" />
                {verified.hasVault
                  ? 'Any entries already on this device will merge safely with your backup.'
                  : 'Your password stays on your device. Even we cannot read or reset your backup.'}
              </small>

              <div className="partner-actions">
                <button type="submit" className="primary" disabled={busy || !passphrase.trim()}>
                  <Lock size={15} />
                  {busy
                    ? verified.hasVault
                      ? 'Unlocking…'
                      : 'Setting up…'
                    : verified.hasVault
                      ? 'Unlock & restore'
                      : 'Turn on backup'}
                </button>
                <button
                  type="button"
                  className="btn-outline"
                  disabled={busy}
                  onClick={() => {
                    setStep('email')
                    setVerified(null)
                    setPassphrase('')
                    setError('')
                    setStatus('')
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}
        </div>
      ) : (
        <div className="partner-active-box">
          <div className="vault-account-row">
            <span className="vault-account-email">{syncState.email}</span>
            {syncState.lastSyncedAt && (
              <span className="vault-account-time">
                Last synced {formatSyncTime(syncState.lastSyncedAt)}
              </span>
            )}
          </div>

          <small className="partner-lock-note">
            <Lock size={12} aria-hidden="true" />
            Changes back up automatically in the background while signed in.
          </small>

          <div className="partner-actions">
            <button type="button" className="primary" disabled={busy} onClick={handleSyncNow}>
              <RefreshCw size={15} />
              {busy ? 'Syncing…' : 'Back up now'}
            </button>
            <button type="button" className="btn-outline" disabled={busy} onClick={handleSignOut}>
              <LogOut size={15} /> Sign out
            </button>
            {!confirmDelete && (
              <button
                type="button"
                className="danger-outline"
                disabled={busy}
                onClick={() => {
                  setConfirmDelete(true)
                  setError('')
                  setStatus('')
                }}
              >
                <Trash2 size={15} /> Delete cloud backup
              </button>
            )}
          </div>

          {confirmDelete && (
            <div className="partner-revoke-confirm" role="region" aria-label="Confirm delete cloud backup">
              <span>
                Delete your cloud backup and sync account? Everything saved on this device will stay intact.
              </span>
              <div className="partner-revoke-buttons">
                <button type="button" className="danger-outline" disabled={busy} onClick={handleDeleteAccount}>
                  {busy ? 'Deleting…' : 'Confirm delete'}
                </button>
                <button type="button" className="btn-outline" disabled={busy} onClick={() => setConfirmDelete(false)}>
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
