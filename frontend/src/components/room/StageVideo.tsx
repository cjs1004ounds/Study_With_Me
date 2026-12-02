import { useEffect, useRef, type CSSProperties } from 'react'

import { createHandMask, reachRows, updateHandMask } from '../../lib/stageHands'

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
// 책상선 근처는 따로 다룬다.
// 영상의 책상선(u_edge)은 방의 책상선보다 u_drop만큼 아래에 놓인다. 손이 공책 위에 올라오게 하려는 것이다.
// - 손이 없는 칸의 몸과 머리카락은 방의 책상선에서 끊는다. 책상 뒤에 앉은 것처럼 보이고,
//   장면마다 한두 칸씩 흔들려서 지지직거리던 영상의 책상선 근처가 가려진다.
// - 손이 있는 칸(u_hands)에서 책상 앞으로 나온 손과 소매는 영상 그대로 그린다.
// - 손을 잠깐 든 칸은 영상의 책상선 조금 위(u_settled)에서 끊는다. 손끝이 조금 잘릴 뿐 통째로 사라지지 않는다.
// u_probe가 켜져 있으면 손이 어디 있는지 재기 위한 한 줄만 그린다.
const FRAGMENT = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_video;
uniform sampler2D u_hands;
uniform float u_texel;
uniform float u_edge;
uniform float u_row;
uniform float u_drop;
uniform float u_settled;
uniform float u_probe;
uniform vec2 u_reach;

float matte(vec2 uv) {
  return texture2D(u_video, vec2(uv.x, clamp(0.5 + uv.y * 0.5, 0.5 + u_texel, 1.0))).r;
}

float reach(float x) {
  return min(matte(vec2(x, u_edge + u_reach.x)), matte(vec2(x, u_edge + u_reach.y)));
}

void main() {
  if (u_probe > 0.5) {
    gl_FragColor = vec4(reach(v_uv.x));
    return;
  }
  float keep = 1.0;
  float room = u_edge - u_drop;
  if (u_edge > 0.0 && v_uv.y > room) {
    float front = texture2D(u_hands, vec2(v_uv.x, 0.5)).r;
    float hand = front * smoothstep(0.35, 0.65, reach(v_uv.x));
    float line = mix(room, u_settled, front);
    float below = smoothstep(line - 0.5 * u_row, line + 0.5 * u_row, v_uv.y);
    keep = 1.0 - below * (1.0 - hand);
  }
  float colorY = clamp(v_uv.y * 0.5, 0.0, 0.5 - u_texel);
  vec3 color = texture2D(u_video, vec2(v_uv.x, colorY)).rgb;
  float alpha = smoothstep(0.06, 0.94, matte(v_uv)) * keep;
  gl_FragColor = vec4(color * alpha, alpha);
}`

interface Props {
  src: string
  /** 합친 뒤의 크기 (영상 파일 높이의 절반) */
  width: number
  height: number
  /** 영상에서 책상 뒤쪽 선의 높이(픽셀) */
  edge?: number
  /** 방의 책상선보다 아래로 내려 앉힌 거리(영상 픽셀). 손만 이만큼 책상 앞으로 나온다. */
  drop?: number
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
  drop = 0,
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

    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    // 영상 크기는 2의 거듭제곱이 아니어서 이 설정이 필요하다.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.uniform1f(gl.getUniformLocation(program, 'u_texel'), 0.5 / (height * 2))
    gl.uniform1f(gl.getUniformLocation(program, 'u_edge'), edge > 0 ? edge / height : 0)
    gl.uniform1f(gl.getUniformLocation(program, 'u_row'), 1 / height)
    gl.uniform1f(gl.getUniformLocation(program, 'u_drop'), drop / height)
    // 영상의 책상선 근처는 흔들리므로 그보다 조금 위에서 끊는다.
    gl.uniform1f(gl.getUniformLocation(program, 'u_settled'), (edge - 3) / height)
    // 책상선 아래 두 높이에 모두 무언가 있으면 손으로 본다. 영상 크기가 달라도 같은 비율로 잰다.
    const [near, far] = reachRows(height)
    gl.uniform2f(gl.getUniformLocation(program, 'u_reach'), near / height, far / height)
    gl.uniform1i(gl.getUniformLocation(program, 'u_video'), 0)
    gl.uniform1i(gl.getUniformLocation(program, 'u_hands'), 1)
    const probe = gl.getUniformLocation(program, 'u_probe')
    gl.clearColor(0, 0, 0, 0)

    // 칸마다 손이 책상 앞에 나와 있는지를 담는 한 줄짜리 그림.
    // 손의 위치를 재지 못하는 환경에서는 전부 앞으로 내보낸다. 손이 잘리는 것보다 낫다.
    const mask = createHandMask(width)
    const handsTexture = gl.createTexture()
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    const uploadHands = (level: Uint8Array) => {
      gl.activeTexture(gl.TEXTURE1)
      gl.bindTexture(gl.TEXTURE_2D, handsTexture)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, width, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, level)
      gl.activeTexture(gl.TEXTURE0)
    }
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, handsTexture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    uploadHands(new Uint8Array(width).fill(255))

    // 책상 앞으로 나온 손이 어디 있는지 두 장면에 한 번씩 잰다.
    const pixels = new Uint8Array(width * 4)
    let canProbe = edge > 0
    let turn = 0
    const followHands = () => {
      turn += 1
      if (!canProbe || turn % 2 === 0) return
      try {
        gl.uniform1f(probe, 1)
        gl.viewport(0, 0, width, 1)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        gl.readPixels(0, 0, width, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        updateHandMask(mask, pixels, 4)
        uploadHands(mask.level)
      } catch {
        canProbe = false
      } finally {
        gl.uniform1f(probe, 0)
      }
    }

    let stopped = false
    const draw = () => {
      if (stopped || video.readyState < 2) return
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
        followHands()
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
      gl.deleteTexture(texture)
      gl.deleteTexture(handsTexture)
      gl.deleteBuffer(quad)
      gl.deleteProgram(program)
    }
  }, [src, width, height, edge, drop])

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
