import { useEffect, useRef, type CSSProperties } from 'react'

import { seamRows } from '../../lib/stageHands'

/**
 * 색과 투명도를 위아래로 쌓은 영상을 합쳐서 투명한 영상으로 그린다.
 *
 * 브라우저마다 투명 영상 형식이 달라서(크롬은 VP9, 사파리는 HEVC) 보통 mp4 하나를 쓰고
 * 화면에서 합친다. 위쪽 절반이 색, 아래쪽 절반이 투명도다.
 */

const VERTEX = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = vec2((a_pos.x + 1.0) * 0.5, (1.0 - a_pos.y) * 0.5);
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`

// 두 절반의 경계에서 색이 섞이지 않게 반 칸씩 안쪽에서 읽는다.
// 압축 때문에 투명도 양 끝이 흐려지므로 조금 조여서 바깥은 완전히 투명하게, 안쪽은 완전히 불투명하게 만든다.
//
// 영상의 투명도는 칸마다 거의 켜짐 아니면 꺼짐이라서 그대로 쓰면 비스듬한 윤곽선이 계단처럼 보인다.
// 그래서 칸의 네 모서리에서 읽어 둘레 칸과 섞는다. (모서리에서 읽으면 그림이 네 칸을 고르게 섞어 준다)
//
// 지지직거림을 줄이는 방법 두 가지.
// 1. 투명도는 최근 세 장면(u_old, u_mid, u_new)의 가운데값을 쓴다. 영상에서 배경을 뺀 경계가 한 장면만
//    튀었다 돌아오는 일이 많은데, 가운데값은 그런 값을 버린다. 움직임은 그대로 따라간다. 색은 가운데 장면의 것을 쓴다.
// 서버에서 책상선 근처까지 정리한 영상(u_finished)은 2, 3을 건너뛴다. 아래는 그 전에 만든 영상을 위한 것이다.
// 2. 몸의 아랫선을 책상선에 반듯하게 맞춘다.
//    영상에서 책상을 뺀 경계는 책상선 바로 위 몇 줄에서 들쭉날쭉하고 장면마다 흔들린다.
//    어두운 옷은 책상 테두리와 구분이 안 돼서 그 자리가 네모나게 파이기도 한다.
//    그 몇 줄(u_top ~ u_line)은 바로 위의 그림을 조금 늘여서 메우고, 책상선(u_line)에서 반듯하게 끊는다.
//    책상이 가리는 자리라서 반듯하게 끊겨도 잘린 것처럼 보이지 않는다.
// 3. 책상 앞으로 나온 손만 책상선 아래까지 그린다.
//    손인지는 책상선 아래로 얼마나 깊이 내려왔는지로 본다. 손은 깊이 내려오고, 소매 끝이나 단추는 얕게 걸친다.
//    얕게 걸친 것은 책상선에서 정리해서 소매 끝이 들쭉날쭉해 보이지 않게 한다.
//    깊이는 가로로 조금 뭉개서, 손의 양옆이 계단이 아니라 비스듬히 이어지게 한다.
//    연필 끝처럼 좁아도 아주 깊이 내려온 것은 뭉개면 사라지므로 따로 본다.
const FRAGMENT = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_old;
uniform sampler2D u_mid;
uniform sampler2D u_new;
uniform float u_texel;
uniform float u_edge;
uniform float u_row;
uniform float u_col;
uniform float u_top;
uniform float u_line;
uniform float u_unit;
uniform float u_reveal;
uniform float u_finished;

float matte(vec2 uv) {
  vec2 at = vec2(uv.x, clamp(0.5 + uv.y * 0.5, 0.5 + u_texel, 1.0));
  float a = texture2D(u_old, at).r;
  float b = texture2D(u_mid, at).r;
  float c = texture2D(u_new, at).r;
  return max(min(a, b), min(max(a, b), c));
}

float softMatte(vec2 uv) {
  vec2 d = vec2(0.5 * u_col, 0.5 * u_row);
  return 0.25 * (matte(uv + d) + matte(uv - d) + matte(uv + vec2(d.x, -d.y)) + matte(uv + vec2(-d.x, d.y)));
}

vec3 colorAt(vec2 uv) {
  return texture2D(u_mid, vec2(uv.x, clamp(uv.y * 0.5, 0.0, 0.5 - u_texel))).rgb;
}

// 책상선 아래로 몇 칸 내려왔는지 (0~8)
float depth(float x) {
  float d = 0.0;
  for (int k = 1; k <= 8; k++) {
    d += step(0.5, matte(vec2(x, u_edge + float(k) * u_unit)));
  }
  return d;
}

void main() {
  vec2 uv = v_uv;
  float alpha = smoothstep(0.25, 0.8, softMatte(uv));
  vec3 color = colorAt(uv);
  if (u_finished < 0.5 && u_edge > 0.0 && uv.y > u_top) {
    float s = 3.0 * u_col;
    float here = depth(uv.x);
    float around = (depth(uv.x - 2.0 * s) + depth(uv.x - s) + here + depth(uv.x + s) + depth(uv.x + 2.0 * s)) / 5.0;
    float hand = max(smoothstep(3.5, 5.5, around), smoothstep(5.5, 7.5, here));
    if (uv.y <= u_line) {
      // 책상선 바로 위: 손이 아닌 자리는 윗부분으로 메운다. 위로 조금만 거슬러 올라가서 읽어야 비스듬한 선이 꺾여 보이지 않는다.
      vec2 above = vec2(uv.x, u_top - (uv.y - u_top) * 0.35);
      alpha = mix(smoothstep(0.25, 0.8, softMatte(above)), alpha, hand);
      color = mix(colorAt(above), color, hand);
    }
    // 책상선 아래: 손은 깊이 내려온 만큼 보여 주고, 나머지는 책상선에서 끊는다.
    float line = u_line + hand * u_reveal;
    alpha *= 1.0 - smoothstep(line - 0.5 * u_row, line + 0.5 * u_row, uv.y);
  }
  gl_FragColor = vec4(color * alpha, alpha);
}`

interface Props {
  src: string
  /** 합친 뒤의 크기 (영상 파일 높이의 절반) */
  width: number
  height: number
  /** 영상에서 책상 뒤쪽 선의 높이(픽셀) */
  edge?: number
  /** 서버에서 책상선 근처까지 정리해 둔 영상이면 화면에서 따로 손보지 않는다. */
  finished?: boolean
  playing: boolean
  /** 영상을 그릴 수 없을 때 (예: 저장소가 다른 사이트에서 읽는 것을 허락하지 않을 때) */
  onError?: () => void
  className?: string
  style?: CSSProperties
}

function compile(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null
}

type FrameVideo = HTMLVideoElement & {
  requestVideoFrameCallback?: (callback: () => void) => number
  cancelVideoFrameCallback?: (handle: number) => void
}

export default function StageVideo({
  src,
  width,
  height,
  edge = 0,
  finished = false,
  playing,
  onError,
  className,
  style,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const errorRef = useRef(onError)
  useEffect(() => {
    errorRef.current = onError
  }, [onError])

  useEffect(() => {
    const canvas = canvasRef.current
    const video = videoRef.current as FrameVideo | null
    if (!canvas || !video) return

    const fail = () => errorRef.current?.()
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false })
    const vertex = gl && compile(gl, gl.VERTEX_SHADER, VERTEX)
    const fragment = gl && compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
    const program = gl?.createProgram()
    if (!gl || !vertex || !fragment || !program) {
      fail()
      return
    }
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    gl.useProgram(program)

    const quad = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
    const position = gl.getAttribLocation(program, 'a_pos')
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

    // 최근 세 장면을 담아 두는 그림 세 장. 새 장면은 가장 오래된 자리에 덮어쓴다.
    const frames = [0, 1, 2].map((unit) => {
      const texture = gl.createTexture()
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      // 영상 크기는 2의 거듭제곱이 아니어서 이 설정이 필요하다.
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
      return texture
    })
    gl.uniform1i(gl.getUniformLocation(program, 'u_old'), 0)
    gl.uniform1i(gl.getUniformLocation(program, 'u_mid'), 1)
    gl.uniform1i(gl.getUniformLocation(program, 'u_new'), 2)
    gl.uniform1f(gl.getUniformLocation(program, 'u_texel'), 0.5 / (height * 2))
    gl.uniform1f(gl.getUniformLocation(program, 'u_edge'), edge > 0 ? edge / height : 0)
    gl.uniform1f(gl.getUniformLocation(program, 'u_row'), 1 / height)
    gl.uniform1f(gl.getUniformLocation(program, 'u_col'), 1 / width)
    gl.uniform1f(gl.getUniformLocation(program, 'u_finished'), finished ? 1 : 0)
    const seam = seamRows(height)
    gl.uniform1f(gl.getUniformLocation(program, 'u_top'), (edge - seam.fill) / height)
    gl.uniform1f(gl.getUniformLocation(program, 'u_line'), (edge - 1) / height)
    gl.uniform1f(gl.getUniformLocation(program, 'u_unit'), seam.unit / height)
    gl.uniform1f(gl.getUniformLocation(program, 'u_reveal'), seam.reveal / height)
    gl.clearColor(0, 0, 0, 0)

    // 새 장면을 넣고, 오래된 것부터 차례로 0, 1, 2번 자리에 건다.
    let filled = 0
    let newest = 0
    const push = () => {
      const slots = filled === 0 ? [0, 1, 2] : [(newest + 1) % 3]
      for (const slot of slots) {
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, frames[slot])
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
        newest = slot
      }
      filled += 1
      const order = [(newest + 1) % 3, (newest + 2) % 3, newest]
      order.forEach((slot, unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit)
        gl.bindTexture(gl.TEXTURE_2D, frames[slot])
      })
    }

    let stopped = false
    let lastTime = -1
    const draw = () => {
      if (stopped || video.readyState < 2) return
      try {
        // 같은 장면을 두 번 넣으면 가운데값이 소용없어지므로, 장면이 바뀌었을 때만 넣는다.
        if (video.currentTime !== lastTime || filled === 0) {
          lastTime = video.currentTime
          push()
        }
        gl.viewport(0, 0, width, height)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
      } catch {
        // 다른 사이트의 영상을 읽는 것이 막혀 있으면 여기서 실패한다.
        stopped = true
        fail()
      }
    }

    // 새 장면이 나올 때만 그린다. 지원하지 않는 브라우저에서는 화면을 그릴 때마다 그린다.
    let frameHandle = 0
    let rafHandle = 0
    const onFrame = () => {
      draw()
      if (!stopped) frameHandle = video.requestVideoFrameCallback!(onFrame)
    }
    const onRaf = () => {
      draw()
      if (!stopped) rafHandle = window.requestAnimationFrame(onRaf)
    }
    if (video.requestVideoFrameCallback) frameHandle = video.requestVideoFrameCallback(onFrame)
    else rafHandle = window.requestAnimationFrame(onRaf)

    // 멈춰 있어도 첫 장면은 보이게 한다.
    video.addEventListener('loadeddata', draw)
    video.addEventListener('seeked', draw)
    video.addEventListener('error', fail)

    return () => {
      stopped = true
      if (frameHandle && video.cancelVideoFrameCallback) video.cancelVideoFrameCallback(frameHandle)
      if (rafHandle) window.cancelAnimationFrame(rafHandle)
      video.removeEventListener('loadeddata', draw)
      video.removeEventListener('seeked', draw)
      video.removeEventListener('error', fail)
      frames.forEach((texture) => gl.deleteTexture(texture))
      gl.deleteBuffer(quad)
      gl.deleteProgram(program)
    }
  }, [src, width, height, edge, finished])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    if (playing) void video.play().catch(() => undefined)
    else video.pause()
  }, [playing, src])

  return (
    <div className={`stage-video ${className ?? ''}`} style={style}>
      <canvas ref={canvasRef} width={width} height={height} />
      {/* 영상은 화면에 그리는 재료로만 쓴다. 완전히 숨기면 사파리가 장면을 갱신하지 않아서 아주 작게 둔다. */}
      <video ref={videoRef} src={src} crossOrigin="anonymous" muted loop playsInline preload="auto" aria-hidden="true" />
    </div>
  )
}
