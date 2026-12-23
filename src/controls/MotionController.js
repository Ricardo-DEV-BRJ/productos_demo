const clamp = (v, min, max) => Math.max(min, Math.min(max, v))

/**
 * Unified smooth input controller:
 * - Desktop: normalized mouse pointer [-1, 1] with exponential damping
 * - Mobile Android: automatic DeviceOrientation tilt smoothing with neutral posture calibration
 * - iPhone / iPad (iOS 13+): one-tap DeviceOrientationEvent.requestPermission() flow
 * - Fallback: smooth touch-drag when gyro is unavailable or not yet activated
 */
export class MotionController {
  constructor(stageEl, { onModeChange } = {}) {
    this.stageEl = stageEl
    this.onModeChange = onModeChange || (() => {})

    this.target = { x: 0, y: 0 }
    this.current = { x: 0, y: 0 }

    this.hasInteracted = false
    this.gyroActive = false
    this.gyroBaseline = null
    this.mode = 'pointer' // 'pointer' | 'gyro' | 'touch'

    this.hasDeviceOrientation = typeof window.DeviceOrientationEvent !== 'undefined'
    const isTouchOrIOS =
      /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
      window.matchMedia?.('(pointer: coarse)').matches
    this.needsIOSPermission =
      this.hasDeviceOrientation &&
      typeof window.DeviceOrientationEvent.requestPermission === 'function' &&
      Boolean(isTouchOrIOS)

    this._boundPointerMove = this._handlePointerMove.bind(this)
    this._boundPointerLeave = this._handlePointerLeave.bind(this)
    this._boundTouchMove = this._handleTouchMove.bind(this)
    this._boundTouchEnd = this._handleTouchEnd.bind(this)
    this._boundDeviceOrientation = this._handleDeviceOrientation.bind(this)

    this._bindEvents()
  }

  _bindEvents() {
    window.addEventListener('pointermove', this._boundPointerMove, { passive: true })
    this.stageEl.addEventListener('pointerleave', this._boundPointerLeave, { passive: true })
    this.stageEl.addEventListener('touchmove', this._boundTouchMove, { passive: true })
    this.stageEl.addEventListener('touchend', this._boundTouchEnd, { passive: true })

    // On Android / browsers that don't require explicit iOS permission, listen immediately
    if (this.hasDeviceOrientation && !this.needsIOSPermission) {
      window.addEventListener('deviceorientation', this._boundDeviceOrientation, true)
    }
  }

  /**
   * Must be invoked directly inside a user tap/click gesture on iPhone (iOS 13+).
   */
  async requestIOSPermission() {
    if (!this.needsIOSPermission) {
      if (this.hasDeviceOrientation) {
        this._activateGyro()
        return 'granted'
      }
      return 'unsupported'
    }

    try {
      const response = await window.DeviceOrientationEvent.requestPermission()
      if (response === 'granted') {
        this._activateGyro()
      }
      return response
    } catch {
      return 'denied'
    }
  }

  _activateGyro() {
    this.gyroBaseline = null
    window.addEventListener('deviceorientation', this._boundDeviceOrientation, true)
    this.gyroActive = true
    this.mode = 'gyro'
    this.onModeChange('gyro')
  }

  recenterGyro() {
    this.gyroBaseline = null
  }

  _handlePointerMove(event) {
    if (event.pointerType === 'touch' || this.gyroActive) return
    const rect = this.stageEl.getBoundingClientRect()
    if (!rect.width || !rect.height) return

    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1
    const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1

    this.hasInteracted = true
    this.target.x = clamp(nx, -1, 1)
    this.target.y = clamp(ny, -1, 1)

    if (this.mode !== 'pointer') {
      this.mode = 'pointer'
      this.onModeChange('pointer')
    }
  }

  _handlePointerLeave() {
    if (this.gyroActive) return
    this.target.x = 0
    this.target.y = 0
  }

  _handleTouchMove(event) {
    if (this.gyroActive || !event.touches?.length) return
    const touch = event.touches[0]
    const rect = this.stageEl.getBoundingClientRect()
    if (!rect.width || !rect.height) return

    const nx = ((touch.clientX - rect.left) / rect.width) * 2 - 1
    const ny = ((touch.clientY - rect.top) / rect.height) * 2 - 1

    this.hasInteracted = true
    this.target.x = clamp(nx, -1, 1)
    this.target.y = clamp(ny, -1, 1)

    if (this.mode !== 'touch') {
      this.mode = 'touch'
      this.onModeChange('touch')
    }
  }

  _handleTouchEnd() {
    if (this.gyroActive) return
    this.target.x = 0
    this.target.y = 0
  }

  _getScreenAngle() {
    if (window.screen?.orientation && typeof window.screen.orientation.angle === 'number') {
      return window.screen.orientation.angle
    }
    return typeof window.orientation === 'number' ? window.orientation : 0
  }

  _handleDeviceOrientation(event) {
    if (event.gamma === null || event.beta === null) return

    if (!this.gyroActive) {
      this.gyroActive = true
      this.mode = 'gyro'
      this.onModeChange('gyro')
    }

    // Calibrate natural holding posture on the very first reading
    if (!this.gyroBaseline) {
      this.gyroBaseline = { gamma: event.gamma, beta: event.beta }
    }

    const dGamma = event.gamma - this.gyroBaseline.gamma
    const dBeta = event.beta - this.gyroBaseline.beta

    // Adjust axes for portrait vs landscape phone rotation
    const angle = this._getScreenAngle()
    let rawX = dGamma
    let rawY = dBeta

    if (angle === 90) {
      rawX = dBeta
      rawY = -dGamma
    } else if (angle === -90 || angle === 270) {
      rawX = -dBeta
      rawY = dGamma
    } else if (angle === 180) {
      rawX = -dGamma
      rawY = -dBeta
    }

    // ±24° tilt maps smoothly across the full [-1, +1] range (max 24px displacement)
    const maxTiltDeg = 24
    this.hasInteracted = true
    this.target.x = clamp(rawX / maxTiltDeg, -1, 1)
    this.target.y = clamp(rawY / maxTiltDeg, -1, 1)
  }

  /**
   * Frame-rate independent exponential smoothing (extra silky low-pass filter on mobile gyro).
   */
  update(dtSeconds, elapsedSeconds) {
    let tx = this.target.x
    let ty = this.target.y

    // Subtle organic idle float until the user moves the cursor or tilts the phone
    if (!this.hasInteracted) {
      tx = Math.sin(elapsedSeconds * 0.75) * 0.16
      ty = Math.cos(elapsedSeconds * 0.58) * 0.1
    }

    // Silky damping: lower stiffness on mobile gyro eliminates hand micro-tremors
    const damping = this.mode === 'gyro' ? 5.0 : this.mode === 'touch' ? 6.5 : 8.5
    const alpha = 1 - Math.exp(-Math.min(dtSeconds, 0.05) * damping)

    this.current.x += (tx - this.current.x) * alpha
    this.current.y += (ty - this.current.y) * alpha

    return this.current
  }

  destroy() {
    window.removeEventListener('pointermove', this._boundPointerMove)
    this.stageEl.removeEventListener('pointerleave', this._boundPointerLeave)
    this.stageEl.removeEventListener('touchmove', this._boundTouchMove)
    this.stageEl.removeEventListener('touchend', this._boundTouchEnd)
    window.removeEventListener('deviceorientation', this._boundDeviceOrientation, true)
  }
}
