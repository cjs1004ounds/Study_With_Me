import { memo, useEffect, useId, useState, type CSSProperties, type ReactNode } from 'react'

import { DESKS, WALLPAPERS, type DecorId, type DeskId, type TimeOfDay, type WallpaperId, type Weather } from '../../lib/room'
import { TANGERINE, type BuddyMode, type RoomLook } from '../../lib/buddy'
import { NOTEBOOK_SHIFT } from '../../lib/stage'
import { BlobBody, BlobHands, CutoutBody } from './Buddy'
import StageSeat from './StageSeat'

/**
 * 브라우저에서 직접 그리는 공부방.
 *
 * 1600x900 좌표계로 그리고, 움직이는 부분은 작은 레이어로 나눠서
 * 화면이 커도 움직이는 영역만 다시 그리도록 했다.
 */

export interface LiveRoomProps {
  look: RoomLook
  mode: BuddyMode
  time: TimeOfDay
  weather: Weather
  wallpaper: WallpaperId
  desk: DeskId
  lampOn: boolean
  decor: DecorId[]
  /** 이번 집중 구간 진행률(0~1). 공책에 글씨가 이만큼 채워진다. */
  progress: number
  note?: string
  onToggleLamp?: () => void
  /** 작은 창처럼 작은 화면에서는 잔움직임을 줄인다. */
  compact?: boolean
  /** 목록의 미리보기처럼 움직이지 않는 그림으로 보여 줄 때 */
  still?: boolean
  label: string
}

const W = 1600
const H = 900

function Layer({
  x = 0,
  y = 0,
  w = W,
  h = H,
  className,
  style,
  children,
}: {
  x?: number
  y?: number
  w?: number
  h?: number
  className?: string
  style?: CSSProperties
  children: ReactNode
}) {
  return (
    <svg
      className={`room-layer ${className ?? ''}`}
      viewBox={`${x} ${y} ${w} ${h}`}
      preserveAspectRatio="none"
      style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%`, ...style }}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

/* 창문 유리 영역 */
const GLASS = { x: 172, y: 132, w: 416, h: 316 }

const SKY: Record<TimeOfDay, [string, string, string]> = {
  dawn: ['#3e4a7a', '#9a8db3', '#f2bca5'],
  morning: ['#94c3e8', '#c9e2f3', '#f4ecd8'],
  day: ['#5ba5df', '#a5d0f1', '#dceefb'],
  sunset: ['#5a5899', '#e28b72', '#ffc887'],
  night: ['#0d152d', '#1b2749', '#2f3c66'],
}

const OVERCAST: Record<TimeOfDay, [string, string, string]> = {
  dawn: ['#5b6277', '#8d91a2', '#b6b4bc'],
  morning: ['#8d98a6', '#b2bcc6', '#d2d8de'],
  day: ['#8592a1', '#adb8c3', '#cfd6dc'],
  sunset: ['#6e6879', '#a8949a', '#cdb3a8'],
  night: ['#111723', '#1d2533', '#2b3446'],
}

const HILLS: Record<TimeOfDay, [string, string]> = {
  dawn: ['#6b6687', '#4c4a68'],
  morning: ['#9db9a2', '#7f9d88'],
  day: ['#8db497', '#6f9a7c'],
  sunset: ['#8a6676', '#5e4659'],
  night: ['#1d2744', '#141c33'],
}

const SUN: Partial<Record<TimeOfDay, { x: number; y: number; r: number; color: string; glow: string }>> = {
  dawn: { x: 300, y: 430, r: 26, color: '#ffd6b8', glow: '#ffb59a' },
  morning: { x: 250, y: 215, r: 22, color: '#fff6d8', glow: '#fff1c2' },
  day: { x: 470, y: 175, r: 22, color: '#ffffff', glow: '#fff8de' },
  sunset: { x: 420, y: 392, r: 34, color: '#ffd08a', glow: '#ff9a62' },
}

const STARS = [
  [196, 160, 1.6], [236, 214, 1.2], [282, 150, 1.4], [330, 236, 1], [352, 172, 1.8], [412, 156, 1.1],
  [446, 226, 1.3], [520, 150, 1.6], [560, 210, 1], [214, 290, 1.1], [300, 318, 1.4], [468, 300, 1.2],
  [540, 280, 1.5], [258, 252, 0.9], [404, 270, 1],
] as const

function seeded(count: number, seed: number) {
  let value = seed
  return Array.from({ length: count }, () => {
    value = (value * 16807) % 2147483647
    return (value - 1) / 2147483646
  })
}

const RAIN = seeded(401, 11)
const SNOW = seeded(80, 29)

/* ---------- 창밖 ---------- */

const RAIN_SHEETS = [
  // 멀리서 가늘게 내리는 비, 중간, 창 바로 앞의 굵은 비
  { count: 110, length: 13, width: 0.8, opacity: 0.22, duration: 1.15, offset: 0 },
  { count: 64, length: 26, width: 1.1, opacity: 0.34, duration: 0.82, offset: 31 },
  { count: 26, length: 44, width: 1.7, opacity: 0.46, duration: 0.6, offset: 57 },
] as const
const RAIN_SLANT = 0.22

/**
 * 빗줄기. 겹마다 한 번만 그려 두고 통째로 움직여서, 줄이 많아도 화면이 끊기지 않는다.
 * 같은 줄을 한 칸 위에 하나 더 그려 두었기 때문에 창 높이만큼 내려오면 처음 모습과 겹쳐서 매끄럽게 이어진다.
 */
const RainSheets = memo(function RainSheets({ compact }: { compact?: boolean }) {
  const { x, y, w, h } = GLASS
  const shift = h * RAIN_SLANT
  const sheetWidth = w + shift

  return (
    <div
      className="rain-glass"
      style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%`, width: `${(w / W) * 100}%`, height: `${(h / H) * 100}%` }}
      aria-hidden="true"
    >
      {RAIN_SHEETS.map((sheet, layer) => {
        const count = compact ? Math.ceil(sheet.count / 3) : sheet.count
        return (
          <svg
            key={layer}
            className="rain-sheet"
            viewBox={`0 0 ${sheetWidth} ${h * 2}`}
            preserveAspectRatio="none"
            stroke="#e8f0f8"
            strokeWidth={sheet.width}
            strokeOpacity={sheet.opacity}
            strokeLinecap="round"
            style={{
              width: `${(sheetWidth / w) * 100}%`,
              animationDuration: `${sheet.duration}s`,
              ['--rain-x' as string]: `${(-shift / sheetWidth) * 100}%`,
            }}
          >
            {Array.from({ length: count }, (_, index) => {
              const px = RAIN[(index * 3 + sheet.offset) % RAIN.length] * sheetWidth
              const py = RAIN[(index * 7 + sheet.offset + 5) % RAIN.length] * h
              const length = sheet.length * (0.75 + RAIN[(index + sheet.offset) % RAIN.length] * 0.5)
              return [0, 1].map((copy) => (
                <line
                  key={`${index}-${copy}`}
                  x1={px + copy * shift}
                  y1={py + (1 - copy) * h}
                  x2={px + copy * shift - length * RAIN_SLANT}
                  y2={py + (1 - copy) * h + length}
                />
              ))
            })}
          </svg>
        )
      })}
    </div>
  )
})

const Rain = memo(function Rain({ uid, compact }: { uid: string; compact?: boolean }) {
  const { x, y, w, h } = GLASS
  const g = (name: string) => `${uid}-${name}`

  return (
    <g className="sky-rain">
      <defs>
        <linearGradient id={g('mist')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#dfe7f0" stopOpacity="0.04" />
          <stop offset="0.65" stopColor="#dfe7f0" stopOpacity="0.1" />
          <stop offset="1" stopColor="#dfe7f0" stopOpacity="0.3" />
        </linearGradient>
        <linearGradient id={g('trail')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2f6fa" stopOpacity="0" />
          <stop offset="1" stopColor="#f2f6fa" stopOpacity="0.42" />
        </linearGradient>
      </defs>

      {/* 비 때문에 뿌옇게 보이는 먼 풍경 */}
      <rect x={x} y={y} width={w} height={h} fill={`url(#${g('mist')})`} />

      {/* 창턱에 튀는 빗물 */}
      {!compact &&
        RAIN.slice(40, 52).map((value, index) => (
          <ellipse
            key={index}
            className="rain-splash"
            cx={x + 14 + value * (w - 28)}
            cy={y + h - 3}
            rx="7"
            ry="2.2"
            fill="none"
            stroke="#eef3f8"
            strokeWidth="1"
            style={{ animationDuration: `${0.9 + (index % 4) * 0.25}s`, animationDelay: `${-RAIN[(index + 9) % RAIN.length] * 1.6}s` }}
          />
        ))}

      {/* 유리에 맺혀서 가만히 있는 작은 물방울 */}
      {RAIN.slice(0, compact ? 10 : 34).map((value, index) => {
        const cx = x + 8 + value * (w - 16)
        const cy = y + 10 + RAIN[(index * 5 + 13) % RAIN.length] * (h - 24)
        const r = 1.1 + RAIN[(index * 11 + 3) % RAIN.length] * 1.9
        return (
          <g key={index} opacity={0.34 + (index % 3) * 0.1}>
            <ellipse cx={cx} cy={cy} rx={r} ry={r * 1.25} fill="#f2f6fa" />
            <circle cx={cx - r * 0.3} cy={cy - r * 0.45} r={r * 0.32} fill="#fff" />
          </g>
        )
      })}

      {/* 맺혀 있다가 꼬리를 남기며 흘러내리는 물방울 */}
      {RAIN.slice(60, compact ? 64 : 72).map((value, index) => {
        const cx = x + 14 + value * (w - 28)
        const cy = y + 16 + ((index * 67) % (h - 150))
        const run = 70 + (index % 4) * 26
        return (
          <g
            key={index}
            className="rain-runner"
            style={{ animationDuration: `${6.5 + index * 0.9}s`, animationDelay: `${-index * 1.7}s`, ['--run' as string]: `${run}px` }}
          >
            <rect x={cx - 1} y={cy - run * 0.55} width="2" height={run * 0.55} rx="1" fill={`url(#${g('trail')})`} />
            <ellipse cx={cx} cy={cy} rx="2.8" ry="3.8" fill="#f2f6fa" opacity="0.62" />
            <circle cx={cx - 0.9} cy={cy - 1.5} r="0.9" fill="#fff" />
          </g>
        )
      })}
    </g>
  )
})

const Sky = memo(function Sky({ uid, time, weather, compact }: { uid: string; time: TimeOfDay; weather: Weather; compact?: boolean }) {
  const grey = weather !== 'clear'
  const [top, mid, bottom] = (grey ? OVERCAST : SKY)[time]
  const [hillFar, hillNear] = HILLS[time]
  const sun = !grey ? SUN[time] : undefined
  const night = time === 'night'
  const g = (name: string) => `${uid}-${name}`
  const { x, y, w, h } = GLASS

  return (
    <Layer x={x} y={y} w={w} h={h} className="room-sky">
      <defs>
        <linearGradient id={g('sky')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} />
          <stop offset="0.6" stopColor={mid} />
          <stop offset="1" stopColor={bottom} />
        </linearGradient>
        <radialGradient id={g('sun')}>
          <stop offset="0" stopColor={sun?.glow ?? '#fff'} stopOpacity="0.85" />
          <stop offset="1" stopColor={sun?.glow ?? '#fff'} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={g('moon')}>
          <stop offset="0" stopColor="#f6eccb" stopOpacity="0.5" />
          <stop offset="1" stopColor="#f6eccb" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x={x} y={y} width={w} height={h} fill={`url(#${g('sky')})`} />

      {night && !grey && (
        <g className="sky-stars">
          {STARS.map(([sx, sy, r], index) => (
            <circle key={index} cx={sx} cy={sy} r={r} fill="#fff8e1" style={{ animationDelay: `${-index * 0.7}s` }} />
          ))}
        </g>
      )}
      {time === 'dawn' && !grey && (
        <g opacity="0.5">
          {STARS.slice(0, 6).map(([sx, sy, r], index) => (
            <circle key={index} cx={sx} cy={sy} r={r * 0.8} fill="#fff8e1" />
          ))}
        </g>
      )}

      {sun && (
        <g>
          <circle cx={sun.x} cy={sun.y} r={sun.r * 4} fill={`url(#${g('sun')})`} />
          <circle cx={sun.x} cy={sun.y} r={sun.r} fill={sun.color} />
        </g>
      )}
      {night && !grey && (
        <g>
          <circle cx="478" cy="196" r="90" fill={`url(#${g('moon')})`} />
          <circle cx="478" cy="196" r="24" fill="#f7efd2" />
          <circle cx="490" cy="188" r="21" fill={top} opacity="0.92" />
        </g>
      )}

      {/* 구름 */}
      {!compact && (!night || grey) && (
        <g className={`sky-clouds ${grey ? 'is-grey' : ''}`} opacity={night ? 0.18 : grey ? 0.55 : 0.85}>
          {[
            { cy: 190, s: 1, d: 140, delay: -30 },
            { cy: 250, s: 0.7, d: 190, delay: -120 },
            { cy: 160, s: 0.55, d: 230, delay: -60 },
          ].map((cloud, index) => (
            <g key={index} className="sky-cloud" style={{ animationDuration: `${cloud.d}s`, animationDelay: `${cloud.delay}s` }}>
              <g transform={`translate(${x} ${cloud.cy}) scale(${cloud.s})`}>
                <path
                  d="M-40 0 a26 26 0 0 1 30 -22 a34 34 0 0 1 60 -6 a24 24 0 0 1 36 12 a18 18 0 0 1 4 34 h-120 a18 18 0 0 1 -10 -18 z"
                  fill={grey ? '#e3e6ea' : '#ffffff'}
                />
              </g>
            </g>
          ))}
        </g>
      )}

      {/* 먼 산과 동네 */}
      <path d={`M${x} ${y + h - 70} q 70 -40 140 -18 t 140 -12 t 136 10 V${y + h} H${x} z`} fill={hillFar} />
      <g fill={hillNear}>
        <path d={`M${x} ${y + h - 30} h40 v-26 l18 -14 l18 14 v26 h22 v-52 h46 v52 h18 v-34 h38 v34 h30 v-64 h52 v64 h24 v-28 l16 -12 l16 12 v28 h96 V${y + h} H${x} z`} />
      </g>
      {(night || time === 'dawn') && (
        <g className="sky-windows" fill="#ffd98c">
          {[
            [290, 410], [302, 410], [290, 424], [430, 398], [444, 398], [430, 414], [458, 414], [346, 418], [520, 426],
          ].map(([wx, wy], index) => (
            <rect key={index} x={wx} y={wy} width="6" height="6" rx="1" opacity={index % 3 === 0 ? 0.55 : 0.9} />
          ))}
        </g>
      )}

      {weather === 'rain' && <Rain uid={uid} compact={compact} />}

      {weather === 'snow' && (
        <g className="sky-snow">
          {SNOW.slice(0, compact ? 30 : 70).map((value, index) => (
            <circle
              key={index}
              cx={x + value * w}
              cy={y - 10}
              r={1.4 + (index % 4) * 0.7}
              fill="#ffffff"
              opacity={0.65 + (index % 3) * 0.12}
              style={{ animationDuration: `${7 + SNOW[(index + 5) % SNOW.length] * 7}s`, animationDelay: `${-SNOW[(index + 2) % SNOW.length] * 14}s` }}
            />
          ))}
        </g>
      )}
    </Layer>
  )
})

/* ---------- 벽 ---------- */

const WIRE_A = [[40, 60], [420, 140], [800, 84]] as const
const WIRE_B = [[800, 84], [1180, 28], [1560, 70]] as const
const LIGHTS_WIRE = `M${WIRE_A[0].join(' ')} Q${WIRE_A[1].join(' ')} ${WIRE_A[2].join(' ')} Q${WIRE_B[1].join(' ')} ${WIRE_B[2].join(' ')}`

const Wall = memo(function Wall({ uid, wallpaper, decor, date }: { uid: string; wallpaper: WallpaperId; decor: Set<DecorId>; date: string }) {
  const paper = WALLPAPERS.find((item) => item.id === wallpaper) ?? WALLPAPERS[0]
  const g = (name: string) => `${uid}-${name}`
  const [month, day] = date.split('-')
  const { x, y, w, h } = GLASS
  return (
    <Layer className="room-wall">
      <defs>
        <linearGradient id={g('wall')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={paper.top} />
          <stop offset="1" stopColor={paper.bottom} />
        </linearGradient>
        <pattern id={g('paper')} width="36" height="36" patternUnits="userSpaceOnUse">
          <path d="M18 0 V36" stroke="#000" strokeOpacity="0.025" strokeWidth="14" />
        </pattern>
        <linearGradient id={g('frame')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6efe4" />
          <stop offset="1" stopColor="#e6dccd" />
        </linearGradient>
        <linearGradient id={g('curtain')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e9e1d3" />
          <stop offset="0.5" stopColor="#f7f1e7" />
          <stop offset="1" stopColor="#ddd2c1" />
        </linearGradient>
        <linearGradient id={g('shelf')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c8996c" />
          <stop offset="1" stopColor="#a5754d" />
        </linearGradient>
      </defs>

      <path d={`M0 0 H${W} V${H} H0 Z M${x} ${y} h${w} v${h} h${-w} Z`} fill={`url(#${g('wall')})`} fillRule="evenodd" />
      <path d={`M0 0 H${W} V${H} H0 Z M${x} ${y} h${w} v${h} h${-w} Z`} fill={`url(#${g('paper')})`} fillRule="evenodd" />

      {/* 창틀 */}
      <g>
        <rect x="146" y="106" width="468" height="368" rx="6" fill="#000" opacity="0.08" transform="translate(6 8)" />
        <path d={`M150 110 h460 v360 h-460 z M${x} ${y} v${h} h${w} v${-h} z`} fill={`url(#${g('frame')})`} fillRule="evenodd" />
        <rect x={x} y={y} width={w} height="8" fill="#000" opacity="0.07" />
        <rect x="374" y={y} width="12" height={h} fill={`url(#${g('frame')})`} />
        <rect x={x} y="284" width={w} height="12" fill={`url(#${g('frame')})`} />
        <rect x="124" y="466" width="512" height="22" rx="4" fill="#efe6d8" />
        <rect x="124" y="484" width="512" height="10" rx="3" fill="#000" opacity="0.08" />
      </g>

      {/* 커튼 */}
      <g>
        <path d="M92 86 h104 c-8 120 6 260 -16 410 c-30 4 -62 4 -92 -2 c10 -150 -4 -280 4 -408 z" fill={`url(#${g('curtain')})`} />
        <path d="M120 96 c-4 120 6 250 -4 392 M152 96 c4 120 -8 250 4 394" stroke="#cfc3b0" strokeWidth="3" fill="none" opacity="0.6" />
        <path d="M564 86 h104 c8 128 -6 258 4 408 c-30 6 -62 6 -92 2 c-22 -150 -8 -290 -16 -410 z" fill={`url(#${g('curtain')})`} />
        <path d="M608 96 c-4 120 8 250 -4 394 M640 96 c4 120 -6 250 4 392" stroke="#cfc3b0" strokeWidth="3" fill="none" opacity="0.6" />
        <rect x="70" y="76" width="620" height="12" rx="6" fill="#8b6a50" />
        <circle cx="70" cy="82" r="11" fill="#7a5b43" />
        <circle cx="690" cy="82" r="11" fill="#7a5b43" />
      </g>

      {/* 벽시계 */}
      {decor.has('clock') && (
        <g>
          <circle cx="1014" cy="206" r="62" fill="#000" opacity="0.1" />
          <circle cx="1010" cy="200" r="60" fill="#6f5643" />
          <circle cx="1010" cy="200" r="52" fill="#fbf7ef" />
          {Array.from({ length: 12 }, (_, index) => {
            const angle = (index / 12) * Math.PI * 2
            const long = index % 3 === 0
            return (
              <line
                key={index}
                x1={1010 + Math.sin(angle) * (long ? 40 : 43)}
                y1={200 - Math.cos(angle) * (long ? 40 : 43)}
                x2={1010 + Math.sin(angle) * 47}
                y2={200 - Math.cos(angle) * 47}
                stroke="#4a3b31"
                strokeWidth={long ? 3.5 : 2}
                strokeLinecap="round"
              />
            )
          })}
        </g>
      )}

      {/* 달력 */}
      <g>
        <rect x="1094" y="148" width="92" height="104" rx="6" fill="#000" opacity="0.08" transform="translate(4 5)" />
        <rect x="1094" y="148" width="92" height="104" rx="6" fill="#fffdf8" />
        <path d="M1094 154 a6 6 0 0 1 6 -6 h80 a6 6 0 0 1 6 6 v24 h-92 z" fill="#d9654f" />
        <circle cx="1116" cy="148" r="4" fill="#5a4a3e" />
        <circle cx="1164" cy="148" r="4" fill="#5a4a3e" />
        <text x="1140" y="171" textAnchor="middle" className="room-cal-month">
          {Number(month)}월
        </text>
        <text x="1140" y="231" textAnchor="middle" className="room-cal-day">
          {Number(day)}
        </text>
      </g>

      {/* 풍경 액자 */}
      {decor.has('frame') && (
        <g>
          <rect x="1236" y="118" width="138" height="112" rx="4" fill="#000" opacity="0.1" transform="translate(5 6)" />
          <rect x="1236" y="118" width="138" height="112" rx="4" fill="#8a6447" />
          <rect x="1248" y="130" width="114" height="88" fill="#f4ead8" />
          <rect x="1256" y="138" width="98" height="72" fill="#cfe3e4" />
          <circle cx="1328" cy="158" r="9" fill="#f6c46b" />
          <path d="M1256 192 l26 -26 l20 18 l18 -20 l34 30 v16 h-98 z" fill="#86a98b" />
          <path d="M1256 200 q30 -12 60 -2 t38 -4 v16 h-98 z" fill="#6d9178" />
        </g>
      )}

      {/* 선반 */}
      <g>
        <rect x="1010" y="344" width="440" height="16" rx="3" fill={`url(#${g('shelf')})`} />
        <rect x="1010" y="358" width="440" height="8" fill="#000" opacity="0.1" />
        <path d="M1050 360 v26 h18 z M1410 360 v26 h-18 z" fill="#8f6544" />
        {[
          [1032, 74, 22, '#b8563f'],
          [1056, 88, 26, '#6f9a78'],
          [1084, 80, 20, '#e0b04a'],
          [1106, 92, 24, '#58719c'],
          [1132, 70, 18, '#c7a2b4'],
        ].map(([bx, bh, bw, color], index) => (
          <g key={index}>
            <rect x={bx as number} y={344 - (bh as number)} width={bw as number} height={bh as number} rx="2" fill={color as string} />
            <rect x={bx as number} y={344 - (bh as number) + 12} width={bw as number} height="4" fill="#fff" opacity="0.25" />
          </g>
        ))}
        <g transform="rotate(14 1170 344)">
          <rect x="1156" y="268" width="22" height="76" rx="2" fill="#8c6c99" />
        </g>
        {/* 작은 선인장 */}
        <path d="M1398 344 h34 l-4 -28 h-26 z" fill="#c7795a" />
        <rect x="1408" y="282" width="14" height="36" rx="7" fill="#6e9a6f" />
        <rect x="1398" y="294" width="9" height="16" rx="4.5" fill="#6e9a6f" />
      </g>

      {decor.has('globe') && (
        <g>
          <path d="M1222 344 h44 l-8 -10 h-28 z" fill="#5d4636" />
          <path d="M1244 334 v-10" stroke="#5d4636" strokeWidth="4" />
          <circle cx="1244" cy="296" r="30" fill="#7fb1cf" />
          <path d="M1226 284 q10 -10 22 -4 q4 10 -6 14 q-10 2 -10 12 q-8 -8 -6 -22z M1252 300 q12 -4 16 6 q-4 12 -14 10z" fill="#8fbd85" />
          <path d="M1210 296 a34 34 0 0 1 68 0" stroke="#b08a5a" strokeWidth="4" fill="none" />
        </g>
      )}

      {decor.has('radio') && (
        <g>
          <path d="M1308 288 l-16 -30" stroke="#6b5a4d" strokeWidth="3" strokeLinecap="round" />
          <rect x="1290" y="290" width="84" height="54" rx="10" fill="#d97d5c" />
          <circle cx="1314" cy="317" r="14" fill="#f1e2cc" />
          <circle cx="1314" cy="317" r="9" fill="none" stroke="#c9b59a" strokeWidth="2" />
          <rect x="1336" y="304" width="26" height="8" rx="3" fill="#f1e2cc" />
          <circle cx="1342" cy="327" r="4" fill="#f1e2cc" />
          <circle cx="1356" cy="327" r="4" fill="#f1e2cc" />
        </g>
      )}

      {decor.has('lights') && (
        <path d={LIGHTS_WIRE} stroke="#5a4a3e" strokeWidth="2.5" fill="none" opacity="0.7" />
      )}
    </Layer>
  )
})

/* ---------- 책상 ---------- */

const NOTEBOOK = { top: 674, bottom: 770, leftTop: 612, leftBottom: 590, rightTop: 988, rightBottom: 1010, spine: 800 }

function notebookEdge(yPos: number, side: 'left' | 'right') {
  const t = (yPos - NOTEBOOK.top) / (NOTEBOOK.bottom - NOTEBOOK.top)
  return side === 'left'
    ? NOTEBOOK.leftTop + (NOTEBOOK.leftBottom - NOTEBOOK.leftTop) * t
    : NOTEBOOK.rightTop + (NOTEBOOK.rightBottom - NOTEBOOK.rightTop) * t
}

const NOTE_LINES = [688, 702, 716, 730, 744, 758]

const Desk = memo(function Desk({
  uid,
  desk,
  decor,
  noteShift,
}: {
  uid: string
  desk: DeskId
  decor: Set<DecorId>
  /** 공책을 캐릭터 쪽으로 당기는 거리 */
  noteShift: number
}) {
  const wood = DESKS.find((item) => item.id === desk) ?? DESKS[0]
  const g = (name: string) => `${uid}-${name}`
  const n = NOTEBOOK
  return (
    <Layer y={330} h={570} className="room-desk">
      <defs>
        <linearGradient id={g('desk')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={wood.grain} />
          <stop offset="1" stopColor={wood.top} />
        </linearGradient>
        <linearGradient id={g('front')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={wood.front} />
          <stop offset="1" stopColor="#3a271b" stopOpacity="0.9" />
        </linearGradient>
        <linearGradient id={g('mug')} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#efe7dc" />
          <stop offset="0.4" stopColor="#fbf7f1" />
          <stop offset="1" stopColor="#ddd2c4" />
        </linearGradient>
        <linearGradient id={g('note-paper')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f6f2ea" />
          <stop offset="1" stopColor="#fffdf8" />
        </linearGradient>
        <linearGradient id={g('lamp')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4f7d60" />
          <stop offset="1" stopColor="#36573f" />
        </linearGradient>
      </defs>

      {/* 상판 */}
      <rect x="0" y="640" width={W} height="152" fill={`url(#${g('desk')})`} />
      <g stroke={wood.grain} strokeWidth="2" fill="none" opacity="0.45">
        <path d="M0 668 C 300 662 520 676 820 668 S 1300 660 1600 670" />
        <path d="M0 712 C 260 706 600 720 900 712 S 1360 704 1600 716" />
        <path d="M0 754 C 340 748 640 762 980 752 S 1400 746 1600 758" />
      </g>
      <rect x="0" y="640" width={W} height="6" fill="#000" opacity="0.16" />
      <ellipse cx="800" cy="648" rx="230" ry="16" fill="#2a1a10" opacity="0.18" />
      <rect x="0" y="792" width={W} height="16" fill={wood.edge} />
      <rect x="0" y="808" width={W} height="92" fill={`url(#${g('front')})`} />
      <rect x="560" y="826" width="480" height="62" rx="6" fill="#000" opacity="0.12" />
      <rect x="760" y="850" width="80" height="10" rx="5" fill={wood.edge} opacity="0.8" />

      {/* 화분 */}
      {decor.has('plant') && (
        <g>
          <ellipse cx="148" cy="716" rx="56" ry="10" fill="#000" opacity="0.15" />
          <path d="M100 640 h96 l-10 76 h-76 z" fill="#c98762" />
          <rect x="96" y="632" width="104" height="16" rx="4" fill="#d9997a" />
        </g>
      )}

      {/* 머그컵 */}
      <g>
        <ellipse cx="520" cy="704" rx="48" ry="9" fill="#000" opacity="0.18" />
        <path d="M556 640 c30 0 34 46 0 48" stroke="#ece3d6" strokeWidth="11" fill="none" />
        <path d="M478 628 h84 v62 a14 14 0 0 1 -14 14 h-56 a14 14 0 0 1 -14 -14 z" fill={`url(#${g('mug')})`} />
        <ellipse cx="520" cy="628" rx="42" ry="8" fill="#6b4a33" />
        <ellipse cx="520" cy="628" rx="42" ry="8" fill="none" stroke="#f3ece2" strokeWidth="3" />
        <rect x="478" y="652" width="84" height="10" fill="#5f8f6c" />
      </g>

      {/* 공책 */}
      <g transform={`translate(0 ${-noteShift})`}>
        <path d={`M${n.leftTop - 4} ${n.top + 6} L${n.rightTop + 4} ${n.top + 6} L${n.rightBottom + 6} ${n.bottom + 8} L${n.leftBottom - 6} ${n.bottom + 8} Z`} fill="#000" opacity="0.14" />
        <path d={`M${n.leftTop} ${n.top} L${n.rightTop} ${n.top} L${n.rightBottom} ${n.bottom} L${n.leftBottom} ${n.bottom} Z`} fill={`url(#${g('note-paper')})`} />
        <path d={`M${n.spine} ${n.top} L${n.spine} ${n.bottom}`} stroke="#d9cdbb" strokeWidth="3" />
        <path d={`M${n.spine - 14} ${n.top} L${n.spine - 16} ${n.bottom}`} stroke="#000" strokeOpacity="0.04" strokeWidth="24" />
        {NOTE_LINES.map((lineY) => (
          <g key={lineY} stroke="#c8d8e4" strokeWidth="1.4">
            <line x1={notebookEdge(lineY, 'left') + 10} y1={lineY} x2={n.spine - 10} y2={lineY} />
            <line x1={n.spine + 10} y1={lineY} x2={notebookEdge(lineY, 'right') - 10} y2={lineY} />
          </g>
        ))}
        <line x1={notebookEdge(674, 'left') + 26} y1="676" x2={notebookEdge(770, 'left') + 26} y2="768" stroke="#eab3ab" strokeWidth="1.4" />
      </g>

      {/* 뒤집어 둔 휴대폰 */}
      {decor.has('phone') && (
        <g>
          <path d="M1052 742 l92 -6 l10 26 l-94 7 z" fill="#000" opacity="0.18" transform="translate(3 4)" />
          <path d="M1052 742 l92 -6 l10 26 l-94 7 z" fill="#c9c0d6" />
          <circle cx="1066" cy="746" r="4" fill="#3d3a44" />
          <circle cx="1078" cy="745" r="3" fill="#3d3a44" />
        </g>
      )}

      {/* 창틀 위 캔들 */}
      {decor.has('candle') && (
        <g>
          <ellipse cx="468" cy="466" rx="30" ry="5" fill="#000" opacity="0.14" />
          <rect x="440" y="412" width="56" height="54" rx="9" fill="#f3e6cf" opacity="0.94" />
          <rect x="440" y="432" width="56" height="34" rx="8" fill="#e9c9a3" />
          <rect x="447" y="440" width="42" height="12" rx="3" fill="#fbf4e6" />
          <path d="M468 412 v-7" stroke="#3a2e26" strokeWidth="2.5" />
        </g>
      )}

      {/* 스탠드 */}
      <g>
        <ellipse cx="1330" cy="704" rx="84" ry="14" fill="#000" opacity="0.2" />
        <path d="M1258 694 a72 18 0 0 1 144 0 v6 a72 14 0 0 1 -144 0 z" fill="#3f3530" />
        <path d="M1330 690 L1262 470" stroke="#4a3f39" strokeWidth="13" strokeLinecap="round" />
        <path d="M1262 470 L1150 404" stroke="#4a3f39" strokeWidth="11" strokeLinecap="round" />
        <circle cx="1262" cy="470" r="11" fill="#5b4f48" />
        <circle cx="1330" cy="690" r="10" fill="#5b4f48" />
        <path d="M1182 360 L1098 380 L1080 452 L1196 420 Z" fill={`url(#${g('lamp')})`} />
        <path d="M1080 452 L1196 420" stroke="#2a3f2f" strokeWidth="6" strokeLinecap="round" />
      </g>
    </Layer>
  )
})

/* ---------- 움직이는 소품 ---------- */

function Plant() {
  return (
    <Layer x={40} y={480} w={220} h={180} className="room-plant">
      <g className="plant-sway">
        <circle cx="148" cy="636" r="150" fill="none" />
        <path d="M148 636 C 120 590 90 560 60 552 C 84 586 110 606 146 636" fill="#6f9e6c" />
        <path d="M148 636 C 140 580 150 540 176 508 C 182 552 170 596 150 636" fill="#5d8f5d" />
        <path d="M150 636 C 180 600 214 584 240 584 C 222 612 190 628 152 638" fill="#7fae78" />
        <path d="M146 636 C 126 610 110 576 112 536 C 136 566 146 600 148 636" fill="#4f8053" />
      </g>
    </Layer>
  )
}

function Steam() {
  return (
    <Layer x={480} y={520} w={80} h={110} className="room-steam">
      {[0, 1, 2].map((index) => (
        <path
          key={index}
          d={`M${500 + index * 16} 620 c -10 -16 10 -26 0 -44 s 10 -28 0 -46`}
          stroke="#fffaf2"
          strokeWidth="4"
          strokeLinecap="round"
          fill="none"
          style={{ animationDelay: `${-index * 1.2}s` }}
        />
      ))}
    </Layer>
  )
}

function CandleFlame() {
  return (
    <Layer x={438} y={362} w={60} h={50} className="room-candle">
      <g className="candle-flame">
        <ellipse cx="468" cy="392" rx="22" ry="22" fill="#ffc46b" opacity="0.25" />
        <path d="M468 404 c -9 -4 -9 -16 0 -30 c 9 14 9 26 0 30 z" fill="#ffcf66" />
        <path d="M468 403 c -4 -2 -4 -8 0 -14 c 4 6 4 12 0 14 z" fill="#fff4cf" />
      </g>
    </Layer>
  )
}

function Cat() {
  return (
    <Layer x={280} y={590} w={190} h={130} className="room-cat">
      <ellipse cx="380" cy="708" rx="92" ry="12" fill="#000" opacity="0.18" />
      <g className="cat-breathe">
        <path d="M300 700 c -8 -50 30 -86 86 -86 c 54 0 84 34 80 76 c -2 14 -10 18 -24 18 h-124 c -10 0 -16 -2 -18 -8 z" fill="#8f857c" />
        <path d="M330 640 c 20 -8 40 -10 60 -8 M318 664 c 24 -10 54 -12 80 -8 M316 688 c 26 -8 56 -10 86 -6" stroke="#6f655d" strokeWidth="7" strokeLinecap="round" fill="none" opacity="0.6" />
        <path d="M410 700 c 6 -20 30 -28 52 -14" stroke="#f1e8dc" strokeWidth="0" fill="none" />
        {/* 머리 */}
        <g>
          <path d="M398 640 l8 -30 l18 22 z M444 636 l10 -28 l10 30 z" fill="#8f857c" />
          <path d="M404 636 l4 -16 l9 11 z M448 632 l5 -15 l5 16 z" fill="#d9a7a0" />
          <ellipse cx="432" cy="664" rx="44" ry="36" fill="#9a9087" />
          <path d="M412 662 q6 5 12 0 M440 662 q6 5 12 0" stroke="#3b332e" strokeWidth="3" strokeLinecap="round" fill="none" />
          <path d="M428 674 l4 3 l4 -3" stroke="#3b332e" strokeWidth="2.5" strokeLinecap="round" fill="none" />
          <ellipse cx="410" cy="676" rx="8" ry="4" fill="#e3a49b" opacity="0.6" />
          <ellipse cx="456" cy="676" rx="8" ry="4" fill="#e3a49b" opacity="0.6" />
        </g>
        <ellipse cx="400" cy="700" rx="24" ry="9" fill="#f1e8dc" />
      </g>
      <g className="cat-tail">
        <circle cx="302" cy="698" r="50" fill="none" />
        <path d="M304 698 c -22 2 -24 -24 -4 -30" stroke="#8f857c" strokeWidth="14" strokeLinecap="round" fill="none" />
      </g>
      <text x="470" y="620" className="cat-z">z</text>
    </Layer>
  )
}

function StringLights({ on }: { on: boolean }) {
  // 전선(두 개의 2차 곡선)을 따라 전구를 단다.
  const bulbs = Array.from({ length: 18 }, (_, index) => {
    const t = (index + 0.5) / 18
    const [p0, p1, p2] = t < 0.5 ? WIRE_A : WIRE_B
    const u = t < 0.5 ? t * 2 : t * 2 - 1
    const bx = (1 - u) ** 2 * p0[0] + 2 * (1 - u) * u * p1[0] + u ** 2 * p2[0]
    const by = (1 - u) ** 2 * p0[1] + 2 * (1 - u) * u * p1[1] + u ** 2 * p2[1]
    return [bx, by + 4] as const
  })
  const colors = ['#ffd27a', '#ffb4a2', '#bfe3c0', '#fff1c4']
  return (
    <Layer y={20} h={160} className={`room-lights ${on ? 'is-on' : ''}`}>
      {bulbs.map(([bx, by], index) => (
        <g key={index} style={{ animationDelay: `${-index * 0.37}s` }}>
          <circle cx={bx} cy={by + 10} r="16" fill={colors[index % 4]} className="bulb-glow" />
          <path d={`M${bx - 3} ${by - 2} h6 v6 h-6 z`} fill="#5a4a3e" />
          <ellipse cx={bx} cy={by + 10} rx="6" ry="8" fill={colors[index % 4]} className="bulb" />
        </g>
      ))}
    </Layer>
  )
}

function ClockHands({ now }: { now: Date }) {
  const minutes = now.getMinutes() + now.getSeconds() / 60
  const hours = (now.getHours() % 12) + minutes / 60
  return (
    <Layer x={950} y={140} w={120} h={120} className="room-clock">
      <line x1="1010" y1="200" x2="1010" y2="172" stroke="#3b2f28" strokeWidth="5" strokeLinecap="round" transform={`rotate(${hours * 30} 1010 200)`} />
      <line x1="1010" y1="200" x2="1010" y2="160" stroke="#3b2f28" strokeWidth="3.5" strokeLinecap="round" transform={`rotate(${minutes * 6} 1010 200)`} />
      <g className="clock-second" style={{ animationDelay: `${-now.getSeconds()}s` }}>
        <circle cx="1010" cy="200" r="46" fill="none" />
        <line x1="1010" y1="210" x2="1010" y2="158" stroke="#d0573f" strokeWidth="1.8" strokeLinecap="round" />
      </g>
      <circle cx="1010" cy="200" r="4" fill="#3b2f28" />
    </Layer>
  )
}

/** 손글씨처럼 보이는 줄 하나를 만든다. 단어마다 펜을 떼고, 글자 높이가 조금씩 다르다. */
function handwritingPath(x1: number, x2: number, baseY: number, seed: number): string {
  const rand = seeded(64, seed * 97 + 13)
  let k = 0
  const next = () => rand[k++ % rand.length]
  let x = x1
  let d = ''
  while (x < x2 - 10) {
    const wordLength = Math.min(x2 - x, 16 + next() * 34)
    d += ` M${x.toFixed(1)} ${(baseY + (next() - 0.5) * 1.2).toFixed(1)}`
    let cx = x
    while (cx < x + wordLength - 4) {
      const step = 4 + next() * 4
      const up = 2 + next() * 3.5
      d += ` q${(step / 2).toFixed(1)} ${(-up).toFixed(1)} ${step.toFixed(1)} ${((next() - 0.5) * 1.4).toFixed(1)}`
      cx += step
    }
    x = cx + 7 + next() * 6
  }
  return d.trim()
}

/** 집중한 만큼 공책에 글씨가 채워진다. */
function Writing({ progress, noteShift }: { progress: number; noteShift: number }) {
  // 공책을 당겨 둔 방에서는 첫 줄이 손 밑에 깔려서 글씨가 조각처럼 보인다. 둘째 줄부터 쓴다.
  const rows = noteShift > 0 ? NOTE_LINES.slice(1) : NOTE_LINES
  const lines = [
    ...rows.map((lineY) => ({ y: lineY, x1: notebookEdge(lineY, 'left') + 34, x2: NOTEBOOK.spine - 16 })),
    ...rows.map((lineY) => ({ y: lineY, x1: NOTEBOOK.spine + 16, x2: notebookEdge(lineY, 'right') - 16 })),
  ]
  const total = lines.length
  return (
    <Layer x={580} y={670 - noteShift} w={440} h={110} className="room-writing">
      {/* 레이어 위치만 옮기면 글씨는 제자리에 남는다. 글씨도 공책과 같은 만큼 옮긴다. */}
      <g transform={`translate(0 ${-noteShift})`}>
      {lines.map((line, index) => {
        const filled = Math.min(1, Math.max(0, progress * total - index))
        if (filled <= 0) return null
        // 문단 끝처럼 가끔 짧은 줄을 섞는다.
        const end = index % 4 === 3 ? line.x1 + (line.x2 - line.x1) * 0.5 : line.x2
        return (
          <path
            key={index}
            d={handwritingPath(line.x1, end, line.y - 3, index + 1)}
            pathLength={1}
            stroke="#5a544f"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            strokeDasharray="1 1"
            strokeDashoffset={1 - filled}
          />
        )
      })}
      </g>
    </Layer>
  )
}

/** 스탠드 불빛 속 먼지. 화면을 다시 그리지 않도록 HTML 요소로 띄운다. */
function DustMotes() {
  const motes = seeded(8, 5)
  return (
    <div className="room-dust" aria-hidden="true">
      {motes.map((value, index) => (
        <span
          key={index}
          style={{
            left: `${((820 + value * 340) / W) * 100}%`,
            top: `${((470 + ((index * 37) % 220)) / H) * 100}%`,
            width: `calc(var(--u) * ${3 + (index % 3) * 1.4})`,
            animationDuration: `${9 + (index % 5) * 2.5}s`,
            animationDelay: `${-index * 1.9}s`,
          }}
        />
      ))}
    </div>
  )
}

/* ---------- 조합 ---------- */

function useMinuteClock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 20_000)
    return () => window.clearInterval(timer)
  }, [])
  return now
}

export default function LiveRoom(props: LiveRoomProps) {
  const { look, mode, time, weather, wallpaper, desk, lampOn, decor, progress, note, onToggleLamp, compact, still, label } = props
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const now = useMinuteClock()
  const decorSet = new Set(decor)
  const date = `${now.getMonth() + 1}-${now.getDate()}`
  const dark = time === 'night' || time === 'dawn'
  const lampStrength = !lampOn ? 0 : dark ? 1 : time === 'sunset' ? 0.65 : weather !== 'clear' ? 0.5 : 0.3
  const sunny = weather === 'clear' && (time === 'morning' || time === 'day' || time === 'sunset')
  const palette = look.kind === 'blob' ? look.palette : TANGERINE
  // 영상 캐릭터는 손이 책상 끝에 놓여서 공책을 그쪽으로 당겨 둔다.
  const noteShift = look.kind === 'stage' ? NOTEBOOK_SHIFT : 0

  return (
    <div
      className={`room-viewport ${compact || still ? 'is-compact' : ''} ${still ? 'is-still' : ''}`}
      role="group"
      aria-label={label}
      style={{ '--lamp': lampStrength } as CSSProperties}
    >
      <div className={`room time-${time} weather-${weather}`}>
        <Sky uid={uid} time={time} weather={weather} compact={compact || still} />
        {weather === 'rain' && !still && <RainSheets compact={compact} />}
        <Wall uid={uid} wallpaper={wallpaper} decor={decorSet} date={date} />
        {decorSet.has('clock') && <ClockHands now={now} />}
        {decorSet.has('lights') && <StringLights on={dark || weather !== 'clear'} />}

        {sunny && <div className={`room-sunbeam is-${time}`} />}

        {look.kind !== 'stage' && (
          <Layer x={540} y={220} w={540} h={500} className="room-buddy">
            {look.kind === 'blob' ? (
              <BlobBody uid={uid} palette={palette} mode={mode} lampOn={lampOn} />
            ) : (
              <CutoutBody url={look.url} mode={mode} />
            )}
          </Layer>
        )}

        <Desk uid={uid} desk={desk} decor={decorSet} noteShift={noteShift} />
        {decorSet.has('plant') && <Plant />}
        {mode === 'break' && <Steam />}
        <Writing progress={progress} noteShift={noteShift} />
        {/* 책상과 공책 위에 그려야 손이 공책 위에 놓인다. */}
        {look.kind === 'stage' && <StageSeat look={look} mode={mode} still={still} />}
        {look.kind === 'blob' && (
          <Layer x={640} y={580} w={340} h={160} className="room-hands">
            <BlobHands palette={palette} mode={mode} />
          </Layer>
        )}
        {decorSet.has('cat') && <Cat />}
        {decorSet.has('candle') && <CandleFlame />}

        <div className={`room-ambient time-${time} ${lampOn ? 'is-lit' : ''}`} />
        {weather !== 'clear' && <div className="room-overcast" />}
        <div className="room-lamp-glow" />
        <svg className="room-layer room-cone" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-cone`} x1="0.8" y1="0" x2="0.4" y2="1">
              <stop offset="0" stopColor="#ffd590" stopOpacity="0.7" />
              <stop offset="1" stopColor="#ffd590" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M1084 448 L1192 418 L1200 790 L700 790 Z" fill={`url(#${uid}-cone)`} />
        </svg>
        {lampOn && dark && !compact && !still && <DustMotes />}

        {decorSet.has('note') && !still && (
          <div className="room-note" style={{ left: `${(318 / W) * 100}%`, top: `${(506 / H) * 100}%` }}>
            <span>{note || '할 일을 적으면\n여기 붙여 둘게'}</span>
          </div>
        )}

        {onToggleLamp && (
          <button
            type="button"
            className="room-lamp-switch"
            onClick={onToggleLamp}
            aria-label={lampOn ? '스탠드 끄기' : '스탠드 켜기'}
            title={lampOn ? '스탠드 끄기' : '스탠드 켜기'}
          />
        )}
      </div>
      <div className="room-vignette" />
      {!still && <div className="room-grain" />}
    </div>
  )
}
