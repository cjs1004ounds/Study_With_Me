/**
 * 방 장면에 앉는 캐릭터.
 * 기본 캐릭터(귤이)와 임시 생성기로 만든 캐릭터는 색만 바꿔서 직접 그리고,
 * 실제 생성기로 만든 캐릭터는 배경을 지운 이미지를 앉힌다.
 */

import type { BuddyMode, BuddyPalette } from '../../lib/buddy'

const CX = 800
const CY = 505
const RX = 188
const RY = 176

interface BlobProps {
  uid: string
  palette: BuddyPalette
  mode: BuddyMode
  lampOn: boolean
}

/** 몸통, 얼굴, 기지개 켜는 팔 (책상 뒤에 그려진다) */
export function BlobBody({ uid, palette: p, mode, lampOn }: BlobProps) {
  const id = (name: string) => `${uid}-${name}`
  return (
    <g className={`buddy is-${mode}`}>
      <defs>
        <radialGradient id={id('body')} cx="0.36" cy="0.28" r="0.85">
          <stop offset="0" stopColor={p.highlight} />
          <stop offset="0.45" stopColor={p.body} />
          <stop offset="1" stopColor={p.body_shade} />
        </radialGradient>
        <linearGradient id={id('rim')} x1="0.5" y1="0" x2="1" y2="0.2">
          <stop offset="0" stopColor="#ffe2a8" stopOpacity="0" />
          <stop offset="1" stopColor="#ffe2a8" stopOpacity="0.55" />
        </linearGradient>
        <linearGradient id={id('base')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.55" stopColor="#3a2316" stopOpacity="0" />
          <stop offset="1" stopColor="#3a2316" stopOpacity="0.28" />
        </linearGradient>
        <radialGradient id={id('cheek')}>
          <stop offset="0" stopColor={p.cheek} stopOpacity="0.75" />
          <stop offset="1" stopColor={p.cheek} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id('leaf')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={p.leaf} />
          <stop offset="1" stopColor="#3f7a45" />
        </linearGradient>
        <pattern id={id('peel')} width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="5" cy="6" r="1.6" fill={p.body_shade} opacity="0.35" />
          <circle cx="16" cy="15" r="1.3" fill={p.body_shade} opacity="0.3" />
          <circle cx="14" cy="4" r="1" fill="#fff" opacity="0.18" />
        </pattern>
        <clipPath id={id('shape')}>
          <ellipse cx={CX} cy={CY} rx={RX} ry={RY} />
        </clipPath>
      </defs>

      <g className="buddy-breathe">
        {/* 기지개 켜는 팔은 몸 뒤에서 올라온다 */}
        <g className="buddy-arms">
          {[-1, 1].map((side) => (
            <g key={side} className={`buddy-arm ${side < 0 ? 'is-left' : 'is-right'}`}>
              <circle cx={CX + side * 120} cy={CY - 40} r="200" fill="none" />
              <path
                d={`M${CX + side * 120} ${CY - 40} L${CX + side * 160} ${CY - 170}`}
                stroke={p.body_shade}
                strokeWidth="42"
                strokeLinecap="round"
              />
              <circle cx={CX + side * 164} cy={CY - 182} r="27" fill={p.body} />
            </g>
          ))}
        </g>

        <ellipse cx={CX} cy={CY} rx={RX} ry={RY} fill={`url(#${id('body')})`} />
        <g clipPath={`url(#${id('shape')})`}>
          <rect x={CX - RX} y={CY - RY} width={RX * 2} height={RY * 2} fill={`url(#${id('peel')})`} />
          {lampOn && <rect x={CX - RX} y={CY - RY} width={RX * 2} height={RY * 2} fill={`url(#${id('rim')})`} />}
          <rect x={CX - RX} y={CY - RY} width={RX * 2} height={RY * 2} fill={`url(#${id('base')})`} />
        </g>
        <ellipse cx={CX - 62} cy={CY - 96} rx="46" ry="24" fill="#fff" opacity="0.28" transform={`rotate(-18 ${CX - 62} ${CY - 96})`} />

        {/* 꼭지와 잎 */}
        <path d={`M${CX - 4} ${CY - RY + 8} q 2 -24 12 -34`} stroke="#6b4a2f" strokeWidth="11" strokeLinecap="round" fill="none" />
        <g className="buddy-leaf">
          <circle cx={CX + 8} cy={CY - RY - 26} r="120" fill="none" />
          <path
            d={`M${CX + 8} ${CY - RY - 26} c 30 -34 78 -36 104 -14 c -22 30 -70 40 -104 14 z`}
            fill={`url(#${id('leaf')})`}
          />
          <path d={`M${CX + 14} ${CY - RY - 26} c 26 -10 52 -14 86 -12`} stroke="#ffffff" strokeOpacity="0.35" strokeWidth="3" fill="none" />
        </g>

        {/* 얼굴 */}
        <ellipse cx={CX - 108} cy={CY + 40} rx="40" ry="22" fill={`url(#${id('cheek')})`} />
        <ellipse cx={CX + 108} cy={CY + 40} rx="40" ry="22" fill={`url(#${id('cheek')})`} />

        {mode === 'break' ? (
          <g stroke={p.ink} strokeWidth="7" strokeLinecap="round" fill="none">
            <path d={`M${CX - 82} ${CY + 2} q 16 -18 32 0`} />
            <path d={`M${CX + 50} ${CY + 2} q 16 -18 32 0`} />
          </g>
        ) : (
          <g className="buddy-eyes">
            {[-66, 66].map((dx) => (
              <g key={dx}>
                <ellipse cx={CX + dx} cy={CY - 4} rx="15" ry="19" fill={p.ink} />
                <circle cx={CX + dx + 5} cy={CY - 11} r="5.5" fill="#fff" />
                <circle cx={CX + dx - 5} cy={CY + 6} r="2.2" fill="#fff" opacity="0.7" />
              </g>
            ))}
          </g>
        )}

        {mode === 'break' ? (
          <path d={`M${CX - 20} ${CY + 30} q 20 26 40 0 z`} fill="#b84a3a" stroke={p.ink} strokeWidth="4" strokeLinejoin="round" />
        ) : mode === 'focus' ? (
          <path d={`M${CX - 9} ${CY + 38} q 9 5 18 0`} stroke={p.ink} strokeWidth="5" strokeLinecap="round" fill="none" />
        ) : (
          <path d={`M${CX - 16} ${CY + 32} q 16 16 32 0`} stroke={p.ink} strokeWidth="5" strokeLinecap="round" fill="none" />
        )}
      </g>
    </g>
  )
}

/** 책상 위에 올려 둔 두 손과 연필 (책상 앞에 그려진다) */
export function BlobHands({ palette: p, mode }: { palette: BuddyPalette; mode: BuddyMode }) {
  if (mode === 'break') return null
  return (
    <g className={`buddy-hands is-${mode}`}>
      <ellipse cx="702" cy="700" rx="34" ry="21" fill={p.body_shade} />
      <ellipse cx="696" cy="694" rx="22" ry="11" fill={p.body} opacity="0.7" />
      <g className="buddy-pencil-hand">
        <g transform="rotate(-24 930 700)">
          <rect x="924" y="612" width="13" height="86" rx="3" fill="#e9b949" />
          <rect x="924" y="612" width="13" height="12" rx="3" fill="#e79aa1" />
          <rect x="924" y="622" width="13" height="5" fill="#c9c2b8" />
          <path d="M924 698 l6.5 16 l6.5 -16 z" fill="#f1d3a6" />
          <path d="M928.5 708 l2 6 l2 -6 z" fill="#3a332f" />
        </g>
        <ellipse cx="916" cy="704" rx="34" ry="21" fill={p.body_shade} />
        <ellipse cx="910" cy="698" rx="22" ry="11" fill={p.body} opacity="0.7" />
      </g>
    </g>
  )
}

/** 생성 이미지로 만든 캐릭터. 책상 뒤에 앉은 것처럼 아래쪽이 책상에 가려진다. */
export function CutoutBody({ url, mode }: { url: string; mode: BuddyMode }) {
  return (
    <g className={`cutout is-${mode}`}>
      <g className="cutout-breathe">
        <image href={url} x="560" y="250" width="480" height="500" preserveAspectRatio="xMidYMax meet" />
      </g>
    </g>
  )
}
