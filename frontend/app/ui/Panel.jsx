import { useRef } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'

/**
 * Responsive side panel (desktop drawer, mobile full-height sheet).
 * Preserves Radix focus management and restores focus to the trigger on close.
 */
export default function Panel({
  title,
  subtitle,
  open = true,
  busy = false,
  error = '',
  onClose,
  footer,
  contentRef,
  children,
}) {
  const trigger = useRef(document.activeElement)

  return (
    <Dialog.Root open={open} onOpenChange={next => { if (!next && !busy) onClose?.() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className="panel"
          ref={contentRef}
          aria-describedby={undefined}
          onCloseAutoFocus={event => {
            event.preventDefault()
            trigger.current?.focus()
          }}
        >
          <header className="panel-head">
            <div className="panel-title">
              <Dialog.Title>{title}</Dialog.Title>
              {subtitle && <small>{subtitle}</small>}
            </div>
            <Dialog.Close aria-label="Close" disabled={busy}>
              <X size={18} />
            </Dialog.Close>
          </header>

          <div className="panel-body">
            <fieldset className="panel-fieldset" disabled={busy}>
              {children}
              {error && <div className="panel-error" role="alert">{error}</div>}
            </fieldset>
          </div>

          {footer && (
            <footer className="panel-footer">
              {footer}
            </footer>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
