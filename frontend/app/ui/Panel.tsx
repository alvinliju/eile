import { useRef, type ReactNode, type Ref } from 'react'
import * as Dialog from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useAndroidBackAction } from '../androidBack'

export interface PanelProps {
  title: ReactNode
  subtitle?: ReactNode
  open?: boolean
  centered?: boolean
  busy?: boolean
  error?: string
  onClose?: () => void
  onBack?: () => void
  footer?: ReactNode
  footerClassName?: string
  contentRef?: Ref<HTMLDivElement>
  children?: ReactNode
}

/**
 * Responsive side panel (desktop drawer, mobile full-height sheet).
 * Preserves Radix focus management and restores focus to the trigger on close.
 */
export default function Panel({
  title,
  subtitle,
  open = true,
  centered = false,
  busy = false,
  error = '',
  onClose,
  onBack,
  footer,
  footerClassName,
  contentRef,
  children,
}: PanelProps) {
  const trigger = useRef<Element | null>(document.activeElement)
  useAndroidBackAction(open, () => { if (!busy) (onBack ?? onClose)?.() })

  return (
    <Dialog.Root open={open} onOpenChange={next => { if (!next && !busy) onClose?.() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          className={centered ? 'panel panel-centered' : 'panel'}
          ref={contentRef}
          aria-describedby={undefined}
          onEscapeKeyDown={onBack ? event => {
            event.preventDefault()
            if (!busy) onBack()
          } : undefined}
          onCloseAutoFocus={event => {
            event.preventDefault()
            ;(trigger.current as HTMLElement | null)?.focus()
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
            <footer className={footerClassName ? `panel-footer ${footerClassName}` : 'panel-footer'}>
              {footer}
            </footer>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
