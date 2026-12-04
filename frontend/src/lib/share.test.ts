import { describe, expect, it, vi } from 'vitest'

import { canShare, shareLink } from './share'

const data = { title: '램플링', text: '같이 공부해요', url: 'https://lampling.study/friends/add/ABCD2345' }

function fakeNavigator(parts: Partial<Navigator>): Navigator {
  return parts as Navigator
}

describe('shareLink', () => {
  it('opens the share sheet when it can', async () => {
    const share = vi.fn().mockResolvedValue(undefined)
    const nav = fakeNavigator({ share })
    expect(canShare(nav)).toBe(true)
    expect(await shareLink(data, nav)).toBe('shared')
    expect(share).toHaveBeenCalledWith(data)
  })

  it('does nothing more when the sheet is closed', async () => {
    const writeText = vi.fn()
    const nav = fakeNavigator({
      share: vi.fn().mockRejectedValue(new DOMException('closed', 'AbortError')),
      clipboard: { writeText } as unknown as Clipboard,
    })
    expect(await shareLink(data, nav)).toBe('cancelled')
    expect(writeText).not.toHaveBeenCalled()
  })

  it('copies the link when there is no share sheet', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const nav = fakeNavigator({ clipboard: { writeText } as unknown as Clipboard })
    expect(canShare(nav)).toBe(false)
    expect(await shareLink(data, nav)).toBe('copied')
    expect(writeText).toHaveBeenCalledWith(data.url)
  })

  it('copies when sharing fails for another reason', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    const nav = fakeNavigator({
      share: vi.fn().mockRejectedValue(new DOMException('no', 'NotAllowedError')),
      clipboard: { writeText } as unknown as Clipboard,
    })
    expect(await shareLink(data, nav)).toBe('copied')
  })
})
