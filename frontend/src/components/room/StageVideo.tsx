import { useEffect, useRef, type CSSProperties } from 'react'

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
const FRAGMENT = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_video;
uniform float u_texel;
void main() {
  float colorY = clamp(v_uv.y * 0.5, 0.0, 0.5 - u_texel);
  float alphaY = clamp(0.5 + v_uv.y * 0.5, 0.5 + u_texel, 1.0);
  vec3 color = texture2D(u_video, vec2(v_uv.x, colorY)).rgb;
  float alpha = smoothstep(0.06, 0.94, texture2D(u_video, vec2(v_uv.x, alphaY)).r);
  gl_FragColor = vec4(color * alpha, alpha);
}`

interface Props {
  src: string
  /** 합친 뒤의 크기 (영상 파일 높이의 절반) */
  width: number
  height: number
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

export default function StageVideo({ src, width, height, playing, onError, className, style }: Props) {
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
    gl.viewport(0, 0, width, height)
    gl.clearColor(0, 0, 0, 0)

    let stopped = false
    const draw = () => {
      if (stopped || video.readyState < 2) return
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video)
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
      gl.deleteBuffer(quad)
      gl.deleteProgram(program)
    }
  }, [src, width, height])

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
