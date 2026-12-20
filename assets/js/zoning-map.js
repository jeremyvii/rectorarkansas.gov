import { Map, NavigationControl, ScaleControl, getVersion, setWorkerUrl } from '../vendor/maplibre-gl/maplibre-gl.mjs';
import { MaplibreLegendControl } from '../vendor/maplibre-gl-legend/maplibre-gl-legend.es.js';
import { osm, inlineSources } from '../vendor/versatiles-style/index.js';

const zoningDistricts = [
  { code: 'A', title: 'A — Agriculture', color: '#8CBF78' },
  { code: 'R1', title: 'R1 — Medium Density Residential', color: '#F5DF65' },
  { code: 'R2', title: 'R2 — High Density Residential', color: '#F0A04B' },
  { code: 'C1', title: 'C1 — Central Business District', color: '#C44855' },
  { code: 'C2', title: 'C2 — General Business', color: '#EE999F' },
  { code: 'I', title: 'I — Industrial', color: '#A48BC7' },
];

const container = document.getElementById('zoning-map');

if (container) {
  const status = document.getElementById('zoning-map-status');

  setWorkerUrl(new URL(
    `../vendor/maplibre-gl/maplibre-gl-worker.mjs?v=${getVersion()}`,
    import.meta.url,
  ).href);

  try {
    const style = osm({
      theme: 'colorful',
      urls: {
        base: 'https://tiles.versatiles.org',
      },
      colors: {
        natureWood: '#DDE2D8',
        natureAgriculture: '#F0EFE8',
        natureGrass: '#E8EBE3',
        natureWetland: '#E0E6E3',
      },
    });

    const map = new Map({
      container,
      style: await inlineSources(style),
      center: [-90.29286464320398, 36.259966898805345],
      zoom: 13,
      minZoom: 13,
      maxZoom: 18,
      maxPitch: 0,
    });

    // Keep navigation inside the area visible in the initial zoom-13 view.
    // Capture it before interaction; these geographic bounds stay fixed on resize.
    map.setMaxBounds(map.getBounds());

    map.addControl(new NavigationControl(), 'top-right');
    map.addControl(new ScaleControl({
      unit: 'imperial'
    }), 'bottom-left');

    const resizeObserver = new ResizeObserver(() => map.resize());
    resizeObserver.observe(container);
    map.on('remove', () => resizeObserver.disconnect());

    map.once('load', () => {
      map.addSource('zoning', {
        type: 'geojson',
        data: '/assets/gis/rector_zoning_districts.geojson'
      });

      map.addSource('clay_county_parcels', {
        type: 'geojson',
        data: '/assets/gis/clay_county_parcels.geojson'
      });

      map.addSource('rector_city_limits', {
        type: 'geojson',
        data: '/assets/gis/rector_city_limits.geojson'
      });

      const legendTargets = {};

      const zoningLayerIds = [];
      for (const district of zoningDistricts) {
        const id = `zoning-${district.code.toLowerCase()}`;
        map.addLayer({
          id,
          type: 'fill',
          source: 'zoning',
          filter: ['==', ['get', 'zone'], district.code],
          paint: {
            'fill-color': district.color,
            'fill-opacity': 0.6,
          },
        }, 'slot-below-streets');
        legendTargets[id] = district.title;
        zoningLayerIds.push(id);
      }

      map.addLayer({
        id: 'parcel-outline',
        type: 'line',
        source: 'clay_county_parcels',
        paint: {
          'line-color': '#858585',
          'line-width': 0.5,
          'line-dasharray': [2, 2],
        }
      }, 'slot-below-streets');

      map.addLayer({
        id: 'city-limits-outline',
        type: 'line',
        source: 'rector_city_limits',
        paint: {
          'line-color': '#000000',
          'line-width': 2,
          'line-dasharray': [2, 2],
        }
      });

      map.addLayer({
        id: 'zoning-labels',
        type: 'symbol',
        source: 'zoning',
        filter: ['in', ['get', 'zone'], ['literal', zoningDistricts.map(district => district.code)]],
        layout: {
          'symbol-placement': 'point',
          'text-field': ['get', 'zone'],
          'text-font': ['noto_sans_bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 12, 18, 18],
          'text-padding': 4,
          'text-allow-overlap': false,
        },
        paint: {
          'text-color': '#222222',
          'text-halo-color': '#ffffff',
          'text-halo-width': 1.5,
        },
      });

      // The legend toggles district fills; hide their labels at the same time.
      let labeledDistricts = zoningDistricts.map(district => district.code).join(',');
      map.on('styledata', () => {
        const visibleCodes = zoningDistricts
          .filter(district => map.getLayoutProperty(`zoning-${district.code.toLowerCase()}`, 'visibility') !== 'none')
          .map(district => district.code);
        const nextLabeledDistricts = visibleCodes.join(',');
        if (nextLabeledDistricts !== labeledDistricts) {
          labeledDistricts = nextLabeledDistricts;
          map.setFilter('zoning-labels', ['in', ['get', 'zone'], ['literal', visibleCodes]]);
        }
      });

      legendTargets['parcel-outline'] = 'Parcels';
      legendTargets['city-limits-outline'] = 'Rector city limits';
      map.addControl(new MaplibreLegendControl(legendTargets, {
        title: 'Map legend',
        showDefault: true,
        showCheckbox: true,
        groups: { 'Zoning districts': zoningLayerIds },
        collapseGroups: true,
      }), 'top-left');
    });
  } catch (error) {
    status.textContent = 'The interactive map could not start. Please use a browser with WebGL support.';
    console.error('Unable to initialize the zoning map.', error);
  }
}
