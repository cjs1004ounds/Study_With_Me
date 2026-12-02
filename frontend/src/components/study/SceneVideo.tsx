import { useEffect, useState } from 'react'

import type { VideoSource } from '../../lib/characters'
import SeamlessLoop from './SeamlessLoop'

interface Props {
  src: VideoSource
  poster?: string
  label: string
}

interface Layer {
  key: string
  src: VideoSource
}

const FADE_MS = 900

function keyOf(src: VideoSource): string {
  return `${src.webm ?? ''}|${src.mp4 ?? ''}`
}

/** 공부 영상과 휴식 영상이 바뀔 때 부드럽게 겹쳐서 전환한다. */
export default function SceneVideo({ src, poster, label }: Props) {
  const currentKey = keyOf(src)
  const [layers, setLayers] = useState<Layer[]>(() => [{ key: currentKey, src }])
  const [shownKey, setShownKey] = useState(currentKey)

  // 영상이 바뀌면 이전 영상 위에 새 영상을 겹쳐서 띄운다.
  if (shownKey !== currentKey) {
    setShownKey(currentKey)
    setLayers((prev) => [...prev.slice(-1), { key: currentKey, src }])
  }

  // 페이드가 끝나면 뒤에 깔린 이전 영상을 정리한다.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setLayers((prev) => prev.filter((layer) => layer.key === currentKey))
    }, FADE_MS)
    return () => window.clearTimeout(timer)
  }, [currentKey])

  return (
    <>
      {/* 세로 화면에서 영상 아래쪽을 채우는 흐린 배경 */}
      {poster && <img className="scene-backdrop" src={poster} alt="" aria-hidden="true" />}
      <div className="scene" role="img" aria-label={label}>
        {poster && <img className="scene-poster" src={poster} alt="" />}
        {layers.map((layer, index) => (
          <SeamlessLoop
            key={layer.key}
            src={layer.src}
            poster={index === 0 ? poster : undefined}
            className={`scene-layer ${index === layers.length - 1 ? 'is-entering' : ''}`}
          />
        ))}
      </div>
    </>
  )
}
