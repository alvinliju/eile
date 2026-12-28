import { Check } from 'lucide-react'

export const SAVE_NOTICE_DURATION = 2200

export default function SaveToast({ message, error }: { message: string; error?: string }) {
  return (
    <div className="save-toast" role={error ? 'alert' : 'status'}>
      {(error || message) && (
        <div className={error ? 'save-toast-pill is-error' : 'save-toast-pill'}>
          {!error && <Check size={17} strokeWidth={2.5} aria-hidden="true" />}
          <span>{error || message}</span>
        </div>
      )}
    </div>
  )
}
