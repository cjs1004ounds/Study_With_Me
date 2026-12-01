import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'

import { api } from '../lib/api'
import { toStudyCharacter } from '../lib/characterAssets'
import type { StudyCharacter } from '../lib/characters'
import StudyPage from './StudyPage'

/** 서버에 있는 캐릭터를 불러와 공부 화면을 띄운다. */
export default function StudyCharacterPage() {
  const { characterId = '' } = useParams()
  const [character, setCharacter] = useState<StudyCharacter | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    api
      .getCharacter(characterId)
      .then((detail) => {
        if (cancelled) return
        if (detail.status !== 'ready') {
          setError('아직 완성되지 않은 캐릭터예요.')
          return
        }
        setCharacter(toStudyCharacter(detail))
      })
      .catch((caught: Error) => {
        if (!cancelled) setError(caught.message)
      })
    return () => {
      cancelled = true
    }
  }, [characterId])

  if (character) return <StudyPage key={character.id} character={character} />

  return (
    <div className="study-loading">
      {error ? (
        <>
          <p>{error}</p>
          <Link to={`/characters/${characterId}`} className="button-secondary">
            캐릭터 보러 가기
          </Link>
        </>
      ) : (
        <p>공부방을 준비하고 있어요</p>
      )}
    </div>
  )
}
