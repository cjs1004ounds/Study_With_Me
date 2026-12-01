import { useCallback, useEffect, useState } from 'react'

interface DocumentPictureInPicture {
  requestWindow(options?: { width?: number; height?: number }): Promise<Window>
  window: Window | null
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPicture
  }
}

/** 현재 문서의 스타일을 작은 창으로 옮겨 같은 모양으로 보이게 한다. */
function copyStyles(target: Window) {
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      const style = target.document.createElement('style')
      style.textContent = Array.from(sheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n')
      target.document.head.appendChild(style)
    } catch {
      if (sheet.href) {
        const link = target.document.createElement('link')
        link.rel = 'stylesheet'
        link.href = sheet.href
        target.document.head.appendChild(link)
      }
    }
  }
}

/**
 * 다른 창 위에 떠 있는 작은 창(Document Picture-in-Picture).
 * 지금은 Chrome, Edge 같은 Chromium 계열 브라우저에서만 지원된다.
 */
export function usePipWindow() {
  const [pipWindow, setPipWindow] = useState<Window | null>(null)
  const supported = typeof window !== 'undefined' && 'documentPictureInPicture' in window

  const open = useCallback(async () => {
    if (!window.documentPictureInPicture) return
    if (window.documentPictureInPicture.window) {
      window.documentPictureInPicture.window.focus()
      return
    }
    try {
      const pip = await window.documentPictureInPicture.requestWindow({ width: 360, height: 240 })
      copyStyles(pip)
      pip.document.title = 'Study With Me'
      pip.document.body.classList.add('pip-body')
      pip.addEventListener('pagehide', () => setPipWindow(null), { once: true })
      setPipWindow(pip)
    } catch {
      setPipWindow(null)
    }
  }, [])

  const close = useCallback(() => {
    pipWindow?.close()
    setPipWindow(null)
  }, [pipWindow])

  useEffect(() => () => pipWindow?.close(), [pipWindow])

  return { supported, pipWindow, open, close }
}
