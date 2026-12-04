/**
 * 램플링 만들기 화면의 문구.
 *
 * 서버가 어떤 방식으로 만드는지에 따라 단계의 뜻이 달라진다.
 * - character: 캐릭터 이미지를 받아서 책상에 앉은 모습을 여러 장 그리고, 그중 하나를 고른다.
 * - scene: 캐릭터가 이미 책상에 앉아 있는 그림 한 장을 받아서 그대로 영상으로 만든다.
 * - stage: 캐릭터 그림을 받아서 책상에 앉은 모습을 새로 그리고, 캐릭터만 움직이게 해서 방에 앉힌다.
 */
import type { CharacterDetail } from './api'

export type SourceKind = 'character' | 'scene' | 'stage'

type Status = CharacterDetail['status']

export interface CreationCopy {
  /** 세 번째 단계의 이름 */
  pictureStep: string
  status: Record<Status, string>
  busy: Partial<Record<Status, { title: string; body: string }>>
  profile: { confirm: string }
  picture: {
    title: string
    body: string
    groupLabel: string
    alt: (index: number) => string
    confirm: string
    /** 그림을 다시 만드는 버튼. 다시 만들 것이 없는 방식이면 null */
    regenerate: string | null
  }
  loops: {
    reviewBody: string
    readyBody: string
    /** 다른 그림을 고르러 돌아가는 버튼. 고를 그림이 하나뿐이면 null */
    repick: string | null
  }
}

const COMMON_STATUS = {
  draft: '준비 중',
  analyzing: '분석 중',
  review_profile: '프로필 확인 필요',
  generating_loops: '영상 만드는 중',
  review_loops: '영상 확인 필요',
  ready: '완성',
  failed: '다시 시도 필요',
} as const

const ANALYZING = { title: '캐릭터를 살펴보고 있어요', body: '색과 어울리는 말투를 정리하는 중이에요.' }

const CHARACTER_COPY: CreationCopy = {
  pictureStep: '피규어 선택',
  status: { ...COMMON_STATUS, generating_figure: '피규어 만드는 중', pick_figure: '피규어 선택 필요' },
  busy: {
    analyzing: ANALYZING,
    generating_figure: {
      title: '피규어 후보를 만들고 있어요',
      body: '책상 앞에 앉은 모습으로 몇 가지 후보를 그리는 중이에요. 몇 분 정도 걸릴 수 있어요.',
    },
    generating_loops: {
      title: '공부하는 영상을 만들고 있어요',
      body: '공부하는 모습과 쉬는 모습을 짧은 영상으로 만드는 중이에요. 시간이 꽤 걸릴 수 있어요.',
    },
  },
  profile: { confirm: '이대로 피규어 만들기' },
  picture: {
    title: '마음에 드는 피규어를 골라 주세요',
    body: '고른 모습 그대로 공부하는 영상과 쉬는 영상을 만들어요.',
    groupLabel: '피규어 후보',
    alt: (index) => `피규어 후보 ${index + 1}`,
    confirm: '이 모습으로 영상 만들기',
    regenerate: '후보 다시 만들기',
  },
  loops: {
    reviewBody: '반복 재생해 보고 어색한 부분이 없는지 확인해 주세요. 마음에 들지 않으면 영상만 다시 만들 수 있어요.',
    readyBody: '다른 모습이 필요하면 영상이나 피규어를 다시 만들 수 있어요.',
    repick: '다른 피규어 고르기',
  },
}

const SCENE_COPY: CreationCopy = {
  pictureStep: '그림 확인',
  status: { ...COMMON_STATUS, generating_figure: '그림 준비 중', pick_figure: '그림 확인 필요' },
  busy: {
    analyzing: ANALYZING,
    generating_figure: {
      title: '올린 그림을 준비하고 있어요',
      body: '영상으로 만들기 좋은 크기로 맞추는 중이에요. 금방 끝나요.',
    },
    generating_loops: {
      title: '그림을 움직이는 영상으로 만들고 있어요',
      body: '공부하는 모습과 쉬는 모습을 5초짜리 영상으로 하나씩 만드는 중이에요. 몇 분 정도 걸려요.',
    },
  },
  profile: { confirm: '이대로 다음 단계로' },
  picture: {
    title: '이 그림으로 영상을 만들까요?',
    body: '이 그림 그대로 공부하는 영상과 쉬는 영상을 만들어요. 영상을 만들면 만들 수 있는 횟수가 한 번 줄어요.',
    groupLabel: '영상으로 만들 그림',
    alt: () => '영상으로 만들 그림',
    confirm: '이 그림으로 영상 만들기',
    regenerate: null,
  },
  loops: {
    reviewBody:
      '반복 재생해 보고 어색한 부분이 없는지 확인해 주세요. 영상을 다시 만들면 만들 수 있는 횟수가 한 번 더 줄어요.',
    readyBody: '영상을 다시 만들 수 있어요. 다시 만들면 만들 수 있는 횟수가 한 번 줄어요. 그림을 바꾸려면 램플링을 새로 만들어 주세요.',
    repick: null,
  },
}

const STAGE_COPY: CreationCopy = {
  pictureStep: '그림 확인',
  status: { ...COMMON_STATUS, generating_figure: '그림 그리는 중', pick_figure: '그림 확인 필요' },
  busy: {
    analyzing: ANALYZING,
    generating_figure: {
      title: '책상에 앉은 모습을 그리고 있어요',
      body: '올린 그림을 보고 작은 피규어 모습으로 다시 그리는 중이에요. 1분쯤 걸려요.',
    },
    generating_loops: {
      title: '움직이는 모습을 만들고 있어요',
      body: '공부하는 모습과 쉬는 모습을 영상으로 만들고, 캐릭터만 남겨서 방에 앉히는 중이에요. 5분쯤 걸려요.',
    },
  },
  profile: { confirm: '이대로 그림 그리기' },
  picture: {
    title: '이 모습으로 만들까요?',
    body: '초록 배경과 분홍 책상은 나중에 지워져요. 캐릭터만 남아서 공부방 책상에 앉아요. 영상을 만들면 만들 수 있는 횟수가 한 번 줄어요.',
    groupLabel: '책상에 앉은 모습',
    alt: (index) => `책상에 앉은 모습 ${index + 1}`,
    confirm: '이 모습으로 영상 만들기',
    regenerate: '다시 그리기',
  },
  loops: {
    reviewBody:
      '공부방에 앉은 모습을 확인해 주세요. 왼쪽은 집중할 때, 오른쪽은 쉴 때예요. 영상을 다시 만들면 만들 수 있는 횟수가 한 번 더 줄어요.',
    readyBody: '영상을 다시 만들거나 그림부터 다시 그릴 수 있어요. 영상을 다시 만들면 만들 수 있는 횟수가 한 번 줄어요.',
    repick: '그림 다시 고르기',
  },
}

export function creationCopy(kind: SourceKind | null | undefined): CreationCopy {
  if (kind === 'scene') return SCENE_COPY
  return kind === 'stage' ? STAGE_COPY : CHARACTER_COPY
}
