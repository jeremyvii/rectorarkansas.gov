(async () => {
  const banners = document.querySelectorAll('[data-burn-ban]');
  if (!banners.length) return;

  const states = {
    active: {
      variant: 'error', heading: 'Burn ban active in Clay County',
      description: 'Arkansas Forestry reports an active burn ban for Clay County. See the forestry page for current information.',
    },
    inactive: {
      variant: 'success', heading: 'No burn ban in Clay County',
      description: 'Arkansas Forestry reports no active burn ban for Clay County.',
    },
    unavailable: {
      variant: 'warning', heading: 'Burn-ban status unavailable',
      description: 'We cannot confirm the current burn-ban status for Clay County. Check the Arkansas Forestry page for current information.',
    },
  };
  let nextCheckAt = 0;
  let inFlight = false;

  function render(status, checkedAt, attempted = false) {
    const state = states[status];
    for (const banner of banners) {
      banner.classList.remove('usa-alert--warning', 'usa-alert--error', 'usa-alert--success');
      banner.classList.add(`usa-alert--${state.variant}`);
      banner.querySelector('[data-burn-ban-heading]').textContent = state.heading;
      banner.querySelector('[data-burn-ban-description]').textContent = state.description;
      if (checkedAt) {
        banner.querySelector('[data-burn-ban-check-label]').textContent = attempted ? 'Last check attempted:' : 'Last checked:';
        const time = banner.querySelector('[data-burn-ban-time]');
        time.dateTime = checkedAt.toISOString();
        time.textContent = checkedAt.toLocaleString('en-US', {
          timeZone: 'America/Chicago', dateStyle: 'medium', timeStyle: 'long',
        });
      }
    }
  }

  async function refresh() {
    if (inFlight || Date.now() < nextCheckAt) return;
    // Expire the previous status before waiting for a new response. Retain the
    // original timestamp while rechecking, including after a tab resumes.
    render('unavailable');
    if (document.hidden) return;
    inFlight = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      // A normal request allows Netlify to serve its cached response. Avoid
      // cache-busting query strings or request cache-control overrides.
      const response = await fetch('/.netlify/functions/burn-ban', { signal: controller.signal, credentials: 'omit' });
      if (!response.ok) throw new Error('Burn-ban endpoint unavailable');
      const data = await response.json();
      const checkedAt = Date.parse(data.checked_at);
      const expiresAt = Date.parse(data.expires_at);
      if (!Object.hasOwn(states, data.status) || !Number.isFinite(checkedAt) || !Number.isFinite(expiresAt)
          || checkedAt > Date.now() + 60000 || expiresAt <= Date.now() || expiresAt <= checkedAt
          || expiresAt - checkedAt > 15 * 60 * 1000) {
        throw new Error('Invalid or expired burn-ban response');
      }
      nextCheckAt = expiresAt;
      // Cached responses preserve the upstream check time, not this page load.
      render(data.status, new Date(checkedAt), data.status === 'unavailable');
    } catch {
      nextCheckAt = Date.now() + 60000;
      render('unavailable', new Date(), true);
    } finally {
      clearTimeout(timeout);
      inFlight = false;
    }
  }

  setInterval(refresh, 60000);
  window.addEventListener('pageshow', refresh);
  document.addEventListener('visibilitychange', refresh);
  await refresh();
})();
