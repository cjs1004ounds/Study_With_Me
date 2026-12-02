/**
 * 반복해서 들어도 거슬리지 않는 느린 로파이 루프.
 * 일렉트릭 피아노 느낌의 코드, 낮은 베이스, 부드러운 드럼, 레코드 잡음으로 구성한다.
 */
import { createCrackle, createScheduler, createWhiteNoise, type Channel } from './nodes'

const BPM = 72
const BEAT = 60 / BPM

// Fmaj7 - Em7 - Dm7 - Cmaj7 (각 코드 2마디)
const PROGRESSION: { root: number; notes: number[] }[] = [
  { root: 41, notes: [57, 60, 64, 65] },
  { root: 40, notes: [55, 59, 62, 64] },
  { root: 38, notes: [53, 57, 60, 62] },
  { root: 36, notes: [52, 55, 59, 60] },
]

function midiToHz(note: number): number {
  return 440 * Math.pow(2, (note - 69) / 12)
}

function playKey(ctx: AudioContext, dest: AudioNode, note: number, time: number, length: number, velocity: number) {
  const freq = midiToHz(note)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, time)
  gain.gain.linearRampToValueAtTime(velocity, time + 0.015)
  gain.gain.exponentialRampToValueAtTime(velocity * 0.35, time + 0.6)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + length)

  const filter = ctx.createBiquadFilter()
  filter.type = 'lowpass'
  filter.frequency.value = 1800

  for (const [type, detune, level] of [
    ['sine', 0, 1],
    ['triangle', 6, 0.25],
  ] as const) {
    const osc = ctx.createOscillator()
    osc.type = type
    osc.frequency.value = freq
    osc.detune.value = detune
    const g = ctx.createGain()
    g.gain.value = level
    osc.connect(g).connect(filter)
    osc.start(time)
    osc.stop(time + length + 0.05)
  }
  filter.connect(gain).connect(dest)
}

function playBass(ctx: AudioContext, dest: AudioNode, note: number, time: number, length: number) {
  const osc = ctx.createOscillator()
  osc.type = 'sine'
  osc.frequency.value = midiToHz(note)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0, time)
  gain.gain.linearRampToValueAtTime(0.35, time + 0.03)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + length)
  osc.connect(gain).connect(dest)
  osc.start(time)
  osc.stop(time + length + 0.05)
}

function playKick(ctx: AudioContext, dest: AudioNode, time: number) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.setValueAtTime(120, time)
  osc.frequency.exponentialRampToValueAtTime(45, time + 0.18)
  gain.gain.setValueAtTime(0.55, time)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.35)
  osc.connect(gain).connect(dest)
  osc.start(time)
  osc.stop(time + 0.4)
}

function playNoiseHit(
  ctx: AudioContext,
  dest: AudioNode,
  noise: AudioNode,
  time: number,
  type: BiquadFilterType,
  frequency: number,
  level: number,
  decay: number,
) {
  const filter = ctx.createBiquadFilter()
  filter.type = type
  filter.frequency.value = frequency
  const gain = ctx.createGain()
  // 예약한 시각 전까지 잡음이 새지 않게 닫아 둔다.
  gain.gain.value = 0
  gain.gain.setValueAtTime(level, time)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + decay)
  noise.connect(filter).connect(gain).connect(dest)
  window.setTimeout(() => {
    filter.disconnect()
    gain.disconnect()
  }, (time - ctx.currentTime + decay) * 1000 + 300)
}

export function createLofiChannel(ctx: AudioContext): Channel {
  const output = ctx.createGain()
  // 다른 소리와 같은 슬라이더 위치에서 비슷한 크기로 들리게 맞춘다.
  output.gain.value = 3.2

  // 전체를 살짝 먹먹하게 만들어 오래 들어도 피곤하지 않게 한다.
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = 3200
  tone.connect(output)

  const keys = ctx.createGain()
  keys.gain.value = 0.22
  keys.connect(tone)
  const drums = ctx.createGain()
  drums.gain.value = 0.35
  drums.connect(tone)

  const noise = createWhiteNoise(ctx)

  const vinyl = createCrackle(ctx, {
    minGapMs: 40,
    maxGapMs: 400,
    frequency: () => 3000 + Math.random() * 3000,
    q: 2,
    decay: () => 0.004 + Math.random() * 0.01,
    level: () => 0.006 + Math.random() * 0.012,
  })
  vinyl.output.connect(output)

  let step = 0 // 8분음표 단위
  const stepLength = BEAT / 2
  const stepsPerChord = 16 // 2마디

  const scheduler = createScheduler(ctx, (time) => {
    const chordIndex = Math.floor(step / stepsPerChord) % PROGRESSION.length
    const chord = PROGRESSION[chordIndex]
    const inBar = step % 8
    // 살짝 늦게 치는 스윙 느낌
    const swing = step % 2 === 1 ? stepLength * 0.12 : 0
    const t = time + swing

    if (step % stepsPerChord === 0) {
      chord.notes.forEach((note, i) => playKey(ctx, keys, note, t + i * 0.025, BEAT * 7.5, 0.5))
      playBass(ctx, keys, chord.root, t, BEAT * 3.5)
    }
    if (step % stepsPerChord === 8) {
      playBass(ctx, keys, chord.root + 7, t, BEAT * 1.5)
      if (Math.random() < 0.6) {
        const note = chord.notes[Math.floor(Math.random() * chord.notes.length)] + 12
        playKey(ctx, keys, note, t + BEAT, BEAT * 2, 0.28)
      }
    }

    if (inBar === 0 || inBar === 5) playKick(ctx, drums, t)
    if (inBar === 2 || inBar === 6) playNoiseHit(ctx, drums, noise, t, 'bandpass', 1800, 0.22, 0.18)
    if (step % 2 === 0 || Math.random() < 0.3) {
      playNoiseHit(ctx, drums, noise, t, 'highpass', 7000, 0.05 + Math.random() * 0.03, 0.05)
    }

    step += 1
    return stepLength
  })

  return {
    output,
    stop() {
      scheduler.stop()
      vinyl.stop()
      noise.stop()
    },
  }
}
