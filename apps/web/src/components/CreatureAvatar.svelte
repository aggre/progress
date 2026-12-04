<script lang="ts">
  import { CREATURE_CATALOG, type CreatureSpeciesId } from '@little/shared/creatures';

  export type CreatureMood = 'idle' | 'running' | 'nervous' | 'eaten' | 'rescued';

  let {
    species,
    level = 1,
    mood = 'idle',
    size = 56,
  }: {
    species: CreatureSpeciesId;
    level?: number;
    mood?: CreatureMood;
    size?: number;
  } = $props();

  const spec = $derived(CREATURE_CATALOG[species] ?? CREATURE_CATALOG.capybara);
  const safeLevel = $derived(Math.max(1, Math.min(5, Math.floor(level))));
</script>

<span
  class="creature-avatar"
  class:is-running={mood === 'running'}
  class:is-nervous={mood === 'nervous'}
  class:is-eaten={mood === 'eaten'}
  class:is-rescued={mood === 'rescued'}
  class:is-legend={safeLevel >= 5}
  style={`--av-size:${size}px; --av-tint:${spec.tint}; --av-accent:${spec.accent}`}
  aria-hidden="true"
>
  <svg viewBox="0 0 80 80" width={size} height={size} fill="none">
    <!-- Level 5 rainbow/golden halo -->
    {#if safeLevel >= 5}
      <circle cx="40" cy="43" r="34" fill="#fff6cc" opacity="0.85" />
      <circle cx="40" cy="43" r="31" stroke="#f0b429" stroke-width="2" stroke-dasharray="4 3" />
    {:else if safeLevel >= 3}
      <circle cx="40" cy="44" r="31" fill={spec.tint} opacity="0.9" />
    {/if}

    <!-- Species body -->
    {#if species === 'capybara'}
      <!-- Ears -->
      <ellipse cx="22" cy="28" rx="6" ry="5" fill="#b48358" stroke="#5b4331" stroke-width="2" />
      <ellipse cx="58" cy="28" rx="6" ry="5" fill="#b48358" stroke="#5b4331" stroke-width="2" />
      <!-- Plump capybara body -->
      <rect x="15" y="25" width="50" height="40" rx="20" fill="#c99b72" stroke="#5b4331" stroke-width="2.2" />
      <!-- Snout -->
      <ellipse cx="40" cy="49" rx="13" ry="9" fill="#dfc0a1" />
      <ellipse cx="40" cy="45" rx="4.5" ry="2.6" fill="#5b4331" />
      <!-- Level 2+ Yuzu on head -->
      {#if safeLevel >= 2}
        <circle cx="40" cy="20" r="7.5" fill="#f7be42" stroke="#996515" stroke-width="1.8" />
        <ellipse cx="44" cy="14" rx="4" ry="2.2" transform="rotate(-20 44 14)" fill="#7cb868" />
      {/if}
    {:else if species === 'mochi'}
      <!-- Soft mochi blob -->
      <path d="M16 54 C16 33, 25 24, 40 24 C55 24, 64 33, 64 54 C64 63, 55 66, 40 66 C25 66, 16 63, 16 54 Z" fill="#fffaf5" stroke="#8f6c74" stroke-width="2.2" />
      <!-- Level 2+ Strawberry on top -->
      {#if safeLevel >= 2}
        <path d="M33 23 C33 15, 47 15, 47 23 C47 27, 43 29, 40 29 C37 29, 33 27, 33 23 Z" fill="#ee6b7a" stroke="#9a3444" stroke-width="1.6" />
        <path d="M36 16 L40 19 L44 16" stroke="#6aa85c" stroke-width="2" stroke-linecap="round" />
      {/if}
    {:else if species === 'squirrel'}
      <!-- Fluffy tail behind -->
      <path d="M58 58 C73 56, 75 32, 62 24 C54 19, 49 27, 54 34" fill="#d58b5c" stroke="#6e4125" stroke-width="2.2" stroke-linecap="round" />
      <!-- Ears -->
      <ellipse cx="26" cy="24" rx="5.5" ry="8" fill="#d58b5c" stroke="#6e4125" stroke-width="2" />
      <ellipse cx="52" cy="24" rx="5.5" ry="8" fill="#d58b5c" stroke="#6e4125" stroke-width="2" />
      <!-- Round body -->
      <ellipse cx="39" cy="46" rx="22" ry="19" fill="#e09c6f" stroke="#6e4125" stroke-width="2.2" />
      <!-- Belly -->
      <ellipse cx="39" cy="54" rx="13" ry="9" fill="#fce9d8" />
      <!-- Level 2+ Acorn cap -->
      {#if safeLevel >= 2}
        <ellipse cx="39" cy="23" rx="9" ry="5" fill="#9c643b" stroke="#5b381e" stroke-width="1.6" />
        <line x1="39" y1="15" x2="39" y2="19" stroke="#5b381e" stroke-width="2" stroke-linecap="round" />
      {/if}
    {:else if species === 'chick'}
      <!-- Tiny wings -->
      <ellipse cx="17" cy="49" rx="5" ry="8" transform="rotate(18 17 49)" fill="#f7da74" stroke="#8c6b1c" stroke-width="2" />
      <ellipse cx="63" cy="49" rx="5" ry="8" transform="rotate(-18 63 49)" fill="#f7da74" stroke="#8c6b1c" stroke-width="2" />
      <!-- Plump chick -->
      <circle cx="40" cy="46" r="22" fill="#fce488" stroke="#8c6b1c" stroke-width="2.2" />
      <!-- Beak -->
      <polygon points="36,46 44,46 40,51" fill="#f08c42" stroke="#8c4c1c" stroke-width="1.3" stroke-linejoin="round" />
      <!-- Level 2+ Little flower -->
      {#if safeLevel >= 2}
        <circle cx="40" cy="21" r="4.5" fill="#ffffff" stroke="#d98791" stroke-width="1.5" />
        <circle cx="40" cy="21" r="2.2" fill="#f7be42" />
      {/if}
    {:else if species === 'bunny'}
      <!-- Tall ears -->
      <ellipse cx="30" cy="19" rx="6" ry="14" transform="rotate(-10 30 19)" fill="#f9f3fc" stroke="#785c87" stroke-width="2" />
      <ellipse cx="30" cy="19" rx="3" ry="9" transform="rotate(-10 30 19)" fill="#f4b8c8" />
      <ellipse cx="50" cy="19" rx="6" ry="14" transform="rotate(10 50 19)" fill="#f9f3fc" stroke="#785c87" stroke-width="2" />
      <ellipse cx="50" cy="19" rx="3" ry="9" transform="rotate(10 50 19)" fill="#f4b8c8" />
      <!-- Round face -->
      <ellipse cx="40" cy="47" rx="22" ry="19" fill="#fdf9ff" stroke="#785c87" stroke-width="2.2" />
      <!-- Level 2+ Clover -->
      {#if safeLevel >= 2}
        <circle cx="53" cy="30" r="4" fill="#89c47b" stroke="#4d7a42" stroke-width="1.3" />
        <circle cx="58" cy="33" r="4" fill="#89c47b" stroke="#4d7a42" stroke-width="1.3" />
      {/if}
    {:else}
      <!-- Seal flippers -->
      <ellipse cx="16" cy="54" rx="7" ry="4" transform="rotate(-20 16 54)" fill="#bfd9e6" stroke="#4c6e80" stroke-width="2" />
      <ellipse cx="64" cy="54" rx="7" ry="4" transform="rotate(20 64 54)" fill="#bfd9e6" stroke="#4c6e80" stroke-width="2" />
      <!-- Plump seal body -->
      <ellipse cx="40" cy="47" rx="23" ry="19" fill="#d7eaf2" stroke="#4c6e80" stroke-width="2.2" />
      <ellipse cx="40" cy="51" rx="10" ry="6" fill="#ffffff" />
      <ellipse cx="40" cy="48" rx="3.2" ry="2" fill="#4c6e80" />
      <!-- Level 2+ Ribbon -->
      {#if safeLevel >= 2}
        <polygon points="34,27 40,30 34,33" fill="#f497a9" stroke="#994258" stroke-width="1.2" />
        <polygon points="46,27 40,30 46,33" fill="#f497a9" stroke="#994258" stroke-width="1.2" />
        <circle cx="40" cy="30" r="2.3" fill="#f06784" />
      {/if}
    {/if}

    <!-- Eyes & cheeks by mood -->
    {#if mood === 'eaten'}
      <path d="M27 39 L33 45 M33 39 L27 45" stroke="#6f6560" stroke-width="2.2" stroke-linecap="round" />
      <path d="M47 39 L53 45 M53 39 L47 45" stroke="#6f6560" stroke-width="2.2" stroke-linecap="round" />
    {:else if mood === 'rescued'}
      <path d="M26 42 Q30 37 34 42" stroke="#493f3c" stroke-width="2.3" stroke-linecap="round" fill="none" />
      <path d="M46 42 Q50 37 54 42" stroke="#493f3c" stroke-width="2.3" stroke-linecap="round" fill="none" />
      <ellipse cx="24" cy="48" rx="4.5" ry="2.6" fill="#f49aa2" opacity="0.7" />
      <ellipse cx="56" cy="48" rx="4.5" ry="2.6" fill="#f49aa2" opacity="0.7" />
    {:else if mood === 'nervous'}
      <circle cx="30" cy="42" r="3.4" fill="#493f3c" />
      <circle cx="29" cy="40.8" r="1.1" fill="#ffffff" />
      <circle cx="50" cy="42" r="3.4" fill="#493f3c" />
      <circle cx="49" cy="40.8" r="1.1" fill="#ffffff" />
      <!-- Wavy nervous mouth -->
      <path d="M35 53 Q37.5 50 40 53 Q42.5 56 45 53" stroke="#493f3c" stroke-width="2" stroke-linecap="round" fill="none" />
      <!-- Sweat drop -->
      <path d="M62 28 C62 28, 67 35, 64.5 38 C63 40, 60 39, 60 36 C60 34, 62 28, 62 28 Z" fill="#82c8f5" stroke="#3d7fa8" stroke-width="1.3" />
    {:else}
      <circle cx="30" cy="41" r="3" fill="#493f3c" />
      <circle cx="29" cy="40" r="1" fill="#ffffff" />
      <circle cx="50" cy="41" r="3" fill="#493f3c" />
      <circle cx="49" cy="40" r="1" fill="#ffffff" />
      <ellipse cx="23" cy="47" rx="4" ry="2.3" fill="#f49aa2" opacity="0.55" />
      <ellipse cx="57" cy="47" rx="4" ry="2.3" fill="#f49aa2" opacity="0.55" />
      {#if species !== 'chick'}
        <path d="M37 51 Q40 54 43 51" stroke="#493f3c" stroke-width="1.8" stroke-linecap="round" fill="none" />
      {/if}
    {/if}

    <!-- Level 4+ Royal Crown -->
    {#if safeLevel >= 4}
      <path d="M29 18 L32 8 L40 14 L48 8 L51 18 Z" fill="#ffd447" stroke="#9e6d08" stroke-width="1.8" stroke-linejoin="round" />
      <circle cx="40" cy="14" r="1.8" fill="#e85b6d" />
    {/if}

    <!-- Level 3+ Sparkles -->
    {#if safeLevel >= 3 && mood !== 'eaten'}
      <path d="M13 22 L15 17 L17 22 L22 24 L17 26 L15 31 L13 26 L8 24 Z" fill="#f7be42" />
      {#if safeLevel >= 5}
        <path d="M65 18 L66.5 14 L68 18 L72 19.5 L68 21 L66.5 25 L65 21 L61 19.5 Z" fill="#f49aa2" />
      {/if}
    {/if}
  </svg>
</span>

<style>
  .creature-avatar {
    display: inline-grid;
    place-items: center;
    width: var(--av-size);
    height: var(--av-size);
    flex-shrink: 0;
    transition: transform .22s ease, opacity .22s ease, filter .22s ease;
  }
  .creature-avatar.is-running {
    animation: creatureBounce 1.15s ease-in-out infinite;
  }
  .creature-avatar.is-nervous {
    animation: creatureShiver 0.38s ease-in-out infinite;
  }
  .creature-avatar.is-eaten {
    opacity: .48;
    filter: grayscale(.85);
  }
  .creature-avatar.is-legend {
    filter: drop-shadow(0 3px 8px rgba(240, 180, 41, .4));
  }
  @keyframes creatureBounce {
    0%, 100% { transform: translateY(0) scale(1); }
    50% { transform: translateY(-4px) scale(1.04); }
  }
  @keyframes creatureShiver {
    0%, 100% { transform: translateX(0) rotate(0deg); }
    25% { transform: translateX(-2px) rotate(-3deg); }
    75% { transform: translateX(2px) rotate(3deg); }
  }
  @media (prefers-reduced-motion: reduce) {
    .creature-avatar.is-running,
    .creature-avatar.is-nervous { animation: none; }
  }
</style>
