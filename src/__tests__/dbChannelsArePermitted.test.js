import fs from 'fs';
import path from 'path';

const { methodForChannel, DB_METHODS } = require('../../public/db-permissions.js');

/**
 * Every database channel the app can reach must be listed in db-permissions.js.
 *
 * The permission table is fail-closed on purpose: a channel it does not name
 * resolves to no method and is refused with a 403. That is the right default,
 * but it makes an omission completely silent — the feature simply returns
 * nothing, and only the console says why.
 *
 * That is exactly what happened to the payment breakdown. `getPaymentBreakdown`
 * had a database function, an IPC handler in main.js and an entry in preload.js,
 * but was never added to the table, so every call was refused and the "How
 * payments came in" panel on the Reports screen stayed empty. Nobody noticed
 * because an empty breakdown renders as no panel at all.
 *
 * These read the real files rather than a copy, so wiring up a new database
 * function and forgetting the permission fails here instead of in the clinic.
 */

const readSource = (file) =>
  fs.readFileSync(path.join(__dirname, '..', '..', 'public', file), 'utf8');

/** Every db-* channel main.js registers a handler for. */
const registeredChannels = () => {
  const main = readSource('main.js');
  const found = new Set();
  for (const m of main.matchAll(/handle(?:Read|Write)\(\s*'(db-[^']+)'/g)) found.add(m[1]);
  for (const m of main.matchAll(/ipcMain\.handle\(\s*'(db-[^']+)'/g)) found.add(m[1]);
  return [...found];
};

/** Every db-* channel preload.js lets the renderer invoke. */
const exposedChannels = () => {
  const preload = readSource('preload.js');
  const found = new Set();
  for (const m of preload.matchAll(/ipcRenderer\.invoke\(\s*'(db-[^']+)'/g)) found.add(m[1]);
  return [...found];
};

describe('database channels and the permission table', () => {
  it('finds the handlers, so a broken regex cannot pass this file silently', () => {
    expect(registeredChannels().length).toBeGreaterThan(150);
    expect(exposedChannels().length).toBeGreaterThan(150);
    expect(Object.keys(DB_METHODS).length).toBeGreaterThan(150);
  });

  it('names every registered channel, or that channel is refused for everyone', () => {
    const orphans = registeredChannels().filter((channel) => !methodForChannel(channel));

    expect(orphans).toEqual([]);
  });

  it('has a handler behind every channel the renderer can invoke', () => {
    const registered = new Set(registeredChannels());
    const dangling = exposedChannels().filter((channel) => !registered.has(channel));

    expect(dangling).toEqual([]);
  });

  it('gives the payment breakdown back to the roles that can open Reports', () => {
    // The regression itself. Receptionist has no Reports screen, so gating it
    // on view_reports costs nothing and matches getInsurerTotals beside it.
    expect(methodForChannel('db-get-payment-breakdown')).toBe('getPaymentBreakdown');
    expect(DB_METHODS.getPaymentBreakdown).toEqual({ perm: 'view_reports' });
  });
});
