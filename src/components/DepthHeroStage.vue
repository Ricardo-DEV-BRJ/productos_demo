<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { DepthDisplacementRenderer } from '../webgl/DepthDisplacementRenderer'
import { MotionController } from '../controls/MotionController'

const props = defineProps({
  brand: { type: String, required: true },
  origin: { type: String, default: '' },
  eyebrow: { type: String, default: '' },
  titleLineOne: { type: String, required: true },
  titleLineTwo: { type: String, default: '' },
  description: { type: String, default: '' },
  photoSrc: { type: String, required: true },
  depthSrc: { type: String, required: true },
  maxDisplacementPx: { type: Number, default: 24 },
  authorName: { type: String, default: 'Ricardo Briseño' },
  authorAlias: { type: String, default: 'El Grillo' },
  authorUrl: { type: String, default: 'https://github.com/Ricardo-DEV-BRJ' },
  authorBraille: { type: String, default: '⠨⠗⠊⠉⠁⠗⠙⠕ ⠨⠃⠗⠊⠎⠑⠻⠕ ⠦⠨⠑⠇ ⠨⠛⠗⠊⠇⠇⠕⠦' }
})

const stageRef = ref(null)
const canvasRef = ref(null)

const isReady = ref(false)
const errorMessage = ref('')
const isComparing = ref(false) // false = 2.5D Photo, true = 50/50 Photo vs Depth Map comparison
const copiedLink = ref(false)

const inputMode = ref('pointer') // 'pointer' | 'gyro' | 'touch'
const needsIOSPermission = ref(false)
const iosPermissionDenied = ref(false)

let renderer = null
let motion = null
let rafId = null
let resizeHandler = null
let copyTimer = null
let iosPermissionRequested = false

const statusPillText = computed(() => {
  if (needsIOSPermission.value && inputMode.value !== 'gyro' && !iosPermissionDenied.value) {
    return 'TOCA PARA ACTIVAR GIROSCOPIO (iOS)'
  }
  if (inputMode.value === 'gyro') return 'GIROSCOPIO ACTIVO'
  if (inputMode.value === 'touch') return 'EXPERIENCIA TÁCTIL 2.5D'
  return 'EXPERIENCIA 2.5D'
})

const showIOSButton = computed(
  () => needsIOSPermission.value && inputMode.value !== 'gyro' && !iosPermissionDenied.value
)

function toggleCompare() {
  isComparing.value = !isComparing.value
  renderer?.setViewMode(isComparing.value ? 2 : 0)
}

async function handleIOSPermissionTap() {
  if (!motion || iosPermissionRequested) return
  iosPermissionRequested = true
  const result = await motion.requestIOSPermission()
  if (result === 'granted') {
    inputMode.value = 'gyro'
  } else {
    iosPermissionDenied.value = true
    inputMode.value = 'touch'
  }
}

function handleCanvasTouchEnd() {
  if (showIOSButton.value) {
    handleIOSPermissionTap()
  }
}

function recenterGyro() {
  motion?.recenterGyro()
}

async function copyLinkForWhatsApp() {
  const url = window.location.href
  let success = false

  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(url)
      success = true
    } catch {
      success = false
    }
  }

  if (!success) {
    try {
      const textarea = document.createElement('textarea')
      textarea.value = url
      textarea.setAttribute('readonly', '')
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      success = document.execCommand('copy')
      document.body.removeChild(textarea)
    } catch {
      success = false
    }
  }

  if (success) {
    copiedLink.value = true
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copiedLink.value = false
    }, 2400)
  }
}

onMounted(async () => {
  if (!stageRef.value || !canvasRef.value) return

  motion = new MotionController(stageRef.value, {
    onModeChange: (mode) => {
      inputMode.value = mode
    }
  })

  needsIOSPermission.value = motion.needsIOSPermission

  try {
    renderer = new DepthDisplacementRenderer(canvasRef.value)
    await renderer.loadAssets(props.photoSrc, props.depthSrc)
    renderer.setMaxDisplacement(Math.min(24, Math.max(0, props.maxDisplacementPx)))
    renderer.resize()

    resizeHandler = () => renderer?.resize()
    window.addEventListener('resize', resizeHandler)

    isReady.value = true

    let lastTime = performance.now()
    const startTime = lastTime

    const tick = (now) => {
      const dt = (now - lastTime) / 1000
      const elapsed = (now - startTime) / 1000
      lastTime = now

      const smoothed = motion.update(dt, elapsed)
      renderer.render(smoothed.x, smoothed.y)

      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
  } catch (err) {
    errorMessage.value = err?.message || 'No se pudo inicializar WebGL.'
  }
})

onUnmounted(() => {
  if (rafId) cancelAnimationFrame(rafId)
  if (copyTimer) clearTimeout(copyTimer)
  if (resizeHandler) window.removeEventListener('resize', resizeHandler)
  motion?.destroy()
})
</script>

<template>
  <main ref="stageRef" class="hero-stage">
    <!-- Full-bleed WebGL Displacement Shader Canvas (NO 3D models) -->
    <canvas
      ref="canvasRef"
      class="depth-canvas"
      :aria-label="`${brand} en perspectiva interactiva 2.5D`"
      @touchend="handleCanvasTouchEnd"
    ></canvas>

    <!-- Subtle atmospheric editorial vignette -->
    <div class="hero-vignette" aria-hidden="true"></div>

    <!-- Top Editorial Brand Bar -->
    <header class="hero-topbar">
      <div class="brand-badge">
        <span class="cz-shield" aria-hidden="true">CZ</span>
        <span class="brand-name">{{ brand }}</span>
        <span v-if="origin" class="brand-year">{{ origin }}</span>
      </div>

      <div class="topbar-status">
        <span class="status-pill">{{ statusPillText }}</span>
        <button
          v-if="inputMode === 'gyro'"
          type="button"
          class="btn-mini"
          title="Recalibrar ángulo neutral del teléfono"
          @click="recenterGyro"
        >
          Recalibrar
        </button>
      </div>
    </header>

    <!-- Hero Editorial Content -->
    <section class="hero-content">
      <p v-if="eyebrow" class="hero-eyebrow">{{ eyebrow }}</p>
      <h1 class="hero-title">
        {{ titleLineOne }}
        <em v-if="titleLineTwo">{{ titleLineTwo }}</em>
      </h1>
      <p v-if="description" class="hero-copy">{{ description }}</p>

      <div class="hero-actions">
        <!-- One-tap iOS DeviceOrientation Permission Button -->
        <button
          v-if="showIOSButton"
          type="button"
          class="btn-gold"
          @click="handleIOSPermissionTap"
        >
          <span class="btn-icon" aria-hidden="true">◎</span>
          <span>Activar inclinación (iPhone)</span>
        </button>

        <button
          type="button"
          class="btn-glass"
          :class="{ 'is-active': isComparing }"
          :aria-pressed="String(isComparing)"
          @click="toggleCompare"
        >
          <span class="btn-icon" aria-hidden="true">◐</span>
          <span>{{ isComparing ? 'Salir de comparar' : 'Comparar' }}</span>
        </button>

        <button
          type="button"
          class="btn-glass btn-wa"
          :class="{ 'is-copied': copiedLink }"
          @click="copyLinkForWhatsApp"
        >
          <span aria-hidden="true">{{ copiedLink ? '✓' : '↗' }}</span>
          <span>{{ copiedLink ? 'Enlace copiado para WhatsApp' : 'Copiar enlace para WhatsApp' }}</span>
        </button>
      </div>
    </section>

    <!-- Subtle Author Credit Bar with GitHub Profile Link & Spanish Braille Signature -->
    <footer class="author-bar" aria-label="Créditos de desarrollo">
      <a
        :href="authorUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="author-link"
        :aria-label="`Visitar perfil de GitHub de ${authorName} ${authorAlias}`"
      >
        <svg class="github-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path
            fill="currentColor"
            d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0 1 12 6.844a9.59 9.59 0 0 1 2.504.337c1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.02 10.02 0 0 0 22 12.017C22 6.484 17.522 2 12 2Z"
          />
        </svg>
        <span class="author-credit">
          Desarrollado por <strong>{{ authorName }}</strong>
          <em class="author-alias">"{{ authorAlias }}"</em>
        </span>
        <span class="author-ext" aria-hidden="true">↗</span>
      </a>
      <span
        class="author-braille"
        :title="`${authorName} &quot;${authorAlias}&quot; en Braille español`"
        :aria-label="`${authorName} ${authorAlias} en lenguaje braille`"
      >
        {{ authorBraille }}
      </span>
    </footer>

    <!-- Loading / WebGL Fallback Veil -->
    <div class="loader-veil" :class="{ 'is-done': isReady && !errorMessage }" role="status" aria-live="polite">
      <span>{{ errorMessage || 'Cargando textura y depth map en WebGL…' }}</span>
    </div>
  </main>
</template>
