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

/** Paul Kellet의 근사식으로 만든 핑크 노이즈 */
export function createPinkNoise(ctx: AudioContext): AudioBufferSourceNode {
  return createLoopingBuffer(ctx, (data) => {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0
    for (let i = 0; i < data.length; i += 1) {
      const white = Math.random() * 2 - 1
      b0 = 0.99886 * b0 + white * 0.0555179
      b1 = 0.99332 * b1 + white * 0.0750759
      b2 = 0.969 * b2 + white * 0.153852
      b3 = 0.8665 * b3 + white * 0.3104856
      b4 = 0.55 * b4 + white * 0.5329522
      b5 = -0.7616 * b5 - white * 0.016898
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11
      b6 = white * 0.115926
    }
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
  /** 0과 1 사이. 높을수록 소리가 몇 개씩 몰려서 난다. (장작이 연달아 튀는 느낌) */
  cluster?: number
  frequency: () => number
  q: number
  decay: () => number
  level: () => number
}

/** 빗방울, 장작 튀는 소리처럼 짧게 툭툭 끊기는 소리 */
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
    if (options.cluster && Math.random() < options.cluster) {
      return (8 + Math.random() * 45) / 1000
    }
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

/**
 * 소리 크기를 느리고 불규칙하게 흔든다. 일정하게 이어지는 잡음이 기계음처럼 들리지 않게 해 준다.
 * depth가 클수록 많이 흔들리고, speed(Hz)가 클수록 빨리 흔들린다.
 */
export function createWobble(ctx: AudioContext, target: AudioParam, depth: number, speed: number): Stoppable {
  const source = createBrownNoise(ctx)
  const smooth = ctx.createBiquadFilter()
  smooth.type = 'lowpass'
  smooth.frequency.value = speed
  const amount = ctx.createGain()
  amount.gain.value = depth
  source.connect(smooth).connect(amount).connect(target)
  return { stop: () => source.stop() }
}

