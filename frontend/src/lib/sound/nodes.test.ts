import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createCrackle } from './nodes'

interface FakeGain {
  gain: { value: number }
}

/** 만들어진 Gain 노드를 모아 두는 가짜 AudioContext */
function fakeContext() {
  const gains: FakeGain[] = []
  const param = () => ({
    value: 1,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  })
  const node = <T extends object>(extra: T) => ({
    connect: <N>(next: N) => next,
    disconnect: vi.fn(),
    ...extra,
  })
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    createGain: () => {
      const gain = node({ gain: param() })
      gains.push(gain)
      return gain
    },
    createBiquadFilter: () => node({ type: 'lowpass', frequency: param(), Q: param() }),
    createBuffer: (_channels: number, length: number) => ({ getChannelData: () => new Float32Array(length) }),
    createBufferSource: () => node({ buffer: null, loop: false, start: vi.fn(), stop: vi.fn() }),
  }
  return { ctx: ctx as unknown as AudioContext, gains }
}

describe('createCrackle', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    // 테스트는 브라우저 밖에서 돌기 때문에 window의 타이머를 대신 연결해 준다.
    vi.stubGlobal('window', globalThis)
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })

  it('예약한 시각이 되기 전에는 잡음이 새지 않게 닫아 둔다', () => {
    const { ctx, gains } = fakeContext()
    const crackle = createCrackle(ctx, {
      minGapMs: 50,
      maxGapMs: 100,
      frequency: () => 3000,
      q: 2,
      decay: () => 0.01,
      level: () => 0.2,
    })
    vi.advanceTimersByTime(100)
    crackle.stop()

    // 첫 번째는 출력 노드이고, 나머지는 소리 하나하나의 크기를 조절하는 노드다.
    const [, ...envelopes] = gains
    expect(envelopes.length).toBeGreaterThan(0)
    for (const env of envelopes) expect(env.gain.value).toBe(0)
  })
})
