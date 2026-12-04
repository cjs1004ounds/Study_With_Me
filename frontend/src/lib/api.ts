/** 백엔드 API 호출 */

/** 비워 두면 같은 주소의 /api로 요청한다. 개발 서버에서는 Vite가 API 서버로 넘겨 준다. */
export const API_URL: string = ((import.meta.env.VITE_API_URL as string | undefined) ?? '').replace(/\/$/, '')

const CLIENT_ID_KEY = 'swm.clientId'

/** 로그인하지 않았을 때 이 브라우저의 공부 기록을 구분하는 익명 id */
export function getClientId(): string {
  try {
    let id = window.localStorage.getItem(CLIENT_ID_KEY)
    if (!id) {
      id = crypto.randomUUID()
      window.localStorage.setItem(CLIENT_ID_KEY, id)
    }
    return id
  } catch {
    return 'local'
  }
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  headers.set('X-Client-Id', getClientId())
  if (init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json')
  }

  let response: Response
  try {
    response = await fetch(`${API_URL}${path}`, { ...init, headers, credentials: 'include' })
  } catch {
    throw new ApiError(0, '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.')
  }

  if (!response.ok) {
    let message = '요청을 처리하지 못했어요.'
    try {
      const body = await response.json()
      if (typeof body.detail === 'string') message = body.detail
      else if (Array.isArray(body.detail)) message = '입력한 내용을 다시 확인해 주세요.'
    } catch {
      // 본문이 JSON이 아닌 경우 기본 문구를 쓴다.
    }
    throw new ApiError(response.status, message)
  }

  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export type CharacterStatus =
  | 'draft'
  | 'analyzing'
  | 'review_profile'
  | 'generating_figure'
  | 'pick_figure'
  | 'generating_loops'
  | 'review_loops'
  | 'ready'
  | 'failed'

export type Theme = 'my-room' | 'classroom' | 'cafe' | 'library'

export interface Asset {
  id: string
  type: 'source' | 'figure' | 'icon' | 'study_loop' | 'break_loop' | 'poster' | 'cutout'
  url: string
  content_type: string
  selected: boolean
  meta: Record<string, unknown> | null
}

export interface Job {
  id: string
  step: 'analyze' | 'figure' | 'loops'
  status: 'queued' | 'running' | 'done' | 'failed'
  progress: number
  error: string | null
  created_at: string
  started_at: string | null
  finished_at: string | null
}

export interface ProfileLines {
  start: string[]
  rest: string[]
  resume: string[]
  finish: string[]
  /** 할 일 하나를 끝냈을 때. 예전에 만든 프로필에는 없다. */
  task_done?: string[]
}

export interface LineSuggestion {
  /** 서버가 읽어 낸 말투 이름. 예: 다정한 존댓말 */
  speech_style: string
  lines: ProfileLines
}

export interface CharacterProfile {
  summary: string
  appearance: string[]
  palette: { primary: string; secondary: string; accent: string }
  personality_keywords: string[]
  speech_style: string
  props: string[]
  lines: ProfileLines
  image_prompt: string
}

export interface CharacterSummary {
  id: string
  name: string
  theme: Theme
  status: CharacterStatus
  icon_url: string | null
  poster_url: string | null
  cutout?: Asset | null
  created_at: string
}

export interface CharacterDetail extends CharacterSummary {
  personality: string
  profile: CharacterProfile | null
  error: string | null
  assets: Asset[]
  jobs: Job[]
}

export interface StatsResponse {
  timezone: string
  today_seconds: number
  total_seconds: number
  session_count: number
  streak_days: number
  daily: { date: string; focus_seconds: number }[]
  by_character: { character_id: string; focus_seconds: number }[]
}

export interface AuthUser {
  id: string
  display_name: string
  email: string | null
  providers: string[]
}

export interface AuthProvider {
  id: 'kakao' | 'naver'
  label: string
}

export interface Usage {
  daily_character_limit: number
  created_today: number
  regenerate_limit: number
  resets_at: string
  /**
   * 만드는 방식.
   * scene: 캐릭터가 책상에 앉아 있는 가로 그림 한 장을 받아서 그대로 영상으로 만든다.
   * stage: 캐릭터 그림을 받아서 책상에 앉은 모습을 새로 그리고, 캐릭터만 움직이게 만든다.
   */
  source_kind: 'character' | 'scene' | 'stage'
  /** 이번 달에 서비스 전체에서 더 만들 수 있는 영상 수. 제한이 없으면 null */
  videos_left: number | null
  /** 사용자마다 7일 동안 만들 수 있는 영상 수와 남은 수. 제한이 없으면 null */
  weekly_video_limit?: number | null
  my_videos_left?: number | null
  /** 공부하는 동안 모델을 쓸 수 있는지 (말 걸기, 할 일 나누기, 마칠 때 한마디) */
  assistant?: boolean
}

export interface TalkRequest {
  message: string
  /** 앞서 주고받은 말. 최근 것 몇 개만 보낸다. */
  history: { mine: boolean; text: string }[]
  phase: 'focus' | 'break' | 'idle'
  today_minutes: number
  current_task: string
}

export interface DaySummary {
  /** finish: 공부를 마칠 때의 인사, start: 하루의 첫 인사 */
  kind: 'finish' | 'start'
  today_minutes: number
  goal_minutes: number
  streak_days: number
  done_tasks: string[]
  /** 시작 인사에만 쓴다. */
  yesterday_minutes?: number
  pending_tasks?: string[]
}

export interface Me {
  user: AuthUser | null
  providers: AuthProvider[]
  usage: Usage | null
  /** 이메일 가입 방식. code: 메일로 받은 코드로 확인, open: 바로 가입, off: 받지 않음 */
  email_signup?: 'code' | 'open' | 'off'
}

export interface Avatar {
  character_id: string
  name: string
  icon_url: string | null
  cutout?: Asset | null
}

export interface PublicUser {
  id: string
  display_name: string
  /** 대표 램플링. 없으면 귤이로 보인다. */
  avatar: Avatar | null
}

export type PresenceState = 'focus' | 'break' | 'paused' | 'idle' | 'offline'

export interface Presence {
  state: PresenceState
  phase_started_at: string | null
  goal_minutes: number
}

export interface CheerPreset {
  key: string
  text: string
}

export interface SocialMe extends PublicUser {
  friend_code: string
  share_today: boolean
  share_status: boolean
  cheers_received: number
  unread_cheers: number
  incoming_requests: number
  cheer_presets: CheerPreset[]
}

export interface Friend extends PublicUser {
  since: string | null
  /** 친구가 공개하지 않았으면 null */
  today_seconds: number | null
  presence: Presence | null
  cheered_today: boolean
}

export interface FriendRequest {
  id: string
  user: PublicUser
  created_at: string
}

export interface FriendsResponse {
  friends: Friend[]
  incoming: FriendRequest[]
  outgoing: FriendRequest[]
}

export interface Cheer {
  id: string
  sender: PublicUser
  message: string | null
  text: string | null
  created_at: string
  read: boolean
}

export interface RoomMember {
  user: PublicUser
  is_host: boolean
  /** 지금 이 사람의 책상에 앉아 있는 램플링. 없으면 귤이 */
  seat: Avatar | null
  presence: Presence
  /** 공개하지 않았으면 null */
  today_seconds: number | null
}

export interface Room {
  id: string
  name: string
  host_id: string
  size: number
  my_status: 'member' | 'pending'
  members: RoomMember[]
  /** 방장에게만 온다. */
  requests: { user: PublicUser; created_at: string }[]
  invite: { token: string; expires_at: string } | null
}

export interface RoomSummary {
  id: string
  name: string
  host: PublicUser
  my_status: 'member' | 'pending'
  is_host: boolean
  members: PublicUser[]
  studying: number
  requests: number
  size: number
}

export interface RoomPreview {
  id: string
  name: string
  host: PublicUser
  member_count: number
  size: number
  my_status: 'none' | 'member' | 'pending'
}

export const api = {
  health: async (timeoutMs = 2500): Promise<boolean> => {
    const controller = new AbortController()
    const timer = window.setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(`${API_URL}/api/health`, { signal: controller.signal })
      return response.ok
    } catch {
      return false
    } finally {
      window.clearTimeout(timer)
    }
  },

  me: () => request<Me>('/api/auth/me'),
  signup: (body: { email: string; password: string; display_name: string; code?: string; agree_terms: boolean }) =>
    request<Me>('/api/auth/signup', { method: 'POST', body: JSON.stringify(body) }),
  signupCode: (email: string) =>
    request<{ required: boolean; expires_in?: number }>('/api/auth/signup/code', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),
  login: (body: { email: string; password: string }) =>
    request<Me>('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  claim: () => request<Me>('/api/auth/claim', { method: 'POST' }),
  deleteAccount: () => request<void>('/api/auth/account', { method: 'DELETE' }),
  /** 카카오, 네이버 로그인은 페이지를 이동해서 진행한다. */
  oauthStartUrl: (provider: string, next = '/') =>
    `${API_URL}/api/auth/${provider}/start?next=${encodeURIComponent(next)}`,

  listCharacters: () => request<CharacterSummary[]>('/api/characters'),
  getCharacter: (id: string) => request<CharacterDetail>(`/api/characters/${id}`),
  createCharacter: (form: FormData) => request<CharacterDetail>('/api/characters', { method: 'POST', body: form }),
  deleteCharacter: (id: string) => request<void>(`/api/characters/${id}`, { method: 'DELETE' }),

  startGeneration: (id: string) => request<CharacterDetail>(`/api/characters/${id}/generate`, { method: 'POST' }),
  updateProfile: (id: string, profile: CharacterProfile) =>
    request<CharacterDetail>(`/api/characters/${id}/profile`, { method: 'PUT', body: JSON.stringify(profile) }),
  suggestLines: (id: string, speechStyle: string) =>
    request<LineSuggestion>(`/api/characters/${id}/profile/lines`, {
      method: 'POST',
      body: JSON.stringify({ speech_style: speechStyle }),
    }),
  confirmProfile: (id: string) => request<CharacterDetail>(`/api/characters/${id}/profile/confirm`, { method: 'POST' }),
  chooseFigure: (id: string, assetId: string) =>
    request<CharacterDetail>(`/api/characters/${id}/figure`, {
      method: 'POST',
      body: JSON.stringify({ asset_id: assetId }),
    }),
  regenerate: (id: string, step: Job['step']) =>
    request<CharacterDetail>(`/api/characters/${id}/regenerate`, { method: 'POST', body: JSON.stringify({ step }) }),
  approve: (id: string) => request<CharacterDetail>(`/api/characters/${id}/approve`, { method: 'POST' }),
  retry: (id: string) => request<CharacterDetail>(`/api/characters/${id}/retry`, { method: 'POST' }),

  postSession: (session: {
    character_id: string
    started_at: string
    ended_at: string
    focus_seconds: number
    completed: boolean
    client_ref: string
  }) => request<unknown>('/api/sessions', { method: 'POST', body: JSON.stringify(session) }),

  listSessions: (limit = 500) =>
    request<
      {
        id: string
        character_id: string
        started_at: string
        ended_at: string
        focus_seconds: number
        completed: boolean
        client_ref: string | null
      }[]
    >(`/api/sessions?limit=${limit}`),

  /** 캐릭터에게 말을 건다. */
  talk: (id: string, body: TalkRequest) =>
    request<{ reply: string; left: number }>(`/api/characters/${id}/talk`, { method: 'POST', body: JSON.stringify(body) }),
  /** 하루의 첫 인사나 오늘 한 일에 맞춘 마무리 인사. 모델을 쓸 수 없으면 line이 null이다. */
  remark: (id: string, body: DaySummary, signal?: AbortSignal) =>
    request<{ line: string | null }>(`/api/characters/${id}/remark`, {
      method: 'POST',
      body: JSON.stringify(body),
      signal,
    }),
  /** 할 일 하나를 작은 단계로 나눈다. */
  splitTask: (text: string) =>
    request<{ steps: string[] }>('/api/tasks/split', { method: 'POST', body: JSON.stringify({ text }) }),

  /** 지난 7일의 기록을 캐릭터가 돌아본 글. 쓸 수 없으면 text가 null이다. */
  weekReview: (tz: string) =>
    request<{ text: string | null; character_name: string | null }>('/api/stats/review', {
      method: 'POST',
      body: JSON.stringify({ tz }),
    }),

  getStats: (days = 7) =>
    request<StatsResponse>(`/api/stats?days=${days}&tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`),

  socialMe: () => request<SocialMe>('/api/social/me'),
  updateSocialMe: (body: {
    display_name?: string
    avatar_character_id?: string
    share_today?: boolean
    share_status?: boolean
  }) => request<SocialMe>('/api/social/me', { method: 'PUT', body: JSON.stringify(body) }),
  renewFriendCode: () => request<SocialMe>('/api/social/me/code', { method: 'POST' }),
  lookupFriendCode: (code: string) => request<PublicUser>(`/api/friends/code/${encodeURIComponent(code)}`),
  listFriends: () => request<FriendsResponse>('/api/friends'),
  sendFriendRequest: (code: string) =>
    request<{ status: 'pending' | 'accepted' }>('/api/friends/requests', {
      method: 'POST',
      body: JSON.stringify({ code }),
    }),
  acceptFriendRequest: (id: string) => request<void>(`/api/friends/requests/${id}/accept`, { method: 'POST' }),
  removeFriendRequest: (id: string) => request<void>(`/api/friends/requests/${id}`, { method: 'DELETE' }),
  removeFriend: (id: string) => request<void>(`/api/friends/${id}`, { method: 'DELETE' }),
  blockUser: (id: string) => request<void>(`/api/blocks/${id}`, { method: 'POST' }),
  listBlocks: () => request<PublicUser[]>('/api/blocks'),
  unblockUser: (id: string) => request<void>(`/api/blocks/${id}`, { method: 'DELETE' }),
  sendCheer: (friendId: string, message: string | null) =>
    request<unknown>(`/api/friends/${friendId}/cheer`, { method: 'POST', body: JSON.stringify({ message }) }),
  listCheers: () => request<Cheer[]>('/api/cheers'),
  readCheers: () => request<void>('/api/cheers/read', { method: 'POST' }),
  reportPresence: (
    body: { state: PresenceState; phase_started_at: string | null; character_id: string; goal_minutes: number },
    keepalive = false,
  ) => request<void>('/api/presence', { method: 'PUT', body: JSON.stringify(body), keepalive }),

  listRooms: () => request<RoomSummary[]>('/api/rooms'),
  createRoom: (name: string) => request<Room>('/api/rooms', { method: 'POST', body: JSON.stringify({ name }) }),
  getRoom: (id: string) => request<Room>(`/api/rooms/${id}`),
  renewRoomInvite: (id: string) => request<Room>(`/api/rooms/${id}/invite`, { method: 'POST' }),
  closeRoomInvite: (id: string) => request<Room>(`/api/rooms/${id}/invite`, { method: 'DELETE' }),
  previewRoomInvite: (token: string) => request<RoomPreview>(`/api/rooms/join/${encodeURIComponent(token)}`),
  requestRoomJoin: (token: string) =>
    request<RoomPreview>(`/api/rooms/join/${encodeURIComponent(token)}`, { method: 'POST' }),
  approveRoomMember: (id: string, userId: string) =>
    request<Room>(`/api/rooms/${id}/members/${userId}/approve`, { method: 'POST' }),
  removeRoomMember: (id: string, userId: string) =>
    request<Room>(`/api/rooms/${id}/members/${userId}`, { method: 'DELETE' }),
  leaveRoom: (id: string) => request<void>(`/api/rooms/${id}/leave`, { method: 'POST' }),
  closeRoom: (id: string) => request<void>(`/api/rooms/${id}`, { method: 'DELETE' }),
}
