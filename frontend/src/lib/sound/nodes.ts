/** 소리를 만드는 데 쓰는 작은 부품들 */

export interface Channel {
  output: AudioNode
  stop(): void
}

export interface Stoppable {
  stop(): void
}

const NOISE_SECONDS = 4

function createLoopingBuffer(ctx: AudioContext, fill: (data: Float32Array) => void): AudioBufferSourceNode {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * NOISE_SECONDS, ctx.sampleRate)
  fill(buffer.getChannelData(0))
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.loop = true
  source.start()
  return source
}

export function createWhiteNoise(ctx: AudioContext): AudioBufferSourceNode {
  return createLoopingBuffer(ctx, (data) => {
    for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1
  })
}

export function createBrownNoise(ctx: AudioContext): AudioBufferSourceNode {
  return createLoopingBuffer(ctx, (data) => {
    let last = 0
    for (let i = 0; i < data.length; i += 1) {
      const white = Math.random() * 2 - 1
      last = (last + 0.02 * white) / 1.02
      data[i] = last * 3.5
    }
  })
}

/**
 * 오디오 시계 기준으로 일정을 미리 잡아 두는 스케줄러.
 * callback은 다음 호출까지 기다릴 시간(초)을 돌려준다.
 */
export function createScheduler(ctx: AudioContext, callback: (time: number) => number): Stoppable {
  let nextTime = ctx.currentTime + 0.1
  let stopped = false
  const lookAhead = 0.5

  const timer = window.setInterval(() => {
    if (stopped) return
    while (nextTime < ctx.currentTime + lookAhead) {
      const wait = callback(nextTime)
      nextTime += Math.max(0.01, wait)
    }
  }, 100)

  return {
    stop() {
      stopped = true
      window.clearInterval(timer)
    },
  }
}

interface CrackleOptions {
  minGapMs: number
  maxGapMs: number
  frequency: () => number
  q: number
  decay: () => number
  level: () => number
}

/** 빗방울, 레코드판 잡음처럼 짧게 툭툭 끊기는 소리 */
export function createCrackle(ctx: AudioContext, options: CrackleOptions): Channel {
  const output = ctx.createGain()
  const noise = createWhiteNoise(ctx)

  const scheduler = createScheduler(ctx, (time) => {
    const band = ctx.createBiquadFilter()
    band.type = 'bandpass'
    band.frequency.value = options.frequency()
    band.Q.value = options.q
    const env = ctx.createGain()
    const decay = options.decay()
    // 예약한 시각 전까지는 기본값 1이 적용되므로, 미리 0으로 닫아 두지 않으면 잡음이 그대로 새어 나온다.
    env.gain.value = 0
    env.gain.setValueAtTime(0, time)
    env.gain.linearRampToValueAtTime(options.level(), time + 0.002)
    env.gain.exponentialRampToValueAtTime(0.0001, time + decay)
    noise.connect(band).connect(env).connect(output)
    window.setTimeout(
      () => {
        band.disconnect()
        env.disconnect()
      },
      (time - ctx.currentTime + decay) * 1000 + 200,
    )
    const gap = options.minGapMs + Math.random() * (options.maxGapMs - options.minGapMs)
    return gap / 1000
  })

  return {
    output,
    stop() {
      scheduler.stop()
      noise.stop()
    },
  }
}
