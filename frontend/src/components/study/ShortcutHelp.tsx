import { X } from 'lucide-react'

interface Props {
  open: boolean
  pipSupported: boolean
  onClose: () => void
}

export default function ShortcutHelp({ open, pipSupported, onClose }: Props) {
  if (!open) return null

  const shortcuts = [
    ['Space', '시작 / 일시정지'],
    ['T', '할 일 열기'],
    ['L', '대화 기록'],
    ['S', '소리 열기'],
    ['D', '방 꾸미기'],
    ['F', '전체화면'],
    ['M', '소리 끄기 / 켜기'],
    ...(pipSupported ? [['P', '작은 창으로 띄우기']] : []),
    ['?', '단축키 보기'],
    ['Esc', '열린 창 닫기'],
  ]

  return (
    <div className="dialog-backdrop" role="presentation" onClick={onClose}>
      <div
        className="dialog shortcut-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="shortcut-header">
          <h2 id="shortcut-title">단축키</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="닫기">
            <X size={18} />
          </button>
        </header>
        <dl className="shortcut-list">
          {shortcuts.map(([key, label]) => (
            <div key={key}>
              <dt>
                <kbd>{key}</kbd>
              </dt>
              <dd>{label}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}
