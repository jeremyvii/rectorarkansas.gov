# Rector City Website

This is the open-source codebase for the City of Rector, Arkansas website. It was built and is maintained by [Jeremy Jackson](https://github.com/jeremyvii) as a **volunteer civic project** with a focus on accessibility, simplicity, and long-term maintainability.

This website was built with the [U.S. Web Design System (USWDS)](https://designsystem.digital.gov/), and is generated using [Jekyll](https://jekyllrb.com/), a static site generator.

> This repository is **not an official government publication.** For legally binding ordinances, forms, or records, please contact City Hall directly.

## Development

### Prerequisites

- Ruby (>= 2.7 recommended)
- Bundler (`gem install bundler`)
- Node.js (for MapLibre GL JS assets, Pagefind ordinance search, and USWDS tooling)

### Install dependencies

```
bundle install
npm ci
```

### Run locally

```
npm run build
bundle exec jekyll serve --skip-initial-build
```

Then open `http://localhost:4000` in your browser.

`npm run build` type-checks and bundles the map and ordinance search, builds Jekyll,
and then generates the Pagefind index from
`site.ordinances`, including ordinance titles, details, and full text. Use this
command for production builds and deploy the complete `_site` directory,
including `_site/pagefind`. Pagefind is loaded only by the ordinance listing page,
when a visitor searches.

Netlify uses `netlify.toml` to run `npm run build` and publish `_site`. Running
only `bundle exec jekyll build` skips the Pagefind index and leaves deployed
ordinance search unavailable. The deploy log should include
`Indexed … ordinances from site.ordinances.` before publishing.

The ordinance search supports category checkboxes using
[Pagefind filters](https://pagefind.app/docs/js-api-filtering/). Values come from
ordinance `categories` front matter. Selections match any selected category,
with or without a search term.

After editing ordinances during local development, run `npm run index:ordinances`
once Jekyll has rebuilt the pages to refresh the search index. For a custom Jekyll
destination, run `node scripts/index-ordinances.mjs path/to/site` after building.

The search source is `src/ordinance-search.ts`. Rollup creates the minified
`assets/js/ordinance-search.min.js` and its source map using the shared strict
TypeScript configuration. Pagefind's generated browser engine and search data
remain lazy imports from the page's `data-bundle-url`; they are created by the
indexing step after Jekyll builds the site.

Use `npm run build:search` or `npm run watch:search` when working only on search.
Use `npm run build:assets` or `npm run watch:assets` for both TypeScript entry
points, and `npm run typecheck` to check both without emitting files. Run a
watch command alongside Jekyll during development. Generated bundles and source
maps are ignored by Git.

### Zoning map

`zoning-map.html` loads MapLibre GL JS and its page stylesheet only on the map page.
`src/zoning-map.ts` loads the basemap, zoning districts, parcels, and city
limits. The WaterGIS legend lists all six zoning districts, parcels, and city
limits with visibility toggles. District layers share the zoning source and use
filters on its `zone` property; their labels and colors are defined together in
`zoningDistricts`. The zoning group can also be toggled as a whole.

Select a parcel interior to open its parcel number, owner, address, and all
zoning districts that overlap its full original GeoJSON geometry. Turf computes
polygon intersections after a bounding-box check; boundary-only contact is
excluded and district codes are deduplicated. The lookup uses original source
data regardless of zoom, viewport, or district visibility. Original feature
indices match MapLibre's generated parcel IDs, including multi-part parcels.
The Parcels legend toggle also disables parcel selection. Missing attributes
are shown as "Not provided."

The map uses strict TypeScript and Rollup. `npm run build:map` runs the type
checker and produces `assets/js/zoning-map.min.js` and its source map. The single
minified ES module includes MapLibre, the WaterGIS legend, and MapLibre's worker
code. The worker runs from a Blob URL, so no
separate worker JavaScript file is fetched. A Content Security Policy must allow
`worker-src blob:` if one is configured.

VersaTiles runs at build time in `scripts/build-style.mjs` to generate
`assets/tiles/osm-vector/style.json`, which the browser loads separately. The map
build hook generates this file for `build:map`, `build:assets`, production
`build`, and both map-inclusive watch commands. Watch mode also rebuilds when
the generator script changes. The script creates its output directory and only
writes changed content, avoiding unnecessary Jekyll rebuilds. Generating the
style requires network access to fetch the basemap's TileJSON metadata.

Keep the generated style JSON and its generator in Git. The committed JSON
provides a reviewable snapshot; the map build regenerates it from the script's
options and installed VersaTiles version. The VersaTiles generator is a build
dependency and is not included in the browser bundle.

Rollup also copies the map stylesheets and available package licenses into the
ignored `assets/vendor/` directories. Generated JS, source maps, and vendor
assets are not committed. `npm run build` builds them before Jekyll and Pagefind;
Netlify uses that same command. TypeScript sources and build configuration are
excluded from the generated site. The basemap and GIS data remain separate
network resources, and the browser must support WebGL.

For map development, run `npm run watch:map` alongside Jekyll to rebuild the
bundle after TypeScript changes. Watch mode also checks types and refuses to
emit a bundle with type errors. Run `npm run typecheck:map` for a standalone
check. Page CSS remains in `assets/css/zoning-map.css`.

## Search and sharing metadata

The default layout uses page titles and descriptions for canonical and Open Graph
metadata. Ordinance sharing descriptions fall back to `short_title`. The default
sharing image is configured with `social_image` and `social_image_alt` in
`_config.yml`; pages can override both values in front matter.

The build generates `/sitemap.xml` for HTML pages and published collections and
references it from `/robots.txt`. Pages with `sitemap: false` or `noindex: true`
are excluded, including pages inheriting `noindex` from a layout. The 404 page
is excluded. Restart a running Jekyll server after changing configuration or plugins.

## Ordinance editorial conventions

The repository-maintained [transcribe-ordinance skill](.agents/skills/transcribe-ordinance/SKILL.md)
documents the PDF import, transcription, and verification workflow. Contributors
can use it in Codex or adapt it for similar projects. Per-ordinance metadata
records completed checks and unresolved review items.

Website transcriptions use sentence case for text printed in all capitals in the
source, including headings, recitals, and approval statements. Preserve proper
names, acronyms, defined terms, zoning codes, and section or subsection labels.
Capitalization changes do not change source wording, punctuation, or numbering.
Keep archived PDFs unchanged so readers can compare the original documents.

Choose ordered-list markers to match the source document, independently of
nesting depth. Add a Kramdown attribute line immediately after each Markdown
list, using `{: .ordinance-list-upper-alpha}`, `{: .ordinance-list-decimal}`,
`{: .ordinance-list-lower-alpha}`, or `{: .ordinance-list-lower-roman}`. Indent
the attribute line to match its list. For raw HTML, use the same name in the
`<ol>` element's `class` attribute. Use `ordinance-list-none` when items already
include their source labels in the text. Preserve `start` and `value` attributes
for lists with continued or irregular numbering. These classes are defined in
`sass/_uswds-theme-custom-styles.scss`; rebuild the stylesheet with
`npx gulp compile` after changing their definitions.

Ordinance front matter uses quoted strings for ordinance identifiers (including
amendment and repeal references) and ISO dates. Page numbers, counts, and
spreadsheet row numbers remain integers; unknown values remain `null`. Use two
spaces for each indentation level, indented block lists, double-quoted strings,
and blank lines between metadata groups. Keep the same group order: layout and
instrument type; titles and identifier; dates; source; transcription;
legislative history; officials; ordinance relationships; categories. Preserve existing
metadata values and verification findings when making formatting changes.

Do not assign legal status labels to ordinances or publish legal status filters
or badges. Preserve legislative history, including amendment and repeal
references and their supporting evidence, separately from transcription review
status. Store legislative evidence under `legislative_history.history` and
follow-up actions under `legislative_history.action`.

### Ordinance categories

Use the following subject categories in ordinance front matter. The listing,
category badges, and search filters all use these values directly. Keep values
lowercase and alphabetize each ordinance's category list. Assign more than one
category when the ordinance substantively covers more than one subject.

| Category | Scope |
| --- | --- |
| animal control | Dangerous animals, livestock, and animal keeping. |
| building and construction | Building permits, construction standards, energy codes, and floodplain construction. |
| business and franchises | Business licenses and cable, internet, and electric franchises, including franchise amendments. |
| cemeteries | Cemetery operation and oversight. |
| city government | Boards and commissions, authorized city business, officials' compensation, and retirement. |
| courts and public safety | Court fines and their collection, prisoner costs, and juvenile curfews. |
| elections | Election calls, ballot measures, referendum petitions, and elected terms. |
| fire protection | Fire codes, burning restrictions, fireworks, fire equipment, and fire-service rates. |
| housing | The housing authority and public housing. |
| library | Public library operation and oversight. |
| parks and recreation | Park management, recreation commissions, and recreation facilities. |
| planning and zoning | Planning bodies, subdivision rules, zoning, rezoning, land use, and floodplain development. |
| property maintenance and nuisances | Noise, abandoned or inoperable vehicles, overgrown lots, refuse, smoke, and unsafe-structure cleanup. |
| public health and sanitation | Mosquito control, sanitary conditions, and waste collection. |
| streets and traffic | Street naming and addressing, dedications, street and alley vacations, driving rules, and roadway obstructions. |
| taxes and finance | Budgets, loans, bonds, taxes, franchise revenue, and officials' salaries. |
| water and sewer | Municipal water and sewer services, rates, deposits, and related financing. |

These groups consolidate the former planning/zoning, streets/traffic,
water/sewer, budget/finance/taxes, business/franchise/utilities, and
health/public-health/sanitation labels. Housing and library remain distinct
because they identify separate city services, even with few records.

Choose categories from the operative subject, rather than a generic safety
statement, penalty, fee, or property reference. Service charges belong with the
service: water rates under water and sewer, permit fees under building and
construction, and mosquito fees under public health and sanitation. Reserve
taxes and finance for measures substantively about city revenue, expenditure,
budgets, or borrowing; do not add it merely because a service has a fee.

Use property maintenance and nuisances for junk-vehicle storage, rather than
streets and traffic. Use planning and zoning for residential RV use, rather than
parks and recreation. Cross-list governing boards under city government and
their service, and election ordinances under elections and their substantive
topic. Apply the same subject categories to amendments when they address the
same topic as the original ordinance. Categories are editorial navigation aids
and do not establish an ordinance's legal status.
