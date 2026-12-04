<script lang="ts">
  import { onDestroy } from 'svelte';
  import {
    canMergeCreatures,
    CREATURE_CATALOG,
    CREATURE_SPECIES_LIST,
    creatureSellValueYen,
    creatureStageInfo,
    findMergeablePairs,
    MAX_CREATURE_LEVEL,
    mergeBonusDeltaYen,
    type InventoryCreature,
    type InventoryStatePayload,
  } from '@little/shared/creatures';
  import { formatYen } from '@little/shared/wallet';
  import CreatureAvatar from './CreatureAvatar.svelte';

  interface PointerDragState {
    readonly pointerId: number;
    readonly creatureId: string;
    readonly startX: number;
    readonly startY: number;
    readonly x: number;
    readonly y: number;
    readonly active: boolean;
  }

  const HOLD_ACTIVATE_MS = 140;
  const MOVE_ACTIVATE_PX = 6;

  let {
    inventory,
    walletBalanceYen = 0,
    busy,
    recentMergeId = null,
    onmerge,
    onsell,
    onopenwallet,
    onopenday,
  }: {
    inventory: InventoryStatePayload | null;
    walletBalanceYen?: number;
    busy: boolean;
    recentMergeId?: string | null;
    onmerge: (firstId: string, secondId: string) => void;
    onsell: (creatureId: string) => void;
    onopenwallet?: () => void;
    onopenday?: () => void;
  } = $props();

  let selectedId = $state<string | null>(null);
  let dragState = $state<PointerDragState | null>(null);
  let dragOverId = $state<string | null>(null);
  let confirmSellId = $state<string | null>(null);
  let holdTimer: number | null = null;
  let suppressNextClick = false;

  const items = $derived<Readonly<ArrayLike<InventoryCreature>>>(inventory?.items ?? []);
  const maxSlots = $derived(inventory?.maxSlots ?? 24);
  const mergePairs = $derived(findMergeablePairs(items));
  const selectedCreature = $derived(
    selectedId ? Array.from(items).find(item => item.id === selectedId) ?? null : null,
  );
  const selectedTwin = $derived(
    selectedCreature
      ? Array.from(items).find(item => canMergeCreatures(selectedCreature, item)) ?? null
      : null,
  );
  const draggingCreature = $derived(
    dragState?.active
      ? Array.from(items).find(item => item.id === dragState?.creatureId) ?? null
      : null,
  );
  const highestBySpecies = $derived(inventory?.highestBySpecies ?? {});

  // eslint-disable-next-line functional/functional-parameters -- Clear pending hold timer when gesture ends or component unmounts.
  function clearHoldTimer() {
    // eslint-disable-next-line functional/no-conditional-statements -- Guard clearTimeout when no hold timer is active.
    if (holdTimer !== null) {
      window.clearTimeout(holdTimer);
      holdTimer = null;
    }
  }

  // eslint-disable-next-line functional/functional-parameters -- Reset all pointer drag state cleanly.
  function resetDrag() {
    clearHoldTimer();
    dragState = null;
    dragOverId = null;
  }

  onDestroy(() => {
    clearHoldTimer();
  });

  function findDropTargetId(source: InventoryCreature, clientX: number, clientY: number): string | null {
    const candidateId = document
      .elementFromPoint(clientX, clientY)
      ?.closest('[data-creature-id]')
      ?.getAttribute('data-creature-id') ?? null;
    // eslint-disable-next-line functional/no-conditional-statements -- Ignore pointer positions outside a creature slot.
    if (!candidateId || candidateId === source.id) return null;
    const target = Array.from(items).find(item => item.id === candidateId) ?? null;
    return target && canMergeCreatures(source, target) ? target.id : null;
  }

  // eslint-disable-next-line functional/prefer-immutable-types -- Native browser PointerEvent carries pointer coordinates and type at the DOM gesture boundary.
  function handleSlotPointerDown(creature: InventoryCreature, event: PointerEvent) {
    // eslint-disable-next-line functional/no-conditional-statements -- Ignore non-primary mouse buttons or gestures while an API call is busy.
    if (busy || (event.pointerType === 'mouse' && event.button !== 0)) return;
    clearHoldTimer();
    suppressNextClick = false;
    dragOverId = null;
    const pointerId = event.pointerId;
    dragState = {
      pointerId,
      creatureId: creature.id,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      active: false,
    };
    holdTimer = window.setTimeout(() => {
      holdTimer = null;
      // eslint-disable-next-line functional/no-conditional-statements -- Activate hold-to-drag if the pointer is still pressed.
      if (dragState && dragState.pointerId === pointerId && !dragState.active) {
        dragState = { ...dragState, active: true };
        selectedId = null;
        confirmSellId = null;
      }
    }, HOLD_ACTIVATE_MS);
  }

  // eslint-disable-next-line functional/prefer-immutable-types -- Native browser PointerEvent provides live touch/mouse coordinates for floating drag ghost.
  function handleWindowPointerMove(event: PointerEvent) {
    // eslint-disable-next-line functional/no-conditional-statements -- Only track the active pointer that started the hold gesture.
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    const dx = event.clientX - dragState.startX;
    const dy = event.clientY - dragState.startY;
    const movedEnough = Math.hypot(dx, dy) >= MOVE_ACTIVATE_PX;
    const nextActive = dragState.active || movedEnough;
    // eslint-disable-next-line functional/no-conditional-statements -- Clear hold timer as soon as movement initiates drag mode.
    if (nextActive && !dragState.active) {
      clearHoldTimer();
      selectedId = null;
      confirmSellId = null;
    }
    dragState = {
      ...dragState,
      x: event.clientX,
      y: event.clientY,
      active: nextActive,
    };
    // eslint-disable-next-line functional/no-conditional-statements -- Hit-test compatible merge slots only while actively dragging.
    if (nextActive) {
      const source = Array.from(items).find(item => item.id === dragState?.creatureId) ?? null;
      dragOverId = source ? findDropTargetId(source, event.clientX, event.clientY) : null;
    }
  }

  // eslint-disable-next-line functional/prefer-immutable-types -- Native browser PointerEvent signals drop completion.
  function handleWindowPointerUp(event: PointerEvent) {
    // eslint-disable-next-line functional/no-conditional-statements -- Ignore releases from unrelated pointers.
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    const finished = dragState;
    const source = Array.from(items).find(item => item.id === finished.creatureId) ?? null;
    const targetId = finished.active && source
      ? (dragOverId ?? findDropTargetId(source, event.clientX, event.clientY))
      : null;
    resetDrag();
    // eslint-disable-next-line functional/no-conditional-statements -- Suppress synthetic click after a drag gesture and trigger merge if dropped onto a twin.
    if (finished.active) {
      suppressNextClick = true;
      setTimeout(() => {
        suppressNextClick = false;
      }, 0);
      // eslint-disable-next-line functional/no-conditional-statements -- Execute merge when dropped onto a valid compatible twin.
      if (source && targetId && !busy) {
        selectedId = null;
        confirmSellId = null;
        onmerge(source.id, targetId);
      }
    }
  }

  // eslint-disable-next-line functional/prefer-immutable-types -- Native browser PointerEvent cancels drag cleanly when interrupted by OS gestures.
  function handleWindowPointerCancel(event: PointerEvent) {
    // eslint-disable-next-line functional/no-conditional-statements -- Cancel only when the tracked pointer is interrupted.
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    resetDrag();
  }

  function handleSlotClick(creature: InventoryCreature) {
    // eslint-disable-next-line functional/no-conditional-statements -- Consume the trailing click fired right after a pointer drag release.
    if (suppressNextClick) {
      suppressNextClick = false;
      return;
    }
    // eslint-disable-next-line functional/no-conditional-statements -- Ignore clicks while a merge or sell API request is in flight.
    if (busy) return;
    // eslint-disable-next-line functional/no-conditional-statements -- Short tap toggles creature inspection for selling or info.
    if (selectedCreature && selectedCreature.id === creature.id) {
      selectedId = null;
      confirmSellId = null;
      return;
    }
    selectedId = creature.id;
    confirmSellId = null;
  }

  function triggerSell(creature: InventoryCreature) {
    // eslint-disable-next-line functional/no-conditional-statements -- Require one confirmation tap before selling evolved creatures (Lv.3+).
    if (creature.level >= 3 && confirmSellId !== creature.id) {
      confirmSellId = creature.id;
      return;
    }
    selectedId = null;
    confirmSellId = null;
    onsell(creature.id);
  }
</script>

<!-- eslint-disable functional/functional-parameters, functional/prefer-immutable-types -- Interactive creature slots, PointerEvent hold-and-move drag handlers, merge buttons, and sell actions update local state and dispatch API callbacks. -->
<svelte:window
  onpointermove={handleWindowPointerMove}
  onpointerup={handleWindowPointerUp}
  onpointercancel={handleWindowPointerCancel}
/>

<section class="inventory-stage" class:is-dragging-any={Boolean(draggingCreature)} aria-labelledby="inventory-heading">
  <header class="inv-header">
    <div>
      <p class="inv-eyebrow">CREATURE INVENTORY · HOLD &amp; MOVE TO MERGE</p>
      <h2 id="inventory-heading">Saved friends<span class="heading-dot">.</span></h2>
      <p class="inv-subtitle">Hold &amp; drag matching friends onto each other to evolve them! Tap any friend to check details or sell for allowance yen.</p>
    </div>
    <div class="inv-header-pills">
      <span class="slot-pill" class:is-full={items.length >= maxSlots}>
        🐾 {items.length} / {maxSlots}
      </span>
      {#if mergePairs.length > 0}
        <span class="merge-ready-pill">✨ {mergePairs.length} merge ready!</span>
      {/if}
      {#if onopenwallet}
        <button type="button" class="wallet-jump-pill" onclick={onopenwallet}>
          🪙 {formatYen(walletBalanceYen)}
        </button>
      {/if}
    </div>
  </header>

  <!-- Quick Merge Banner when pairs exist -->
  {#if mergePairs.length > 0}
    {@const firstPair = mergePairs[0]}
    {@const pairSpec = CREATURE_CATALOG[firstPair.species]}
    {@const nextStage = creatureStageInfo(firstPair.species, firstPair.level + 1)}
    <div class="quick-merge-bar" role="status">
      <div class="qm-copy">
        <span class="qm-sparkle" aria-hidden="true">👆</span>
        <span>
          <strong>Hold &amp; move twins to merge!</strong>
          Drag a Lv.{firstPair.level} {pairSpec.label} onto its twin to evolve into <b>{nextStage.badge} {nextStage.name}</b> ({formatYen(nextStage.sellYen)})
        </span>
      </div>
      <button
        type="button"
        class="btn-merge-now"
        disabled={busy}
        onclick={() => { selectedId = null; onmerge(firstPair.firstId, firstPair.secondId); }}
      >
        ✨ Quick merge
      </button>
    </div>
  {/if}

  <!-- Selected Creature Inspector -->
  {#if selectedCreature}
    {@const spec = CREATURE_CATALOG[selectedCreature.species]}
    {@const stage = creatureStageInfo(selectedCreature.species, selectedCreature.level)}
    {@const sellYen = creatureSellValueYen(selectedCreature.level)}
    {@const bonusDelta = mergeBonusDeltaYen(selectedCreature.level)}
    {@const nextStage = selectedCreature.level < MAX_CREATURE_LEVEL ? creatureStageInfo(selectedCreature.species, selectedCreature.level + 1) : null}
    <div class="inspector-card" style={`--ins-tint:${spec.tint}; --ins-accent:${spec.accent}`}>
      <div class="inspector-left">
        <CreatureAvatar species={selectedCreature.species} level={selectedCreature.level} mood="rescued" size={72} />
        <div class="inspector-copy">
          <div class="inspector-badges">
            <span class="lv-pill">Lv.{selectedCreature.level}</span>
            <span class="species-pill">{stage.badge} {spec.label}</span>
          </div>
          <h3>{stage.name}</h3>
          <p class="inspector-source">
            From <strong>{selectedCreature.sourceLabel || 'today’s rhythm'}</strong>
            {#if nextStage && bonusDelta > 0}
              · Hold &amp; drag onto a twin to evolve into <b>{nextStage.name}</b> ({formatYen(nextStage.sellYen)}, +{formatYen(bonusDelta)} bonus!)
            {:else}
              · <b>Max level!</b> Ready for top allowance value.
            {/if}
          </p>
        </div>
      </div>

      <div class="inspector-actions">
        {#if selectedTwin}
          <button
            type="button"
            class="btn-merge-now"
            disabled={busy}
            onclick={() => { const a = selectedCreature.id; const b = selectedTwin.id; selectedId = null; onmerge(a, b); }}
          >
            ✨ Merge → Lv.{selectedCreature.level + 1}
          </button>
        {/if}
        <button
          type="button"
          class="btn-sell"
          class:is-confirm={confirmSellId === selectedCreature.id}
          disabled={busy}
          onclick={() => triggerSell(selectedCreature)}
        >
          {confirmSellId === selectedCreature.id
            ? `Confirm sell for ${formatYen(sellYen)}?`
            : `🪙 Sell for ${formatYen(sellYen)}`}
        </button>
        <button type="button" class="btn-soft" onclick={() => { selectedId = null; confirmSellId = null; }}>
          Close
        </button>
      </div>
    </div>
  {/if}

  <!-- Creature Grid -->
  {#if items.length === 0}
    <div class="empty-box">
      <div class="empty-parade" aria-hidden="true">
        <CreatureAvatar species="capybara" level={1} mood="idle" size={56} />
        <CreatureAvatar species="mochi" level={3} mood="rescued" size={56} />
        <CreatureAvatar species="cat" level={1} mood="idle" size={56} />
      </div>
      <h3>Your creature box is ready!</h3>
      <p>Finish an activity on Today’s Elastic Day before it gets eaten to rescue your first friend. Hold &amp; drag matching friends together to evolve and sell for allowance yen.</p>
      {#if onopenday}
        <button type="button" class="btn-merge-now" onclick={onopenday}>🌈 Go to Today’s Elastic Day</button>
      {/if}
    </div>
  {:else}
    <div class="creature-grid" role="list" aria-label="Rescued creatures">
      {#each Array.from(items) as creature (creature.id)}
        {@const spec = CREATURE_CATALOG[creature.species]}
        {@const stage = creatureStageInfo(creature.species, creature.level)}
        {@const sellYen = creatureSellValueYen(creature.level)}
        {@const isSelected = selectedCreature?.id === creature.id}
        {@const isDragSource = draggingCreature?.id === creature.id}
        {@const isDragTarget = Boolean(draggingCreature && canMergeCreatures(draggingCreature, creature))}
        {@const isSelectedTwin = Boolean(!draggingCreature && selectedCreature && canMergeCreatures(selectedCreature, creature))}
        {@const isDropHovered = dragOverId === creature.id}
        {@const isJustMerged = recentMergeId === creature.id}
        <button
          type="button"
          data-creature-id={creature.id}
          class="creature-slot"
          class:is-selected={isSelected}
          class:is-drag-source={isDragSource}
          class:is-compatible={isDragTarget || isSelectedTwin}
          class:is-drag-over={isDropHovered}
          class:is-popped={isJustMerged}
          style={`--slot-tint:${spec.tint}; --slot-accent:${spec.accent}`}
          disabled={busy}
          onpointerdown={event => handleSlotPointerDown(creature, event)}
          onclick={() => handleSlotClick(creature)}
          aria-pressed={isSelected}
          aria-label={`${stage.name}, Level ${creature.level}, sells for ${formatYen(sellYen)}${isDragTarget ? ', drop here to merge' : isSelectedTwin ? ', drag matching twin here to merge' : ''}`}
        >
          <span class="slot-lv">Lv.{creature.level}</span>
          <span class="slot-price">{formatYen(sellYen)}</span>
          <CreatureAvatar
            species={creature.species}
            level={creature.level}
            mood={isDropHovered || isDragTarget || isJustMerged ? 'running' : 'idle'}
            size={62}
          />
          <strong class="slot-name">{stage.name}</strong>
          {#if isDropHovered}
            <span class="merge-hint-tag is-hot">Release to merge! ✨</span>
          {:else if isDragTarget}
            <span class="merge-hint-tag">Drop here! ✨</span>
          {:else if isSelectedTwin}
            <span class="merge-hint-tag is-soft">Hold &amp; drag ✨</span>
          {:else}
            <span class="slot-sub">{stage.badge} {spec.label}</span>
          {/if}
        </button>
      {/each}
    </div>
  {/if}

  <!-- Price Ladder & Mini Collection Dex -->
  <div class="dex-footer">
    <div class="price-ladder" aria-label="Evolution sell prices">
      <span class="ladder-title">Merge value:</span>
      <span class="ladder-chip">Lv.1 <b>¥10</b></span>
      <span class="ladder-arrow" aria-hidden="true">→</span>
      <span class="ladder-chip">Lv.2 <b>¥25</b></span>
      <span class="ladder-arrow" aria-hidden="true">→</span>
      <span class="ladder-chip">Lv.3 <b>¥60</b></span>
      <span class="ladder-arrow" aria-hidden="true">→</span>
      <span class="ladder-chip">Lv.4 <b>¥140</b></span>
      <span class="ladder-arrow" aria-hidden="true">→</span>
      <span class="ladder-chip is-top">Lv.5 <b>¥320</b></span>
    </div>

    <div class="dex-strip" aria-label="Discovered species">
      {#each Array.from(CREATURE_SPECIES_LIST) as speciesId (speciesId)}
        {@const spec = CREATURE_CATALOG[speciesId]}
        {@const best = highestBySpecies[speciesId] ?? 0}
        <div class="dex-badge" class:is-unlocked={best > 0} style={`--dex-tint:${spec.tint}`}>
          <span aria-hidden="true">{spec.emoji}</span>
          <span>{spec.label}</span>
          <b>{best > 0 ? `Lv.${best}` : '—'}</b>
        </div>
      {/each}
    </div>
  </div>
</section>

<!-- Floating Ghost Card during Hold & Move -->
{#if draggingCreature && dragState}
  {@const ghostSpec = CREATURE_CATALOG[draggingCreature.species]}
  {@const ghostStage = creatureStageInfo(draggingCreature.species, draggingCreature.level)}
  {@const nextGhostStage = draggingCreature.level < MAX_CREATURE_LEVEL
    ? creatureStageInfo(draggingCreature.species, draggingCreature.level + 1)
    : null}
  <div
    class="drag-ghost"
    class:is-merge-locked={dragOverId !== null}
    style={`--gx:${dragState.x}px; --gy:${dragState.y}px; --ghost-tint:${ghostSpec.tint}; --ghost-accent:${ghostSpec.accent}`}
    aria-hidden="true"
  >
    {#if dragOverId !== null && nextGhostStage}
      <span class="ghost-evolve-pill">✨ → Lv.{nextGhostStage.level} {nextGhostStage.name}</span>
    {/if}
    <span class="ghost-lv">Lv.{draggingCreature.level}</span>
    <CreatureAvatar
      species={draggingCreature.species}
      level={draggingCreature.level}
      mood="running"
      size={68}
    />
    <strong class="ghost-name">{ghostStage.name}</strong>
  </div>
{/if}

<style>
  .inventory-stage {
    margin-top: 24px;
    padding: 22px;
    border-radius: 26px;
    background: var(--surface);
    border: 1.5px solid var(--border);
    box-shadow: 0 12px 32px var(--shadow-soft);
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .inventory-stage.is-dragging-any {
    user-select: none;
    -webkit-user-select: none;
    cursor: grabbing;
  }
  .inv-header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    flex-wrap: wrap;
  }
  .inv-eyebrow {
    margin: 0;
    font-size: 10px;
    font-weight: 800;
    letter-spacing: 1.6px;
    color: var(--rose-ink);
  }
  h2 {
    margin: 4px 0 0;
    font-size: 26px;
    font-weight: 800;
    letter-spacing: -.6px;
  }
  .heading-dot { color: var(--rose-ink); }
  .inv-subtitle {
    margin: 5px 0 0;
    font-size: 12px;
    color: var(--text-muted);
    max-width: 560px;
    line-height: 1.55;
  }
  .inv-header-pills {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .slot-pill, .merge-ready-pill, .wallet-jump-pill {
    padding: 7px 12px;
    border-radius: 999px;
    font-size: 12px;
    font-weight: 800;
    border: 1.5px solid var(--border);
    background: var(--surface-soft);
    color: var(--ink);
  }
  .slot-pill.is-full {
    background: var(--danger-soft);
    border-color: var(--danger-border);
    color: var(--danger);
  }
  .merge-ready-pill {
    background: #fff6cc;
    border-color: #ebc351;
    color: #845909;
  }
  .wallet-jump-pill {
    background: var(--surface-green);
    border-color: var(--pastel-green);
    color: var(--green-ink);
  }
  .wallet-jump-pill:hover { filter: brightness(.97); }

  .quick-merge-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
    padding: 12px 16px;
    border-radius: 18px;
    background: linear-gradient(120deg, #fff8d6 0%, #fff0ed 100%);
    border: 1.5px solid #ecc664;
  }
  .qm-copy {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 12px;
    color: var(--ink);
  }
  .qm-sparkle { font-size: 20px; }

  .btn-merge-now {
    border: 1.5px solid #d79c1d;
    background: linear-gradient(135deg, #ffe27a 0%, #ffc857 100%);
    color: #4f3204;
    border-radius: 14px;
    padding: 10px 16px;
    font-size: 12px;
    font-weight: 800;
    box-shadow: 0 4px 12px rgba(215, 156, 29, .22);
  }
  .btn-merge-now:hover { filter: brightness(1.03); transform: translateY(-1px); }

  .inspector-card {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 16px;
    flex-wrap: wrap;
    padding: 16px 18px;
    border-radius: 20px;
    background: var(--ins-tint);
    border: 2px solid var(--ins-accent);
  }
  .inspector-left {
    display: flex;
    align-items: center;
    gap: 14px;
    flex: 1;
    min-width: 240px;
  }
  .inspector-badges {
    display: flex;
    align-items: center;
    gap: 6px;
  }
  .lv-pill {
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--ink);
    color: #ffffff;
    font-size: 10px;
    font-weight: 800;
  }
  .species-pill {
    padding: 2px 8px;
    border-radius: 999px;
    background: rgba(255, 255, 255, .82);
    font-size: 10px;
    font-weight: 700;
    color: var(--ink);
  }
  .inspector-copy h3 {
    margin: 4px 0 2px;
    font-size: 18px;
    font-weight: 800;
  }
  .inspector-source {
    margin: 0;
    font-size: 12px;
    color: var(--text-secondary);
    line-height: 1.5;
  }
  .inspector-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }
  .btn-sell {
    border: 1.5px solid #96b877;
    background: var(--pastel-green);
    color: var(--green-ink);
    border-radius: 14px;
    padding: 10px 16px;
    font-size: 12px;
    font-weight: 800;
  }
  .btn-sell.is-confirm {
    background: #d95757;
    border-color: #b52a2a;
    color: #ffffff;
  }
  .btn-soft {
    border: 1.5px solid var(--border-strong);
    background: var(--surface);
    color: var(--ink);
    border-radius: 12px;
    padding: 9px 13px;
    font-size: 12px;
    font-weight: 700;
  }

  .creature-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(128px, 1fr));
    gap: 12px;
  }
  .creature-slot {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    padding: 24px 10px 12px;
    border-radius: 20px;
    background: var(--slot-tint);
    border: 2px solid var(--border);
    text-align: center;
    cursor: grab;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    transition: transform .18s ease, box-shadow .18s ease, border-color .18s ease, opacity .18s ease;
  }
  .creature-slot:hover {
    transform: translateY(-2px);
    box-shadow: 0 8px 18px var(--shadow-soft);
    border-color: var(--slot-accent);
  }
  .creature-slot.is-selected {
    border-color: var(--ink);
    box-shadow: 0 0 0 3px rgba(73, 63, 60, .16);
    transform: translateY(-3px);
  }
  .creature-slot.is-drag-source {
    opacity: .34;
    border-style: dashed;
    border-color: var(--slot-accent);
    transform: scale(.94);
    box-shadow: none;
  }
  .creature-slot.is-compatible {
    border-color: #e6a117;
    background: linear-gradient(155deg, #fff9d6 0%, var(--slot-tint) 100%);
    box-shadow: 0 0 0 3px rgba(240, 180, 41, .35);
    animation: mergeGlow 1.2s ease-in-out infinite;
  }
  .creature-slot.is-drag-over {
    transform: scale(1.08);
    border-color: #d97706;
    background: linear-gradient(155deg, #ffef9f 0%, var(--slot-tint) 100%);
    box-shadow: 0 0 0 5px rgba(245, 158, 11, .45), 0 12px 24px rgba(217, 119, 6, .24);
  }
  .creature-slot.is-popped {
    animation: mergePop .55s cubic-bezier(.22, 1.4, .36, 1);
  }
  .slot-lv {
    position: absolute;
    top: 8px;
    left: 8px;
    padding: 2px 7px;
    border-radius: 999px;
    background: rgba(73, 63, 60, .86);
    color: #ffffff;
    font-size: 10px;
    font-weight: 800;
  }
  .slot-price {
    position: absolute;
    top: 8px;
    right: 8px;
    padding: 2px 7px;
    border-radius: 999px;
    background: rgba(255, 255, 255, .92);
    color: var(--green-ink);
    font-size: 10px;
    font-weight: 800;
  }
  .slot-name {
    font-size: 12px;
    font-weight: 800;
    color: var(--ink);
    line-height: 1.2;
  }
  .slot-sub {
    font-size: 10px;
    color: var(--text-muted);
    font-weight: 700;
  }
  .merge-hint-tag {
    margin-top: 2px;
    padding: 2px 8px;
    border-radius: 999px;
    background: #ffd447;
    color: #5a3804;
    font-size: 10px;
    font-weight: 800;
  }
  .merge-hint-tag.is-hot {
    background: #f59e0b;
    color: #ffffff;
  }
  .merge-hint-tag.is-soft {
    background: rgba(255, 212, 71, .6);
    color: #6b4305;
  }

  .drag-ghost {
    position: fixed;
    left: 0;
    top: 0;
    z-index: 90;
    width: 126px;
    padding: 22px 10px 10px;
    border-radius: 22px;
    background: var(--ghost-tint);
    border: 2.5px solid var(--ghost-accent);
    box-shadow: 0 20px 38px rgba(73, 63, 60, .28);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
    pointer-events: none;
    transform: translate3d(calc(var(--gx) - 50%), calc(var(--gy) - 58%), 0) scale(1.08) rotate(-3deg);
    will-change: transform;
  }
  .drag-ghost.is-merge-locked {
    border-color: #f59e0b;
    box-shadow: 0 0 0 4px rgba(250, 204, 21, .5), 0 22px 42px rgba(217, 119, 6, .35);
    transform: translate3d(calc(var(--gx) - 50%), calc(var(--gy) - 62%), 0) scale(1.12) rotate(0deg);
  }
  .ghost-evolve-pill {
    position: absolute;
    top: -15px;
    left: 50%;
    transform: translateX(-50%);
    white-space: nowrap;
    padding: 3px 9px;
    border-radius: 999px;
    background: #f59e0b;
    color: #ffffff;
    font-size: 10px;
    font-weight: 800;
    box-shadow: 0 4px 10px rgba(217, 119, 6, .3);
  }
  .ghost-lv {
    position: absolute;
    top: 7px;
    left: 8px;
    padding: 2px 7px;
    border-radius: 999px;
    background: rgba(73, 63, 60, .9);
    color: #ffffff;
    font-size: 10px;
    font-weight: 800;
  }
  .ghost-name {
    font-size: 11px;
    font-weight: 800;
    color: var(--ink);
    text-align: center;
  }

  .empty-box {
    padding: 28px 18px;
    border-radius: 20px;
    background: var(--surface-soft);
    border: 1.5px dashed var(--border-strong);
    text-align: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 10px;
  }
  .empty-parade { display: flex; gap: 10px; align-items: center; }
  .empty-box h3 { margin: 0; font-size: 17px; font-weight: 800; }
  .empty-box p { margin: 0; font-size: 12px; color: var(--text-muted); max-width: 440px; line-height: 1.6; }

  .dex-footer {
    padding-top: 12px;
    border-top: 1px solid var(--border);
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .price-ladder {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    font-size: 11px;
    color: var(--text-muted);
  }
  .ladder-title { font-weight: 800; color: var(--ink); }
  .ladder-chip {
    padding: 3px 8px;
    border-radius: 999px;
    background: var(--surface-soft);
    border: 1px solid var(--border);
  }
  .ladder-chip.is-top {
    background: #fff6cc;
    border-color: #ecc664;
    color: #845909;
  }
  .ladder-arrow { opacity: .5; }
  .dex-strip {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .dex-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 5px 10px;
    border-radius: 999px;
    background: var(--surface-soft);
    border: 1px solid var(--border);
    font-size: 11px;
    color: var(--text-muted);
    opacity: .6;
  }
  .dex-badge.is-unlocked {
    background: var(--dex-tint);
    color: var(--ink);
    opacity: 1;
    font-weight: 700;
  }

  @keyframes mergeGlow {
    0%, 100% { box-shadow: 0 0 0 3px rgba(240, 180, 41, .35); }
    50% { box-shadow: 0 0 0 6px rgba(240, 180, 41, .55); }
  }
  @keyframes mergePop {
    0% { transform: scale(.75); }
    65% { transform: scale(1.08); }
    100% { transform: scale(1); }
  }
  @media (max-width: 600px) {
    .inventory-stage { padding: 16px; }
    .creature-grid { grid-template-columns: repeat(auto-fill, minmax(108px, 1fr)); gap: 9px; }
  }
</style>
