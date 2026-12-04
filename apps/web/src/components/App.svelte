<script lang="ts">
  import { onMount } from 'svelte';
  import { SvelteURL } from 'svelte/reactivity';
  import QRCode from 'qrcode';
  import type { Identity, LoginChallenge, LoginStatus, PendingApproval } from '@little/shared/api';
  import { api, API_BASE_URL, ApiError, BASE_PATH, PUBLIC_APP_URL, STORAGE_NAMESPACE, SESSION_EXPIRED_EVENT, clearSession, getSession, saveSession, sessionStorageKey } from '../lib/api';
  import { syncNativeSession } from '../lib/native-bridge';
  import Dashboard from './Dashboard.svelte';
  import InstallApp from './InstallApp.svelte';
  import FamilyPanel from './FamilyPanel.svelte';
  import { unsubscribeBrowserPush } from '../lib/browser-notifications';

  type SavedChallenge = Readonly<LoginChallenge & { username: string }>;
  type ApprovalIntent = Readonly<{ id: string; approvalToken: string }>;
  let identity = $state<Identity | null>(null);
  let checking = $state(true);
  let username = $state('');
  let pending = $state<SavedChallenge | null>(null);
  let qrImage = $state('');
  let busy = $state(false);
  let error = $state('');
  let notice = $state('');
  let expired = $state(false);
  let now = $state(Date.now());
  let approval = $state<ApprovalIntent | null>(null);
  let approvalDetails = $state<PendingApproval | null>(null);
  let approvalLoading = $state(false);
  let approved = $state(false);
  let approvalError = $state('');
  let familyOpen = $state(false);
  // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native browser timer handle so login polling can be cancelled.
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let pollGeneration = 0;
  let failures = 0;
  const challengeKey = sessionStorageKey('pending-login');
  const approvalKey = sessionStorageKey('approval-intent');
  const secondsRemaining = $derived(pending ? Math.max(0, Math.ceil((pending.expiresAt - now) / 1000)) : 0);
  const minutesRemaining = $derived(`${Math.floor(secondsRemaining / 60)}:${String(secondsRemaining % 60).padStart(2, '0')}`);
  const hasApproval = $derived(Boolean(approval));

  function storageRead<T>(key: string): T | null {
    // eslint-disable-next-line functional/no-try-statements -- Browser session storage may be unavailable or contain invalid persisted JSON.
    try { const value = sessionStorage.getItem(key); return value ? JSON.parse(value) as T : null; } catch { return null; }
  }
  function storageRemove(key: string) {
    // eslint-disable-next-line functional/no-try-statements -- Removing transient browser state remains safe when storage is unavailable.
    try { sessionStorage.removeItem(key); } catch { /* No stored value to remove. */ }
  }
  // eslint-disable-next-line functional/functional-parameters -- Timer cleanup uses the current browser timer handle.
  function stopPolling() { pollGeneration += 1; void (pollTimer && clearTimeout(pollTimer)); pollTimer = undefined; }
  // eslint-disable-next-line functional/functional-parameters -- Clear the current browser login state, timer, and session storage.
  function clearPending() { stopPolling(); pending = null; qrImage = ''; expired = false; storageRemove(challengeKey); }
  function validSecret(value: unknown): value is string { return typeof value === 'string' && /^[A-Za-z0-9_-]{32,128}$/.test(value); }
  function validId(value: unknown): value is string { return typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value); }
  function validChallenge(value: SavedChallenge | null): value is SavedChallenge {
    return !!value && validId(value.id) && validSecret(value.pollToken) && validSecret(value.sessionToken) && validSecret(value.approvalToken) && typeof value.username === 'string' && typeof value.expiresAt === 'number' && Number.isFinite(value.expiresAt) && typeof value.pollInterval === 'number' && value.pollInterval > 0 && typeof value.verificationCode === 'string';
  }
  function applyApprovalIntent(intent: ApprovalIntent) {
    approval = intent;
    // eslint-disable-next-line functional/no-try-statements -- Approval can continue in memory when browser session storage rejects a write.
    try { sessionStorage.setItem(approvalKey, JSON.stringify(intent)); } catch { /* Current tab can still approve. */ }
  }
  // eslint-disable-next-line functional/functional-parameters -- Read the browser URL and tab storage, then update browser history.
  function readApprovalIntent() {
    const fragment = window.location.hash;
    const fromLink = fragment.startsWith('#approve=');
    // The approval capability never enters an HTTP request or a referrer.
    void (fromLink && history.replaceState(null, '', `${location.pathname}${location.search}`));
    const raw = fromLink ? fragment.slice('#approve='.length) : '';
    const separator = raw.indexOf('.');
    const intent: ApprovalIntent = { id: raw.slice(0, separator), approvalToken: raw.slice(separator + 1) };
    const stored = fromLink ? null : storageRead<ApprovalIntent>(approvalKey);
    void (fromLink
      ? separator > 0 && validId(intent.id) && validSecret(intent.approvalToken)
        ? applyApprovalIntent(intent) : approvalError = 'This approval link is not valid.'
      : stored && validId(stored.id) && validSecret(stored.approvalToken) && (approval = stored));
  }
  // eslint-disable-next-line functional/functional-parameters, functional/prefer-immutable-types -- Load the identity for the current browser session through the API. This browser API operation returns its native completion Promise.
  async function loadIdentity() {
    const token = getSession();
    // eslint-disable-next-line functional/no-try-statements -- Handle identity API failures and always clear the browser session-check state.
    try {
      const verified = token ? await api<Readonly<{user:Readonly<Identity['user']>;family:Identity['family']}>>('/api/me', 'GET', undefined, token) : null;
      void (!token ? identity = null : getSession() === token && (
        identity = verified,
        syncNativeSession(token, API_BASE_URL),
        error = '',
        approval && await inspectApproval()
      ));
    } catch (e) {
      identity = null;
      void (e instanceof ApiError && e.status === 401
        ? notice = 'Your session has ended. Ask your family to approve a new sign-in.'
        : error = e instanceof Error ? e.message : 'Unable to check your session.');
    } finally { checking = false; }
  }
  // eslint-disable-next-line functional/prefer-immutable-types -- The QR image browser operation returns its native completion Promise.
  async function makeQr(challenge: LoginChallenge) {
    // eslint-disable-next-line functional/prefer-immutable-types -- Configure the approval fragment on the public web URL before encoding it as a QR image.
    const url = PUBLIC_APP_URL ? new SvelteURL(PUBLIC_APP_URL) : new SvelteURL(BASE_PATH, location.origin);
    url.hash = `approve=${challenge.id}.${challenge.approvalToken}`;
    qrImage = await QRCode.toDataURL(url.toString(), { width: 276, margin: 2, errorCorrectionLevel: 'M', color: { dark: '#493f3c', light: '#ffffff' } });
  }
  // eslint-disable-next-line functional/prefer-immutable-types -- This browser API operation returns its native completion Promise.
  async function poll(generation: number) {
    const challenge = pending;
    // eslint-disable-next-line functional/no-conditional-statements -- Cancel obsolete browser polling continuations before they update UI state, storage, or timers.
    if (!challenge || generation !== pollGeneration) return;
    now = Date.now();
    // eslint-disable-next-line functional/no-conditional-statements -- Stop the browser polling timer and remove its persisted login attempt when the clock or server reports expiry.
    if (challenge.expiresAt <= now) { expired = true; stopPolling(); storageRemove(challengeKey); return; }
    // eslint-disable-next-line functional/no-try-statements -- Handle polling API failures so the browser can report the error and schedule a retry.
    try {
      const result = await api<LoginStatus>(`/api/auth/challenges/${challenge.id}/poll`, 'POST', { pollToken: challenge.pollToken }, null);
      // eslint-disable-next-line functional/no-conditional-statements -- Cancel obsolete browser polling continuations before they update UI state, storage, or timers.
      if (generation !== pollGeneration) return;
      failures = 0;
      error = '';
      // eslint-disable-next-line functional/no-conditional-statements -- Consume the server approval event, verify its session, and persist sign-in state at the browser HTTP/storage boundary.
      if (result.status === 'approved') {
        const verified = await api<Readonly<{user:Readonly<Identity['user']>;family:Identity['family']}>>('/api/me', 'GET', undefined, challenge.sessionToken);
        // eslint-disable-next-line functional/no-conditional-statements -- Cancel obsolete browser polling continuations before they update UI state, storage, or timers.
        if (generation !== pollGeneration) return;
        saveSession(challenge.sessionToken);
        clearPending();
        identity = verified;
        notice = '';
        void (approval && await inspectApproval());
        return;
      }
      // eslint-disable-next-line functional/no-conditional-statements -- Stop the browser polling timer and remove its persisted login attempt when the clock or server reports expiry.
      if (result.status === 'expired') { expired = true; stopPolling(); storageRemove(challengeKey); return; }
    } catch (e) {
      // eslint-disable-next-line functional/no-conditional-statements -- Cancel obsolete browser polling continuations before they update UI state, storage, or timers.
      if (generation !== pollGeneration) return;
      failures += 1;
      // eslint-disable-next-line functional/no-conditional-statements -- Stop browser polling and remove tab storage after a terminal HTTP failure.
      if (e instanceof ApiError && [400, 404, 410].includes(e.status)) { expired = true; stopPolling(); storageRemove(challengeKey); return; }
      error = e instanceof Error ? e.message : 'Unable to check approval. Retrying…';
    }
    void (generation === pollGeneration && (pollTimer = setTimeout(() => { void poll(generation); }, Math.max(3000, challenge.pollInterval, Math.min(30000, failures * 5000)))));
  }
  // eslint-disable-next-line functional/functional-parameters -- Schedule the next browser timer for the current login attempt.
  function startPolling() {
    stopPolling(); failures = 0;
    const generation = pollGeneration;
    pollTimer = setTimeout(() => { void poll(generation); }, Math.max(3000, pending?.pollInterval || 3000));
  }
  // eslint-disable-next-line functional/prefer-immutable-types -- The browser form handler consumes its native SubmitEvent and returns the API completion Promise.
  async function startLogin(event: SubmitEvent) {
    event.preventDefault();
    // eslint-disable-next-line functional/no-conditional-statements -- Ignore duplicate native login form submissions while the current request is in flight.
    if (busy) return;
    busy = true; error = ''; notice = ''; clearPending();
    // eslint-disable-next-line functional/no-try-statements -- Handle challenge API and QR generation failures and always clear the browser busy state.
    try {
      const normalized = username.trim().toLowerCase();
      const challenge = await api<LoginChallenge>('/api/auth/challenges', 'POST', { username: normalized }, null);
      pending = { ...challenge, username: normalized };
      await makeQr(challenge);
      // eslint-disable-next-line functional/no-try-statements -- Login can continue in this tab when browser session storage rejects a write.
      try { sessionStorage.setItem(challengeKey, JSON.stringify(pending)); } catch { /* Continue in this tab if browser storage is unavailable. */ }
      now = Date.now(); startPolling();
    } catch (e) { clearPending(); error = e instanceof Error ? e.message : 'Unable to start sign-in.'; }
    finally { busy = false; }
  }
  // eslint-disable-next-line functional/functional-parameters, functional/prefer-immutable-types -- Inspect the current QR approval request through the API. This browser API operation returns its native completion Promise.
  async function inspectApproval() {
    // eslint-disable-next-line functional/no-conditional-statements -- Wait for the current browser approval intent and session before dispatching its inspection request.
    if (!approval || !identity) return;
    approvalLoading = true; approvalError = ''; approvalDetails = null;
    // eslint-disable-next-line functional/no-try-statements -- Handle approval inspection API failures and always clear the browser loading state.
    try { approvalDetails = await api<PendingApproval>(`/api/auth/challenges/${approval.id}/inspect`, 'POST', { approvalToken: approval.approvalToken }); }
    catch (e) { approvalError = e instanceof Error ? e.message : 'Unable to check this sign-in request.'; }
    finally { approvalLoading = false; }
  }
  // eslint-disable-next-line functional/functional-parameters, functional/prefer-immutable-types -- Submit the current approval to the API and clear its tab storage. This browser API operation returns its native completion Promise.
  async function approve() {
    // eslint-disable-next-line functional/no-conditional-statements -- Ignore browser approval submissions while their UI state is incomplete or another request is in flight.
    if (!approval || !approvalDetails || busy) return;
    busy = true; approvalError = '';
    // eslint-disable-next-line functional/no-try-statements -- Handle approval API failures and always clear the browser busy state.
    try {
      await api(`/api/auth/challenges/${approval.id}/approve`, 'POST', { approvalToken: approval.approvalToken });
      approved = true; storageRemove(approvalKey);
    } catch (e) { approvalError = e instanceof Error ? e.message : 'Unable to approve. Please try again.'; }
    finally { busy = false; }
  }
  // eslint-disable-next-line functional/functional-parameters -- Close the current browser approval view and clear its tab storage.
  function leaveApproval() { approval = null; approvalDetails = null; approvalError = ''; approved = false; storageRemove(approvalKey); }
  // eslint-disable-next-line functional/functional-parameters, functional/prefer-immutable-types -- Revoke the current API session and clear browser storage and timers. This browser API operation returns its native completion Promise.
  async function logout() {
    const token = getSession();
    // eslint-disable-next-line functional/prefer-immutable-types -- Start browser cleanup without delaying server session revocation.
    const pushCleanup = unsubscribeBrowserPush(BASE_PATH).catch(() => false);
    let serverSignedOut = false;
    // eslint-disable-next-line functional/no-try-statements -- Complete local browser sign-out even when the session revocation API fails.
    try { await api('/api/auth/logout', 'POST', {}, token); serverSignedOut = true; }
    catch { /* Local sign-out still removes this device's access. */ }
    const pushStopped = await pushCleanup;
    // eslint-disable-next-line functional/no-conditional-statements -- Do not clear a newer sign-in that another tab completed while logout was pending.
    if (getSession() !== token) return;
    clearSession(); identity = null; familyOpen = false; clearPending(); notice = pushStopped || serverSignedOut ? 'You’re signed out.' : 'You’re signed out here. Unable to stop push notifications; block this site’s notifications in your browser settings.';
  }
  onMount(() => {
    readApprovalIntent();
    const stored = storageRead<SavedChallenge>(challengeKey);
    void (validChallenge(stored) && stored.expiresAt > Date.now()
      ? (pending = stored, username = stored.username,
        void makeQr(stored).then(startPolling).catch(() => { clearPending(); error = 'Unable to restore the sign-in request. Please try again.'; }))
      : storageRemove(challengeKey));
    void loadIdentity();
    // eslint-disable-next-line functional/prefer-immutable-types -- Retain the native interval handle so component cleanup can cancel it.
    const timer = setInterval(() => { now = Date.now(); void (pending && pending.expiresAt <= now && (expired = true, stopPolling(), storageRemove(challengeKey))); }, 1000);
    // eslint-disable-next-line functional/functional-parameters -- Handle the browser session-expiration event by clearing its signed-in view.
    const sessionExpired = () => { identity = null; familyOpen = false; notice = 'Your session has ended. Ask your family to approve a new sign-in.'; };
    // eslint-disable-next-line functional/prefer-immutable-types -- Read the native browser StorageEvent to synchronize sign-in state between tabs.
    const storageChanged = (event: StorageEvent) => {
      void (event.key === `${STORAGE_NAMESPACE}:session` && (identity = null, checking = true, void loadIdentity()));
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, sessionExpired);
    window.addEventListener('storage', storageChanged);
    // eslint-disable-next-line functional/functional-parameters -- Component cleanup cancels browser polling and removes window listeners.
    return () => { stopPolling(); clearInterval(timer); window.removeEventListener(SESSION_EXPIRED_EVENT, sessionExpired); window.removeEventListener('storage', storageChanged); };
  });
</script>

<svelte:head><title>Little by little — {identity ? approval ? 'Approve sign-in' : 'Your time, in perspective' : 'Sign in'}</title></svelte:head>

{#if checking}
  <main class="checking" aria-live="polite"><span class="brand-symbol" aria-hidden="true">⌛</span><p>One little moment…</p></main>
{:else if identity && !hasApproval}
  <!-- eslint-disable-next-line functional/functional-parameters -- Browser button callbacks sign out or open the family dialog for this session. -->
  <Dashboard {identity} onlogout={() => { void logout(); }} onfamily={() => { familyOpen = true; }} />
  {#if familyOpen}
    <!-- eslint-disable-next-line functional/functional-parameters -- Handle the family dialog close event in the browser view. -->
    <FamilyPanel {identity} onclose={() => { familyOpen = false; }} />
  {/if}
{:else}
  <div class="auth-shell">
    <header class="auth-topbar"><a class="brand" href={BASE_PATH}><span class="brand-symbol" aria-hidden="true">⌛</span><span>little by little<span class="brand-dot">.</span></span></a><span class="quiet-label">AT YOUR OWN PACE</span></header>
    <InstallApp />
    <main class="auth-main">
      {#if identity && approval}
        <section class="auth-card" aria-labelledby="approval-heading">
          <p class="eyebrow">A LITTLE TRUST</p>
          {#if approved}
            <span class="success-symbol" aria-hidden="true">✓</span><h1 id="approval-heading">You’re all set.</h1><p class="description">The other device is now signed in.<br/>You can close this tab or return to your moments.</p><button class="primary full-width" onclick={leaveApproval}>Back to my moments</button>
          {:else}
            <h1 id="approval-heading">Let someone in.</h1><p class="description">Approve a sign-in for someone in your family.</p>
            {#if approvalLoading}<p class="status-line" role="status">Checking this request…</p>{/if}
            {#if approvalDetails}
              <div class="approval-person"><span class="member-icon">{approvalDetails.username.slice(0, 1).toUpperCase()}</span><div><span class="field-caption">SIGNING IN AS</span><strong>{approvalDetails.username}</strong></div></div>
              <div class="verification"><span>Matching code</span><strong>{approvalDetails.verificationCode}</strong></div>
              <p class="approval-warning">Compare this code with the other device. Only approve a sign-in you or your family member started.</p>
              <button class="primary full-width" disabled={busy || approvalDetails.expiresAt <= now} onclick={approve}>{busy ? 'Approving…' : approvalDetails.expiresAt <= now ? 'This request has expired' : 'Approve sign-in'}</button>
            {/if}
            {#if approvalError}<p class="error-message" role="alert">{approvalError}</p><button class="text-button" onclick={inspectApproval}>Check again</button>{/if}
            <button class="secondary full-width" disabled={busy} onclick={leaveApproval}>Back to my moments</button>
          {/if}
        </section>
      {:else}
        <section class="auth-card" aria-labelledby="login-heading">
          <p class="eyebrow">YOUR OWN LITTLE SPACE</p>
          <h1 id="login-heading">Welcome <em>back.</em></h1>
          {#if approval}<div class="scan-notice">Sign in on a device your family already knows to approve this request.</div>{/if}
          {#if pending}
            <p class="description">Signing in as <strong class="username-text">{pending.username}</strong>.<br/>Ask someone in your family to scan this code.</p>
            <div class="qr-wrap" class:qr-expired={expired}>{#if qrImage}<img src={qrImage} alt="QR code for a signed-in family member to approve this sign-in" width="276" height="276" />{:else}<p>Preparing your code…</p>{/if}</div>
            <div class="verification"><span>Matching code</span><strong>{pending.verificationCode}</strong></div>
            <div class="waiting-line" role="status"><span class:expired-dot={expired} class="live-dot"></span>{expired ? 'This code has expired.' : `Waiting for your family · ${minutesRemaining}`}</div>
            {#if !expired}<p class="small-description">This page will update automatically after approval.</p>{/if}
            <details class="request-details"><summary>Request details</summary><p>For a first sign-in, share this request ID and matching code with your system administrator.</p><label>Request ID<input readonly value={pending.id} aria-label="Login request ID" /></label></details>
      <!-- eslint-disable-next-line functional/functional-parameters -- Cancel or restart the browser sign-in flow and clear its pending state. -->
            <button class="secondary full-width" disabled={busy} onclick={() => { clearPending(); error = ''; }}>{expired ? 'Try again' : 'Use another username'}</button>
          {:else}
            <p class="description">A familiar face is your key.<br/>Enter your username to ask your family to let you in.</p>
            <form onsubmit={startLogin}><label class="username-label">Username<input name="username" bind:value={username} required minlength="3" maxlength="32" pattern={'[A-Za-z0-9_-]{3,32}'} autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="Your username" disabled={busy} /></label><button class="primary full-width" disabled={busy}>{busy ? 'Preparing your code…' : 'Continue with a QR code'}<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 12 12 4M4 4h8v8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg></button></form>
            <p class="small-description signup-note">This space is for existing family members.<br/>Account registration is currently unavailable.</p>
          {/if}
          {#if notice}<p class="notice-message" role="status">{notice}</p>{/if}
          {#if error}<p class="error-message" role="alert">{error}</p>{/if}
          {#if approvalError}<p class="error-message" role="alert">{approvalError}</p>{/if}
          <div class="auth-footnote"><span aria-hidden="true">✳</span><p>A little trust goes a long way.</p></div>
        </section>
      {/if}
    </main>
    <footer class="auth-footer"><span>little by little<span class="brand-dot">.</span></span><span>No passwords. Just family.</span></footer>
  </div>
{/if}

<style>
  .auth-card::before{content:"";display:block;width:110px;height:9px;margin:0 auto 28px;border-radius:999px;background:var(--rainbow);transform:rotate(-4deg)}

  .auth-shell{max-width:1120px;margin:auto;padding:0 48px}
  .auth-topbar{height:104px;display:flex;align-items:center;justify-content:space-between;border-bottom:1px solid var(--border)}
  .brand{display:flex;align-items:center;gap:10px;font-size:22px;font-weight:700;letter-spacing:-.8px;text-decoration:none}
  .brand-symbol{display:grid;place-items:center;width:34px;height:38px;background:var(--rainbow);border-radius:13px;font-size:21px;transform:rotate(-7deg)}
  .brand-dot{color:var(--rose-ink)}
  .quiet-label{font-size:9px;letter-spacing:1.8px;color:var(--text-muted)}
  .auth-main{display:flex;align-items:center;justify-content:center;min-height:calc(100dvh - 180px);padding:62px 0}
  .auth-card{max-width:420px;width:100%;text-align:center;position:relative}
  .eyebrow{font-size:9px;letter-spacing:2px;font-weight:600;color:var(--text-muted);margin:0 0 22px}
  h1{font-family:var(--font-rounded);font-size:48px;line-height:1.12;letter-spacing:-1.8px;font-weight:800;margin:0 0 22px}
  h1 em{font-weight:800;color:var(--rose-ink);font-style:normal;background:linear-gradient(transparent 72%,var(--pastel-lemon) 72%)}
  .description{font-size:13px;color:var(--text-muted);line-height:1.85;margin:0 0 29px}
  .description strong{font-weight:700;color:var(--ink)}
  .username-label{display:flex;flex-direction:column;text-align:left;gap:10px;font-size:11px;color:var(--text-muted)}
  .username-label input{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:14px 15px;font-size:14px;color:var(--ink);width:100%;border-color:var(--border-strong)}
  .username-label input::placeholder{color:var(--text-muted)}
  .primary{border:1px solid var(--primary-border);border-radius:14px;background:var(--primary);color:var(--ink);padding:14px 17px;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:17px}
  .primary:hover{background:var(--primary-hover)}
  .full-width{width:100%}
  .username-label+.primary{margin-top:14px}
  .secondary{padding:12px 16px;border:1px solid var(--border);background:var(--surface);border-radius:12px;font-size:11px;margin-top:14px}
  .secondary:hover{background:var(--surface-pink)}
  .small-description{font-size:10px;color:var(--text-muted);line-height:1.8;margin:13px 0 0}
  .signup-note{margin-top:24px}
  .auth-footnote{display:flex;align-items:center;justify-content:center;gap:10px;margin-top:37px;padding-top:26px;border-top:1px solid var(--border)}
  .auth-footnote>span{font-size:24px;color:var(--rose-ink)}
  .auth-footnote>p{font-family:var(--font-rounded);font-size:12px;font-style:normal;color:var(--text-muted);margin:0;font-weight:600}
  .auth-footer{display:flex;align-items:center;justify-content:space-between;border-top:1px solid var(--border);padding:22px 0 27px;font-size:10px;color:var(--text-muted)}
  .auth-footer>span:last-child{font-family:var(--font-rounded);font-style:normal}
  .checking{min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:15px}
  .checking>p{font-family:var(--font-rounded);color:var(--text-muted);font-size:14px;font-style:normal}
  .qr-wrap{width:276px;height:276px;margin:0 auto 15px;background:var(--surface);border:1px solid var(--border);border-radius:18px;display:grid;place-items:center;overflow:hidden}
  .qr-wrap img{max-width:100%;height:auto;display:block}
  .qr-expired{opacity:.25;filter:grayscale(1)}
  .verification{display:flex;align-items:center;justify-content:space-between;gap:15px;max-width:276px;margin:0 auto;padding:13px 0;border-bottom:1px solid var(--border);color:var(--text-muted);font-size:10px}
  .verification strong{font-size:19px;letter-spacing:3px;font-variant-numeric:tabular-nums;color:var(--ink);font-weight:700}
  .waiting-line{display:flex;align-items:center;justify-content:center;gap:8px;font-size:11px;color:var(--text-muted);margin-top:20px;font-variant-numeric:tabular-nums}
  .live-dot{background:var(--green-ink);width:6px;height:6px;display:inline-block;border-radius:50%}
  .live-dot.expired-dot{background:var(--danger)}
  .request-details{font-size:10px;color:var(--text-muted);margin-top:22px;text-align:left;background:var(--surface-soft);border-radius:7px;padding:12px 14px;line-height:1.7}
  .request-details summary{cursor:pointer}
  .request-details p{margin:10px 0}
  .request-details label{display:flex;flex-direction:column;gap:7px}
  .request-details input{background:var(--surface);border:1px solid var(--border);padding:8px;font-size:10px;border-radius:5px;color:var(--text-muted);width:100%}
  .error-message,.notice-message,.scan-notice{border-radius:7px;padding:12px 14px;font-size:11px;line-height:1.7;margin:18px 0 0;overflow-wrap:anywhere}
  .error-message{background:var(--danger-soft);color:var(--danger);border:1px solid var(--danger-border)}
  .notice-message,.scan-notice{background:var(--surface-green);color:var(--green-ink);border:1px solid var(--pastel-green)}
  .scan-notice{margin:0 0 22px}
  .approval-person{border:1px solid var(--border);background:var(--surface-green);display:flex;align-items:center;gap:14px;padding:20px;text-align:left;border-radius:18px;margin:0 0 16px;border-color:var(--pastel-green)}
  .member-icon{background:var(--pastel-green);width:43px;height:43px;border-radius:50%;display:grid;place-items:center;font-size:18px;color:var(--green-ink)}
  .approval-person>div{display:flex;flex-direction:column;gap:8px}
  .field-caption{font-size:8px;letter-spacing:1.4px;color:var(--text-muted)}
  .approval-person strong{font-size:16px;font-weight:700;color:var(--ink);overflow-wrap:anywhere}
  .approval-warning{font-size:12px;line-height:1.8;color:var(--text-muted);margin:23px 0}
  .status-line{font-size:12px;color:var(--text-muted);margin:25px 0}
  .text-button{border:0;background:none;color:var(--rose-ink);font-size:11px;margin-top:14px}
  .success-symbol{display:grid;place-items:center;font-size:32px;width:62px;height:62px;margin:0 auto 24px;border:1px solid var(--border);color:var(--green-ink);background:var(--pastel-green);border-radius:50%}
  .username-text{overflow-wrap:anywhere}

  @media(max-width:600px){.auth-shell{padding:0 23px}
  .auth-topbar{height:80px}
  .brand{font-size:19px;gap:8px}
  .brand-symbol{width:29px;height:33px;font-size:18px}
  .quiet-label{display:none}
  .auth-main{padding:42px 0;min-height:calc(100dvh - 154px)}
  .auth-card{max-width:360px}
  h1{font-size:43px;letter-spacing:-1.8px}
  .description{font-size:12px}
  .auth-footer{font-size:9px;padding:20px 0 24px}
  .auth-footnote{margin-top:30px;padding-top:22px}
  .qr-wrap{width:250px;height:250px}
  .qr-wrap img{width:250px;height:250px}
  .eyebrow{font-size:8px}
  .verification{max-width:250px}
  }
</style>
