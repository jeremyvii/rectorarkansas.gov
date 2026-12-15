import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import handler, { getBurnBan } from '../netlify/functions/burn-ban.mjs';

const checkedAt = new Date('2026-12-15T18:00:00Z');
const feature = (code, county = 'Clay') => ({ features: [{ attributes: { county, activeburnban: code } }] });
const cases = [
  ['active', feature('1'), 'active'],
  ['inactive', feature('2'), 'inactive'],
  ['unknown code', feature('0'), 'unavailable'],
  ['null status', feature(null), 'unavailable'],
  ['array status', feature(['2']), 'unavailable'],
  ['wrong county', feature('2', 'Other'), 'unavailable'],
  ['missing county', feature('2', null), 'unavailable'],
  ['null response', null, 'unavailable'],
  ['missing features', {}, 'unavailable'],
  ['empty features', { features: [] }, 'unavailable'],
  ['duplicate features', { features: [...feature('1').features, ...feature('2').features] }, 'unavailable'],
  ['partial response', { ...feature('2'), exceededTransferLimit: true }, 'unavailable'],
  ['ArcGIS error', { error: { code: 500 } }, 'unavailable'],
  ['HTTP error', null, 'unavailable', 'http'],
  ['network failure', null, 'unavailable', 'network'],
  ['invalid JSON', null, 'unavailable', 'json'],
  ['timeout', null, 'unavailable', 'timeout'],
];

for (const [name, data, expected, failure] of cases) {
  let requestedUrl;
  let requestedOptions;
  const response = await getBurnBan({
    now: () => checkedAt,
    timeoutMs: 5,
    fetchImpl: async (url, options) => {
      requestedUrl = url;
      requestedOptions = options;
      if (failure === 'network') throw new Error('Offline');
      if (failure === 'timeout') {
        return new Promise((resolve, reject) => {
          const keepAlive = setTimeout(resolve, 1000);
          options.signal.addEventListener('abort', () => {
            clearTimeout(keepAlive);
            reject(options.signal.reason);
          });
        });
      }
      return {
        ok: failure !== 'http',
        json: async () => {
          if (failure === 'json') throw new SyntaxError('Invalid JSON');
          return data;
        },
      };
    },
  });
  assert.equal(requestedUrl.searchParams.get('where'), "UPPER(county)='CLAY'");
  assert.equal(requestedUrl.searchParams.get('outFields'), 'county,activeburnban');
  assert.equal(requestedOptions.cache, 'no-store');
  assert.equal(response.status, 200);
  const result = await response.json();
  const ttl = expected === 'unavailable' ? 60 : 900;
  assert.equal(result.status, expected, name);
  assert.equal(result.checked_at, checkedAt.toISOString(), name);
  assert.equal(Date.parse(result.expires_at) - checkedAt.getTime(), ttl * 1000, name);
  assert.equal(response.headers.get('Netlify-CDN-Cache-Control'), `public, durable, max-age=${ttl}, must-revalidate`);
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=0, must-revalidate');
  assert(!('error' in result), 'Do not expose internal errors');
}

const rejected = await handler(new Request('https://example.com/.netlify/functions/burn-ban', { method: 'POST' }));
assert.equal(rejected.status, 405);
assert.equal(rejected.headers.get('Allow'), 'GET');
assert.equal(rejected.headers.get('Cache-Control'), 'no-store');

const source = await readFile(new URL('../assets/js/burn-ban.js', import.meta.url), 'utf8');
const payload = status => ({ status, checked_at: checkedAt.toISOString(), expires_at: new Date(checkedAt.getTime() + 900000).toISOString() });
async function browserTest(data, failure) {
  const nodes = new Map();
  const classes = new Set(['usa-alert', 'usa-alert--warning']);
  const banner = {
    classList: {
      remove: (...values) => values.forEach(value => classes.delete(value)),
      add: value => classes.add(value),
    },
    querySelector(selector) {
      if (!nodes.has(selector)) nodes.set(selector, {});
      return nodes.get(selector);
    },
  };
  let currentTime = checkedAt.getTime() + 300000;
  let calls = 0;
  const events = {};
  const document = {
    hidden: false,
    querySelectorAll: () => [banner],
    addEventListener: (name, callback) => { events[name] = callback; },
  };
  class TestDate extends Date {
    constructor(...args) { super(...(args.length ? args : [currentTime])); }
    static now() { return currentTime; }
  }
  await vm.runInNewContext(source, {
    document,
    window: { addEventListener: (name, callback) => { events[name] = callback; } },
    Date: TestDate, AbortController, setTimeout, clearTimeout,
    setInterval: (callback, delay) => { assert.equal(delay, 60000); events.interval = callback; },
    fetch: async (url, options) => {
      calls++;
      assert.equal(url, '/.netlify/functions/burn-ban');
      assert(!('cache' in options), 'Do not bypass Netlify caching');
      if (failure === 'network') throw new Error('Offline');
      return { ok: failure !== 'http', json: async () => data };
    },
  });
  return { nodes, classes, events, document, calls: () => calls, advance: ms => { currentTime += ms; } };
}
for (const [status, variant] of [['active', 'error'], ['inactive', 'success'], ['unavailable', 'warning']]) {
  const page = await browserTest(payload(status));
  assert(page.classes.has(`usa-alert--${variant}`));
  assert.equal(page.nodes.get('[data-burn-ban-time]').dateTime, checkedAt.toISOString(), 'Retain cached check timestamp');
  assert.match(page.nodes.get('[data-burn-ban-time]').textContent, /12:00:00 PM CST/);
  await page.events.interval();
  assert.equal(page.calls(), 1, 'Do not request while the cached result is fresh');
  page.advance(600000);
  page.document.hidden = true;
  await page.events.interval();
  assert(page.classes.has('usa-alert--warning'), 'Expire data in an open tab');
  assert.equal(page.calls(), 1, 'Hidden tabs do not poll');
  page.document.hidden = false;
  await page.events.visibilitychange();
  assert.equal(page.calls(), 2, 'Resuming a tab refreshes expired data');
  assert(page.classes.has('usa-alert--warning'), 'Reject a stale endpoint response');
}
for (const [data, failure] of [
  [null], [{ ...payload('inactive'), status: 'unknown' }],
  [{ ...payload('inactive'), expires_at: checkedAt.toISOString() }],
  [{ ...payload('inactive'), checked_at: 'invalid' }],
  [payload('inactive'), 'http'], [payload('inactive'), 'network'],
]) {
  const page = await browserTest(data, failure);
  assert(page.classes.has('usa-alert--warning'));
  assert.equal(page.nodes.get('[data-burn-ban-check-label]').textContent, 'Last check attempted:');
  await page.events.pageshow();
  assert.equal(page.calls(), 1, 'Failed endpoint requests wait one minute before retrying');
}

const include = await readFile(new URL('../_includes/burn-ban.html', import.meta.url), 'utf8');
assert.match(include, /Burn-ban status unavailable/);
assert.match(include, /Not yet checked/);
assert.match(include, /<noscript>/);
assert.match(include, /https:\/\/mip\.agri\.arkansas\.gov\/agtools\/Forestry\/Fire_Info/);
console.log(`Passed ${cases.length} upstream scenarios, cache headers, method handling, and browser status/expiry/retry checks.`);
