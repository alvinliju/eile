import { useEffect, useState, type FormEvent } from 'react'
import {
  Cloud,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import SegmentedControl from './ui/SegmentedControl'
import {
  deleteSyncAccount,
  loginWithPassword,
  logoutSync,
  pullVaultUpdate,
  pushVaultUpdate,
  readVaultSyncState,
  registerWithPassword,
  VAULT_SYNC_EVENT,
  type VaultSyncState,
} from './vaultSync'

export interface VaultSyncCardProps {
  onReload: (fromSync?: boolean) => void
}

type AuthMode = 'register' | 'login'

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
  const [mode, setMode] = useState<AuthMode>('register')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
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

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    const trimmedEmail = email.trim()
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setError('Enter a valid email address.')
      return
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    setBusy(true)
    setError('')
    setStatus('')
    try {
      if (mode === 'register') {
        const next = await registerWithPassword(trimmedEmail, password)
        setSyncState(next)
        setPassword('')
        setShowPassword(false)
        setStatus('Private backup is on. Your cycle history is safely backed up.')
      } else {
        const { state: next, mergedLocal, initializedNew } = await loginWithPassword(trimmedEmail, password)
        setSyncState(next)
        setPassword('')
        setShowPassword(false)
        if (!initializedNew) {
          onReload(true)
        }
        setStatus(
          initializedNew
            ? 'Signed in and backed up the entries on this device.'
            : mergedLocal
              ? 'Signed in and merged your backup with the entries on this device.'
              : 'Signed in and restored your backup to this device.',
        )
      }
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : mode === 'register'
            ? 'Could not turn on private backup right now.'
            : 'Could not sign in right now.',
      )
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
      setPassword('')
      setShowPassword(false)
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
      setPassword('')
      setShowPassword(false)
      setStatus('Cloud backup and sync account deleted. Everything on this device stays untouched.')
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not delete your cloud backup.')
    } finally {
      setBusy(false)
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
          <div className="vault-mode-switch">
            <SegmentedControl<AuthMode>
              label="Account mode"
              value={mode}
              onChange={nextMode => {
                if (busy) return
                setMode(nextMode)
                setError('')
                setStatus('')
              }}
              options={[
                { value: 'register', label: 'Create account' },
                { value: 'login', label: 'Sign in' },
              ]}
            />
          </div>

          <form className="vault-form" onSubmit={handleSubmit}>
            <label className="vault-field">
              <span className="partner-section-label">Email</span>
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

            <label className="vault-field">
              <span className="partner-section-label">Password</span>
              <div className="vault-password-wrap">
                <input
                  type={showPassword ? 'text' : 'password'}
                  className="vault-input vault-password-input"
                  autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  minLength={8}
                  placeholder={mode === 'register' ? 'At least 8 characters' : 'Enter your password'}
                  value={password}
                  disabled={busy}
                  onChange={e => {
                    setPassword(e.target.value)
                    setError('')
                  }}
                />
                <button
                  type="button"
                  className="vault-password-toggle"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  disabled={busy}
                  onClick={() => setShowPassword(prev => !prev)}
                >
                  {showPassword ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                </button>
              </div>
            </label>

            <div className="partner-actions">
              <button
                type="submit"
                className="primary"
                disabled={busy || !email.trim() || password.length < 8}
              >
                <Lock size={15} />
                {busy
                  ? mode === 'register'
                    ? 'Setting up…'
                    : 'Signing in…'
                  : mode === 'register'
                    ? 'Turn on private backup'
                    : 'Sign in & restore'}
              </button>
            </div>

            <small className="partner-lock-note">
              <Lock size={12} aria-hidden="true" />
              Your password locks your backup on your device before it ever leaves. Even we cannot read or reset it.
            </small>
          </form>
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
