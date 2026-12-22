<template>
  <div>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <AppToasts />
  </div>
</template>

<script setup>
// Let the router finish normalizing the initial URL before GA4 observes history.
// Keep GA4's automatic tracking for subsequent client-side navigations.
onNuxtReady(() => window.__startIconGA?.());
onMounted(restoreFavorites);
</script>
