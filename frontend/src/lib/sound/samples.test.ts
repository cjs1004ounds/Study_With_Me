import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { createSampleChannel, loadBuffer } from './samples'

const LOOP = { url: '/sounds/fire.mp3', loopStart: 0.5, loopEnd: 72.5 }

function fakeContext() {
  const sources: ReturnType<typeof makeSource>[] = []
  const makeSource = () => ({
    buffer: null as unknown,
    loop: false,
    loopStart: 0,
    loopEnd: 0,
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  })
  const gain = { value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() }
  const ctx = {
    currentTime: 10,
    createGain: () => ({ gain, connect: vi.fn() }),
    createBufferSource: () => {
      const source = makeSource()
      sources.push(source)
      return source
    },
    decodeAudioData: vi.fn(async () => ({ duration: 73 })),
  }
  return { ctx: ctx as unknown as AudioContext, raw: ctx, sources, gain }
}

function stubFetch(ok = true) {
  const fetchMock = vi.fn(async () => ({ ok, status: ok ? 200 : 404, arrayBuffer: async () => new ArrayBuffer(8) }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

/** 파일을 받고 푸는 약속들이 끝날 때까지 기다린다. */
async function settle() {
  for (let i = 0; i < 6; i += 1) await Promise.resolve()
}

describe('createSampleChannel', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0.25)
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('준비되기 전에는 소리가 닫혀 있다', () => {
    stubFetch()
    const { ctx, gain } = fakeContext()

    createSampleChannel(ctx, LOOP)

    expect(gain.value).toBe(0)
  })

  it('정해진 구간만 반복하고 구간 안에서 시작한다', async () => {
    stubFetch()
    const { ctx, sources, gain } = fakeContext()

    createSampleChannel(ctx, LOOP)
    await settle()

    const [source] = sources
    expect(source.loop).toBe(true)
    expect(source.loopStart).toBe(0.5)
    expect(source.loopEnd).toBe(72.5)
    expect(source.start).toHaveBeenCalledWith(10, 0.5 + 0.25 * 72)
    expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, 10.4)
  })

  it('받는 중에 끄면 소리를 시작하지 않는다', async () => {
    stubFetch()
    const { ctx, sources } = fakeContext()

    createSampleChannel(ctx, LOOP).stop()
    await settle()

    expect(sources).toHaveLength(0)
  })

  it('끄면 재생을 멈춘다', async () => {
    stubFetch()
    const { ctx, sources } = fakeContext()

    const channel = createSampleChannel(ctx, LOOP)
    await settle()
    channel.stop()

    expect(sources[0].stop).toHaveBeenCalledOnce()
  })

  it('파일을 받지 못해도 화면이 멈추지 않는다', async () => {
    stubFetch(false)
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { ctx, sources } = fakeContext()

    createSampleChannel(ctx, LOOP)
    await settle()

    expect(sources).toHaveLength(0)
    expect(warn).toHaveBeenCalled()
  })
})

describe('loadBuffer', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('같은 파일은 한 번만 받는다', async () => {
    const fetchMock = stubFetch()
    const { ctx } = fakeContext()

    await Promise.all([loadBuffer(ctx, LOOP.url), loadBuffer(ctx, LOOP.url)])

    expect(fetchMock).toHaveBeenCalledOnce()
  })

  it('실패한 파일은 다음에 다시 받는다', async () => {
    const { ctx } = fakeContext()
    stubFetch(false)
    await expect(loadBuffer(ctx, LOOP.url)).rejects.toThrow()

    const fetchMock = stubFetch()
    await loadBuffer(ctx, LOOP.url)

    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
