<script lang="ts">
  import { palette } from '@little/shared/events';
  import {
    buildVideoCallBlockInput,
    computeRunningElapsedMin,
    computeRunningOverrunMin,
    formatMinutesClock,
    localMinutesOfDay,
    parseClockMinutes,
    previewWhatIfDay,
    recomputeElasticDay,
    VIDEO_CALL_PRESET_MINUTES,
    videoCallStatus,
    type BlockKind,
    type BlockRole,
    type ComputedBlock,
    type DayBlock,
    type DayBlockInput,
    type DayBlockRun,
    type DaySettings,
    type DayStatePayload,
    type ElasticBlockInput,
  } from '@little/shared/elastic';

  import {
    CREATURE_CATALOG,
    CREATURE_SPECIES_LIST,
    creatureStageInfo,
    type CreatureSpeciesId,
  } from '@little/shared/creatures';
  import { formatYen } from '@little/shared/wallet';
  import CreatureAvatar from './CreatureAvatar.svelte';
  import VideoCallOverlay from './VideoCallOverlay.svelte';

  let {
    dayState,
    now,
    busy,
    walletBalanceYen = 0,
    onopenwallet,
    onstartvideocall,
    onstart,
    onstop,
    oncomplete,
    onsavesettings,
    oncreateblock,
    onupdateblock,
    ondeleteblock,
  }: {
    dayState: DayStatePayload | null;
    now: number;
    busy: boolean;
    walletBalanceYen?: number;
    onopenwallet?: () => void;
    onstartvideocall?: (input: DayBlockInput, startImmediately: boolean) => void;
    onstart: (blockId: string) => void;
    onstop: (blockId: string) => void;
    oncomplete: (blockId: string) => void;
    onsavesettings: (settings: DaySettings) => void;
    oncreateblock: (input: DayBlockInput) => void;
    onupdateblock: (blockId: string, input: DayBlockInput) => void;
    ondeleteblock: (blockId: string) => void;
  } = $props();

  const emojiChoices: Readonly<ArrayLike<string>> = ['🎨', '💃', '🧸', '📞', '✏️', '📖', '🍽️', '🛁', '🎒', '🌙', '🎹', '⚽'];
  const roleLabels: Readonly<Record<BlockRole, string>> = {
    anchor: 'Fixed time',
    protected: 'Protected',
    flexible: 'Flexible',
    absorbent: 'Absorbent',
  };
  const roleIcons: Readonly<Record<BlockRole, string>> = {
    anchor: '📌',
    protected: '🛡️',
    flexible: '↔️',
    absorbent: '🧽',
  };

  let selectedBlockId = $state<string | null>(null);
  let whatIfBlockId = $state<string | null>(null);
  let whatIfMinutes = $state(60);
  let callLauncherOpen = $state(false);
  let callTitle = $state('Video call');
  let callMinutes = $state(30);
  let dismissedCallRunKey = $state<string | null>(null);
  let parentOpen = $state(false);
  let editingBlockId = $state<string | null>(null);
  let formTitle = $state('');
  let formEmoji = $state('🎨');
  let formColor = $state(palette[2]);
  let formRole = $state<BlockRole>('flexible');
  let formKind = $state<BlockKind>('activity');
  let formStartClock = $state('17:00');
  let formDuration = $state(30);
  let formMinDuration = $state(15);
  let formCreature = $state<CreatureSpeciesId>('capybara');
  let formTodayOnly = $state(false);
  let formError = $state('');
  let wakeClock = $state('07:00');
  let bedClock = $state('20:30');

  const settings = $derived<DaySettings>(dayState?.settings ?? {
    wakeTimeMin: 420,
    bedtimeMin: 1230,
    timeZone: 'Asia/Tokyo',
  });
  const blocks = $derived<Readonly<ArrayLike<DayBlock>>>(dayState?.blocks ?? []);
  const runs = $derived<Readonly<ArrayLike<DayBlockRun>>>(dayState?.runs ?? []);
  const runByBlockId = $derived<Readonly<Record<string, DayBlockRun>>>(
    Array.from(runs).reduce(
      (acc, run): Readonly<Record<string, DayBlockRun>> => ({ ...acc, [run.blockId]: run }),
      {},
    ),
  );

  const liveRunningRun = $derived(Array.from(runs).find(run => run.status === 'running') ?? null);
  const liveRunningBlock = $derived(
    liveRunningRun ? Array.from(blocks).find(block => block.id === liveRunningRun.blockId) ?? null : null,
  );
  const liveElapsedMin = $derived(
    liveRunningRun ? computeRunningElapsedMin(liveRunningRun.startedAt, now) : 0,
  );
  const liveOverrunMin = $derived(
    liveRunningBlock && liveRunningRun
      ? computeRunningOverrunMin(liveRunningBlock.plannedDurationMin, liveRunningRun.startedAt, now)
      : 0,
  );
  const nowMin = $derived(localMinutesOfDay(now, settings.timeZone));

  const elasticInputs = $derived<Readonly<ArrayLike<ElasticBlockInput>>>(
    Array.from(blocks).map((block): ElasticBlockInput => ({
      id: block.id,
      title: block.title,
      emoji: block.emoji,
      color: block.color,
      role: block.role,
      kind: block.kind,
      plannedStartMin: block.plannedStartMin,
      plannedDurationMin: block.plannedDurationMin,
      minDurationMin: block.minDurationMin,
      status: runByBlockId[block.id]?.status ?? 'pending',
      rewardYen: block.rewardYen,
      creatureSpecies: block.creatureSpecies,
    })),
  );

  const isPreviewing = $derived(Boolean(whatIfBlockId && !liveRunningBlock));
  const whatIfTarget = $derived(
    whatIfBlockId ? Array.from(blocks).find(block => block.id === whatIfBlockId) ?? null : null,
  );

  const layout = $derived(
    isPreviewing && whatIfTarget
      ? previewWhatIfDay(
        { wakeTimeMin: settings.wakeTimeMin, bedtimeMin: settings.bedtimeMin, blocks: elasticInputs, nowMin },
        whatIfTarget.id,
        whatIfMinutes,
      )
      : recomputeElasticDay({
        wakeTimeMin: settings.wakeTimeMin,
        bedtimeMin: settings.bedtimeMin,
        blocks: elasticInputs,
        nowMin,
        runningBlockId: liveRunningBlock?.id ?? null,
        overrunMin: liveOverrunMin,
      }),
  );

  const runningComputedBlock = $derived(
    liveRunningBlock ? Array.from(layout.blocks).find(block => block.id === liveRunningBlock.id) ?? null : null,
  );
  const activeCallStatus = $derived(
    runningComputedBlock && liveRunningRun
      ? videoCallStatus(runningComputedBlock, liveRunningRun.startedAt, now)
      : null,
  );
  const activeCallRunKey = $derived(
    liveRunningRun && liveRunningBlock ? `${liveRunningBlock.id}:${liveRunningRun.startedAt ?? ''}` : null,
  );
  const showCallFinishOverlay = $derived(
    Boolean(
      runningComputedBlock
      && activeCallStatus?.phase === 'time-to-finish'
      && activeCallRunKey
      && dismissedCallRunKey !== activeCallRunKey,
    ),
  );

  const barBlocks: Readonly<ArrayLike<ComputedBlock>> = $derived(
    Array.from(layout.blocks).filter(block => block.state !== 'ghost' && !(block.role === 'anchor' && block.plannedDurationMin === 0)),
  );
  const anchorPins: Readonly<ArrayLike<ComputedBlock>> = $derived(
    Array.from(layout.blocks).filter(block => block.role === 'anchor' && block.plannedDurationMin === 0),
  );
  const activeSelection = $derived(
    selectedBlockId
      ? Array.from(layout.blocks).find(block => block.id === selectedBlockId) ?? null
      : liveRunningBlock
        ? Array.from(layout.blocks).find(block => block.id === liveRunningBlock.id) ?? null
        : Array.from(layout.blocks).find(block => !block.isDone && block.role !== 'anchor') ?? null,
  );
  const nowPercent = $derived(
    Math.max(0, Math.min(100, ((nowMin - layout.wakeTimeMin) / layout.totalSpanMin) * 100)),
  );
  const bedtimePercent = $derived(
    Math.max(0, Math.min(100, ((layout.bedtimeMin - layout.wakeTimeMin) / layout.totalSpanMin) * 100)),
  );

  interface HourTick { readonly min: number; readonly label: string; readonly pct: number; }
  const hourTicks: Readonly<ArrayLike<HourTick>> = $derived.by((): Readonly<ArrayLike<HourTick>> => {
    const firstHour = Math.ceil(layout.wakeTimeMin / 60);
    const lastHour = Math.floor((layout.wakeTimeMin + layout.totalSpanMin) / 60);
    return Array.from({ length: Math.max(0, lastHour - firstHour + 1) }, (_, idx): HourTick => {
      const min = (firstHour + idx) * 60;
      const pct = ((min - layout.wakeTimeMin) / layout.totalSpanMin) * 100;
      return { min, label: formatMinutesClock(min), pct };
    }).filter((tick: HourTick) => tick.pct >= 4 && tick.pct <= 96);
  });

  function pctOf(minutes: number): number {
    return Math.max(0, Math.min(100, ((minutes - layout.wakeTimeMin) / layout.totalSpanMin) * 100));
  }

  function widthPctOf(durationMin: number): number {
    return Math.max(2.4, Math.min(100, (durationMin / layout.totalSpanMin) * 100));
  }

  function formatElapsed(minutesFloat: number): string {
    const totalSec = Math.max(0, Math.floor(minutesFloat * 60));
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return hrs > 0
      ? `${hrs}h ${String(mins).padStart(2, '0')}m`
      : `${mins}m ${String(secs).padStart(2, '0')}s`;
  }

  function openWhatIf(block: ComputedBlock) {
    selectedBlockId = block.id;
    whatIfBlockId = block.id;
    whatIfMinutes = Math.min(180, block.plannedDurationMin + 30);
  }

  // eslint-disable-next-line functional/functional-parameters -- Reset local preview state from button click handlers.
  function closeWhatIf() {
    whatIfBlockId = null;
  }

  // eslint-disable-next-line functional/functional-parameters -- Toggle the parent schedule drawer and initialize clock inputs.
  function openParentDrawer() {
    wakeClock = formatMinutesClock(settings.wakeTimeMin);
    bedClock = formatMinutesClock(settings.bedtimeMin);
    parentOpen = !parentOpen;
    formError = '';
  }

  function loadBlockIntoForm(block: DayBlock) {
    editingBlockId = block.id;
    formTitle = block.title;
    formEmoji = block.emoji;
    formColor = block.color;
    formRole = block.role;
    formKind = block.kind;
    formStartClock = formatMinutesClock(block.plannedStartMin);
    formDuration = block.plannedDurationMin;
    formMinDuration = block.minDurationMin;
    formCreature = block.creatureSpecies;
    formTodayOnly = Boolean(block.activeDay);
    formError = '';
  }

  // eslint-disable-next-line functional/functional-parameters -- Reset the parent block form state after submit or cancel.
  function resetBlockForm() {
    editingBlockId = null;
    formTitle = '';
    formEmoji = '🎨';
    formColor = palette[2];
    formRole = 'flexible';
    formKind = 'activity';
    formStartClock = '17:00';
    formDuration = 30;
    formMinDuration = 15;
    formCreature = 'capybara';
    formTodayOnly = false;
    formError = '';
  }

  // eslint-disable-next-line functional/prefer-immutable-types -- Handle native form submit for saving wake-up and bedtime anchors.
  function submitSettings(event: SubmitEvent) {
    event.preventDefault();
    const wakeMin = parseClockMinutes(wakeClock);
    const bedMin = parseClockMinutes(bedClock);
    // eslint-disable-next-line functional/no-conditional-statements -- Validate clock strings inline before saving settings.
    if (wakeMin === null || bedMin === null || bedMin - wakeMin < 60) {
      formError = 'Bedtime must be at least 1 hour after wake-up.';
      return;
    }
    formError = '';
    onsavesettings({ wakeTimeMin: wakeMin, bedtimeMin: bedMin, timeZone: settings.timeZone });
  }

  // eslint-disable-next-line functional/prefer-immutable-types -- Handle native form submit for creating or updating a day block.
  function submitBlock(event: SubmitEvent) {
    event.preventDefault();
    const startMin = parseClockMinutes(formStartClock);
    // eslint-disable-next-line functional/no-conditional-statements -- Validate block fields inline before calling API callback.
    if (startMin === null) {
      formError = 'Choose a valid start time.';
      return;
    }
    const safeMin = formRole === 'anchor' || formRole === 'protected'
      ? formDuration
      : Math.min(formMinDuration, formDuration);
    const payload: DayBlockInput = {
      title: formTitle.trim(),
      emoji: formEmoji.trim() || '✨',
      color: formColor,
      role: formRole,
      kind: formKind,
      plannedStartMin: startMin,
      plannedDurationMin: Number(formDuration),
      minDurationMin: Number(safeMin),
      activeDay: formTodayOnly && dayState ? dayState.dayKey : null,
      rewardYen: 0,
      creatureSpecies: formCreature,
    };
    formError = '';
    void (editingBlockId ? onupdateblock(editingBlockId, payload) : oncreateblock(payload));
    resetBlockForm();
  }
  function launchVideoCall(startImmediately: boolean) {
    // eslint-disable-next-line functional/no-conditional-statements -- Wait until day state is loaded before creating a today-only video call block.
    if (!dayState) return;
    const startMin = Math.max(settings.wakeTimeMin, Math.min(settings.bedtimeMin - 5, Math.floor(nowMin)));
    const payload = buildVideoCallBlockInput(startMin, callMinutes, dayState.dayKey, callTitle);
    callLauncherOpen = false;
    void (onstartvideocall ? onstartvideocall(payload, startImmediately) : oncreateblock(payload));
  }
</script>

<!-- eslint-disable functional/functional-parameters -- Interactive timeline buttons, sliders, and parent schedule form update local preview/editor state. -->
<section class="elastic-stage" aria-labelledby="day-heading">
  <header class="day-header">
    <div>
      <p class="day-eyebrow">TODAY’S ELASTIC DAY</p>
      <h1 id="day-heading">One day, one bar<span class="heading-dot">.</span></h1>
    </div>
    <div class="header-actions">
      <button
        type="button"
        class="call-toggle"
        class:active={callLauncherOpen}
        onclick={() => { callLauncherOpen = !callLauncherOpen; }}
      >
        📞 Video call
      </button>
      {#if onopenwallet}
        <button type="button" class="wallet-pill" onclick={onopenwallet}>
          🪙 {formatYen(walletBalanceYen)}
        </button>
      {/if}
      <button type="button" class="edit-toggle" onclick={openParentDrawer}>
        {parentOpen ? 'Done editing' : '⚙️ Edit day'}
      </button>
    </div>
  </header>

  {#if callLauncherOpen}
    <div class="call-launcher" role="region" aria-label="Add a video call">
      <div class="call-launcher-top">
        <strong>📞 Start an absorbent video call</strong>
        <span class="call-launcher-note">5-min gentle heads-up · clear finish screen · no cut-off</span>
      </div>
      <div class="call-presets">
        {#each Array.from(VIDEO_CALL_PRESET_MINUTES) as mins (mins)}
          <button
            type="button"
            class="call-preset-btn"
            class:selected={callMinutes === mins}
            onclick={() => { callMinutes = mins; }}
          >{mins} min</button>
        {/each}
        <input class="call-name-in" bind:value={callTitle} maxlength="60" placeholder="Video call" aria-label="Video call name" />
      </div>
      <div class="call-launcher-actions">
        <button type="button" class="btn-start" disabled={busy || !dayState} onclick={() => launchVideoCall(true)}>
          ▶ Start {callMinutes}m call now
        </button>
        <button type="button" class="btn-soft" disabled={busy || !dayState} onclick={() => launchVideoCall(false)}>
          ＋ Add to today’s bar
        </button>
      </div>
    </div>
  {/if}

  {#if runningComputedBlock && activeCallStatus?.phase === 'warning-5m'}
    <div class="call-warning-banner" role="status" aria-live="polite">
      <span class="warning-icon" aria-hidden="true">📞</span>
      <span>
        <strong>Gentle 5-minute heads-up:</strong>
        about <b>{Math.max(1, Math.ceil(activeCallStatus.remainingMin))} min</b> left on {runningComputedBlock.title}. Start saying goodbye soon!
      </span>
    </div>
  {/if}

  {#if layout.borrowed}
    <div class="borrowed-banner" class:is-overfull={layout.overFull} role="status" aria-live="polite">
      <span class="borrowed-pill">{layout.borrowed.label}</span>
      <div class="borrowed-copy">
        <strong>{layout.borrowed.runningTitle}</strong>
        {#if layout.overFull}
          <span class="borrowed-target">Bedtime slips +{layout.bedtimeSlipMin} min!</span>
        {:else if layout.borrowed.shrinkingTitle}
          <span class="borrowed-target">eating into <b>{layout.borrowed.shrinkingTitle}</b></span>
        {:else if layout.borrowed.ghostedTitles.length > 0}
          <span class="borrowed-target">used up {Array.from(layout.borrowed.ghostedTitles).join(', ')}</span>
        {:else}
          <span class="borrowed-target">running past planned time</span>
        {/if}
      </div>
      {#if isPreviewing}
        <button type="button" class="preview-exit" onclick={closeWhatIf}>Reset preview</button>
      {:else if runningComputedBlock && activeCallStatus?.phase === 'time-to-finish' && !showCallFinishOverlay}
        <button type="button" class="preview-exit" onclick={() => { dismissedCallRunKey = null; }}>
          📞 Finish screen
        </button>
      {/if}
    </div>
  {:else if isPreviewing && whatIfTarget}
    <div class="preview-banner" role="status">
      <span>🔮 Preview: <strong>{whatIfTarget.emoji} {whatIfTarget.title}</strong> for <strong>{whatIfMinutes} min</strong> — everything fits!</span>
      <button type="button" class="preview-exit" onclick={closeWhatIf}>Exit preview</button>
    </div>
  {/if}

  <!-- Main Elastic Timeline Bar (horizontal on desktop/tablet, vertical on phones) -->
  <div class="timeline-card" class:is-overfull={layout.overFull} class:is-preview={isPreviewing}>
    <div class="bar-endpoints">
      <span class="endpoint-tag">☀️ Wake {formatMinutesClock(layout.wakeTimeMin)}</span>
      <span class="endpoint-tag bedtime-tag" class:late={layout.overFull}>
        🌙 Bedtime {formatMinutesClock(layout.bedtimeMin)}
        {#if layout.overFull}
          <b>(+{layout.bedtimeSlipMin}m late)</b>
        {/if}
      </span>
    </div>

    <div class="bar-canvas" role="group" aria-label="Today's elastic schedule bar">
      <!-- Hour reference ticks -->
      {#each Array.from(hourTicks) as tick (tick.min)}
        <div class="hour-tick" style={`--pos:${tick.pct}%`} aria-hidden="true">
          <span>{tick.label}</span>
        </div>
      {/each}

      <!-- Fixed bedtime line (visible especially when over-full pushes past it) -->
      <div class="bedtime-line" class:late={layout.overFull} style={`--pos:${bedtimePercent}%`} aria-hidden="true">
        <span>🌙 {formatMinutesClock(layout.bedtimeMin)}</span>
      </div>

      <!-- Current time marker -->
      <div class="now-line" style={`--pos:${nowPercent}%`} title={`Now: ${formatMinutesClock(nowMin)}`}>
        <span class="now-dot"></span>
      </div>

      <!-- Elastic Blocks -->
      {#each Array.from(barBlocks) as block (block.id)}
        {@const startPct = pctOf(block.startMin)}
        {@const sizePct = widthPctOf(block.durationMin)}
        {@const blockMood = block.isDone ? 'rescued' : block.state === 'shrunk' || block.state === 'over-full' ? 'nervous' : block.isRunning ? 'running' : 'idle'}
        <button
          type="button"
          class="elastic-block"
          class:is-running={block.isRunning}
          class:is-shrunk={block.state === 'shrunk'}
          class:is-overfull={block.state === 'over-full'}
          class:is-done={block.isDone}
          class:is-anchor={block.role === 'anchor'}
          class:is-protected={block.role === 'protected'}
          class:is-selected={activeSelection?.id === block.id}
          style={`--start:${startPct}%; --size:${sizePct}%; --block-bg:${block.color}`}
          onclick={() => { selectedBlockId = block.id; }}
          aria-label={`${block.title}, ${block.durationMin} minutes, ${formatMinutesClock(block.startMin)} to ${formatMinutesClock(block.endMin)}`}
        >
          {#if block.role !== 'anchor'}
            <CreatureAvatar species={block.creatureSpecies} level={1} mood={blockMood} size={34} />
          {:else}
            <span class="block-emoji" aria-hidden="true">{block.emoji}</span>
          {/if}
          <span class="block-label">{block.title}</span>
          <span class="block-dur">
            {#if block.state === 'shrunk'}
              <s>{block.plannedDurationMin}m</s> {block.durationMin}m
            {:else if block.isRunning && layout.borrowed && layout.borrowed.runningBlockId === block.id}
              {block.plannedDurationMin}m <b>+{layout.borrowed.overrunMin}m</b>
            {:else}
              {block.durationMin}m
            {/if}
          </span>
          {#if block.role === 'protected'}
            <span class="role-badge" title="Protected — never shrinks">🛡️</span>
          {:else if block.role === 'anchor'}
            <span class="role-badge" title="Fixed anchor time">📌</span>
          {/if}
          {#if block.isDone}
            <span class="done-badge" aria-label="Rescued">✓</span>
          {/if}
        </button>
      {/each}

      <!-- Zero-duration anchor pins (like Bedtime) -->
      {#each Array.from(anchorPins) as pin (pin.id)}
        <div class="anchor-pin" style={`--pos:${pctOf(pin.startMin)}%`} title={`${pin.title} at ${formatMinutesClock(pin.startMin)}`}>
          <span>{pin.emoji}</span>
        </div>
      {/each}
    </div>

    <!-- Ghosts tray: activities squeezed below minimum (eaten!) -->
    {#if layout.ghosts.length > 0}
      <div class="ghosts-tray" aria-label="Creatures eaten by an overrun today">
        <div class="ghosts-heading">
          <span aria-hidden="true">👻</span>
          <strong>Eaten today — no time left!</strong>
        </div>
        <div class="ghosts-list">
          {#each Array.from(layout.ghosts) as ghost (ghost.id)}
            {@const lostStage = creatureStageInfo(ghost.creatureSpecies, 1)}
            <div class="ghost-chip">
              <CreatureAvatar species={ghost.creatureSpecies} level={1} mood="eaten" size={28} />
              <span class="ghost-name">{ghost.title}</span>
              <span class="ghost-lost">({lostStage.name} eaten · {ghost.plannedDurationMin}m lost)</span>
            </div>
          {/each}
        </div>
      </div>
    {/if}
  </div>

  <!-- Focused Activity Card: live elapsed timer, start/done rescue actions, and What-If preview -->
  {#if activeSelection}
    {@const activeStage = creatureStageInfo(activeSelection.creatureSpecies, 1)}
    {@const activeSpec = CREATURE_CATALOG[activeSelection.creatureSpecies]}
    {@const activeMood = activeSelection.state === 'ghost' ? 'eaten' : activeSelection.isDone ? 'rescued' : activeSelection.state === 'shrunk' || activeSelection.state === 'over-full' ? 'nervous' : activeSelection.isRunning ? 'running' : 'idle'}
    <div class="focus-card" style={`--focus-bg:${activeSelection.color}`}>
      <div class="focus-main">
        {#if activeSelection.role !== 'anchor'}
          <span class="focus-creature-wrap">
            <CreatureAvatar species={activeSelection.creatureSpecies} level={1} mood={activeMood} size={58} />
          </span>
        {:else}
          <span class="focus-emoji" aria-hidden="true">{activeSelection.emoji}</span>
        {/if}
        <div class="focus-copy">
          <div class="focus-title-row">
            <h2>{activeSelection.title}</h2>
            <span class="focus-role">{roleIcons[activeSelection.role]} {roleLabels[activeSelection.role]}</span>
            {#if activeSelection.role !== 'anchor'}
              <span class="creature-tag" style={`--ct-tint:${activeSpec.tint}`}>
                {activeSpec.emoji} {activeStage.name}
              </span>
            {/if}
          </div>
          <p class="focus-meta">
            {formatMinutesClock(activeSelection.startMin)} – {formatMinutesClock(activeSelection.endMin)}
            ·
            {#if activeSelection.state === 'ghost'}
              <b class="meta-danger">{activeStage.name} was eaten today — finish or shorten the overrun to bring them back!</b>
            {:else if activeSelection.state === 'shrunk'}
              <b class="meta-warn">{activeSelection.durationMin} min left</b> (was {activeSelection.plannedDurationMin} min · {activeStage.name} is getting squeezed!)
            {:else if activeSelection.isDone && activeSelection.role !== 'anchor'}
              <b>{activeStage.name} safely rescued into your inventory!</b>
            {:else}
              {activeSelection.durationMin} min
            {/if}
          </p>
        </div>
      </div>

      {#if activeSelection.isRunning && liveRunningRun}
        <div class="live-readout">
          <div class="elapsed-box">
            <span class="elapsed-label">Running</span>
            <strong class="elapsed-clock">{formatElapsed(liveElapsedMin)}</strong>
          </div>
          {#if liveOverrunMin > 0}
            <div class="overrun-chip">+{liveOverrunMin} min over!</div>
          {:else}
            <div class="ontrack-chip">{Math.max(0, Math.ceil(activeSelection.plannedDurationMin - liveElapsedMin))} min left</div>
          {/if}
        </div>
      {/if}

      <div class="focus-actions">
        {#if activeSelection.state === 'ghost'}
          <span class="eaten-pill">👻 Eaten — cannot rescue while 0m left</span>
        {:else if activeSelection.isRunning}
          <button type="button" class="btn-done" disabled={busy} onclick={() => oncomplete(activeSelection.id)}>
            ✓ Finish &amp; rescue {activeStage.name}
          </button>
          <button type="button" class="btn-soft" disabled={busy} onclick={() => onstop(activeSelection.id)}>
            Reset
          </button>
        {:else if activeSelection.isDone}
          <span class="completed-pill">✓ Rescued {activeStage.name}!</span>
          <button type="button" class="btn-soft" disabled={busy} onclick={() => onstop(activeSelection.id)}>
            Undo
          </button>
        {:else if activeSelection.role !== 'anchor'}
          <button type="button" class="btn-start" disabled={busy} onclick={() => { closeWhatIf(); onstart(activeSelection.id); }}>
            ▶ Start now
          </button>
          <button type="button" class="btn-done" disabled={busy} onclick={() => { closeWhatIf(); oncomplete(activeSelection.id); }}>
            ✓ Done · rescue {activeSpec.emoji}
          </button>
          {#if !liveRunningBlock}
            <button
              type="button"
              class="btn-whatif"
              class:active={whatIfBlockId === activeSelection.id}
              onclick={() => whatIfBlockId === activeSelection.id ? closeWhatIf() : openWhatIf(activeSelection)}
            >
              🔮 What if…?
            </button>
          {/if}
        {/if}
      </div>

      <!-- What-if interactive slider / stepper -->
      {#if isPreviewing && whatIfTarget && whatIfTarget.id === activeSelection.id}
        <div class="whatif-panel">
          <div class="whatif-top">
            <strong>If {whatIfTarget.title} lasts {whatIfMinutes} min…</strong>
            <span class="whatif-delta">
              {whatIfMinutes > whatIfTarget.plannedDurationMin
                ? `+${whatIfMinutes - whatIfTarget.plannedDurationMin} min over`
                : 'On plan'}
            </span>
          </div>
          <div class="whatif-controls">
            <button
              type="button"
              class="step-btn"
              onclick={() => { whatIfMinutes = Math.max(whatIfTarget.plannedDurationMin, whatIfMinutes - 5); }}
            >−5m</button>
            <input
              type="range"
              min={whatIfTarget.plannedDurationMin}
              max={Math.min(240, whatIfTarget.plannedDurationMin + 120)}
              step="5"
              bind:value={whatIfMinutes}
              aria-label={`What if ${whatIfTarget.title} lasts minutes`}
            />
            <button
              type="button"
              class="step-btn"
              onclick={() => { whatIfMinutes = Math.min(240, whatIfMinutes + 5); }}
            >+5m</button>
          </div>
        </div>
      {/if}
    </div>
  {/if}

  <!-- Quick activity chips for easy tapping on mobile -->
  <div class="block-chips" aria-label="All activities today">
    {#each Array.from(layout.blocks) as block (block.id)}
      <button
        type="button"
        class="day-chip"
        class:active={activeSelection?.id === block.id}
        class:ghost={block.state === 'ghost'}
        class:shrunk={block.state === 'shrunk'}
        class:running={block.isRunning}
        class:done={block.isDone}
        style={`--chip-bg:${block.color}`}
        onclick={() => { selectedBlockId = block.id; }}
      >
        <span aria-hidden="true">{block.emoji}</span>
        <span>{block.title}</span>
        <small>
          {#if block.state === 'ghost'}
            Lost
          {:else if block.isDone}
            ✓
          {:else}
            {formatMinutesClock(block.startMin)}
          {/if}
        </small>
      </button>
    {/each}
  </div>

  <!-- Parent Day Editor Drawer -->
  {#if parentOpen}
    <section class="parent-drawer" aria-label="Edit day schedule">
      <div class="drawer-section">
        <h3>Day anchors</h3>
        <form class="settings-form" onsubmit={submitSettings}>
          <label>
            <span>☀️ Wake-up</span>
            <input type="time" bind:value={wakeClock} required />
          </label>
          <label>
            <span>🌙 Bedtime</span>
            <input type="time" bind:value={bedClock} required />
          </label>
          <button type="submit" class="btn-start" disabled={busy}>Save hours</button>
        </form>
      </div>

      <div class="drawer-section">
        <h3>{editingBlockId ? 'Edit activity' : 'Add activity'}</h3>
        <form class="block-form" onsubmit={submitBlock}>
          <div class="form-row">
            <label class="emoji-field">
              <span>Emoji</span>
              <input bind:value={formEmoji} maxlength="16" required />
            </label>
            <label class="grow-field">
              <span>Activity name</span>
              <input bind:value={formTitle} maxlength="80" placeholder="e.g. Crafts, Dance, Video call" required />
            </label>
          </div>

          <div class="emoji-row">
            {#each Array.from(emojiChoices) as item (item)}
              <button type="button" class="mini-emoji" class:selected={formEmoji === item} onclick={() => { formEmoji = item; }}>{item}</button>
            {/each}
          </div>

          <div class="form-grid-3">
            <label>
              <span>Start time</span>
              <input type="time" bind:value={formStartClock} required />
            </label>
            <label>
              <span>Planned (min)</span>
              <input type="number" min={formRole === 'anchor' ? 0 : 5} max="720" step="5" bind:value={formDuration} required />
            </label>
            <label>
              <span>Type</span>
              <select bind:value={formRole}>
                <option value="absorbent">🧽 Absorbent (shrinks 1st)</option>
                <option value="flexible">↔️ Flexible (shrinks 2nd)</option>
                <option value="protected">🛡️ Protected (never shrinks)</option>
                <option value="anchor">📌 Anchor (fixed time)</option>
              </select>
            </label>
          </div>

          <div class="form-row">
            {#if formRole === 'flexible' || formRole === 'absorbent'}
              <label class="grow-field">
                <span>Minimum duration (min)</span>
                <input type="number" min="0" max={formDuration} step="5" bind:value={formMinDuration} />
              </label>
            {/if}
          </div>

          {#if formRole !== 'anchor'}
            <div class="creature-field">
              <span class="field-label">Creature friend (rescued when finished)</span>
              <div class="creature-picker">
                {#each Array.from(CREATURE_SPECIES_LIST) as sp (sp)}
                  {@const spInfo = CREATURE_CATALOG[sp]}
                  <button
                    type="button"
                    class="creature-choice"
                    class:selected={formCreature === sp}
                    style={`--cc-tint:${spInfo.tint}`}
                    onclick={() => { formCreature = sp; }}
                  >
                    <CreatureAvatar species={sp} level={1} size={28} />
                    <span>{spInfo.label}</span>
                  </button>
                {/each}
              </div>
            </div>
          {/if}

          <div class="swatch-row">
            {#each Object.values(palette) as swatch (swatch)}
              <button
                type="button"
                class="swatch-btn"
                class:selected={formColor === swatch}
                style={`background:${swatch}`}
                aria-label={`Color ${swatch}`}
                onclick={() => { formColor = swatch; }}
              >{formColor === swatch ? '✓' : ''}</button>
            {/each}
            <label class="today-check">
              <input type="checkbox" bind:checked={formTodayOnly} />
              <span>Today only</span>
            </label>
          </div>

          {#if formError}<p class="form-error" role="alert">{formError}</p>{/if}

          <div class="form-buttons">
            {#if editingBlockId}
              <button type="button" class="btn-soft" onclick={resetBlockForm}>Cancel edit</button>
            {/if}
            <button type="submit" class="btn-start" disabled={busy || !formTitle.trim()}>
              {editingBlockId ? 'Update activity' : '＋ Add to day'}
            </button>
          </div>
        </form>
      </div>

      <div class="drawer-section">
        <h3>Scheduled blocks</h3>
        <div class="manage-list">
          {#each Array.from(blocks) as block (block.id)}
            {@const blockSpec = CREATURE_CATALOG[block.creatureSpecies]}
            <div class="manage-row">
              <span class="manage-title">
                {block.emoji} <b>{block.title}</b>
                <small>
                  {formatMinutesClock(block.plannedStartMin)} · {block.plannedDurationMin}m ({roleLabels[block.role]}){block.role !== 'anchor' ? ` · ${blockSpec.emoji} ${blockSpec.label}` : ''}
                </small>
              </span>
              <div class="manage-btns">
                <button type="button" class="btn-soft" onclick={() => loadBlockIntoForm(block)}>Edit</button>
                <button type="button" class="btn-danger" disabled={busy} onclick={() => ondeleteblock(block.id)}>Delete</button>
              </div>
            </div>
          {/each}
        </div>
      </div>
    </section>
  {/if}

  {#if showCallFinishOverlay && runningComputedBlock && activeCallStatus}
    <VideoCallOverlay
      title={runningComputedBlock.title}
      overrunMin={activeCallStatus.overrunMin}
      borrowed={layout.borrowed}
      bedtimeSlipMin={layout.bedtimeSlipMin}
      {busy}
      onfinish={() => { dismissedCallRunKey = activeCallRunKey; oncomplete(runningComputedBlock.id); }}
      ondismiss={() => { dismissedCallRunKey = activeCallRunKey; }}
    />
  {/if}
</section>

<style>
  .elastic-stage { max-width: 980px; margin: 0 auto; padding: 18px 0 40px; display: flex; flex-direction: column; gap: 16px; }
  .day-header { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .day-eyebrow { margin: 0 0 4px; font-size: 11px; font-weight: 800; letter-spacing: 1.4px; color: var(--rose-ink); }
  h1 { margin: 0; font-size: 32px; font-weight: 800; letter-spacing: -.9px; line-height: 1.1; }
  .heading-dot { color: var(--rose-ink); }
  .header-actions { display: flex; gap: 8px; flex-wrap: wrap; }
  .call-toggle { border: 1.5px solid var(--primary-border); background: var(--surface-pink); color: var(--rose-ink); border-radius: 999px; padding: 8px 15px; font-size: 13px; font-weight: 800; }
  .call-toggle:hover, .call-toggle.active { background: var(--pastel-pink); color: var(--ink); }
  .call-launcher { background: var(--surface-pink); border: 2px solid var(--pastel-pink); border-radius: 24px; padding: 16px 18px; display: flex; flex-direction: column; gap: 12px; }
  .call-launcher-top { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; font-size: 15px; }
  .call-launcher-note { font-size: 12px; font-weight: 700; color: var(--text-secondary); }
  .call-presets { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
  .call-preset-btn { border: 1.5px solid var(--primary-border); background: var(--surface); border-radius: 999px; padding: 8px 14px; font-size: 13px; font-weight: 800; }
  .call-preset-btn.selected { background: var(--rose-ink); border-color: var(--rose-ink); color: #fff; }
  .call-name-in { flex: 1; min-width: 150px; border: 1.5px solid var(--border-strong); border-radius: 12px; padding: 8px 12px; background: var(--surface); font-size: 14px; color: var(--ink); }
  .call-launcher-actions { display: flex; gap: 10px; flex-wrap: wrap; }
  .call-warning-banner { display: flex; align-items: center; gap: 12px; padding: 13px 16px; border-radius: 20px; background: #fff9db; border: 2px solid #eab308; font-size: 14px; font-weight: 700; color: var(--ink); }
  .warning-icon { font-size: 22px; line-height: 1; }
  .wallet-pill { border: 1.5px solid #e6c25b; background: #fff9e3; color: var(--ink); border-radius: 999px; padding: 8px 15px; font-size: 14px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .wallet-pill:hover { background: var(--pastel-lemon); }
  .edit-toggle { border: 1.5px solid var(--border-strong); background: var(--surface); border-radius: 999px; padding: 8px 16px; font-size: 13px; font-weight: 800; }
  .edit-toggle:hover { background: var(--surface-soft); }

  .borrowed-banner, .preview-banner { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 12px 16px; border-radius: 20px; background: #fff4df; border: 2px solid #f0b254; }
  .borrowed-banner.is-overfull { background: #ffe8e6; border-color: #d95757; }
  .borrowed-pill { padding: 5px 12px; border-radius: 999px; background: #d95757; color: #fff; font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .borrowed-copy { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; font-size: 15px; }
  .borrowed-target { color: var(--ink); }
  .preview-banner { background: var(--surface-lavender); border-color: var(--lavender-ink); font-size: 14px; justify-content: space-between; }
  .preview-exit { margin-left: auto; border: 1px solid var(--border-strong); background: var(--surface); border-radius: 999px; padding: 6px 12px; font-size: 12px; font-weight: 800; }

  .timeline-card { background: var(--surface); border: 2px solid var(--border); border-radius: 28px; padding: 18px; box-shadow: 0 10px 28px var(--shadow-soft); display: flex; flex-direction: column; gap: 14px; }
  .timeline-card.is-overfull { border-color: #d95757; }
  .timeline-card.is-preview { border-color: var(--lavender-ink); border-style: dashed; }
  .bar-endpoints { display: flex; justify-content: space-between; gap: 10px; font-size: 13px; font-weight: 800; color: var(--text-secondary); }
  .bedtime-tag.late { color: #b52a2a; }

  /* Horizontal Elastic Bar (Desktop & Tablet) */
  .bar-canvas { position: relative; height: 124px; border-radius: 22px; background: var(--surface-soft); border: 1.5px solid var(--border); overflow: hidden; }
  .hour-tick { position: absolute; top: 0; bottom: 0; left: var(--pos); border-left: 1px dashed rgba(120, 108, 99, .24); pointer-events: none; }
  .hour-tick span { position: absolute; bottom: 4px; left: 4px; font-size: 10px; font-weight: 800; color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .bedtime-line { position: absolute; top: 0; bottom: 0; left: var(--pos); border-left: 2.5px dashed var(--rose-ink); z-index: 3; pointer-events: none; }
  .bedtime-line.late { border-color: #d95757; }
  .bedtime-line span { position: absolute; top: 4px; right: 4px; font-size: 10px; font-weight: 800; background: var(--surface); padding: 1px 6px; border-radius: 999px; color: var(--rose-ink); white-space: nowrap; }
  .now-line { position: absolute; top: 0; bottom: 0; left: var(--pos); width: 2px; background: var(--rose-ink); z-index: 4; pointer-events: none; }
  .now-dot { position: absolute; top: -1px; left: -4px; width: 10px; height: 10px; border-radius: 50%; background: var(--rose-ink); }

  .elastic-block {
    position: absolute;
    top: 16px;
    bottom: 22px;
    left: var(--start);
    width: var(--size);
    background: var(--block-bg);
    border: 2px solid rgba(73, 63, 60, .18);
    border-radius: 16px;
    padding: 6px 8px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 2px;
    overflow: hidden;
    text-align: center;
    z-index: 2;
    transition: left .35s cubic-bezier(.22, 1, .36, 1), width .35s cubic-bezier(.22, 1, .36, 1), background-color .25s ease, transform .15s ease;
  }
  .elastic-block:hover { transform: translateY(-2px); z-index: 5; }
  .elastic-block.is-selected { border-color: var(--ink); box-shadow: 0 0 0 3px rgba(73, 63, 60, .16); z-index: 5; }
  .elastic-block.is-running { border-color: #d95757; box-shadow: 0 0 0 3px rgba(217, 87, 87, .28); z-index: 6; }
  .elastic-block.is-shrunk { border-style: dashed; border-color: #d97706; background-image: repeating-linear-gradient(-45deg, transparent, transparent 8px, rgba(217, 119, 6, .12) 8px, rgba(217, 119, 6, .12) 16px); }
  .elastic-block.is-overfull { border-color: #b52a2a; background-image: repeating-linear-gradient(-45deg, transparent, transparent 8px, rgba(217, 87, 87, .22) 8px, rgba(217, 87, 87, .22) 16px); }
  .elastic-block.is-done { opacity: .62; }
  .block-emoji { font-size: 20px; line-height: 1; }
  .block-label { font-size: 12px; font-weight: 800; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .block-dur { font-size: 11px; font-weight: 800; color: var(--text-secondary); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .block-dur s { opacity: .55; margin-right: 2px; }
  .block-dur b { color: #b52a2a; }
  .role-badge { position: absolute; top: 3px; left: 5px; font-size: 11px; line-height: 1; }
  .done-badge { position: absolute; top: 3px; right: 5px; width: 18px; height: 18px; border-radius: 50%; background: var(--green-ink); color: #fff; font-size: 11px; font-weight: 800; display: grid; place-items: center; }
  .anchor-pin { position: absolute; top: 50%; left: var(--pos); transform: translate(-50%, -50%); z-index: 4; font-size: 18px; pointer-events: none; }

  .ghosts-tray { display: flex; flex-direction: column; gap: 8px; padding: 12px 14px; border-radius: 18px; background: #f3f1ee; border: 1.5px dashed var(--border-strong); }
  .ghosts-heading { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--text-secondary); }
  .ghosts-list { display: flex; flex-wrap: wrap; gap: 8px; }
  .ghost-chip { display: inline-flex; align-items: center; gap: 6px; padding: 7px 12px; border-radius: 999px; background: rgba(255, 255, 255, .7); border: 1px dashed var(--border-strong); color: var(--text-muted); font-size: 13px; font-weight: 700; filter: grayscale(.75); }
  .ghost-name { text-decoration: line-through; }
  .ghost-lost { font-size: 11px; }

  .focus-card { background: color-mix(in srgb, var(--focus-bg) 35%, var(--surface)); border: 2px solid color-mix(in srgb, var(--focus-bg) 80%, var(--border)); border-radius: 26px; padding: 18px; display: flex; flex-direction: column; gap: 14px; }
  .focus-main { display: flex; align-items: center; gap: 14px; }
  .focus-emoji { width: 54px; height: 54px; border-radius: 18px; background: var(--surface); display: grid; place-items: center; font-size: 30px; flex-shrink: 0; border: 1.5px solid var(--border); }
  .focus-copy { min-width: 0; }
  .focus-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .focus-title-row h2 { margin: 0; font-size: 22px; font-weight: 800; }
  .focus-role { font-size: 12px; font-weight: 800; padding: 3px 10px; border-radius: 999px; background: var(--surface); border: 1px solid var(--border); color: var(--text-secondary); }
  .focus-meta { margin: 4px 0 0; font-size: 14px; font-weight: 700; color: var(--text-secondary); }
  .meta-warn { color: #b45309; }
  .meta-danger { color: #b52a2a; }

  .live-readout { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding: 12px 16px; border-radius: 18px; background: var(--surface); border: 1.5px solid var(--border); }
  .elapsed-box { display: flex; flex-direction: column; }
  .elapsed-label { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .8px; color: var(--text-muted); }
  .elapsed-clock { font-size: 28px; font-weight: 800; font-variant-numeric: tabular-nums; line-height: 1.1; }
  .overrun-chip { padding: 8px 14px; border-radius: 999px; background: #d95757; color: #fff; font-size: 16px; font-weight: 800; }
  .ontrack-chip { padding: 8px 14px; border-radius: 999px; background: var(--surface-green); color: var(--green-ink); font-size: 15px; font-weight: 800; }

  .focus-actions { display: flex; gap: 10px; flex-wrap: wrap; align-items: center; }
  .btn-start, .btn-done, .btn-whatif, .btn-soft, .btn-danger { border-radius: 16px; padding: 11px 18px; font-size: 14px; font-weight: 800; border: 1.5px solid transparent; }
  .btn-start { background: var(--primary); border-color: var(--primary-border); color: var(--ink); }
  .btn-start:hover:not(:disabled) { background: var(--primary-hover); }
  .btn-done { background: var(--pastel-green); border-color: var(--green-ink); color: var(--green-ink); }
  .btn-whatif { background: var(--surface-lavender); border-color: var(--lavender-ink); color: var(--lavender-ink); }
  .btn-whatif.active { background: var(--lavender-ink); color: #fff; }
  .btn-soft { background: var(--surface); border-color: var(--border-strong); color: var(--ink); }
  .btn-danger { background: var(--danger-soft); border-color: var(--danger-border); color: var(--danger); }
  .completed-pill { font-size: 14px; font-weight: 800; color: var(--green-ink); padding: 8px 14px; background: var(--surface-green); border-radius: 999px; }

  .whatif-panel { background: var(--surface); border: 1.5px dashed var(--lavender-ink); border-radius: 18px; padding: 14px; display: flex; flex-direction: column; gap: 10px; }
  .whatif-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 14px; }
  .whatif-delta { font-weight: 800; color: var(--lavender-ink); }
  .whatif-controls { display: flex; align-items: center; gap: 10px; }
  .whatif-controls input[type='range'] { flex: 1; accent-color: var(--lavender-ink); }
  .step-btn { border: 1.5px solid var(--lavender-ink); background: var(--surface-lavender); color: var(--lavender-ink); border-radius: 12px; padding: 8px 12px; font-size: 13px; font-weight: 800; }

  .block-chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .day-chip { display: inline-flex; align-items: center; gap: 6px; padding: 8px 13px; border-radius: 999px; border: 1.5px solid rgba(73, 63, 60, .14); background: color-mix(in srgb, var(--chip-bg) 55%, var(--surface)); font-size: 13px; font-weight: 800; }
  .day-chip.active { border-color: var(--ink); box-shadow: 0 0 0 2px rgba(73, 63, 60, .15); }
  .day-chip.running { border-color: #d95757; }
  .day-chip.shrunk { border-style: dashed; border-color: #d97706; }
  .day-chip.ghost { opacity: .55; text-decoration: line-through; filter: grayscale(.8); }
  .day-chip.done { opacity: .7; }
  .day-chip small { font-size: 11px; color: var(--text-secondary); font-variant-numeric: tabular-nums; }

  .parent-drawer { background: var(--surface); border: 2px solid var(--border); border-radius: 26px; padding: 20px; display: flex; flex-direction: column; gap: 20px; }
  .drawer-section h3 { margin: 0 0 10px; font-size: 16px; font-weight: 800; }
  .settings-form { display: flex; gap: 12px; flex-wrap: wrap; align-items: flex-end; }
  .settings-form label, .block-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 800; color: var(--text-secondary); }
  .settings-form input, .block-form input, .block-form select { border: 1.5px solid var(--border-strong); border-radius: 12px; padding: 9px 12px; background: var(--surface-soft); color: var(--ink); font-size: 14px; }
  .block-form { display: flex; flex-direction: column; gap: 12px; }
  .form-row { display: flex; gap: 10px; flex-wrap: wrap; }
  .emoji-field { width: 80px; }
  .grow-field { flex: 1; min-width: 180px; }
  .form-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .emoji-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .mini-emoji { width: 36px; height: 36px; border-radius: 10px; border: 1px solid var(--border); background: var(--surface-soft); font-size: 18px; }
  .mini-emoji.selected { border-color: var(--ink); background: var(--pastel-apricot); }
  .swatch-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .swatch-btn { width: 32px; height: 32px; border-radius: 50%; border: 2px solid rgba(73, 63, 60, .18); font-size: 13px; font-weight: 800; }
  .swatch-btn.selected { border-color: var(--ink); }
  .today-check { flex-direction: row !important; align-items: center; gap: 6px !important; margin-left: auto; font-size: 13px !important; }
  .form-error { margin: 0; color: var(--danger); font-size: 13px; font-weight: 700; }
  .form-buttons { display: flex; gap: 10px; justify-content: flex-end; }
  .manage-list { display: flex; flex-direction: column; gap: 8px; }
  .manage-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 14px; background: var(--surface-soft); flex-wrap: wrap; }
  .manage-title { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 14px; }
  .manage-title small { color: var(--text-muted); font-size: 12px; }
  .manage-btns { display: flex; gap: 6px; }
  .manage-btns button { padding: 6px 12px; font-size: 12px; }
  .focus-creature-wrap { display: grid; place-items: center; width: 64px; height: 64px; border-radius: 20px; background: rgba(255, 255, 255, .75); border: 1.5px solid rgba(73, 63, 60, .12); flex-shrink: 0; }
  .creature-tag { padding: 3px 9px; border-radius: 999px; background: var(--ct-tint); border: 1px solid rgba(73, 63, 60, .14); font-size: 11px; font-weight: 800; color: var(--ink); }
  .eaten-pill { padding: 8px 14px; border-radius: 999px; background: var(--danger-soft); border: 1.5px solid var(--danger-border); color: var(--danger); font-size: 12px; font-weight: 800; }
  .creature-field { display: flex; flex-direction: column; gap: 6px; }
  .field-label { font-size: 12px; font-weight: 800; color: var(--text-secondary); }
  .creature-picker { display: grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 8px; }
  .creature-choice { display: flex; align-items: center; gap: 7px; padding: 7px 10px; border-radius: 14px; border: 1.5px solid var(--border); background: var(--cc-tint); font-size: 12px; font-weight: 700; color: var(--ink); }
  .creature-choice.selected { border-color: var(--ink); box-shadow: 0 0 0 2px rgba(73, 63, 60, .14); }

  /* Vertical Elastic Bar on Phones */
  @media (max-width: 680px) {
    .bar-canvas { height: 480px; }
    .hour-tick { top: var(--pos); bottom: auto; left: 0; right: 0; border-left: 0; border-top: 1px dashed rgba(120, 108, 99, .24); }
    .hour-tick span { top: 2px; bottom: auto; left: 6px; }
    .bedtime-line { top: var(--pos); bottom: auto; left: 0; right: 0; border-left: 0; border-top: 2.5px dashed var(--rose-ink); }
    .bedtime-line span { top: -12px; right: 6px; }
    .now-line { top: var(--pos); bottom: auto; left: 0; right: 0; width: auto; height: 2px; }
    .now-dot { top: -4px; left: 4px; }
    .elastic-block {
      top: var(--start);
      bottom: auto;
      left: 52px;
      right: 10px;
      width: auto;
      height: var(--size);
      flex-direction: row;
      justify-content: flex-start;
      gap: 8px;
      padding: 4px 12px;
      text-align: left;
      transition: top .35s cubic-bezier(.22, 1, .36, 1), height .35s cubic-bezier(.22, 1, .36, 1), background-color .25s ease;
    }
    .block-dur { margin-left: auto; }
    .anchor-pin { top: var(--pos); left: 26px; }
    .form-grid-3 { grid-template-columns: 1fr; }
  }
</style>
