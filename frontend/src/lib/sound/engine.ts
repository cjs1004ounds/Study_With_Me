/**
 * 공부 화면 배경 소리.
 *
 * 로파이와 잔잔한 소음은 Web Audio로 직접 만들고, 빗소리, 모닥불, 연필 소리는 녹음을 반복해서 들려준다.
 * 브라우저 자동 재생 정책 때문에 사용자가 버튼을 누른 뒤에 start()를 호출해야 한다.
 */
import fireUrl from '../../assets/sounds/fire.mp3'
import pencilUrl from '../../assets/sounds/pencil.mp3'
import rainUrl from '../../assets/sounds/rain.mp3'
import { createLofiChannel } from './lofi'
import { createBrownNoise, type Channel } from './nodes'
import { createSampleChannel, type SampleLoop } from './samples'

export type SoundId = 'lofi' | 'rain' | 'fire' | 'pencil' | 'noise'

export interface SoundInfo {
  id: SoundId
  label: string
  description: string
}

export const SOUNDS: SoundInfo[] = [
  { id: 'lofi', label: '로파이', description: '느린 비트와 부드러운 코드' },
  { id: 'rain', label: '빗소리', description: '창밖에 내리는 잔잔한 비' },
  { id: 'fire', label: '모닥불', description: '타닥타닥 장작 소리' },
  { id: 'pencil', label: '연필 소리', description: '옆에서 같이 필기하는 소리' },
  { id: 'noise', label: '잔잔한 소음', description: '주변 소리를 덮어 주는 브라운 노이즈' },
]

export type SoundLevels = Record<SoundId, number>

export const SILENT_LEVELS: SoundLevels = { lofi: 0, rain: 0, fire: 0, pencil: 0, noise: 0 }

export const SOUND_PRESETS: { id: string; label: string; levels: SoundLevels }[] = [
  { id: 'rainy-night', label: '비 오는 밤', levels: { lofi: 0.45, rain: 0.6, fire: 0, pencil: 0.25, noise: 0 } },
  { id: 'library', label: '조용한 도서관', levels: { lofi: 0, rain: 0, fire: 0, pencil: 0.45, noise: 0.35 } },
  { id: 'campfire', label: '모닥불 앞', levels: { lofi: 0.3, rain: 0.15, fire: 0.65, pencil: 0, noise: 0 } },
  { id: 'lofi-only', label: '음악만', levels: { lofi: 0.6, rain: 0, fire: 0, pencil: 0, noise: 0 } },
]

// 빗소리, 모닥불, 연필은 합성으로는 실제 소리와 거리가 멀어서 녹음을 쓴다.
// 반복 구간은 파일을 만들 때 정한 값이다. (assets/sounds/README.md)
const RAIN_LOOP: SampleLoop = { url: rainUrl, loopStart: 0.5, loopEnd: 21.5 }
const FIRE_LOOP: SampleLoop = { url: fireUrl, loopStart: 0.5, loopEnd: 72.5 }
const PENCIL_LOOP: SampleLoop = { url: pencilUrl, loopStart: 0.5, loopEnd: 32 }

function createNoise(ctx: AudioContext): Channel {
  const output = ctx.createGain()
  const source = createBrownNoise(ctx)
  const lowpass = ctx.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 900
  source.connect(lowpass).connect(output)
  return { output, stop: () => source.stop() }
}

const FACTORIES: Record<SoundId, (ctx: AudioContext) => Channel> = {
  lofi: createLofiChannel,
  rain: (ctx) => createSampleChannel(ctx, RAIN_LOOP),
  fire: (ctx) => createSampleChannel(ctx, FIRE_LOOP),
  pencil: (ctx) => createSampleChannel(ctx, PENCIL_LOOP),
  noise: createNoise,
}

/** 사람이 느끼는 크기에 가깝게 볼륨 값을 바꾼다. */
function toGain(level: number): number {
  return level <= 0 ? 0 : Math.pow(level, 2)
}

export class SoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private channels = new Map<SoundId, { channel: Channel; gain: GainNode }>()
  private levels: SoundLevels = { ...SILENT_LEVELS }
  private masterLevel = 0.8
  private muted = false

  get started(): boolean {
    return this.ctx !== null
  }

  async start(): Promise<void> {
    if (!this.ctx) {
      const AudioCtor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.ctx = new AudioCtor()
      this.master = this.ctx.createGain()
      this.master.connect(this.ctx.destination)
      this.applyMaster()
      for (const id of Object.keys(this.levels) as SoundId[]) {
        this.syncChannel(id)
      }
    }
    if (this.ctx.state === 'suspended') {
      await this.ctx.resume()
    }
  }

  setLevel(id: SoundId, level: number): void {
    this.levels[id] = Math.min(1, Math.max(0, level))
    this.syncChannel(id)
  }

  setLevels(levels: SoundLevels): void {
    for (const id of Object.keys(levels) as SoundId[]) {
      this.setLevel(id, levels[id])
    }
  }

  setMaster(level: number): void {
    this.masterLevel = Math.min(1, Math.max(0, level))
    this.applyMaster()
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    this.applyMaster()
  }

  /** 구간이 바뀔 때 울리는 작은 종소리 */
  chime(kind: 'focus' | 'break' = 'break', volume = 0.6): void {
    if (!this.ctx || volume <= 0) return
    const ctx = this.ctx
    const now = ctx.currentTime
    const notes = kind === 'break' ? [880, 1174.66, 1567.98] : [1567.98, 1174.66, 880]
    notes.forEach((frequency, index) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = frequency
      const t = now + index * 0.16
      gain.gain.setValueAtTime(0, t)
      gain.gain.linearRampToValueAtTime(0.18 * volume, t + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.4)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 1.5)
    })
  }

  async close(): Promise<void> {
    for (const { channel } of this.channels.values()) channel.stop()
    this.channels.clear()
    if (this.ctx) await this.ctx.close()
    this.ctx = null
    this.master = null
  }

  private applyMaster(): void {
    if (!this.master || !this.ctx) return
    const value = this.muted ? 0 : toGain(this.masterLevel)
    this.master.gain.setTargetAtTime(value, this.ctx.currentTime, 0.05)
  }

  private syncChannel(id: SoundId): void {
    if (!this.ctx || !this.master) return
    const level = this.levels[id]
    const existing = this.channels.get(id)

    if (level <= 0) {
      if (existing) {
        existing.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08)
        const toStop = existing
        this.channels.delete(id)
        window.setTimeout(() => toStop.channel.stop(), 600)
      }
      return
    }

    if (existing) {
      existing.gain.gain.setTargetAtTime(toGain(level), this.ctx.currentTime, 0.08)
      return
    }

    const channel = FACTORIES[id](this.ctx)
    const gain = this.ctx.createGain()
    gain.gain.value = 0
    channel.output.connect(gain).connect(this.master)
    gain.gain.setTargetAtTime(toGain(level), this.ctx.currentTime, 0.3)
    this.channels.set(id, { channel, gain })
  }
}
