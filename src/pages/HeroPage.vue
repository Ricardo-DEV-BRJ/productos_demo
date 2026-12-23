<script setup>
import DepthHeroStage from '../components/DepthHeroStage.vue'
import heroPhotoUrl from '../assets/cerveza-zulia-hero.jpg'
import heroDepthUrl from '../assets/cerveza-zulia-depth.jpg'
</script>

<template>
  <DepthHeroStage
    brand="CERVEZA ZULIA"
    origin="LA ORIGINAL · EST. 1925"
    eyebrow="LA ORIGINAL · PILSEN VENEZOLANA"
    title-line-one="El sabor original"
    title-line-two="bien frío."
    description="La icónica presentación verde y amarilla de Cerveza Zulia cobra volumen en tiempo real mediante un shader WebGL de desplazamiento (máx. 24 px), sin modelos 3D."
    :photo-src="heroPhotoUrl"
    :depth-src="heroDepthUrl"
    :max-displacement-px="24"
    author-name="Ricardo Briseño"
    author-alias="El Grillo"
    author-url="https://github.com/Ricardo-DEV-BRJ"
    author-braille='⠨⠗⠊⠉⠁⠗⠙⠕ ⠨⠃⠗⠊⠎⠑⠻⠕ ⠦⠨⠑⠇ ⠨⠛⠗⠊⠇⠇⠕⠦'
  />
</template>
