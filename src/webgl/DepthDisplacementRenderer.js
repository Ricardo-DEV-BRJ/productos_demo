const VERTEX_SHADER = `
  attribute vec2 aPosition;
  varying vec2 vUv;

  void main() {
    vUv = aPosition * 0.5 + 0.5;
    vUv.y = 1.0 - vUv.y;
    gl_Position = vec4(aPosition, 0.0, 1.0);
  }
`

const FRAGMENT_SHADER = `
  precision highp float;

  varying vec2 vUv;

  uniform sampler2D uImage;
  uniform sampler2D uDepth;
  uniform vec2 uResolution;
  uniform vec2 uImageSize;
  uniform vec2 uPointer;           // Smoothed [-1, 1] cursor or DeviceOrientation offset
  uniform float uMaxDisplacementPx; // Strictly capped at <= 24.0 px
  uniform float uFocalX;           // Shifts horizontal crop on narrow mobile screens to frame bottle
  uniform int uViewMode;           // 0 = Photo 2.5D, 1 = Depth Map, 2 = 50/50 Split

  vec2 computeCoverUv(vec2 uv) {
    float screenAspect = uResolution.x / max(uResolution.y, 1.0);
    float imageAspect = uImageSize.x / max(uImageSize.y, 1.0);

    vec2 scale = vec2(1.0);
    if (screenAspect > imageAspect) {
      scale.y = imageAspect / screenAspect;
    } else {
      scale.x = screenAspect / imageAspect;
    }

    // Subtle overscan margin proportional to max 24px displacement so edges never stretch or clip
    float minDim = max(min(uResolution.x, uResolution.y), 1.0);
    float overscan = 1.0 + (2.2 * uMaxDisplacementPx) / minDim;

    vec2 focal = vec2(uFocalX, 0.5);
    vec2 centered = (uv - focal) * (scale / overscan) + focal;
    return clamp(centered, 0.001, 0.999);
  }

  void main() {
    vec2 baseUv = computeCoverUv(vUv);

    // Convert pixel displacement budget (max 24 px) into UV space
    vec2 pxToUv = vec2(uMaxDisplacementPx) / max(uResolution, vec2(1.0));

    // White (1.0) = near (moves up to 24px), Black (0.0) = far (stays anchored at 0px)
    float d0 = texture2D(uDepth, baseUv).r;
    vec2 rawOffset = d0 * uPointer * pxToUv;

    // Midpoint parallax refinement keeps edges clean while remaining strictly <= 24px
    float dMid = texture2D(uDepth, clamp(baseUv - rawOffset * 0.5, 0.001, 0.999)).r;
    float depth = mix(d0, dMid, 0.42);

    vec2 dispUv = depth * uPointer * pxToUv;
    vec2 sampleUv = clamp(baseUv - dispUv, 0.001, 0.999);

    vec3 photoCol = texture2D(uImage, sampleUv).rgb;
    float depthVis = texture2D(uDepth, sampleUv).r;
    vec3 depthCol = vec3(depthVis);

    vec3 finalCol = photoCol;
    if (uViewMode == 1) {
      finalCol = depthCol;
    } else if (uViewMode == 2) {
      float splitX = 0.52;
      finalCol = vUv.x < splitX ? photoCol : depthCol;
      float line = 1.0 - smoothstep(0.0, 2.0 / max(uResolution.x, 1.0), abs(vUv.x - splitX));
      finalCol = mix(finalCol, vec3(0.89, 0.74, 0.42), line * 0.95);
    }

    gl_FragColor = vec4(finalCol, 1.0);
  }
`

export class DepthDisplacementRenderer {
  constructor(canvas) {
    this.canvas = canvas
    this.gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance'
    })

    if (!this.gl) {
      throw new Error('WebGL no está disponible en este navegador.')
    }

    this.program = null
    this.uniforms = {}
    this.imageTexture = null
    this.depthTexture = null
    this.imageSize = { width: 1920, height: 1080 }
    this.maxDisplacementPx = 24
    this.viewMode = 0
    this.ready = false

    this._initPipeline()
    this.resize()
  }

  _compileShader(type, source) {
    const gl = this.gl
    const shader = gl.createShader(type)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const err = gl.getShaderInfoLog(shader)
      gl.deleteShader(shader)
      throw new Error(`Error compilando shader WebGL: ${err}`)
    }
    return shader
  }

  _initPipeline() {
    const gl = this.gl
    const vs = this._compileShader(gl.VERTEX_SHADER, VERTEX_SHADER)
    const fs = this._compileShader(gl.FRAGMENT_SHADER, FRAGMENT_SHADER)

    const program = gl.createProgram()
    gl.attachShader(program, vs)
    gl.attachShader(program, fs)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      throw new Error(`Error enlazando programa WebGL: ${gl.getProgramInfoLog(program)}`)
    }

    this.program = program
    gl.useProgram(program)

    // Fullscreen 2D quad (zero 3D geometry/models)
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1])
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW)

    const aPosition = gl.getAttribLocation(program, 'aPosition')
    gl.enableVertexAttribArray(aPosition)
    gl.vertexAttribPointer(aPosition, 2, gl.FLOAT, false, 0, 0)

    this.uniforms = {
      uImage: gl.getUniformLocation(program, 'uImage'),
      uDepth: gl.getUniformLocation(program, 'uDepth'),
      uResolution: gl.getUniformLocation(program, 'uResolution'),
      uImageSize: gl.getUniformLocation(program, 'uImageSize'),
      uPointer: gl.getUniformLocation(program, 'uPointer'),
      uMaxDisplacementPx: gl.getUniformLocation(program, 'uMaxDisplacementPx'),
      uFocalX: gl.getUniformLocation(program, 'uFocalX'),
      uViewMode: gl.getUniformLocation(program, 'uViewMode')
    }
  }

  _loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error(`No se pudo cargar la imagen: ${src}`))
      img.src = src
    })
  }

  _prepareSmoothDepthCanvas(depthImg) {
    // Apply a light 2px blur to eliminate JPEG ringing so silhouette displacement stays silky smooth
    const canvas = document.createElement('canvas')
    canvas.width = depthImg.naturalWidth || depthImg.width
    canvas.height = depthImg.naturalHeight || depthImg.height
    const ctx = canvas.getContext('2d')
    ctx.filter = 'blur(2.5px)'
    ctx.drawImage(depthImg, 0, 0, canvas.width, canvas.height)
    return canvas
  }

  _uploadTexture(unit, source) {
    const gl = this.gl
    const tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    return tex
  }

  async loadAssets(imageSrc, depthSrc) {
    const [photoImg, depthImg] = await Promise.all([
      this._loadImage(imageSrc),
      this._loadImage(depthSrc)
    ])

    this.imageSize = {
      width: photoImg.naturalWidth || photoImg.width,
      height: photoImg.naturalHeight || photoImg.height
    }

    const smoothDepth = this._prepareSmoothDepthCanvas(depthImg)
    this.imageTexture = this._uploadTexture(0, photoImg)
    this.depthTexture = this._uploadTexture(1, smoothDepth)
    this.ready = true
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const rect = this.canvas.getBoundingClientRect()
    const width = Math.max(1, Math.round(rect.width * dpr))
    const height = Math.max(1, Math.round(rect.height * dpr))

    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width
      this.canvas.height = height
    }
    this.gl.viewport(0, 0, width, height)
  }

  setMaxDisplacement(px) {
    this.maxDisplacementPx = Math.max(0, Math.min(24, Number(px) || 0))
  }

  setViewMode(mode) {
    this.viewMode = mode
  }

  render(pointerX, pointerY) {
    if (!this.ready) return
    const gl = this.gl
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    gl.useProgram(this.program)

    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.imageTexture)
    gl.uniform1i(this.uniforms.uImage, 0)

    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, this.depthTexture)
    gl.uniform1i(this.uniforms.uDepth, 1)

    // Keep bottle centered on narrow portrait mobile screens (~0.62 focal X), full editorial framing on desktop
    const aspect = this.canvas.width / Math.max(this.canvas.height, 1)
    const focalX = aspect < 0.95 ? 0.62 : 0.5

    gl.uniform2f(this.uniforms.uResolution, this.canvas.width, this.canvas.height)
    gl.uniform2f(this.uniforms.uImageSize, this.imageSize.width, this.imageSize.height)
    gl.uniform2f(this.uniforms.uPointer, pointerX, pointerY)
    // Scale 24 CSS px by DPR so displacement is accurately capped at 24 CSS pixels across Retina & standard screens
    gl.uniform1f(this.uniforms.uMaxDisplacementPx, this.maxDisplacementPx * dpr)
    gl.uniform1f(this.uniforms.uFocalX, focalX)
    gl.uniform1i(this.uniforms.uViewMode, this.viewMode)

    gl.drawArrays(gl.TRIANGLES, 0, 6)
  }
}
