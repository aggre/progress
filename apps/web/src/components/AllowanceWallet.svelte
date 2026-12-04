<script lang="ts">
  import {
    computeGoalProgress,
    formatYen,
    GOAL_PRESETS,
    type GoalPreset,
    type WalletGoalInput,
    type WalletPayoutInput,
    type WalletStatePayload,
  } from '@little/shared/wallet';

  let {
    wallet,
    busy,
    onsavegoal,
    onpayout,
    onopenday,
  }: {
    wallet: WalletStatePayload | null;
    busy: boolean;
    onsavegoal: (input: WalletGoalInput) => void;
    onpayout: (input: WalletPayoutInput) => void;
    onopenday: () => void;
  } = $props();

  let editingGoal = $state(false);
  let goalName = $state('');
  let goalEmoji = $state('🎁');
  let goalTargetYen = $state(500);
  let parentView = $state(false);
  let payoutAmount = $state(0);
  let payoutNote = $state('Cash payout');
  let bonusYen = $state(50);
  let confirmPayout = $state(false);
  let localError = $state('');

  const balanceYen = $derived(wallet?.balanceYen ?? 0);
  const settings = $derived(wallet?.settings ?? {
    dayCompleteBonusYen: 50,
    goalName: '',
    goalEmoji: '🎁',
    goalTargetYen: 0,
  });
  const transactions = $derived(wallet?.transactions ?? []);
  const progress = $derived(computeGoalProgress(balanceYen, settings.goalTargetYen));
  const jarFillPercent = $derived(
    settings.goalTargetYen > 0
      ? Math.max(balanceYen > 0 ? 12 : 0, progress.percent)
      : Math.min(92, Math.max(balanceYen > 0 ? 14 : 0, Math.round((balanceYen / 1000) * 100))),
  );

  // eslint-disable-next-line functional/functional-parameters -- Initialize goal editor fields from saved wallet settings.
  function openGoalEditor() {
    goalName = settings.goalName;
    goalEmoji = settings.goalEmoji || '🎁';
    goalTargetYen = settings.goalTargetYen || 500;
    editingGoal = !editingGoal;
    localError = '';
  }

  function applyPreset(preset: GoalPreset) {
    goalName = preset.name;
    goalEmoji = preset.emoji;
    goalTargetYen = preset.targetYen;
  }

  // eslint-disable-next-line functional/functional-parameters -- Toggle Parent view and initialize payout/bonus fields.
  function toggleParentView() {
    parentView = !parentView;
    confirmPayout = false;
    payoutAmount = balanceYen;
    payoutNote = 'Cash payout';
    bonusYen = settings.dayCompleteBonusYen;
    localError = '';
  }

  // eslint-disable-next-line functional/prefer-immutable-types -- Handle native form submit for saving the child's savings goal.
  function submitGoal(event: SubmitEvent) {
    event.preventDefault();
    localError = '';
    onsavegoal({
      goalName: goalName.trim(),
      goalEmoji: goalEmoji.trim() || '🎁',
      goalTargetYen: Math.max(0, Math.round(Number(goalTargetYen))),
    });
    editingGoal = false;
  }

  // eslint-disable-next-line functional/prefer-immutable-types -- Handle native form submit for saving the configurable day-complete bonus.
  function submitBonus(event: SubmitEvent) {
    event.preventDefault();
    localError = '';
    onsavegoal({
      goalName: settings.goalName,
      goalEmoji: settings.goalEmoji || '🎁',
      goalTargetYen: settings.goalTargetYen,
      dayCompleteBonusYen: Math.max(0, Math.round(Number(bonusYen))),
    });
  }

  // eslint-disable-next-line functional/prefer-immutable-types -- Validate payout amount and require explicit parent confirmation before appending a payout transaction.
  function submitPayout(event: SubmitEvent) {
    event.preventDefault();
    const amount = Math.round(Number(payoutAmount));
    // eslint-disable-next-line functional/no-conditional-statements -- Validate payout bounds inline before confirmation.
    if (!Number.isInteger(amount) || amount < 1 || amount > balanceYen) {
      localError = `Choose an amount between ¥1 and ${formatYen(balanceYen)}.`;
      return;
    }
    // eslint-disable-next-line functional/no-conditional-statements -- Require a second tap to confirm real cash hand-over.
    if (!confirmPayout) {
      localError = '';
      confirmPayout = true;
      return;
    }
    localError = '';
    confirmPayout = false;
    onpayout({ amountYen: amount, label: payoutNote.trim() || 'Cash payout' });
  }
</script>

<!-- eslint-disable functional/functional-parameters -- Wallet view buttons and forms update local editor/parent-view state. -->
<section class="wallet-stage" aria-labelledby="wallet-heading">
  <header class="wallet-header">
    <div>
      <p class="wallet-eyebrow">ALLOWANCE JAR</p>
      <h1 id="wallet-heading">My savings jar<span class="heading-dot">.</span></h1>
    </div>
    <div class="header-btns">
      <button type="button" class="pill-btn" onclick={onopenday}>🌈 Today’s Day</button>
      <button type="button" class="pill-btn" class:active={parentView} onclick={toggleParentView}>
        {parentView ? '✓ Close parent view' : '🔑 Parent view'}
      </button>
    </div>
  </header>

  <!-- Big Visual Jar + Balance -->
  <div class="jar-card">
    <div class="jar-visual" aria-hidden="true">
      <div class="jar-lid"></div>
      <div class="jar-body">
        <div class="jar-fill" style={`height:${jarFillPercent}%`}>
          <span class="jar-sparkles">🪙✨🪙</span>
        </div>
        <span class="jar-gloss"></span>
      </div>
    </div>

    <div class="jar-copy">
      <span class="balance-label">In my jar right now</span>
      <strong class="balance-amount">{formatYen(balanceYen)}</strong>
      <p class="bonus-note">
        Rescue creatures on Today’s Day, merge twins to level up, and sell them below for yen! Finish every activity without any eaten for a <b>Lv.2 bonus friend</b> 🌟
      </p>
    </div>
  </div>

  <!-- Savings Goal Card -->
  <div class="goal-card">
    <div class="goal-top">
      <div class="goal-title">
        <span class="goal-icon" aria-hidden="true">{settings.goalEmoji || '🎁'}</span>
        <div>
          <h2>{settings.goalName ? `Saving for: ${settings.goalName}` : 'Pick a savings goal!'}</h2>
          {#if settings.goalTargetYen > 0}
            <p class="goal-sub">
              {#if progress.reached}
                🎉 Goal reached! Ask a parent when you’re ready to pay out!
              {:else}
                {formatYen(balanceYen)} of {formatYen(settings.goalTargetYen)} · {formatYen(progress.remainingYen)} to go
              {/if}
            </p>
          {:else}
            <p class="goal-sub">Choose something fun to save your yen for.</p>
          {/if}
        </div>
      </div>
      <button type="button" class="pill-btn" onclick={openGoalEditor}>
        {editingGoal ? 'Cancel' : settings.goalName ? 'Change goal' : '＋ Pick goal'}
      </button>
    </div>

    {#if settings.goalTargetYen > 0}
      <div
        class="goal-track"
        role="progressbar"
        aria-label="Savings goal progress"
        aria-valuenow={progress.percent}
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="goal-bar" class:reached={progress.reached} style={`width:${progress.percent}%`}></div>
      </div>
    {/if}

    {#if editingGoal}
      <form class="goal-form" onsubmit={submitGoal}>
        <div class="preset-row">
          {#each Array.from(GOAL_PRESETS) as preset (preset.name)}
            <button type="button" class="preset-chip" onclick={() => applyPreset(preset)}>
              {preset.emoji} {preset.name} ({formatYen(preset.targetYen)})
            </button>
          {/each}
        </div>
        <div class="goal-inputs">
          <label class="emoji-in">
            <span>Emoji</span>
            <input bind:value={goalEmoji} maxlength="16" required />
          </label>
          <label class="name-in">
            <span>Goal name</span>
            <input bind:value={goalName} maxlength="60" placeholder="e.g. Craft kit" required />
          </label>
          <label class="yen-in">
            <span>Target (¥)</span>
            <input type="number" min="50" max="1000000" step="50" bind:value={goalTargetYen} required />
          </label>
          <button type="submit" class="btn-primary" disabled={busy}>Save goal</button>
        </div>
      </form>
    {/if}
  </div>

  <!-- Parent View: Pay out & Day-complete bonus -->
  {#if parentView}
    <section class="parent-panel" aria-label="Parent allowance controls">
      <div class="parent-block">
        <h3>💵 Pay out cash</h3>
        <p class="parent-hint">
          Records an append-only payout entry when you hand over real yen, keeping the jar in sync.
        </p>
        {#if balanceYen <= 0}
          <p class="empty-note">The jar is currently ¥0 — nothing to pay out yet.</p>
        {:else}
          <form class="payout-form" onsubmit={submitPayout}>
            <div class="payout-row">
              <label>
                <span>Amount (¥)</span>
                <input
                  type="number"
                  min="1"
                  max={balanceYen}
                  bind:value={payoutAmount}
                  oninput={() => { confirmPayout = false; }}
                  required
                />
              </label>
              <label class="grow">
                <span>Note</span>
                <input bind:value={payoutNote} maxlength="100" placeholder="Cash payout" />
              </label>
              <button
                type="button"
                class="pill-btn"
                onclick={() => { payoutAmount = balanceYen; confirmPayout = false; }}
              >Full ({formatYen(balanceYen)})</button>
            </div>

            {#if localError}<p class="error-text" role="alert">{localError}</p>{/if}

            <div class="payout-actions">
              {#if confirmPayout}
                <span class="confirm-prompt">Hand over <b>{formatYen(payoutAmount)}</b> in cash?</span>
                <button type="button" class="pill-btn" onclick={() => { confirmPayout = false; }}>Cancel</button>
                <button type="submit" class="btn-payout-confirm" disabled={busy}>Confirm Pay out</button>
              {:else}
                <button type="submit" class="btn-primary" disabled={busy}>Pay out {formatYen(payoutAmount)}</button>
              {/if}
            </div>
          </form>
        {/if}
      </div>

      <div class="parent-block">
        <h3>🌟 Day-complete bonus</h3>
        <form class="bonus-form" onsubmit={submitBonus}>
          <label>
            <span>Bonus when all daily activities finish (¥)</span>
            <input type="number" min="0" max="100000" step="10" bind:value={bonusYen} required />
          </label>
          <button type="submit" class="pill-btn" disabled={busy}>Save bonus</button>
        </form>
      </div>
    </section>
  {/if}

  <!-- Append-only History -->
  <section class="history-card" aria-label="Allowance history">
    <h2>History</h2>
    {#if transactions.length === 0}
      <p class="empty-note">Finish an activity with a reward to see your first coins here!</p>
    {:else}
      <ul class="tx-list">
        {#each Array.from(transactions) as tx (tx.id)}
          <li class="tx-row" class:is-bonus={tx.kind === 'bonus'} class:is-payout={tx.kind === 'payout'}>
            <div class="tx-left">
              <span class="tx-date">{tx.dayKey}</span>
              <strong class="tx-label">{tx.label}</strong>
            </div>
            <span class="tx-amount">
              {tx.kind === 'payout' ? `−${formatYen(tx.amountYen)}` : `+${formatYen(tx.amountYen)}`}
            </span>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</section>

<style>
  .wallet-stage { max-width: 820px; margin: 0 auto; padding: 18px 0 40px; display: flex; flex-direction: column; gap: 16px; }
  .wallet-header { display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .wallet-eyebrow { margin: 0 0 4px; font-size: 11px; font-weight: 800; letter-spacing: 1.4px; color: var(--green-ink); }
  h1 { margin: 0; font-size: 32px; font-weight: 800; letter-spacing: -.9px; line-height: 1.1; }
  .heading-dot { color: var(--rose-ink); }
  .header-btns { display: flex; gap: 8px; flex-wrap: wrap; }
  .pill-btn { border: 1.5px solid var(--border-strong); background: var(--surface); border-radius: 999px; padding: 8px 14px; font-size: 13px; font-weight: 800; }
  .pill-btn:hover { background: var(--surface-soft); }
  .pill-btn.active { background: var(--ink); color: #fff; border-color: var(--ink); }

  .jar-card { background: linear-gradient(125deg, #fffdf4 0%, var(--surface) 55%, #f2f9e9 100%); border: 2px solid var(--pastel-butter); border-radius: 28px; padding: 24px; display: flex; align-items: center; gap: 26px; flex-wrap: wrap; box-shadow: 0 10px 28px var(--shadow-soft); }
  .jar-visual { display: flex; flex-direction: column; align-items: center; flex-shrink: 0; }
  .jar-lid { width: 78px; height: 16px; border-radius: 8px 8px 3px 3px; background: var(--pastel-peach); border: 2px solid var(--border-strong); }
  .jar-body { position: relative; width: 108px; height: 126px; border-radius: 24px 24px 32px 32px; border: 3px solid var(--border-strong); background: rgba(255, 255, 255, .85); overflow: hidden; display: flex; align-items: flex-end; }
  .jar-fill { width: 100%; background: linear-gradient(180deg, #ffe27a 0%, #f5b942 100%); transition: height .45s cubic-bezier(.22, 1, .36, 1); display: flex; align-items: flex-start; justify-content: center; padding-top: 6px; }
  .jar-sparkles { font-size: 15px; line-height: 1; }
  .jar-gloss { position: absolute; top: 12px; left: 10px; width: 10px; height: 68px; border-radius: 999px; background: rgba(255, 255, 255, .6); pointer-events: none; }
  .jar-copy { flex: 1; min-width: 210px; display: flex; flex-direction: column; gap: 6px; }
  .balance-label { font-size: 13px; font-weight: 800; color: var(--text-secondary); }
  .balance-amount { font-size: 52px; font-weight: 800; letter-spacing: -1.5px; line-height: 1; font-variant-numeric: tabular-nums; color: var(--ink); }
  .bonus-note { margin: 4px 0 0; font-size: 13px; font-weight: 700; color: var(--green-ink); }

  .goal-card, .history-card, .parent-panel { background: var(--surface); border: 2px solid var(--border); border-radius: 26px; padding: 20px; display: flex; flex-direction: column; gap: 14px; }
  .goal-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
  .goal-title { display: flex; align-items: center; gap: 12px; }
  .goal-icon { width: 48px; height: 48px; border-radius: 16px; background: var(--surface-soft); border: 1.5px solid var(--border); display: grid; place-items: center; font-size: 26px; flex-shrink: 0; }
  .goal-title h2, .history-card h2 { margin: 0; font-size: 19px; font-weight: 800; }
  .goal-sub { margin: 3px 0 0; font-size: 13px; font-weight: 700; color: var(--text-secondary); }
  .goal-track { height: 26px; border-radius: 999px; background: var(--surface-soft); border: 1.5px solid var(--border); overflow: hidden; }
  .goal-bar { height: 100%; border-radius: 999px; background: linear-gradient(90deg, var(--pastel-apricot), var(--pastel-green)); transition: width .4s ease; }
  .goal-bar.reached { background: linear-gradient(90deg, #f7d060, #98d882); }

  .goal-form { display: flex; flex-direction: column; gap: 12px; padding-top: 8px; border-top: 1px dashed var(--border); }
  .preset-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .preset-chip { border: 1px solid var(--border); background: var(--surface-soft); border-radius: 999px; padding: 6px 11px; font-size: 12px; font-weight: 800; }
  .preset-chip:hover { background: var(--pastel-lemon); }
  .goal-inputs { display: flex; gap: 10px; flex-wrap: wrap; align-items: flex-end; }
  .goal-inputs label, .payout-row label, .bonus-form label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; font-weight: 800; color: var(--text-secondary); }
  .goal-inputs input, .payout-row input, .bonus-form input { border: 1.5px solid var(--border-strong); border-radius: 12px; padding: 9px 12px; background: var(--surface-soft); font-size: 14px; color: var(--ink); }
  .emoji-in { width: 72px; }
  .name-in, .grow { flex: 1; min-width: 150px; }
  .yen-in { width: 120px; }
  .btn-primary { border: 1.5px solid var(--primary-border); background: var(--primary); color: var(--ink); border-radius: 14px; padding: 10px 18px; font-size: 14px; font-weight: 800; }
  .btn-primary:hover:not(:disabled) { background: var(--primary-hover); }

  .parent-panel { border-color: var(--lavender-ink); background: var(--surface-lavender); gap: 18px; }
  .parent-block h3 { margin: 0 0 6px; font-size: 16px; font-weight: 800; }
  .parent-hint { margin: 0 0 10px; font-size: 12px; color: var(--text-secondary); font-weight: 700; }
  .payout-form, .bonus-form { display: flex; flex-direction: column; gap: 10px; }
  .payout-row { display: flex; gap: 10px; flex-wrap: wrap; align-items: flex-end; }
  .payout-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .confirm-prompt { font-size: 14px; font-weight: 800; color: var(--rose-ink); }
  .btn-payout-confirm { border: 1.5px solid var(--green-ink); background: var(--pastel-green); color: var(--green-ink); border-radius: 14px; padding: 10px 18px; font-size: 14px; font-weight: 800; }
  .bonus-form { flex-direction: row; align-items: flex-end; flex-wrap: wrap; }
  .error-text { margin: 0; font-size: 13px; font-weight: 800; color: var(--danger); }

  .empty-note { margin: 0; font-size: 13px; font-weight: 700; color: var(--text-muted); }
  .tx-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
  .tx-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 11px 14px; border-radius: 16px; background: var(--surface-soft); }
  .tx-row.is-bonus { background: #fff9e3; }
  .tx-row.is-payout { background: #f3f1ee; }
  .tx-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; }
  .tx-date { font-size: 11px; font-weight: 800; color: var(--text-muted); font-variant-numeric: tabular-nums; }
  .tx-label { font-size: 14px; font-weight: 800; }
  .tx-amount { font-size: 16px; font-weight: 800; font-variant-numeric: tabular-nums; color: var(--green-ink); flex-shrink: 0; }
  .tx-row.is-payout .tx-amount { color: var(--text-secondary); }
</style>
