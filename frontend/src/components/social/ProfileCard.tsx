import { Check, Copy, Pencil, RefreshCw, Sparkles } from 'lucide-react'
import { useState } from 'react'

import { api, ApiError, type CharacterSummary, type SocialMe } from '../../lib/api'
import { DEMO_CHARACTER } from '../../lib/characters'
import { formatCode, friendLink } from '../../lib/social'
import Avatar from './Avatar'
import ShareButton from './ShareButton'

interface Props {
  me: SocialMe
  characters: CharacterSummary[]
  onChange: (me: SocialMe) => void
}

/** 내 이름, 대표 램플링, 친구 코드, 공개 범위 */
export default function ProfileCard({ me, characters, onChange }: Props) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(me.display_name)
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const [confirmRenew, setConfirmRenew] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = characters.filter((character) => character.status === 'ready')

  const save = async (body: Parameters<typeof api.updateSocialMe>[0]) => {
    setError(null)
    try {
      onChange(await api.updateSocialMe(body))
      return true
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '저장하지 못했어요.')
      return false
    }
  }

  const copy = async (kind: 'code' | 'link') => {
    const text = kind === 'code' ? me.friend_code : friendLink(me.friend_code)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 1800)
    } catch {
      setError('복사하지 못했어요. 직접 선택해서 복사해 주세요.')
    }
  }

  const renew = async () => {
    setConfirmRenew(false)
    try {
      onChange(await api.renewFriendCode())
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '코드를 바꾸지 못했어요.')
    }
  }

  return (
    <section className="panel-card social-profile" aria-labelledby="social-profile-title">
      <div className="social-profile-head">
        <Avatar user={me} size={72} />
        <div className="social-profile-name">
          {editing ? (
            <form
              className="social-name-form"
              onSubmit={(event) => {
                event.preventDefault()
                void save({ display_name: name }).then((ok) => ok && setEditing(false))
              }}
            >
              <input
                className="text-input"
                value={name}
                maxLength={20}
                onChange={(event) => setName(event.target.value)}
                aria-label="친구에게 보일 이름"
                autoFocus
              />
              <button type="submit" className="button-primary" disabled={!name.trim()}>
                저장
              </button>
              <button
                type="button"
                className="button-ghost"
                onClick={() => {
                  setName(me.display_name)
                  setEditing(false)
                }}
              >
                취소
              </button>
            </form>
          ) : (
            <h2 id="social-profile-title">
              {me.display_name}
              <button type="button" className="icon-button" onClick={() => setEditing(true)} aria-label="이름 바꾸기">
                <Pencil size={16} />
              </button>
            </h2>
          )}
          <p className="social-glow">
            <Sparkles size={16} aria-hidden="true" />
            받은 불빛 <strong>{me.cheers_received}</strong>개
          </p>
        </div>
      </div>

      <div className="social-code">
        <div>
          <span className="muted small">내 친구 코드</span>
          <strong className="social-code-value">{formatCode(me.friend_code)}</strong>
        </div>
        <div className="social-code-actions">
          <ShareButton
            title="램플링 친구 초대"
            text={`${me.display_name}님이 램플링에서 같이 공부하자고 초대했어요. 링크를 열면 바로 친구 신청을 보낼 수 있어요.`}
            url={friendLink(me.friend_code)}
            label="초대 링크 보내기"
          />
          <button type="button" className="button-secondary" onClick={() => void copy('link')}>
            {copied === 'link' ? <Check size={16} /> : <Copy size={16} />}
            {copied === 'link' ? '링크 복사함' : '초대 링크 복사'}
          </button>
          <button type="button" className="button-ghost" onClick={() => void copy('code')}>
            {copied === 'code' ? '코드 복사함' : '코드만 복사'}
          </button>
          {confirmRenew ? (
            <span className="social-confirm">
              <span className="small">예전 코드와 링크는 쓸 수 없게 돼요.</span>
              <button type="button" className="button-ghost" onClick={() => void renew()}>
                바꾸기
              </button>
              <button type="button" className="button-ghost" onClick={() => setConfirmRenew(false)}>
                취소
              </button>
            </span>
          ) : (
            <button type="button" className="button-ghost" onClick={() => setConfirmRenew(true)}>
              <RefreshCw size={16} />
              코드 새로 만들기
            </button>
          )}
        </div>
      </div>

      <fieldset className="social-avatar-picker">
        <legend>대표 램플링</legend>
        <p className="field-hint">친구 목록과 공부방에서 내 얼굴로 보여요.</p>
        <div className="social-avatar-options">
          <label className={`social-avatar-option ${me.avatar ? '' : 'is-selected'}`}>
            <input
              type="radio"
              name="avatar"
              checked={!me.avatar}
              onChange={() => void save({ avatar_character_id: '' })}
            />
            <img src={DEMO_CHARACTER.icon} alt="" width={56} height={56} />
            <span>{DEMO_CHARACTER.name}</span>
          </label>
          {ready.map((character) => (
            <label
              key={character.id}
              className={`social-avatar-option ${me.avatar?.character_id === character.id ? 'is-selected' : ''}`}
            >
              <input
                type="radio"
                name="avatar"
                checked={me.avatar?.character_id === character.id}
                onChange={() => void save({ avatar_character_id: character.id })}
              />
              <img src={character.icon_url ?? DEMO_CHARACTER.icon} alt="" width={56} height={56} />
              <span>{character.name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="social-privacy">
        <legend>친구에게 보여 줄 것</legend>
        <label>
          <input
            type="checkbox"
            checked={me.share_status}
            onChange={(event) => {
              // 누르자마자 바뀌어 보이게 먼저 바꾸고, 저장이 안 되면 되돌린다.
              const checked = event.target.checked
              onChange({ ...me, share_status: checked })
              void save({ share_status: checked }).then((ok) => ok || onChange({ ...me, share_status: !checked }))
            }}
          />
          지금 공부 중인지, 쉬는 중인지
        </label>
        <label>
          <input
            type="checkbox"
            checked={me.share_today}
            onChange={(event) => {
              // 누르자마자 바뀌어 보이게 먼저 바꾸고, 저장이 안 되면 되돌린다.
              const checked = event.target.checked
              onChange({ ...me, share_today: checked })
              void save({ share_today: checked }).then((ok) => ok || onChange({ ...me, share_today: !checked }))
            }}
          />
          오늘 공부한 시간과 목표
        </label>
        <p className="field-hint">끄면 친구에게 비공개로 보여요. 같이 들어간 공부방에서는 지금 상태가 보여요.</p>
      </fieldset>

      {error && <p className="notice is-error">{error}</p>}
    </section>
  )
}
