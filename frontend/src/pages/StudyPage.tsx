import { ArrowLeft, Flag, Maximize, Minimize, Music, Settings2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import Drawer from '../components/study/Drawer'
import FinishDialog from '../components/study/FinishDialog'
import SceneVideo from '../components/study/SceneVideo'
import SettingsPanel from '../components/study/SettingsPanel'
import SoundPanel from '../components/study/SoundPanel'
import SpeechBubble from '../components/study/SpeechBubble'
import TimerCard from '../components/study/TimerCard'
import { usePersistentState } from '../hooks/usePersistentState'
import { useFullscreen, useIdle, useWakeLock } from '../hooks/useScreenHelpers'
import { useSoundEngine } from '../hooks/useSoundEngine'
import { useStudyTimer } from '../hooks/useStudyTimer'
import { DEMO_CHARACTER, pickLine, type StudyCharacter } from '../lib/characters'
import { josa } from '../lib/korean'
import { restTipAt } from '../lib/restTips'
import { addSession, listSessions, secondsOnDay, streakDays } from '../lib/sessions'
import { DEFAULT_SETTINGS, type StudySettings } from '../lib/studySettings'
import { syncSessions } from '../lib/sync'
import { PHASE_LABEL, formatClock, formatDuration, type PhaseEndEvent } from '../lib/timer'
import '../styles/study.css'

type Panel = 'sound' | 'settings' | null

interface Props {
  character?: StudyCharacter
}

export default function StudyPage({ character = DEMO_CHARACTER }: Props) {
  const navigate = useNavigate()
  const [settings, setSettings] = usePersistentState<StudySettings>('study.settings', DEFAULT_SETTINGS)
  const sound = useSoundEngine()
  const fullscreen = useFullscreen()

  const [panel, setPanel] = useState<Panel>(null)
  const [message, setMessage] = useState<{ id: number; text: string } | null>(null)
  const [restTipIndex, setRestTipIndex] = useState(() => Math.floor(Math.random() * 100))
  const [sessions, setSessions] = useState(() => listSessions())
  const [finishOpen, setFinishOpen] = useState(false)
  const [finishLine, setFinishLine] = useState('')

  const say = useCallback((text: string) => {
    setMessage({ id: Date.now(), text })
  }, [])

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
      addSession({
        characterId: character.id,
        startedAt: new Date(event.endedAt - event.elapsedMs).toISOString(),
        endedAt: new Date(event.endedAt).toISOString(),
        focusSeconds: Math.round(event.elapsedMs / 1000),
        completed: event.reason === 'completed',
      })
      setSessions(listSessions())
      void syncSessions()
    },
    [character.id],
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
  const { state } = timer
  const isRunning = state.status === 'running'
  const isBreak = state.phase !== 'focus'

  const handleStart = useCallback(async () => {
    await sound.ensureStarted()
    if (state.status === 'idle' && state.phase === 'focus') {
      say(pickLine(state.completedFocus === 0 ? character.lines.start : character.lines.resume))
    }
    timer.start()
  }, [sound, state.status, state.phase, state.completedFocus, say, character.lines, timer])

  const handleFinish = useCallback(() => {
    const event = timer.finish()
    if (event) recordFocus(event)
    setFinishLine(pickLine(character.lines.finish))
    setFinishOpen(true)
    setPanel(null)
  }, [timer, recordFocus, character.lines.finish])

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

  useWakeLock(isRunning)
  const idle = useIdle(isRunning && panel === null && !finishOpen)

  // 탭 제목에 남은 시간을 보여 준다.
  useEffect(() => {
    const base = 'Study With Me'
    document.title = state.status === 'idle' ? base : `${formatClock(timer.remainingMs)} ${PHASE_LABEL[state.phase]} | ${base}`
  }, [timer.remainingMs, state.status, state.phase])

  useEffect(() => () => {
    document.title = 'Study With Me'
  }, [])

  // 단축키: 스페이스 시작/일시정지, F 전체화면, M 음소거
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      if (event.code === 'Space') {
        event.preventDefault()
        if (isRunning) timer.pause()
        else void handleStart()
      } else if (event.key === 'f' || event.key === 'F') {
        void fullscreen.toggle()
      } else if (event.key === 'm' || event.key === 'M') {
        sound.setMuted(!sound.muted)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isRunning, timer, handleStart, fullscreen, sound])

  const togglePanel = (next: Exclude<Panel, null>) => setPanel((current) => (current === next ? null : next))

  return (
    <div className={`study ${idle ? 'is-idle' : ''} ${isBreak ? 'is-break' : ''}`}>
      <SceneVideo
        src={isBreak ? character.breakLoop : character.studyLoop}
        poster={character.poster}
        label={`${josa(character.name, '이', '가')} ${isBreak ? '쉬고' : '공부하고'} 있는 모습`}
      />
      <div className="study-vignette" aria-hidden="true" />

      <header className="study-topbar">
        <Link to="/" className="study-back" aria-label="나가기">
          <ArrowLeft size={18} />
          <span>{character.name}</span>
        </Link>

        <div className="study-topbar-right">
          <div className="goal-pill" title="하루 목표">
            <svg className="goal-ring" viewBox="0 0 36 36" aria-hidden="true">
              <circle cx="18" cy="18" r="15" />
              <circle cx="18" cy="18" r="15" style={{ strokeDashoffset: 94.25 * (1 - goalRatio) }} />
            </svg>
            <span>
              오늘 <strong>{todaySeconds < 60 ? '0분' : formatDuration(todaySeconds * 1000)}</strong>
              <em> / {formatDuration(goalSeconds * 1000)}</em>
            </span>
            {streak > 0 && <span className="streak">{streak}일째</span>}
          </div>

          <button
            type="button"
            className={`glass-button ${panel === 'sound' ? 'is-active' : ''}`}
            onClick={() => {
              void sound.ensureStarted()
              togglePanel('sound')
            }}
            aria-label="소리"
            title="소리"
          >
            <Music size={18} />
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

      <SpeechBubble message={message} />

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

      {!sound.started && state.status === 'idle' && (
        <div className="study-hint">
          <span>시작하면 배경 소리도 함께 켜져요</span>
          <span className="study-hint-keys">
            <kbd>Space</kbd> 시작 <kbd>F</kbd> 전체화면 <kbd>M</kbd> 음소거
          </span>
        </div>
      )}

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

      <Drawer title="설정" open={panel === 'settings'} onClose={() => setPanel(null)}>
        <SettingsPanel settings={settings} onChange={setSettings} />
      </Drawer>

      <FinishDialog
        open={finishOpen}
        characterName={character.name}
        line={finishLine}
        todaySeconds={savedToday}
        goalMinutes={settings.dailyGoalMinutes}
        streak={streak}
        onContinue={() => setFinishOpen(false)}
        onLeave={() => navigate('/')}
      />
    </div>
  )
}
