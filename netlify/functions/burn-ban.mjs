export const CACHE_SECONDS = 15 * 60;
export const FAILURE_CACHE_SECONDS = 60;
const endpoint = new URL('https://adaesri.aad.arkansas.gov/server/rest/services/Hosted/BurnBanYesNo/FeatureServer/29/query');
endpoint.search = new URLSearchParams({
  where: "UPPER(county)='CLAY'",
  outFields: 'county,activeburnban',
  returnGeometry: 'false',
  f: 'json',
});

export function parseStatus(data) {
  // ArcGIS errors can arrive with HTTP 200. Missing or partial data must never
  // be interpreted as confirmation that no ban is active.
  if (!data || data.error || data.exceededTransferLimit || !Array.isArray(data.features) || data.features.length !== 1) {
    throw new Error('Invalid burn-ban response');
  }
  const attributes = data.features[0]?.attributes;
  if (typeof attributes?.county !== 'string' || attributes.county.toUpperCase() !== 'CLAY') {
    throw new Error('Missing Clay County status');
  }
  // The layer's coded-value domain defines 1 = Yes and 2 = No.
  if (attributes.activeburnban === '1') return 'active';
  if (attributes.activeburnban === '2') return 'inactive';
  throw new Error('Unknown burn-ban status');
}

export async function getBurnBan({ fetchImpl = fetch, now = () => new Date(), timeoutMs = 10000 } = {}) {
  let status = 'unavailable';
  try {
    const response = await fetchImpl(endpoint, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
      credentials: 'omit',
    });
    if (!response.ok) throw new Error('Burn-ban request failed');
    status = parseStatus(await response.json());
  } catch {
    // Return a briefly cached unavailable state rather than an old no-ban result.
  }

  const checkedAt = now();
  const ttl = status === 'unavailable' ? FAILURE_CACHE_SECONDS : CACHE_SECONDS;
  return Response.json({
    status,
    checked_at: checkedAt.toISOString(),
    expires_at: new Date(checkedAt.getTime() + ttl * 1000).toISOString(),
  }, {
    headers: {
      // Browsers revalidate through Netlify; its shared durable cache reduces
      // function invocations across edge nodes. Do not serve stale statuses.
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': `public, durable, max-age=${ttl}, must-revalidate`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export default async request => {
  if (request.method !== 'GET') {
    return new Response(null, {
      status: 405,
      headers: { Allow: 'GET', 'Cache-Control': 'no-store' },
    });
  }
  return getBurnBan();
};
