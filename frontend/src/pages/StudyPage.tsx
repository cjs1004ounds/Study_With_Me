import {
  ArrowLeft,
  Check,
  Flag,
  Keyboard,
  LampDesk,
  ListTodo,
  Maximize,
  MessageSquareText,
  Minimize,
  Music,
  PictureInPicture2,
  Settings2,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import Drawer from '../components/study/Drawer'
import FinishDialog from '../components/study/FinishDialog'
import MiniPlayer from '../components/study/MiniPlayer'
import DecorPanel from '../components/room/DecorPanel'
import RoomStrip from '../components/rooms/RoomStrip'
import StudyScene from '../components/room/StudyScene'
import SettingsPanel from '../components/study/SettingsPanel'
import ShortcutHelp from '../components/study/ShortcutHelp'
import SoundPanel from '../components/study/SoundPanel'
import DialogueBox from '../components/study/DialogueBox'
import TalkInput from '../components/study/TalkInput'
import TalkPanel from '../components/study/TalkPanel'
import TasksPanel from '../components/study/TasksPanel'
import TimerCard from '../components/study/TimerCard'
import { useAuth } from '../hooks/useAuth'
import { usePersistentState } from '../hooks/usePersistentState'
import { usePipWindow } from '../hooks/usePipWindow'
import { usePresence } from '../hooks/usePresence'
import { useRoom } from '../hooks/useRoom'
import { useFullscreen, useIdle, useWakeLock } from '../hooks/useScreenHelpers'
import { useSoundEngine } from '../hooks/useSoundEngine'
import { useStudyTimer } from '../hooks/useStudyTimer'
import { useTalk } from '../hooks/useTalk'
import { useTasks } from '../hooks/useTasks'
import { api } from '../lib/api'
import { DEMO_CHARACTER, goalLine, pickLine, unlockLine, type StudyCharacter } from '../lib/characters'
import { josa } from '../lib/korean'
import { talkPrompts } from '../lib/talkPrompts'
import { restTipAt } from '../lib/restTips'
import { hasVideo, newlyUnlocked, resolveTime, resolveWeather } from '../lib/room'
import { addSession, dayKey, listSessions, secondsOnDay, streakDays, totalSeconds } from '../lib/sessions'
import { loadJSON, saveJSON } from '../lib/storage'
import { DEFAULT_SETTINGS, type StudySettings } from '../lib/studySettings'
import { syncSessions } from '../lib/sync'
import { PHASE_LABEL, formatClock, formatDuration, type PhaseEndEvent } from '../lib/timer'

type Panel = 'tasks' | 'talk' | 'sound' | 'decor' | 'settings' | null

interface Props {
  character?: StudyCharacter
}

export default function StudyPage({ character = DEMO_CHARACTER }: Props) {
  const navigate = useNavigate()
  const [settings, setSettings] = usePersistentState<StudySettings>('study.settings', DEFAULT_SETTINGS)
  const sound = useSoundEngine()
  const fullscreen = useFullscreen()
  const tasks = useTasks()
  const pip = usePipWindow()

  const [panel, setPanel] = useState<Panel>(null)
  const [restTipIndex, setRestTipIndex] = useState(() => Math.floor(Math.random() * 100))
  const [sessions, setSessions] = useState(() => listSessions())
  const [finishOpen, setFinishOpen] = useState(false)
  const [finishLine, setFinishLine] = useState('')
  const [helpOpen, setHelpOpen] = useState(false)
  // 구간이 바뀔 때 하는 말 뒤에 차례로 알릴 말 (목표를 채움, 새 소품이 생김)
  const [news, setNews] = useState<string[]>([])

  const talk = useTalk(character.id)
  const { say } = talk
  const auth = useAuth()
  // 모델이 연결돼 있고 로그인했을 때만 쓸 수 있는 기능들
  const assistant = Boolean(auth.me?.user && auth.me.usage?.assistant)
  // 말 걸기와 마무리 인사는 서버에 있는 캐릭터만 된다. 기본 캐릭터는 브라우저에만 있다.
  const canTalk = assistant && character.id !== DEMO_CHARACTER.id
  const remarkRequest = useRef(0)
  // 미리 받아 둔 오늘의 첫 인사. 시작을 누를 때 한 번 쓴다.
  const greeting = useRef<string | null>(null)
  // 말 걸기 단추를 누를 때마다 바꿔서 입력창으로 초점을 옮긴다.
  const [talkFocus, setTalkFocus] = useState(0)

  const notify = useCallback(
    (title: string, body: string) => {
      if (!settings.notify || !document.hidden || !('Notification' in window)) return
      if (Notification.permission !== 'granted') return
      try {
        new Notification(title, { body, icon: character.icon, silent: true })
      } catch {
        // 일부 모바일 브라우저는 페이지에서 직접 알림을 만들 수 없다.
      }
    },
    [settings.notify, character.icon],
  )

  const recordFocus = useCallback(
    (event: PhaseEndEvent) => {
      if (event.phase !== 'focus') return
      const earlier = listSessions()
      const before = totalSeconds(earlier)
      const day = new Date(event.endedAt)
      const goal = settings.dailyGoalMinutes * 60
      addSession({
        characterId: character.id,
        startedAt: new Date(event.endedAt - event.elapsedMs).toISOString(),
        endedAt: new Date(event.endedAt).toISOString(),
        focusSeconds: Math.round(event.elapsedMs / 1000),
        completed: event.reason === 'completed',
      })
      const after = listSessions()
      setSessions(after)
      void syncSessions()
      const fresh: string[] = []
      // 이번 집중 시간으로 오늘 목표를 처음 넘겼으면 알아봐 준다.
      if (secondsOnDay(earlier, day) < goal && secondsOnDay(after, day) >= goal) fresh.push(goalLine(character.lines))
      // 공부 시간이 쌓여서 새 소품이 생기면 캐릭터가 알려 준다.
      const unlocked = newlyUnlocked(before, totalSeconds(after))
      if (unlocked.length > 0) fresh.push(unlockLine(character.lines, unlocked.map((item) => item.label)))
      if (fresh.length > 0) setNews((queue) => [...queue, ...fresh])
    },
    [character.id, character.lines, settings.dailyGoalMinutes],
  )

  const handlePhaseEnd = useCallback(
    (event: PhaseEndEvent) => {
      recordFocus(event)
      if (event.phase === 'focus') {
        setRestTipIndex((index) => index + 1)
        say(pickLine(character.lines.rest))
        sound.chime('break', settings.chimeVolume)
        notify('쉬는 시간이에요', pickLine(character.lines.rest))
      } else {
        say(pickLine(character.lines.resume))
        sound.chime('focus', settings.chimeVolume)
        notify('다시 집중할 시간이에요', pickLine(character.lines.resume))
      }
    },
    [recordFocus, say, sound, settings.chimeVolume, notify, character.lines],
  )

  const timer = useStudyTimer({ config: settings.timer, onPhaseEnd: handlePhaseEnd })

  // 알릴 말은 앞의 말을 읽을 틈을 두고 하나씩 한다.
  useEffect(() => {
    if (news.length === 0) return
    const timeout = window.setTimeout(() => {
      say(news[0])
      setNews((queue) => queue.slice(1))
    }, 4500)
    return () => window.clearTimeout(timeout)
  }, [news, say])
  const { state } = timer
  const isRunning = state.status === 'running'

  // 로그인했으면 친구와 공부방에 지금 상태를 알려 준다.
  usePresence({
    enabled: Boolean(auth.me?.user),
    timer: state,
    characterId: character.id,
    goalMinutes: settings.dailyGoalMinutes,
  })
  const isBreak = state.phase !== 'focus'

  // 하루의 첫 인사는 남은 할 일과 최근 기록에 맞춰 쓴 것을 미리 받아 둔다. 캐릭터마다 하루에 한 번만 받는다.
  // 시작을 누를 때까지 오지 않으면 미리 써 둔 대사를 쓰므로 시작이 늦어지지 않는다.
  useEffect(() => {
    if (!canTalk) return
    const now = new Date()
    const key = `greeting.${character.id}`
    if (loadJSON<string | null>(key, null) === dayKey(now)) return
    const saved = listSessions()
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1)
    const controller = new AbortController()
    api
      .remark(
        character.id,
        {
          kind: 'start',
          today_minutes: Math.round(secondsOnDay(saved, now) / 60),
          yesterday_minutes: Math.round(secondsOnDay(saved, yesterday) / 60),
          goal_minutes: settings.dailyGoalMinutes,
          streak_days: streakDays(saved, now),
          done_tasks: [],
          pending_tasks: tasks.tasks
            .filter((task) => !task.done)
            .map((task) => task.text)
            .slice(0, 8),
        },
        controller.signal,
      )
      .then((result) => {
        greeting.current = result.line
        // 받은 날을 적어 둬서 오늘은 다시 받지 않는다.
        saveJSON(key, dayKey(now))
      })
      .catch(() => undefined)
    return () => controller.abort()
    // 화면을 열 때 한 번만 받는다. 그 뒤에 바뀐 할 일이나 설정으로 다시 받지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canTalk, character.id])

  const handleStart = useCallback(async () => {
    await sound.ensureStarted()
    if (state.status === 'idle' && state.phase === 'focus') {
      const written = pickLine(state.completedFocus === 0 ? character.lines.start : character.lines.resume)
      say(greeting.current ?? written)
      greeting.current = null
    }
    timer.start()
  }, [sound, state.status, state.phase, state.completedFocus, say, character.lines, timer])

  const handleFinish = useCallback(() => {
    const event = timer.finish()
    if (event) recordFocus(event)
    const written = pickLine(character.lines.finish)
    const request = (remarkRequest.current += 1)
    const show = (line: string) => {
      // 그사이에 다시 마치기를 눌렀으면 늦게 온 답은 버린다.
      if (remarkRequest.current !== request) return
      setFinishLine(line)
      say(line, true)
    }
    setFinishOpen(true)
    setPanel(null)
    if (!canTalk) {
      show(written)
      return
    }

    // 오늘 한 일에 맞춘 인사를 받아 본다. 늦거나 실패하면 미리 써 둔 대사를 쓴다.
    setFinishLine('')
    const saved = listSessions()
    const now = new Date()
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 7000)
    api
      .remark(
        character.id,
        {
          kind: 'finish',
          today_minutes: Math.round(secondsOnDay(saved, now) / 60),
          goal_minutes: settings.dailyGoalMinutes,
          streak_days: streakDays(saved, now),
          done_tasks: tasks.tasks
            .filter((task) => task.done)
            .map((task) => task.text)
            .slice(0, 8),
        },
        controller.signal,
      )
      .then((result) => show(result.line ?? written))
      .catch(() => show(written))
      .finally(() => window.clearTimeout(timeout))
  }, [timer, recordFocus, character.id, character.lines.finish, canTalk, say, settings.dailyGoalMinutes, tasks.tasks])

  // 오늘 공부 시간: 저장된 기록 + 지금 진행 중인 집중 시간
  const today = new Date(timer.now)
  const savedToday = secondsOnDay(sessions, today)
  const streak = streakDays(sessions, today)
  const liveFocusSeconds =
    state.phase === 'focus' && state.status !== 'idle'
      ? Math.floor((timer.progress * settings.timer.focusMinutes * 60_000) / 1000)
      : 0
  const todaySeconds = savedToday + liveFocusSeconds
  const goalSeconds = settings.dailyGoalMinutes * 60
  const goalRatio = Math.min(1, todaySeconds / goalSeconds)

  // 방 장면
  const roomState = useRoom(totalSeconds(sessions))
  const { room } = roomState
  const rainOn = sound.started && !sound.muted && sound.levels.rain > 0.02
  const sceneTime = resolveTime(room.time, today)
  const sceneWeather = resolveWeather(room.weather, rainOn)
  const buddyMode = isBreak ? 'break' : isRunning ? 'focus' : 'idle'
  const writingProgress = state.phase === 'focus' ? timer.progress : 1
  const sceneLabel = `${josa(character.name, '이', '가')} ${isBreak ? '쉬고' : '공부하고'} 있는 모습`
  const toggleLamp = useCallback(() => roomState.update({ lampOn: !room.lampOn }), [roomState, room.lampOn])

  useWakeLock(isRunning)
  const idle = useIdle(isRunning && panel === null && !finishOpen && !helpOpen)

  const completeTask = useCallback(
    (id: string) => {
      if (tasks.toggle(id)) say(pickLine(character.lines.task_done))
    },
    [tasks, say, character.lines.task_done],
  )

  const sendTalk = useCallback(
    async (text: string) => {
      const history = talk.entries.slice(-8).map((entry) => ({ mine: entry.from === 'me', text: entry.text.slice(0, 300) }))
      talk.addMine(text)
      const result = await api.talk(character.id, {
        message: text,
        history,
        phase: isBreak ? 'break' : isRunning ? 'focus' : 'idle',
        today_minutes: Math.round(todaySeconds / 60),
        current_task: tasks.current?.text ?? '',
      })
      // 기록을 보고 있을 때는 대화창을 따로 띄우지 않는다.
      say(result.reply, panel === 'talk')
    },
    [talk, character.id, isBreak, isRunning, todaySeconds, tasks, say, panel],
  )

  const suggestSteps = useCallback(async (text: string) => (await api.splitTask(text)).steps, [])

  const togglePip = useCallback(() => {
    if (pip.pipWindow) pip.close()
    else void pip.open()
  }, [pip])

  // 탭 제목에 남은 시간을 보여 준다.
  useEffect(() => {
    const base = 'Lampling'
    document.title = state.status === 'idle' ? base : `${formatClock(timer.remainingMs)} ${PHASE_LABEL[state.phase]} | ${base}`
  }, [timer.remainingMs, state.status, state.phase])

  useEffect(() => () => {
    document.title = 'Lampling'
  }, [])

  const togglePanel = useCallback(
    (next: Exclude<Panel, null>) => setPanel((current) => (current === next ? null : next)),
    [],
  )

  // 단축키
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      // 마치기 창이 떠 있으면 뒤의 화면은 움직이지 않는다. Esc는 조금 더 하기와 같다.
      if (finishOpen) {
        if (event.key === 'Escape') setFinishOpen(false)
        return
      }

      const key = event.key.toLowerCase()
      if (event.code === 'Space') {
        event.preventDefault()
        if (isRunning) timer.pause()
        else void handleStart()
      } else if (key === 'f') {
        void fullscreen.toggle()
      } else if (key === 'm') {
        sound.setMuted(!sound.muted)
      } else if (key === 't') {
        togglePanel('tasks')
      } else if (key === 'l') {
        togglePanel('talk')
      } else if (key === 's') {
        void sound.ensureStarted()
        togglePanel('sound')
      } else if (key === 'd') {
        togglePanel('decor')
      } else if (key === 'p' && pip.supported) {
        togglePip()
      } else if (event.key === '?') {
        setHelpOpen((open) => !open)
      } else if (event.key === 'Escape') {
        setHelpOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isRunning, timer, handleStart, fullscreen, sound, togglePanel, pip.supported, togglePip, finishOpen])

  return (
    <main className={`study ${idle ? 'is-idle' : ''} ${isBreak ? 'is-break' : ''}`}>
      <StudyScene
        character={character}
        mode={buddyMode}
        room={room}
        time={sceneTime}
        weather={sceneWeather}
        decor={roomState.visibleDecor}
        progress={writingProgress}
        note={tasks.current?.text}
        label={sceneLabel}
        onToggleLamp={toggleLamp}
      />
      <div className="study-vignette" aria-hidden="true" />

      <header className="study-topbar">
        <div className="study-topbar-left">
          <Link to="/" className="study-back" aria-label="나가기">
            <ArrowLeft size={18} />
            <span>{character.name}</span>
          </Link>
          {auth.me?.user && <RoomStrip userId={auth.me.user.id} />}
        </div>

        <div className="study-topbar-right">
          <div className="goal-pill" title="하루 목표">
            <svg className="goal-ring" viewBox="0 0 36 36" aria-hidden="true">
              <circle cx="18" cy="18" r="15" />
              <circle cx="18" cy="18" r="15" style={{ strokeDashoffset: 94.25 * (1 - goalRatio) }} />
            </svg>
            <span>
              <span className="goal-label">오늘 </span>
              <strong>{todaySeconds < 60 ? '0분' : formatDuration(todaySeconds * 1000)}</strong>
              <em> / {formatDuration(goalSeconds * 1000)}</em>
            </span>
            {streak > 0 && <span className="streak">{streak}일째</span>}
          </div>

          <button
            type="button"
            className={`glass-button ${panel === 'tasks' ? 'is-active' : ''}`}
            onClick={() => togglePanel('tasks')}
            aria-label="할 일"
            title="할 일 (T)"
          >
            <ListTodo size={18} />
          </button>
          <button
            type="button"
            className={`glass-button study-talk ${panel === 'talk' ? 'is-active' : ''}`}
            onClick={() => togglePanel('talk')}
            aria-label="대화 기록"
            title="대화 기록 (L)"
          >
            <MessageSquareText size={18} />
          </button>
          <button
            type="button"
            className={`glass-button ${panel === 'sound' ? 'is-active' : ''}`}
            onClick={() => {
              void sound.ensureStarted()
              togglePanel('sound')
            }}
            aria-label="소리"
            title="소리 (S)"
          >
            <Music size={18} />
          </button>
          <button
            type="button"
            className={`glass-button ${panel === 'decor' ? 'is-active' : ''}`}
            onClick={() => togglePanel('decor')}
            aria-label="방 꾸미기"
            title="방 꾸미기 (D)"
          >
            <LampDesk size={18} />
          </button>
          <button
            type="button"
            className={`glass-button ${panel === 'settings' ? 'is-active' : ''}`}
            onClick={() => togglePanel('settings')}
            aria-label="설정"
            title="설정"
          >
            <Settings2 size={18} />
          </button>
          {pip.supported && (
            <button
              type="button"
              className={`glass-button study-pip ${pip.pipWindow ? 'is-active' : ''}`}
              onClick={togglePip}
              aria-label={pip.pipWindow ? '작은 창 닫기' : '작은 창으로 띄우기'}
              title="작은 창으로 띄우기 (P)"
            >
              <PictureInPicture2 size={18} />
            </button>
          )}
          <button
            type="button"
            className="glass-button study-fullscreen"
            onClick={() => void fullscreen.toggle()}
            aria-label={fullscreen.isFullscreen ? '전체화면 나가기' : '전체화면'}
            title="전체화면 (F)"
          >
            {fullscreen.isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
          <button type="button" className="glass-button with-label" onClick={handleFinish} title="오늘은 여기까지">
            <Flag size={16} />
            <span>마치기</span>
          </button>
        </div>
      </header>

      {/* 좁은 화면에서는 이 둘을 아래에서부터 차례로 쌓는다. */}
      <div className="study-bottom">
        <div className="study-timer-slot">
          <TimerCard
            phase={state.phase}
            status={state.status}
            remainingMs={timer.remainingMs}
            progress={timer.progress}
            completedFocus={state.completedFocus}
            longBreakEvery={settings.timer.longBreakEvery}
            icon={character.icon}
            characterName={character.name}
            restTip={restTipAt(restTipIndex)}
            onStart={() => void handleStart()}
            onPause={timer.pause}
            onSkip={timer.skip}
            onReset={timer.reset}
          />
        </div>

        <div className="study-bottom-left">
          <DialogueBox
            name={character.name}
            message={talk.message}
            onOpenLog={() => setPanel('talk')}
            onReply={
              canTalk
                ? () => {
                    setPanel('talk')
                    setTalkFocus((count) => count + 1)
                  }
                : undefined
            }
          />
          {tasks.current ? (
            <div className="current-task">
              <span className="current-task-label">지금 하는 일</span>
              <span className="current-task-text">{tasks.current.text}</span>
              <button
                type="button"
                className="current-task-done"
                onClick={() => completeTask(tasks.current!.id)}
                aria-label="완료"
                title="완료"
              >
                <Check size={16} />
              </button>
            </div>
          ) : (
            state.status === 'idle' && (
              <button type="button" className="current-task is-empty" onClick={() => setPanel('tasks')}>
                <ListTodo size={16} />
                <span>오늘 할 일을 정하고 시작해 보세요</span>
              </button>
            )
          )}

          {!sound.started && state.status === 'idle' && (
            <div className="study-hint">
              <span>시작하면 배경 소리도 함께 켜져요</span>
              <span className="study-hint-keys">
                <kbd>Space</kbd> 시작 <kbd>F</kbd> 전체화면 <kbd>M</kbd> 음소거
                <button type="button" className="study-hint-more" onClick={() => setHelpOpen(true)}>
                  <Keyboard size={14} />
                  전체 단축키
                </button>
              </span>
            </div>
          )}
        </div>
      </div>

      <Drawer title="오늘 할 일" open={panel === 'tasks'} onClose={() => setPanel(null)}>
        <TasksPanel
          tasks={tasks.tasks}
          currentId={tasks.currentId}
          onAdd={tasks.add}
          onToggle={completeTask}
          onRemove={tasks.remove}
          onMove={tasks.move}
          onFocus={tasks.setCurrentId}
          onSuggestSteps={assistant ? suggestSteps : undefined}
          onSplit={tasks.split}
        />
      </Drawer>

      <Drawer title={`${josa(character.name, '과', '와')} 나눈 말`} open={panel === 'talk'} onClose={() => setPanel(null)}>
        <TalkPanel
          name={character.name}
          entries={talk.entries}
          open={panel === 'talk'}
          onClear={talk.clear}
          footer={
            canTalk ? (
              <TalkInput
                name={character.name}
                onSend={sendTalk}
                prompts={talkPrompts(isBreak ? 'break' : isRunning ? 'focus' : 'idle')}
                focusToken={talkFocus}
              />
            ) : undefined
          }
        />
      </Drawer>

      <Drawer title="소리" open={panel === 'sound'} onClose={() => setPanel(null)}>
        <SoundPanel
          levels={sound.levels}
          master={sound.master}
          muted={sound.muted}
          onLevel={sound.setLevel}
          onLevels={sound.setLevels}
          onMaster={sound.setMaster}
          onMuted={sound.setMuted}
        />
      </Drawer>

      <Drawer title="방 꾸미기" open={panel === 'decor'} onClose={() => setPanel(null)}>
        <DecorPanel
          room={room}
          totalSeconds={totalSeconds(sessions)}
          canUseRoom={Boolean(character.look)}
          canUseVideo={Boolean(character.look) && character.id !== 'demo' && hasVideo(character)}
          onChange={roomState.update}
        />
      </Drawer>

      <Drawer title="설정" open={panel === 'settings'} onClose={() => setPanel(null)}>
        <SettingsPanel settings={settings} onChange={setSettings} />
      </Drawer>

      <ShortcutHelp open={helpOpen} pipSupported={pip.supported} onClose={() => setHelpOpen(false)} />

      {pip.pipWindow && (
        <MiniPlayer
          container={pip.pipWindow.document.body}
          scene={
            <StudyScene
              character={character}
              mode={buddyMode}
              room={room}
              time={sceneTime}
              weather={sceneWeather}
              decor={roomState.visibleDecor}
              progress={writingProgress}
              note={tasks.current?.text}
              label={sceneLabel}
              compact
            />
          }
          phase={state.phase}
          status={state.status}
          remainingMs={timer.remainingMs}
          progress={timer.progress}
          currentTask={tasks.current?.text}
          onToggle={() => (isRunning ? timer.pause() : void handleStart())}
        />
      )}

      <FinishDialog
        open={finishOpen}
        characterName={character.name}
        line={finishLine}
        todaySeconds={savedToday}
        goalMinutes={settings.dailyGoalMinutes}
        streak={streak}
        doneTasks={tasks.tasks.filter((task) => task.done).length}
        onContinue={() => setFinishOpen(false)}
        onLeave={() => navigate('/')}
      />
    </main>
  )
}
