<script lang="ts">
  import { CREATURE_CATALOG, creatureStageInfo, type CreatureSpeciesId } from '@little/shared/creatures';
  import bunUrl from '../assets/creatures/bun.webp?url';
  import capy1Url from '../assets/creatures/capy-1.webp?url';
  import capy2Url from '../assets/creatures/capy-2.webp?url';
  import capy3Url from '../assets/creatures/capy-3.webp?url';
  import capy4Url from '../assets/creatures/capy-4.webp?url';
  import capy5Url from '../assets/creatures/capy-5.webp?url';
  import catDizzyUrl from '../assets/creatures/cat-dizzy.webp?url';
  import catSurprisedUrl from '../assets/creatures/cat-surprised.webp?url';
  import catUrl from '../assets/creatures/cat.webp?url';
  import duckUrl from '../assets/creatures/duck.webp?url';
  import puddingUrl from '../assets/creatures/pudding.webp?url';
  import rabbitUrl from '../assets/creatures/rabbit.webp?url';
  import rainbowStarUrl from '../assets/creatures/rainbow-star.webp?url';
  import squirrelUrl from '../assets/creatures/squirrel.webp?url';

  export type CreatureMood = 'idle' | 'running' | 'nervous' | 'eaten' | 'rescued';

  const CAPY_STAGE_URLS: Readonly<ArrayLike<string>> = [capy1Url, capy2Url, capy3Url, capy4Url, capy5Url];

  function resolveSpriteUrl(
    speciesId: CreatureSpeciesId,
    clampedLevel: number,
    currentMood: CreatureMood,
  ): string {
    return speciesId === 'capybara'
      ? (CAPY_STAGE_URLS[clampedLevel - 1] ?? capy1Url)
      : speciesId === 'mochi'
        ? (clampedLevel >= 3 ? puddingUrl : bunUrl)
        : (speciesId === 'cat' || speciesId === 'seal')
          ? (currentMood === 'eaten' ? catDizzyUrl : currentMood === 'nervous' ? catSurprisedUrl : catUrl)
          : speciesId === 'squirrel'
            ? squirrelUrl
            : speciesId === 'bunny'
              ? rabbitUrl
              : duckUrl;
  }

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
  const stage = $derived(creatureStageInfo(species, safeLevel));
  const spriteUrl = $derived(resolveSpriteUrl(species, safeLevel, mood));
  const showCrown = $derived(safeLevel >= 4 && species !== 'capybara' && mood !== 'eaten');
  const showStageCharm = $derived(safeLevel >= 2 && safeLevel < 5 && species !== 'capybara' && mood !== 'eaten' && size >= 44);
</script>

<span
  class="creature-avatar"
  class:is-running={mood === 'running'}
  class:is-nervous={mood === 'nervous'}
  class:is-eaten={mood === 'eaten'}
  class:is-rescued={mood === 'rescued'}
  class:is-tier-mid={safeLevel >= 3 && safeLevel < 5}
  class:is-legend={safeLevel >= 5}
  style={`--av-size:${size}px; --av-tint:${spec.tint}; --av-accent:${spec.accent}`}
  aria-hidden="true"
>
  {#if safeLevel >= 5 && mood !== 'eaten'}
    <span class="legend-aura"></span>
  {/if}

  <img
    class="creature-img"
    src={spriteUrl}
    alt=""
    width={size}
    height={size}
    draggable="false"
    decoding="async"
  />

  {#if showCrown}
    <span class="crown-charm" aria-hidden="true">👑</span>
  {/if}

  {#if safeLevel >= 5 && mood !== 'eaten'}
    <img
      class="rainbow-charm"
      src={rainbowStarUrl}
      alt=""
      draggable="false"
      decoding="async"
    />
  {:else if showStageCharm}
    <span class="stage-charm">{stage.badge}</span>
  {/if}

  {#if mood === 'nervous'}
    <span class="sweat-charm">💧</span>
  {/if}
</span>

<style>
  .creature-avatar {
    position: relative;
    display: inline-grid;
    place-items: center;
    width: var(--av-size);
    height: var(--av-size);
    flex-shrink: 0;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    transition: transform .22s ease, opacity .22s ease, filter .22s ease;
  }
  .creature-img {
    position: relative;
    z-index: 1;
    width: 100%;
    height: 100%;
    object-fit: contain;
    pointer-events: none;
    user-select: none;
    -webkit-user-drag: none;
    filter: drop-shadow(0 3px 4px rgba(73, 63, 60, .14));
  }
  .legend-aura {
    position: absolute;
    inset: -4%;
    border-radius: 50%;
    background: radial-gradient(circle, rgba(255, 241, 168, .92) 0%, rgba(255, 214, 102, .38) 58%, transparent 74%);
    border: 1.5px dashed rgba(240, 180, 41, .75);
    animation: auraSpin 10s linear infinite;
    pointer-events: none;
  }
  .creature-avatar.is-tier-mid .creature-img {
    filter: drop-shadow(0 4px 6px rgba(73, 63, 60, .18));
  }
  .creature-avatar.is-legend .creature-img {
    filter: drop-shadow(0 4px 10px rgba(240, 180, 41, .45));
  }
  .crown-charm {
    position: absolute;
    top: -10%;
    left: 50%;
    transform: translateX(-50%) rotate(-6deg);
    z-index: 2;
    font-size: calc(var(--av-size) * 0.28);
    line-height: 1;
    pointer-events: none;
    filter: drop-shadow(0 1px 2px rgba(73, 63, 60, .25));
  }
  .rainbow-charm {
    position: absolute;
    right: -8%;
    bottom: -6%;
    z-index: 2;
    width: calc(var(--av-size) * 0.42);
    height: calc(var(--av-size) * 0.42);
    object-fit: contain;
    pointer-events: none;
    filter: drop-shadow(0 2px 4px rgba(215, 156, 29, .35));
    animation: starPulse 1.8s ease-in-out infinite;
  }
  .stage-charm {
    position: absolute;
    right: -4%;
    bottom: -4%;
    z-index: 2;
    display: grid;
    place-items: center;
    width: calc(var(--av-size) * 0.34);
    height: calc(var(--av-size) * 0.34);
    border-radius: 999px;
    background: rgba(255, 255, 255, .92);
    border: 1px solid rgba(73, 63, 60, .14);
    font-size: calc(var(--av-size) * 0.2);
    line-height: 1;
    pointer-events: none;
    box-shadow: 0 2px 4px rgba(73, 63, 60, .12);
  }
  .sweat-charm {
    position: absolute;
    top: -4%;
    right: -6%;
    z-index: 3;
    font-size: calc(var(--av-size) * 0.26);
    line-height: 1;
    pointer-events: none;
    animation: sweatBob .55s ease-in-out infinite;
  }
  .creature-avatar.is-running {
    animation: creatureBounce 1.15s ease-in-out infinite;
  }
  .creature-avatar.is-nervous {
    animation: creatureShiver 0.36s ease-in-out infinite;
  }
  .creature-avatar.is-eaten {
    opacity: .46;
    filter: grayscale(.82);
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
  @keyframes auraSpin {
    from { transform: rotate(0deg); }
    to { transform: rotate(360deg); }
  }
  @keyframes starPulse {
    0%, 100% { transform: scale(1) rotate(-6deg); }
    50% { transform: scale(1.12) rotate(8deg); }
  }
  @keyframes sweatBob {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(2px); }
  }
  @media (prefers-reduced-motion: reduce) {
    .creature-avatar.is-running,
    .creature-avatar.is-nervous,
    .legend-aura,
    .rainbow-charm,
    .sweat-charm { animation: none; }
  }
</style>
