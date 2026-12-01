import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'

interface Props {
  title: string
  open: boolean
  onClose: () => void
  children: ReactNode
}

export default function Drawer({ title, open, onClose, children }: Props) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <aside className={`drawer ${open ? 'is-open' : ''}`} aria-hidden={!open} aria-label={title}>
      <header className="drawer-header">
        <h2>{title}</h2>
        <button type="button" className="icon-button" onClick={onClose} aria-label="닫기">
          <X size={18} />
        </button>
      </header>
      <div className="drawer-body">{children}</div>
    </aside>
  )
}
