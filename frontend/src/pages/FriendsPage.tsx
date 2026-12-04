import { Sparkles, UserPlus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'

import Avatar from '../components/social/Avatar'
import FriendRow from '../components/social/FriendRow'
import ProfileCard from '../components/social/ProfileCard'
import SocialTabs from '../components/social/SocialTabs'
import { useAuth } from '../hooks/useAuth'
import {
  api,
  ApiError,
  type CharacterSummary,
  type Cheer,
  type FriendsResponse,
  type PublicUser,
  type SocialMe,
} from '../lib/api'
import { normalizeCodeInput, timeAgo } from '../lib/social'

// 친구 상태는 이 간격으로 다시 받아 온다.
const REFRESH_MS = 30_000

export default function FriendsPage() {
  const { status, me: auth } = useAuth()
  const location = useLocation()
  const [me, setMe] = useState<SocialMe | null>(null)
  const [characters, setCharacters] = useState<CharacterSummary[]>([])
  const [friends, setFriends] = useState<FriendsResponse | null>(null)
  const [cheers, setCheers] = useState<Cheer[]>([])
  const [blocks, setBlocks] = useState<PublicUser[]>([])
  const [now, setNow] = useState(() => Date.now())
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>((location.state as { notice?: string } | null)?.notice ?? null)

  const [code, setCode] = useState('')
  const [found, setFound] = useState<PublicUser | null>(null)
  const [addError, setAddError] = useState<string | null>(null)

  const user = auth?.user

  const loadFriends = useCallback(async () => {
    setFriends(await api.listFriends())
    setNow(Date.now())
  }, [])

  useEffect(() => {
    if (!user) return
    let cancelled = false
    Promise.all([api.socialMe(), api.listCharacters(), api.listFriends(), api.listCheers(), api.listBlocks()])
      .then(([social, list, friendList, cheerList, blockList]) => {
        if (cancelled) return
        setMe(social)
        setCharacters(list)
        setFriends(friendList)
        setCheers(cheerList)
        setBlocks(blockList)
        if (social.unread_cheers > 0) void api.readCheers()
      })
      .catch((caught: Error) => {
        if (!cancelled) setError(caught.message)
      })
    return () => {
      cancelled = true
    }
  }, [user])

  useEffect(() => {
    if (!user) return
    const refresh = () => {
      if (document.visibilityState === 'visible') void loadFriends().catch(() => undefined)
    }
    const timer = window.setInterval(refresh, REFRESH_MS)
    // 다른 앱이나 탭에 갔다가 돌아오면 바로 다시 받아 온다.
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [user, loadFriends])

  if (status === 'loading') return null
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent('/friends')}`} replace />

  const run = async (action: () => Promise<unknown>, done?: string) => {
    setError(null)
    try {
      await action()
      await loadFriends()
      if (done) setNotice(done)
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : '처리하지 못했어요.')
    }
  }

  const find = async () => {
    setAddError(null)
    setFound(null)
    const value = normalizeCodeInput(code)
    if (!value) return
    try {
      setFound(await api.lookupFriendCode(value))
    } catch (caught) {
      setAddError(caught instanceof ApiError ? caught.message : '친구 코드를 찾지 못했어요.')
    }
  }

  const request = async () => {
    setAddError(null)
    try {
      const result = await api.sendFriendRequest(normalizeCodeInput(code))
      setNotice(result.status === 'accepted' ? '이제 친구예요!' : '친구 신청을 보냈어요.')
      setCode('')
      setFound(null)
      await loadFriends()
    } catch (caught) {
      setAddError(caught instanceof ApiError ? caught.message : '친구 신청을 보내지 못했어요.')
    }
  }

  const presets = me?.cheer_presets ?? []

  return (
    <section className="page friends-page">
      <h1>친구</h1>
      <SocialTabs />
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {error && <p className="notice is-error">{error}</p>}

      <div className="friends-layout">
        <div className="friends-side">
          {me && <ProfileCard me={me} characters={characters} onChange={setMe} />}

          <section className="panel-card" aria-labelledby="friend-add-title">
            <div className="panel-card-header">
              <h2 id="friend-add-title">친구 추가</h2>
              <p className="muted small">친구에게 받은 코드를 넣거나, 친구가 보낸 초대 링크를 열어 주세요.</p>
            </div>
            <form
              className="friend-add-form"
              onSubmit={(event) => {
                event.preventDefault()
                void find()
              }}
            >
              <input
                className="text-input"
                value={code}
                onChange={(event) => {
                  setCode(event.target.value)
                  setFound(null)
                }}
                placeholder="예) ABCD 2345"
                aria-label="친구 코드"
                maxLength={24}
                autoCapitalize="characters"
              />
              <button type="submit" className="button-secondary" disabled={!normalizeCodeInput(code)}>
                찾기
              </button>
            </form>
            {found && (
              <div className="friend-found">
                <Avatar user={found} size={44} />
                <strong>{found.display_name}</strong>
                <button type="button" className="button-primary" onClick={() => void request()}>
                  <UserPlus size={16} />
                  친구 신청
                </button>
              </div>
            )}
            {addError && <p className="notice is-error">{addError}</p>}
          </section>
        </div>

        <div className="friends-main">
          {friends && friends.incoming.length > 0 && (
            <section className="panel-card" aria-labelledby="friend-incoming-title">
              <h2 id="friend-incoming-title">받은 친구 신청</h2>
              <ul className="request-list">
                {friends.incoming.map((item) => (
                  <li key={item.id}>
                    <Avatar user={item.user} size={44} />
                    <strong>{item.user.display_name}</strong>
                    <span className="muted small">{timeAgo(item.created_at, now)}</span>
                    <button
                      type="button"
                      className="button-primary"
                      onClick={() => void run(() => api.acceptFriendRequest(item.id), '이제 친구예요!')}
                    >
                      수락
                    </button>
                    <button
                      type="button"
                      className="button-ghost"
                      onClick={() => void run(() => api.removeFriendRequest(item.id))}
                    >
                      거절
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel-card" aria-labelledby="friend-list-title">
            <div className="panel-card-header">
              <h2 id="friend-list-title">친구 {friends ? `${friends.friends.length}명` : ''}</h2>
              <p className="muted small">불빛은 친구마다 하루에 한 번 보낼 수 있어요.</p>
            </div>
            {friends && friends.friends.length === 0 ? (
              <p className="empty-state">아직 친구가 없어요. 내 초대 링크를 친구에게 보내 보세요.</p>
            ) : (
              <ul className="friend-list">
                {friends?.friends.map((friend) => (
                  <FriendRow
                    key={friend.id}
                    friend={friend}
                    presets={presets}
                    now={now}
                    onCheer={(message) =>
                      run(() => api.sendCheer(friend.id, message), `${friend.display_name}님에게 불빛을 보냈어요.`)
                    }
                    onRemove={() => void run(() => api.removeFriend(friend.id))}
                    onBlock={() =>
                      void run(async () => {
                        await api.blockUser(friend.id)
                        setBlocks(await api.listBlocks())
                      })
                    }
                  />
                ))}
              </ul>
            )}
            {friends && friends.outgoing.length > 0 && (
              <div className="request-outgoing">
                <h3 className="small">답을 기다리는 신청</h3>
                <ul className="request-list is-compact">
                  {friends.outgoing.map((item) => (
                    <li key={item.id}>
                      <Avatar user={item.user} size={32} />
                      <span className="request-name">{item.user.display_name}</span>
                      <button
                        type="button"
                        className="button-ghost"
                        onClick={() => void run(() => api.removeFriendRequest(item.id))}
                      >
                        취소
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          <section className="panel-card" aria-labelledby="cheer-list-title">
            <h2 id="cheer-list-title">받은 불빛</h2>
            {cheers.length === 0 ? (
              <p className="empty-state">아직 받은 불빛이 없어요.</p>
            ) : (
              <ul className="cheer-list">
                {cheers.map((cheer) => (
                  <li key={cheer.id} className={cheer.read ? '' : 'is-new'}>
                    <Avatar user={cheer.sender} size={36} />
                    <div>
                      <span>
                        <strong>{cheer.sender.display_name}</strong>님이 불빛을 보냈어요
                        <Sparkles size={14} className="cheer-spark" aria-hidden="true" />
                      </span>
                      {cheer.text && <q>{cheer.text}</q>}
                    </div>
                    <span className="muted small">{timeAgo(cheer.created_at, now)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {blocks.length > 0 && (
            <details className="panel-card block-list">
              <summary>차단한 사람 {blocks.length}명</summary>
              <ul className="request-list is-compact">
                {blocks.map((blocked) => (
                  <li key={blocked.id}>
                    <span className="request-name">{blocked.display_name}</span>
                    <button
                      type="button"
                      className="button-ghost"
                      onClick={() =>
                        void run(async () => {
                          await api.unblockUser(blocked.id)
                          setBlocks(await api.listBlocks())
                        })
                      }
                    >
                      차단 풀기
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      </div>
    </section>
  )
}
