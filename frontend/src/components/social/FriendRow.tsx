import { MoreHorizontal, Sparkles } from 'lucide-react'
import { useState } from 'react'

import type { CheerPreset, Friend } from '../../lib/api'
import { describePresence, liveTodaySeconds } from '../../lib/presence'
import { goalRatio } from '../../lib/social'
import { formatDuration } from '../../lib/timer'
import Avatar from './Avatar'

interface Props {
  friend: Friend
  presets: CheerPreset[]
  now: number
  onCheer: (message: string | null) => Promise<void>
  onRemove: () => void
  onBlock: () => void
}

export default function FriendRow({ friend, presets, now, onCheer, onRemove, onBlock }: Props) {
  const [picking, setPicking] = useState(false)
  const [menu, setMenu] = useState<'closed' | 'open' | 'remove' | 'block'>('closed')
  const [sending, setSending] = useState(false)
  const presence = friend.presence
  const today = friend.today_seconds === null ? null : liveTodaySeconds(friend.today_seconds, presence, now)
  const goal = presence?.goal_minutes ?? 0

  const cheer = async (message: string | null) => {
    setSending(true)
    try {
      await onCheer(message)
      setPicking(false)
    } finally {
      setSending(false)
    }
  }

  return (
    <li className={`friend-row is-${presence?.state ?? 'hidden'}`}>
      <div className="friend-main">
        <Avatar user={friend} size={52} state={presence?.state} />
        <div className="friend-text">
          <strong>{friend.display_name}</strong>
          <span className="friend-status">{presence ? describePresence(presence, now) : '상태 비공개'}</span>
          {today === null ? (
            <span className="muted small">오늘 기록 비공개</span>
          ) : (
            <span className="friend-today">
              <span className="small">
                오늘 {today < 60 ? '0분' : formatDuration(today * 1000)}
                {goal > 0 && <span className="muted"> / 목표 {formatDuration(goal * 60_000)}</span>}
              </span>
              {goal > 0 && (
                <span className="friend-goal" aria-hidden="true">
                  <span style={{ width: `${goalRatio(today, goal) * 100}%` }} />
                </span>
              )}
            </span>
          )}
        </div>
        <div className="friend-actions">
          <button
            type="button"
            className={`friend-cheer ${friend.cheered_today ? 'is-sent' : ''}`}
            disabled={friend.cheered_today}
            onClick={() => setPicking((open) => !open)}
            aria-expanded={picking}
          >
            <Sparkles size={16} aria-hidden="true" />
            {friend.cheered_today ? '오늘 보냄' : '불빛 보내기'}
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label={`${friend.display_name} 더 보기`}
            aria-expanded={menu !== 'closed'}
            onClick={() => setMenu((value) => (value === 'closed' ? 'open' : 'closed'))}
          >
            <MoreHorizontal size={18} />
          </button>
        </div>
      </div>

      {picking && !friend.cheered_today && (
        <div className="cheer-picker" role="group" aria-label="응원 문구 고르기">
          <button type="button" className="cheer-chip is-plain" disabled={sending} onClick={() => void cheer(null)}>
            불빛만 보내기
          </button>
          {presets.map((preset) => (
            <button
              key={preset.key}
              type="button"
              className="cheer-chip"
              disabled={sending}
              onClick={() => void cheer(preset.key)}
            >
              {preset.text}
            </button>
          ))}
        </div>
      )}

      {menu !== 'closed' && (
        <div className="friend-menu">
          {menu === 'open' && (
            <>
              <button type="button" className="button-ghost" onClick={() => setMenu('remove')}>
                친구 끊기
              </button>
              <button type="button" className="button-ghost is-danger" onClick={() => setMenu('block')}>
                차단하기
              </button>
            </>
          )}
          {menu === 'remove' && (
            <>
              <span className="small">{friend.display_name}님과 친구를 끊을까요?</span>
              <button type="button" className="button-ghost" onClick={onRemove}>
                끊기
              </button>
              <button type="button" className="button-ghost" onClick={() => setMenu('open')}>
                취소
              </button>
            </>
          )}
          {menu === 'block' && (
            <>
              <span className="small">차단하면 친구가 끊기고 서로 다시 신청할 수 없어요.</span>
              <button type="button" className="button-ghost is-danger" onClick={onBlock}>
                차단
              </button>
              <button type="button" className="button-ghost" onClick={() => setMenu('open')}>
                취소
              </button>
            </>
          )}
        </div>
      )}
    </li>
  )
}
