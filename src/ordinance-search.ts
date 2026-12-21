export {};

type HistoryMode = 'push' | 'replace';
type SearchFilters = Record<string, { any: string[] }>;

// The browser API is generated into /pagefind after Jekyll builds the site.
// Describe the subset used here without importing Pagefind's Node indexing API.
interface PagefindResultData {
  url: string;
  excerpt?: string;
}

interface PagefindEngine {
  search(query: string | null, options: { filters: SearchFilters }): Promise<{
    results: { data(): Promise<PagefindResultData> }[];
  }>;
}

function requiredElement<T extends HTMLElement>(selector: string, root: ParentNode = document): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing ordinance search element: ${selector}`);
  return element;
}

// Wait for USWDS to create the visible date fields and their ISO-valued inputs.
if (document.readyState !== 'complete') {
  await new Promise<void>(resolve => document.addEventListener('DOMContentLoaded', () => resolve(), { once: true }));
}

const container = requiredElement<HTMLDivElement>('#ordinance-search');
const form = requiredElement<HTMLFormElement>('form', container);
const input = requiredElement<HTMLInputElement>('input', form);
const status = requiredElement<HTMLParagraphElement>('#ordinance-search-status');
const results = requiredElement<HTMLUListElement>('#ordinance-search-results');
const list = requiredElement<HTMLUListElement>('#ordinance-list');
const filterControls = requiredElement<HTMLDivElement>('#ordinance-search-filters');
const dateFrom = requiredElement<HTMLInputElement>('#ordinance-date-from');
const dateThrough = requiredElement<HTMLInputElement>('#ordinance-date-through');
const clearFilters = requiredElement<HTMLButtonElement>('#ordinance-search-clear-filters');
const bundleUrl = container.dataset.bundleUrl || '';
if (!bundleUrl) throw new Error('Missing Pagefind browser bundle URL');
// Reuse the collection items rendered by Liquid for both browsing and searching.
const itemsByUrl = new Map(
  Array.from(list.querySelectorAll<HTMLLIElement>(':scope > li'), item =>
    [requiredElement<HTMLAnchorElement>('[data-ordinance-link]', item).href, item] as const)
);
let pagefind: Promise<PagefindEngine> | undefined;
let generation = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let updatingDates = false;

container.hidden = false;

function dateValue(field: HTMLInputElement): string {
  const picker = field.closest('.usa-date-picker');
  if (!picker) throw new Error('Missing ordinance date picker');
  return requiredElement<HTMLInputElement>('.usa-date-picker__internal-input', picker).value;
}

function setDateRange(from = '', through = '') {
  updatingDates = true;
  // Clear old range restrictions before restoring a different range.
  const changes: [HTMLInputElement, string][] = [[dateFrom, ''], [dateThrough, ''], [dateFrom, from], [dateThrough, through]];
  for (const [field, value] of changes) {
    const [year, month, day] = value.split('-');
    field.value = /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${month}/${day}/${year}` : '';
    field.setCustomValidity('');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }
  updatingDates = false;
}

function restoreSearchFromUrl() {
  const params = new URL(location.href).searchParams;
  input.value = params.get('query') || '';
  setDateRange(params.get('date_from') || '', params.get('date_through') || '');
  for (const checkbox of filterControls.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')) {
    const key = checkbox.dataset.filter;
    if (key) checkbox.checked = params.getAll(key).includes(checkbox.value);
  }
  if (dateFrom.value || dateThrough.value || filterControls.querySelector('input:checked')) {
    const details = filterControls.closest('details');
    if (details) details.open = true;
  }
}

function updateSearchUrl(mode: HistoryMode) {
  const url = new URL(location.href);
  for (const key of ['query', 'category', 'status', 'date_from', 'date_through']) url.searchParams.delete(key);
  if (input.value.trim()) url.searchParams.set('query', input.value.trim());
  if (dateValue(dateFrom)) url.searchParams.set('date_from', dateValue(dateFrom));
  if (dateValue(dateThrough)) url.searchParams.set('date_through', dateValue(dateThrough));
  for (const checkbox of filterControls.querySelectorAll<HTMLInputElement>('input:checked')) {
    const key = checkbox.dataset.filter;
    if (key) url.searchParams.append(key, checkbox.value);
  }
  if (url.href !== location.href) {
    history[mode === 'push' ? 'pushState' : 'replaceState'](null, '', url);
  }
}

// Pagefind returns results in relevance order. Use that order to break date ties.
function compareResults(a: HTMLLIElement, b: HTMLLIElement, query: string): number {
  const exact = (item: HTMLLIElement) => (item.dataset.ordinanceNumber ?? '').toLowerCase() === query.toLowerCase();
  return Number(exact(b)) - Number(exact(a))
    || (b.dataset.adoptedDate ?? '').localeCompare(a.dataset.adoptedDate ?? '')
    || Number(a.dataset.searchRank) - Number(b.dataset.searchRank);
}

function renderResult(data: PagefindResultData, rank: number, query: string) {
  const url = new URL(data.url, document.baseURI).href;
  const original = itemsByUrl.get(url);
  if (!original) throw new Error(`Missing collection item for ${data.url}`);

  const item = original.cloneNode(true) as HTMLLIElement;
  item.dataset.searchRank = String(rank);
  const excerpt = requiredElement<HTMLParagraphElement>('[data-search-excerpt]', item);
  // Pagefind escapes source HTML before adding its search-term marks.
  excerpt.innerHTML = data.excerpt || '';
  excerpt.hidden = !query || !data.excerpt;

  const next = Array.from(results.querySelectorAll<HTMLLIElement>(':scope > li')).find(other => compareResults(item, other, query) < 0);
  results.insertBefore(item, next || null);
}

async function search(version: number, historyMode: HistoryMode | null = 'replace') {
  const query = input.value.trim();
  const from = dateValue(dateFrom);
  const through = dateValue(dateThrough);
  if (historyMode) updateSearchUrl(historyMode);
  const filters: SearchFilters = {};
  for (const checkbox of filterControls.querySelectorAll<HTMLInputElement>('input:checked')) {
    const key = checkbox.dataset.filter;
    if (!key) continue;
    filters[key] ||= { any: [] };
    filters[key].any.push(checkbox.value);
  }
  const invalidDate = (dateFrom.value.trim() && !from) || (dateThrough.value.trim() && !through);
  const hasFilters = Object.keys(filters).length > 0 || from || through || invalidDate;
  clearFilters.hidden = !hasFilters;
  results.replaceChildren();
  if (!query && !hasFilters) {
    list.hidden = false;
    results.hidden = true;
    status.textContent = '';
    return;
  }
  status.textContent = 'Searching ordinances…';
  list.hidden = true;
  results.hidden = false;
  if (invalidDate) {
    status.textContent = 'Enter a valid adoption date.';
    return;
  }
  if (from && through && from > through) {
    status.textContent = 'Choose a Through date on or after the From date.';
    return;
  }
  if (from || through) {
    // ISO dates compare chronologically. Filter in Pagefind before loading excerpts.
    const dates = Array.from(itemsByUrl.values(), item => item.dataset.adoptedDate)
      .filter((date): date is string => !!date && (!from || date >= from) && (!through || date <= through));
    if (!dates.length) {
      status.textContent = 'No ordinances found. Try another search term or change the filters.';
      return;
    }
    filters.adopted_date = { any: [...new Set(dates)] };
  }
  try {
    pagefind ||= (import(bundleUrl) as Promise<PagefindEngine>).catch(error => {
      pagefind = undefined;
      throw error;
    });
    const engine = await pagefind;
    const response = await engine.search(query || null, { filters });
    if (version !== generation) return;
    const count = response.results.length;
    if (!count) {
      status.textContent = 'No ordinances found. Try another search term or change the filters.';
      return;
    }
    // Render each match as it loads; don't wait for every excerpt to be ready.
    await Promise.all(response.results.map(async (result, rank) => {
      const data = await result.data();
      if (version === generation) renderResult(data, rank, query);
    }));
    if (version !== generation) return;
    status.textContent = `${count} ordinance${count === 1 ? '' : 's'} found.`;
  } catch {
    if (version !== generation) return;
    // Invalidate any pending result loads before restoring the browse list.
    generation++;
    status.textContent = 'Search is temporarily unavailable. Please browse the ordinance list below.';
    list.hidden = false;
    results.hidden = true;
  }
}

input.addEventListener('input', () => {
  clearTimeout(timer);
  const version = ++generation;
  if (!input.value.trim()) search(version);
  else timer = setTimeout(() => search(version), 300);
});

form.addEventListener('submit', event => {
  event.preventDefault();
  clearTimeout(timer);
  search(++generation, 'push');
});

filterControls.addEventListener('change', () => {
  if (updatingDates) return;
  clearTimeout(timer);
  // USWDS emits changes from both inputs; let it finish synchronizing them first.
  const version = ++generation;
  timer = setTimeout(() => search(version, 'push'), 0);
});

clearFilters.addEventListener('click', () => {
  for (const checkbox of filterControls.querySelectorAll<HTMLInputElement>('input:checked')) checkbox.checked = false;
  setDateRange();
  clearTimeout(timer);
  input.focus();
  search(++generation, 'push');
});

window.addEventListener('popstate', () => {
  clearTimeout(timer);
  restoreSearchFromUrl();
  search(++generation, null);
});

restoreSearchFromUrl();
search(++generation, null);
