<template>
  <div class="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-bg px-4 py-8">
    <div class="bg-grid-subtle pointer-events-none absolute inset-0" />
    <div class="relative flex w-full max-w-md justify-end pb-3">
      <ThemeToggle />
    </div>
    <div class="animate-fade-in-up relative w-full max-w-md rounded-2xl border border-border bg-surface p-6 text-center shadow-lg sm:p-8" data-test="modulo-inactivo">
      <div class="mb-4 flex justify-center">
        <Logo size="lg" />
      </div>
      <div class="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-vz-warning/15 text-vz-warning">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" class="h-7 w-7">
          <path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m0 3.75h.008M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>
      <h1 class="text-[16px] font-extrabold text-text">{{ MSG_MODULO_COMPRAS_INACTIVO }}</h1>
      <p class="mx-auto mt-2 max-w-xs text-[13px] text-text-muted">Las compras indirectas todavía no están habilitadas. Si necesitas algo, avisa al área responsable.</p>
      <router-link to="/" class="mt-5 inline-flex h-9 items-center rounded-lg border border-border bg-bg px-4 text-[13px] font-bold text-text-muted no-underline hover:bg-surface-hover">Ir al inicio</router-link>
    </div>
  </div>
</template>

<script setup>
import Logo from 'components/Logo.vue'
import ThemeToggle from 'components/ThemeToggle.vue'
import { MSG_MODULO_COMPRAS_INACTIVO } from 'src/lib/modulos'
</script>
