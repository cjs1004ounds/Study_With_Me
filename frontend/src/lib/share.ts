/** 초대 링크를 휴대폰의 공유 창(카카오톡, 디스코드 같은 앱 고르기)으로 보낸다. */

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed'

interface ShareData {
  title: string
  text: string
  url: string
}

/** 이 기기에서 공유 창을 띄울 수 있는지. 안 되면 복사 단추만 보여 준다. */
export function canShare(nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator) {
  return typeof nav?.share === 'function'
}

/** 공유 창을 띄우고, 띄울 수 없으면 링크를 복사한다. */
export async function shareLink(
  data: ShareData,
  nav: Navigator | undefined = typeof navigator === 'undefined' ? undefined : navigator,
): Promise<ShareResult> {
  if (nav && canShare(nav) && (!nav.canShare || nav.canShare(data))) {
    try {
      await nav.share(data)
      return 'shared'
    } catch (error) {
      // 사용자가 공유 창을 닫은 것
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await nav?.clipboard.writeText(data.url)
    return nav?.clipboard ? 'copied' : 'failed'
  } catch {
    return 'failed'
  }
}
