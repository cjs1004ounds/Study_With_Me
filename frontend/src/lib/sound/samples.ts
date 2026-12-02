/**
 * 녹음된 소리를 끊김 없이 반복해서 들려준다.
 *
 * 파일 앞뒤에는 반복 구간과 이어지는 소리가 조금씩 더 들어 있다.
 * 브라우저마다 mp3 앞에 붙는 빈 구간의 길이가 달라도 loopStart에서 loopEnd까지만 돌리면 이음새가 맞는다.
 */
import type { Channel } from './nodes'

export interface SampleLoop {
  url: string
  /** 반복 구간의 시작과 끝 (초) */
  loopStart: number
  loopEnd: number
}

const FADE_IN_SEC = 0.4

const buffers = new WeakMap<BaseAudioContext, Map<string, Promise<AudioBuffer>>>()

/** 같은 파일은 한 번만 내려받아 풀어 둔다. 실패하면 다음에 다시 시도할 수 있게 지운다. */
export function loadBuffer(ctx: BaseAudioContext, url: string): Promise<AudioBuffer> {
  let cache = buffers.get(ctx)
  if (!cache) {
    cache = new Map()
    buffers.set(ctx, cache)
  }
  const cached = cache.get(url)
  if (cached) return cached

  const loading = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`소리 파일을 받지 못했어요 (${response.status})`)
      return response.arrayBuffer()
    })
    .then((data) => ctx.decodeAudioData(data))
  loading.catch(() => cache.delete(url))
  cache.set(url, loading)
  return loading
}

export function createSampleChannel(ctx: AudioContext, sample: SampleLoop): Channel {
  const output = ctx.createGain()
  // 파일을 받는 동안에는 소리가 없고, 준비되면 부드럽게 커진다.
  output.gain.value = 0

  let source: AudioBufferSourceNode | null = null
  let stopped = false

  loadBuffer(ctx, sample.url)
    .then((buffer) => {
      if (stopped) return
      source = ctx.createBufferSource()
      source.buffer = buffer
      source.loop = true
      source.loopStart = sample.loopStart
      source.loopEnd = sample.loopEnd
      source.connect(output)

      const now = ctx.currentTime
      output.gain.setValueAtTime(0, now)
      output.gain.linearRampToValueAtTime(1, now + FADE_IN_SEC)
      // 켤 때마다 다른 곳에서 시작해서 늘 같은 소리로 시작하지 않게 한다.
      const offset = sample.loopStart + Math.random() * (sample.loopEnd - sample.loopStart)
      source.start(now, offset)
    })
    .catch((error: unknown) => {
      console.warn('배경 소리를 불러오지 못했어요.', error)
    })

  return {
    output,
    stop() {
      stopped = true
      if (source) {
        source.stop()
        source.disconnect()
        source = null
      }
    },
  }
}
