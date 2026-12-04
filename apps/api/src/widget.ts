import { Hono } from 'hono';
import type { Identity } from '@little/shared/api';
import { buildWidgetSummary } from '@little/shared/widget';
import { loadDayState } from './day';
import { requireAuth } from './security';
import type { AppEnv } from './types';
import { loadWalletState } from './wallet';

// eslint-disable-next-line functional/prefer-immutable-types -- Retain the native Hono router instance to register authenticated widget summary endpoints.
export const widget = new Hono<AppEnv>();
// eslint-disable-next-line functional/no-expression-statements -- Require an authenticated session on all widget summary endpoints.
widget.use('*', requireAuth);

// eslint-disable-next-line functional/no-expression-statements, functional/prefer-immutable-types -- Register the combined elastic day timeline and allowance wallet summary endpoint for native widgets.
widget.get('/summary', async c => {
  const identity: Readonly<{ user: Readonly<Identity['user']>; family: Identity['family'] }> = c.get('identity');
  const [dayState, walletState] = await Promise.all([
    loadDayState(c.env.DB, identity.user, c.req.query('tz')),
    loadWalletState(c.env.DB, identity.family.id),
  ]);
  return c.json(buildWidgetSummary({
    familyName: identity.family.name,
    dayState,
    walletState,
    nowMs: Date.now(),
  }));
});
