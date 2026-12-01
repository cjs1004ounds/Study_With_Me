import { useEffect, useRef, useState } from 'react'

import type { VideoSource } from '../../lib/characters'

interface Props {
  src: VideoSource
  poster?: string
  className?: string
}

/** 끝에서 이 정도 남았을 때 다음 영상으로 넘긴다 (24fps 기준 약 1.5프레임) */
const HANDOFF_SECONDS = 0.065

const supportsFrameCallback =
  typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype

/**
 * 짧은 루프 영상을 끊김 없이 반복 재생한다.
 *
 * 브라우저 기본 loop는 처음으로 돌아갈 때 잠깐 멈추는 경우가 있어서,
 * 같은 영상을 두 개 겹쳐 두고 끝나기 직전에 다른 쪽으로 넘겨 받는다.
 * requestVideoFrameCallback을 지원하지 않는 브라우저에서는 기본 loop를 쓴다.
 */
export default function SeamlessLoop({ src, poster, className }: Props) {
  const first = useRef<HTMLVideoElement>(null)
  const second = useRef<HTMLVideoElement>(null)
  const [front, setFront] = useState<0 | 1>(0)

  useEffect(() => {
    const videos = [first.current, second.current]
    const [a] = videos
    if (!a) return

    let disposed = false
    a.currentTime = 0
    void a.play().catch(() => undefined)

    if (!supportsFrameCallback || !videos[1]) {
      return () => {
        disposed = true
      }
    }

    const watch = (index: 0 | 1) => {
      const current = videos[index]
      const next = videos[index === 0 ? 1 : 0]
      if (!current || !next) return

      const onFrame: VideoFrameRequestCallback = (_now, meta) => {
        if (disposed) return
        const duration = current.duration
        if (Number.isFinite(duration) && duration > 0 && meta.mediaTime >= duration - HANDOFF_SECONDS) {
          next.currentTime = 0
          void next.play().catch(() => undefined)
          next.requestVideoFrameCallback(() => {
            if (disposed) return
            setFront(index === 0 ? 1 : 0)
            current.pause()
            current.currentTime = 0
            watch(index === 0 ? 1 : 0)
          })
          return
        }
        current.requestVideoFrameCallback(onFrame)
      }
      current.requestVideoFrameCallback(onFrame)
    }

    watch(0)
    return () => {
      disposed = true
    }
  }, [src.webm, src.mp4])

  const sources = (
    <>
      {src.webm && <source src={src.webm} type="video/webm" />}
      {src.mp4 && <source src={src.mp4} type="video/mp4" />}
    </>
  )

  return (
    <div className={className}>
      <video
        ref={first}
        className="loop-video"
        style={{ opacity: front === 0 ? 1 : 0 }}
        muted
        playsInline
        preload="auto"
        poster={poster}
        loop={!supportsFrameCallback}
        aria-hidden="true"
      >
        {sources}
      </video>
      {supportsFrameCallback && (
        <video
          ref={second}
          className="loop-video"
          style={{ opacity: front === 1 ? 1 : 0 }}
          muted
          playsInline
          preload="auto"
          aria-hidden="true"
        >
          {sources}
        </video>
      )}
    </div>
  )
}
