# ComfyUI 워크플로 설정

`GENERATOR=comfyui`로 실행하면 이 폴더의 워크플로 템플릿을 ComfyUI에 보내서 이미지와 영상을 만듭니다.

| 파일 | 용도 | 입력 | 출력 |
| --- | --- | --- | --- |
| `figure.json` | 피규어 스타일 이미지 생성 | 캐릭터 원본 이미지, 프롬프트 | 이미지 1장 |
| `loop.json` | 이미지에서 루프 영상 생성 | 고른 피규어 이미지, 동작 프롬프트 | 영상 1개 |

## 템플릿 만드는 방법

1. ComfyUI에서 원하는 워크플로를 만들고 직접 돌려서 결과가 괜찮은지 확인합니다.
2. 설정에서 개발자 모드를 켠 뒤 **Export (API)** 로 JSON을 저장합니다.
3. 저장한 JSON에서 바뀌어야 하는 값을 아래 자리 표시자로 바꿉니다.

| 자리 표시자 | 들어가는 값 | 주로 쓰는 노드 |
| --- | --- | --- |
| `{{SOURCE_IMAGE}}` | 업로드한 캐릭터 이미지 파일 이름 | `LoadImage`의 `image` |
| `{{FIGURE_IMAGE}}` | 사용자가 고른 피규어 이미지 파일 이름 | `LoadImage`의 `image` |
| `{{PROMPT}}` | 프로필의 이미지 생성 프롬프트 | `CLIPTextEncode`의 `text` |
| `{{MOTION}}` | 공부, 휴식 동작 설명 | 영상 워크플로의 프롬프트 |
| `{{SEED}}` | 무작위 시드 (숫자) | `KSampler`의 `seed` |

값 전체가 자리 표시자이면 원래 타입(숫자 등)을 그대로 넣고, 문장 안에 섞여 있으면 문자열로 바꿔 넣습니다.
예를 들어 `"{{PROMPT}}, 3d figurine, studying at a desk"`처럼 쓸 수 있습니다.

4. 파일을 `figure.json`, `loop.json` 이름으로 이 폴더에 저장합니다.
   다른 위치에 두려면 `COMFYUI_FIGURE_WORKFLOW`, `COMFYUI_LOOP_WORKFLOW` 환경 변수로 경로를 지정합니다.

## 예시

`figure.example.json`은 ComfyUI 기본 노드만 사용하는 img2img 예시입니다.
`ckpt_name`을 내 컴퓨터에 있는 체크포인트 이름으로 바꾼 뒤 `figure.json`으로 복사해서 쓰면 됩니다.

```bash
cp figure.example.json figure.json
```

## 루프 영상 워크플로 팁

- RTX 5060(8GB)에서는 Wan 2.2 이미지 투 비디오 모델의 GGUF 양자화 버전을 쓰는 것이 현실적입니다.
- 결과 영상은 `VHS_VideoCombine`(Video Helper Suite) 같은 노드로 mp4를 저장하면 됩니다. 서버는 출력 중 `gifs`, `videos`, `images` 항목의 첫 번째 파일을 가져옵니다.
- 480p, 3~5초, 16~24fps 정도로 시작하는 것을 추천합니다. 서버에서 1280px 폭으로 다시 인코딩합니다.
- 서버가 영상 끝부분을 앞부분과 섞어서 이음새를 줄이지만, 움직임이 작을수록 루프가 자연스럽습니다.

## 배경 없는 캐릭터 이미지

공부 화면은 캐릭터를 브라우저에서 그린 방 안에 앉혀서 보여 줍니다.
서버는 고른 피규어 이미지에서 단색 배경을 지워 캐릭터만 남긴 이미지를 만드는데,
그래서 피규어 프롬프트에 `plain light beige background`를 붙여 둡니다.

- 배경이 단색에 가까울수록 깔끔하게 지워집니다.
- 배경이 복잡해서 지우지 못하면 공부 화면은 만든 루프 영상을 대신 보여 줍니다.
- 더 정확하게 지우고 싶다면 워크플로 끝에 배경 제거 노드(예: BiRefNet, RMBG)를 붙여 투명 PNG를 저장해도 됩니다.

## 동작 확인

ComfyUI를 `--listen` 옵션으로 실행한 뒤, 백엔드 `.env`에 아래처럼 설정합니다.

```env
GENERATOR=comfyui
COMFYUI_URL=http://localhost:8188
```

Docker Compose에서 실행 중인 워커가 같은 컴퓨터의 ComfyUI에 접근할 때는 `http://host.docker.internal:8188`을 사용합니다.
