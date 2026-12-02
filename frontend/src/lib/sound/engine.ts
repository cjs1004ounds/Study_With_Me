/**
 * 공부 화면 배경 소리.
 *
 * 저작권 걱정 없이 쓸 수 있도록 음원 파일 없이 Web Audio로 직접 소리를 만든다.
 * 브라우저 자동 재생 정책 때문에 사용자가 버튼을 누른 뒤에 start()를 호출해야 한다.
 */
import { createLofiChannel } from './lofi'
import {
  createBrownNoise,
  createCrackle,
  createPinkNoise,
  createScheduler,
  createWobble,
  type Channel,
} from './nodes'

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

function createRain(ctx: AudioContext): Channel {
  const output = ctx.createGain()
  output.gain.value = 1.9

  // 쏴아 하고 이어지는 빗소리. 높은 소리를 많이 덜어 내서 귀가 피곤하지 않게 한다.
  const body = createPinkNoise(ctx)
  const highpass = ctx.createBiquadFilter()
  highpass.type = 'highpass'
  highpass.frequency.value = 220
  const lowpass = ctx.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 3000
  lowpass.Q.value = 0.4
  const bodyGain = ctx.createGain()
  bodyGain.gain.value = 0.6
  body.connect(highpass).connect(lowpass).connect(bodyGain).connect(output)
  // 빗줄기가 굵어졌다 가늘어졌다 하는 흐름
  const swell = createWobble(ctx, bodyGain.gain, 0.5, 0.25)

  // 지붕과 먼 곳에서 들리는 낮고 둥근 소리
  const far = createBrownNoise(ctx)
  const farLowpass = ctx.createBiquadFilter()
  farLowpass.type = 'lowpass'
  farLowpass.frequency.value = 450
  const farGain = ctx.createGain()
  farGain.gain.value = 0.3
  far.connect(farLowpass).connect(farGain).connect(output)

  // 창문에 떨어지는 빗방울. 톡톡 하는 낮은 소리로 가끔만 들리게 한다.
  const drops = createCrackle(ctx, {
    minGapMs: 60,
    maxGapMs: 260,
    frequency: () => 900 + Math.random() * 1500,
    q: 3,
    decay: () => 0.02 + Math.random() * 0.03,
    level: () => 0.04 + Math.random() * 0.1,
  })
  drops.output.connect(output)

  return {
    output,
    stop() {
      body.stop()
      swell.stop()
      far.stop()
      drops.stop()
    },
  }
}

function createFire(ctx: AudioContext): Channel {
  const output = ctx.createGain()
  output.gain.value = 1.9

  // 불이 타는 낮은 소리. 크면 바람 소리처럼 들려서 바탕에만 깔아 둔다.
  const rumble = createBrownNoise(ctx)
  const lowpass = ctx.createBiquadFilter()
  lowpass.type = 'lowpass'
  lowpass.frequency.value = 300
  const rumbleGain = ctx.createGain()
  rumbleGain.gain.value = 0.09
  rumble.connect(lowpass).connect(rumbleGain).connect(output)
  const flicker = createWobble(ctx, rumbleGain.gain, 0.2, 1.5)

  // 타닥타닥 잘게 튀는 소리. 몇 개씩 몰려서 난다.
  const crackle = createCrackle(ctx, {
    minGapMs: 70,
    maxGapMs: 520,
    cluster: 0.45,
    frequency: () => 1400 + Math.random() * 3600,
    q: 1.1,
    decay: () => 0.004 + Math.random() * 0.018,
    level: () => 0.25 + Math.random() * 0.75,
  })
  crackle.output.connect(output)

  // 가끔 장작이 탁 하고 갈라지는 굵은 소리
  const pops = createCrackle(ctx, {
    minGapMs: 700,
    maxGapMs: 3200,
    frequency: () => 450 + Math.random() * 900,
    q: 2.2,
    decay: () => 0.04 + Math.random() * 0.07,
    level: () => 0.7 + Math.random() * 0.6,
  })
  pops.output.connect(output)

  return {
    output,
    stop() {
      rumble.stop()
      flicker.stop()
      crackle.stop()
      pops.stop()
    },
  }
}

function createPencil(ctx: AudioContext): Channel {
  const output = ctx.createGain()
  output.gain.value = 1.7

  // 연필심이 종이를 긁는 소리. 너무 높은 소리는 잘라 내서 지직거리는 느낌을 없앤다.
  const source = createPinkNoise(ctx)
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = 2000
  band.Q.value = 0.8
  const soften = ctx.createBiquadFilter()
  soften.type = 'lowpass'
  soften.frequency.value = 4200
  // 종이 결에 걸려서 소리가 잘게 떨리는 느낌
  const grain = ctx.createGain()
  grain.gain.value = 0.55
  const roughness = createWobble(ctx, grain.gain, 9, 55)
  const envelope = ctx.createGain()
  envelope.gain.value = 0
  source.connect(band).connect(soften).connect(grain).connect(envelope).connect(output)

  // 책상이 같이 울리는 낮은 소리
  const body = ctx.createBiquadFilter()
  body.type = 'bandpass'
  body.frequency.value = 520
  body.Q.value = 1.6
  const bodyGain = ctx.createGain()
  bodyGain.gain.value = 0.5
  source.connect(body).connect(bodyGain).connect(envelope)

  // 글자 하나는 짧은 획 몇 개, 단어 사이는 잠깐 쉬고, 가끔은 생각하느라 길게 멈춘다.
  const scheduler = createScheduler(ctx, (time) => {
    const strokes = 3 + Math.floor(Math.random() * 6)
    let t = time
    for (let i = 0; i < strokes; i += 1) {
      const length = 0.05 + Math.random() * 0.13
      const peak = 0.3 + Math.random() * 0.4
      // 획을 긋는 속도가 빨라졌다 느려지면서 소리 높이가 같이 움직인다.
      const from = 1500 + Math.random() * 900
      const to = from + (Math.random() < 0.5 ? 1 : -1) * (300 + Math.random() * 600)
      band.frequency.setValueAtTime(from, t)
      band.frequency.linearRampToValueAtTime(Math.max(900, to), t + length)
      envelope.gain.setValueAtTime(0, t)
      envelope.gain.linearRampToValueAtTime(peak, t + 0.012)
      envelope.gain.linearRampToValueAtTime(peak * 0.55, t + length * 0.7)
      envelope.gain.linearRampToValueAtTime(0, t + length)
      t += length + 0.025 + Math.random() * 0.07
    }
    const pause = Math.random() < 0.18 ? 1.6 + Math.random() * 2.8 : 0.22 + Math.random() * 0.5
    return t - time + pause
  })

  return {
    output,
    stop() {
      scheduler.stop()
      roughness.stop()
      source.stop()
    },
  }
}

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
  rain: createRain,
  fire: createFire,
  pencil: createPencil,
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
