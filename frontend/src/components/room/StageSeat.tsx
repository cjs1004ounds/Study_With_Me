import { useState } from 'react'

import type { BuddyMode, RoomLook } from '../../lib/buddy'
import { DESK_EDGE_Y, ROOM_H, ROOM_W, SEAT_DROP, boxStyle, stageBox, stageScale } from '../../lib/stage'
import StageVideo from './StageVideo'

type StageLook = Extract<RoomLook, { kind: 'stage' }>

interface Props {
  look: StageLook
  mode: BuddyMode
  /** 목록의 미리보기처럼 움직이지 않는 그림으로 보여 줄 때 */
  still?: boolean
}

/** 배경을 뺀 캐릭터를 방의 책상 뒤에 앉힌다. 공부할 때와 쉴 때의 영상을 겹쳐 두고 하나만 보여 준다. */
export default function StageSeat({ look, mode, still }: Props) {
  const [failed, setFailed] = useState(false)
  const scale = stageScale(look.study)
  const studyBox = stageBox(look.study, scale, SEAT_DROP)
  const resting = mode === 'break'
  // 휴식 영상을 따로 만들지 못했으면 공부 영상을 그대로 쓴다.
  const hasRest = Boolean(look.rest.url) && look.rest.url !== look.study.url
  const showVideo = !still && !failed && Boolean(look.study.url)

  // 책상 위에 얹힌 소매와 손 바로 아래에 옅은 그림자를 깔아서, 공책 위에 놓인 것처럼 보이게 한다.
  const shadow = {
    left: `${((studyBox.left + studyBox.width * 0.18) / ROOM_W) * 100}%`,
    top: `${((DESK_EDGE_Y + SEAT_DROP - 6) / ROOM_H) * 100}%`,
    width: `${((studyBox.width * 0.64) / ROOM_W) * 100}%`,
    height: `${(34 / ROOM_H) * 100}%`,
  }

  return (
    <>
      <div className="stage-shadow" style={shadow} aria-hidden="true" />
      {showVideo ? (
        <>
          <StageVideo
            src={look.study.url!}
            width={look.study.width}
            height={look.study.height}
            edge={look.study.edge}
            finished={look.study.finished}
            playing={!resting || !hasRest}
            onError={() => setFailed(true)}
            className={resting && hasRest ? 'is-hidden' : ''}
            style={boxStyle(studyBox)}
          />
          {hasRest && (
            <StageVideo
              src={look.rest.url!}
              width={look.rest.width}
              height={look.rest.height}
              edge={look.rest.edge}
              finished={look.rest.finished}
              playing={resting}
              onError={() => setFailed(true)}
              className={resting ? '' : 'is-hidden'}
              style={boxStyle(stageBox(look.rest, scale, SEAT_DROP))}
            />
          )}
        </>
      ) : (
        <img className="stage-still" src={look.still} alt="" style={boxStyle(stageBox(look.study, scale))} />
      )}
    </>
  )
}
