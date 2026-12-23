# Cerveza Zulia — La Original | Hero 2.5D WebGL (Vue 3)

Proyecto independiente en **Vue 3 + Vite** desarrollado por **Ricardo Briseño "El Grillo"** (`⠨⠗⠊⠉⠁⠗⠙⠕ ⠨⠃⠗⠊⠎⠑⠻⠕ ⠦⠨⠑⠇ ⠨⠛⠗⠊⠇⠇⠕⠦`).

Renderiza la presentación original de **Cerveza Zulia** usando únicamente **una fotografía de estudio + su mapa de profundidad en escala de grises** mediante un **shader WebGL de displacement (máx. 24 px)** sin modelos 3D, con suavizado para cursor y `DeviceOrientation` (incluyendo solicitud de permiso con 1 toque en iPhone).

## Características
- **Shader WebGL de desplazamiento (`src/webgl/DepthDisplacementRenderer.js`)**: Quad 2D, desplazamiento por gris del *depth map* hasta `24 px`, botón **Comparar** (50/50) y botón **Copiar enlace para WhatsApp**.
- **Carta de presentación para WhatsApp (Open Graph)**: `public/og-cerveza-zulia.jpg` (`1200 × 630 px`, `< 100 KB`) + etiquetas `og:*` y `twitter:*` en `index.html`.
- **Crédito de autoría con firma en Braille español**: `Desarrollado por Ricardo Briseño "El Grillo"` + `⠨⠗⠊⠉⠁⠗⠙⠕ ⠨⠃⠗⠊⠎⠑⠻⠕ ⠦⠨⠑⠇ ⠨⠛⠗⠊⠇⠇⠕⠦`.
- **Listo para GitHub Pages**: incluye `.github/workflows/deploy.yml`, `.gitignore`, `public/.nojekyll` y detección automática de `base` y URL HTTPS absoluta para las miniaturas de WhatsApp.

## Cómo subir y desplegar en GitHub Pages

1. Crea un repositorio nuevo en GitHub (por ejemplo `cerveza-zulia-depth-hero`).
2. Dentro de esta carpeta, ejecuta:

```bash
cd cerveza-zulia-depth-hero
git init
git branch -M main
git add .
git commit -m "feat: Cerveza Zulia 2.5D WebGL hero"
git remote add origin https://github.com/Ricardo-DEV-BRJ/cerveza-zulia-depth-hero.git
git push -u origin main
```

3. En tu repositorio de GitHub, ve a **Settings → Pages** y en **Build and deployment → Source** selecciona **GitHub Actions**.
4. Cada `push` a `main` compilará automáticamente el proyecto, publicará el sitio en HTTPS (necesario para `DeviceOrientation` en iPhone) e inyectará la URL absoluta en `og:image` para que **WhatsApp** muestre la tarjeta de presentación al compartir el enlace.

## Desarrollo local

```bash
cd cerveza-zulia-depth-hero
npm install
npm run dev
```
