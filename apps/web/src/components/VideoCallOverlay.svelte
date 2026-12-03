<script lang="ts">
  import type { BorrowedTimeReadout } from '@little/shared/elastic';

  let {
    title,
    overrunMin,
    borrowed,
    bedtimeSlipMin,
    busy,
    onfinish,
    ondismiss,
  }: {
    title: string;
    overrunMin: number;
    borrowed: BorrowedTimeReadout | null;
    bedtimeSlipMin: number;
    busy: boolean;
    onfinish: () => void;
    ondismiss: () => void;
  } = $props();
</script>

<div class="call-overlay" role="dialog" aria-modal="true" aria-labelledby="call-finish-title">
  <div class="call-sheet">
    <span class="call-icon" aria-hidden="true">📞</span>
    <p class="call-eyebrow">TIME TO FINISH</p>
    <h2 id="call-finish-title">Time to wrap up {title}!</h2>

    <div class="call-badge-row">
      <span class="call-over-badge">
        {overrunMin > 0 ? `+${overrunMin} min over` : 'Planned time is up'}
      </span>
    </div>

    <div class="call-impact">
      {#if bedtimeSlipMin > 0}
        <p class="impact-line is-late">🌙 Bedtime is slipping <b>+{bedtimeSlipMin} min late</b>!</p>
      {/if}
      {#if borrowed && borrowed.ghostedTitles.length > 0}
        <p class="impact-line">
          👻 No time left today for <b>{Array.from(borrowed.ghostedTitles).join(', ')}</b>
        </p>
      {/if}
      {#if borrowed?.shrinkingTitle}
        <p class="impact-line">
          ⏳ Currently shrinking <b>{borrowed.shrinkingTitle}</b>
        </p>
      {/if}
      {#if !bedtimeSlipMin && !borrowed?.shrinkingTitle && !(borrowed && borrowed.ghostedTitles.length > 0)}
        <p class="impact-line">Say goodbye to your friends so the rest of your evening fits nicely!</p>
      {/if}
    </div>

    <div class="call-actions">
      <button type="button" class="btn-finish" disabled={busy} onclick={onfinish}>
        ✓ We finished the call!
      </button>
      <button type="button" class="btn-later" onclick={ondismiss}>
        Keep going a little longer (no cut-off)
      </button>
    </div>
  </div>
</div>

<style>
  .call-overlay {
    position: fixed;
    inset: 0;
    z-index: 60;
    background: rgba(73, 63, 60, .68);
    backdrop-filter: blur(8px);
    display: grid;
    place-items: center;
    padding: 20px;
  }
  .call-sheet {
    width: min(520px, 100%);
    background: linear-gradient(150deg, #fffdfa 0%, #fff0ed 100%);
    border: 3px solid #d95757;
    border-radius: 32px;
    padding: 32px 26px;
    text-align: center;
    box-shadow: 0 24px 80px rgba(73, 63, 60, .35);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 14px;
  }
  .call-icon {
    width: 78px;
    height: 78px;
    border-radius: 26px;
    background: var(--surface);
    border: 2px solid var(--pastel-pink);
    display: grid;
    place-items: center;
    font-size: 42px;
    box-shadow: 0 8px 20px var(--shadow-soft);
  }
  .call-eyebrow { margin: 0; font-size: 12px; font-weight: 800; letter-spacing: 1.6px; color: #b52a2a; }
  h2 { margin: 0; font-size: 28px; font-weight: 800; letter-spacing: -.6px; line-height: 1.15; color: var(--ink); }
  .call-badge-row { display: flex; justify-content: center; }
  .call-over-badge { padding: 8px 18px; border-radius: 999px; background: #d95757; color: #fff; font-size: 18px; font-weight: 800; font-variant-numeric: tabular-nums; }
  .call-impact { width: 100%; background: var(--surface); border: 1.5px solid var(--border); border-radius: 20px; padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; }
  .impact-line { margin: 0; font-size: 15px; font-weight: 700; color: var(--ink); }
  .impact-line.is-late { color: #b52a2a; }
  .call-actions { width: 100%; display: flex; flex-direction: column; gap: 10px; margin-top: 6px; }
  .btn-finish { width: 100%; padding: 15px 20px; border-radius: 18px; border: 2px solid var(--green-ink); background: var(--pastel-green); color: var(--green-ink); font-size: 17px; font-weight: 800; }
  .btn-later { width: 100%; padding: 12px 16px; border-radius: 16px; border: 1.5px solid var(--border-strong); background: var(--surface); color: var(--text-secondary); font-size: 13px; font-weight: 800; }
</style>
