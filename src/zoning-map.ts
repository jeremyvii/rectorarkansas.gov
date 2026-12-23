import { Map, NavigationControl, ScaleControl, Popup, setWorkerUrl, type GeoJSONSource } from 'maplibre-gl';
import { MaplibreLegendControl } from '@watergis/maplibre-gl-legend';
import { osm, inlineSources } from '@versatiles/style';
import workerSource from 'maplibre-gl/dist/maplibre-gl-worker.mjs?raw';
import { createParcelZoningLookup, type ParcelZoningLookup } from './parcel-zoning';

interface ParcelProperties {
  parcelid?: string | number | null;
  ownername?: string | null;
  adrlabel?: string | null;
  adrnum?: string | number | null;
  predir?: string | null;
  pstrnam?: string | null;
  pstrtype?: string | null;
  psufdir?: string | null;
  adrcity?: string | null;
  adrzip5?: string | number | null;
}

interface SelectedParcel {
  properties: ParcelProperties;
  featureId?: string | number;
}

const zoningDistricts = [
  { code: 'A', title: 'A — Agriculture', color: '#8CBF78' },
  { code: 'R1', title: 'R1 — Medium Density Residential', color: '#F5DF65' },
  { code: 'R2', title: 'R2 — High Density Residential', color: '#F0A04B' },
  { code: 'C1', title: 'C1 — Central Business District', color: '#C44855' },
  { code: 'C2', title: 'C2 — General Business', color: '#EE999F' },
  { code: 'I', title: 'I — Industrial', color: '#A48BC7' },
];

const container = document.getElementById('zoning-map');

function parcelAddress(properties: ParcelProperties): string {
  const street = properties.adrlabel?.trim() || [
    Number(properties.adrnum) > 0 ? properties.adrnum : null,
    properties.predir, properties.pstrnam, properties.pstrtype, properties.psufdir,
  ].filter(Boolean).join(' ');

  if (!street) { 
    return 'Not provided';
  }

  const locality = [
    properties.adrcity, 
    Number(properties.adrzip5) > 0 ? properties.adrzip5 : null,
  ].filter(Boolean).join(' ');

  return [street.replace(/\s+/g, ' '), locality].filter(Boolean).join(', ');
}

function parcelPopupContent(properties: ParcelProperties, zoning: string): HTMLElement {
  const content = document.createElement('section');
  content.className = 'parcel-popup';

  const heading = document.createElement('h2');
  heading.textContent = 'Parcel details';

  const details = document.createElement('dl');

  const rows: [string, string | number | null | undefined][] = [
    ['Parcel number', properties.parcelid],
    ['Owner', properties.ownername],
    ['Address', parcelAddress(properties)],
    ['Zoning districts', zoning],
  ];
  for (const [label, value] of rows) {
    const term = document.createElement('dt');
    term.textContent = label;

    const description = document.createElement('dd');
    description.textContent = String(value ?? '').trim() || 'Not provided';

    details.append(term, description);
  }

  content.append(heading, details);

  return content;
}

if (container) {
  const status = document.getElementById('zoning-map-status');

  // The worker ships inside the same bundle as the map and its dependencies.
  const workerUrl = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
  setWorkerUrl(workerUrl);

  try {
    const style = osm({
      theme: 'colorful',
      urls: {
        base: 'https://tiles.versatiles.org',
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
    map.on('remove', () => {
      resizeObserver.disconnect();
      URL.revokeObjectURL(workerUrl);
    });

    map.once('load', () => {
      map.addSource('zoning', {
        type: 'geojson',
        data: '/assets/gis/rector_zoning_districts.geojson',
        attribution: '<a href="https://rectorarkansas.gov/ordinances">City of Rector</a>',
      });

      map.addSource('clay_county_parcels', {
        type: 'geojson',
        generateId: true,
        data: '/assets/gis/clay_county_parcels.geojson',
        attribution: '<a href="https://geodata.gis.arkansas.gov/">Arkansas GIS Office</a>',
      });

      map.addSource('rector_city_limits', {
        type: 'geojson',
        data: '/assets/gis/rector_city_limits.geojson',
        attribution: '<a href="https://geodata.gis.arkansas.gov/">Arkansas GIS Office</a>',
      });

      const legendTargets: Record<string, string> = {};

      const zoningLayerIds: string[] = [];
      for (const district of zoningDistricts) {
        const id = `zoning-${district.code.toLowerCase()}`;
        map.addLayer({
          id,
          type: 'fill',
          source: 'zoning',
          filter: ['==', ['get', 'zone'], district.code],
          paint: {
            'fill-color': district.color,
            'fill-opacity': [
              'interpolate', ['linear'], ['zoom'],
              13, 1,
              18, 0,
            ],
          },
        });

        map.addLayer({
          id: `${id}-outline`,
          type: 'line',
          source: 'zoning',
          filter: ['==', ['get', 'zone'], district.code],
          paint: {
            'line-color': district.color,
            'line-width': 2,
          },
        });
        legendTargets[id] = district.title;
        zoningLayerIds.push(id);
      }

      map.addLayer({
        id: 'parcel-outline',
        type: 'line',
        source: 'clay_county_parcels',
        paint: {
          'line-color': '#858585',
          'line-width': .5,
          'line-dasharray': [2, 2],
        }
      });

      // Transparent fills let users select parcel interiors.
      map.addLayer({
        id: 'parcel-hit',
        type: 'fill',
        source: 'clay_county_parcels',
        paint: { 'fill-opacity': 0 },
      });

      // Feature state selects the entire original parcel across tile boundaries.
      map.addLayer({
        id: 'parcel-active-fill',
        type: 'fill',
        source: 'clay_county_parcels',
        paint: {
          'fill-color': '#00e5ff',
          'fill-opacity': ['case', ['boolean', ['feature-state', 'selected'], false], 0.35, 0],
        },
      }, 'slot-below-symbols');
      map.addLayer({
        id: 'parcel-active-outline',
        type: 'line',
        source: 'clay_county_parcels',
        paint: {
          'line-color': '#005fcc',
          'line-width': 3,
          'line-opacity': ['case', ['boolean', ['feature-state', 'selected'], false], 1, 0],
        },
      }, 'slot-below-symbols');

      // Handle background clicks explicitly so a previous popup's click listener
      // cannot close a new selection during the same parcel-click event.
      const parcelPopup = new Popup({ maxWidth: '320px', closeOnClick: false });
      let selectedParcel: SelectedParcel | null = null;
      let zoningLookup: Promise<ParcelZoningLookup> | undefined;

      const loadZoningLookup = () => {
        if (zoningLookup) return zoningLookup;
        const parcels = map.getSource<GeoJSONSource>('clay_county_parcels');
        const zoning = map.getSource<GeoJSONSource>('zoning');
        if (!parcels || !zoning) throw new Error('Parcel or zoning source is unavailable.');
        zoningLookup = Promise.all([parcels.getData(), zoning.getData()])
          .then(([parcels, zoning]) => createParcelZoningLookup(parcels, zoning))
          .catch(error => {
            zoningLookup = undefined;
            throw error;
          });
        return zoningLookup;
      };

      map.on('click', event => {
        if (!map.queryRenderedFeatures(event.point, { layers: ['parcel-hit'] }).length) {
          parcelPopup.remove();
        }
      });

      const showParcelDetails = async () => {
        const selection = selectedParcel;
        if (!selection) return;
        try {
          const lookup = await loadZoningLookup();
          if (selectedParcel !== selection) return;
          const zoning = lookup(selection.featureId)
            .map(code => zoningDistricts.find(district => district.code === code)?.title || code)
            .join('; ') || 'No mapped zoning districts overlap this parcel';
          parcelPopup.setDOMContent(parcelPopupContent(selection.properties, zoning));
        } catch (error) {
          if (selectedParcel !== selection) return;
          parcelPopup.setDOMContent(parcelPopupContent(selection.properties, 'Zoning lookup is temporarily unavailable.'));
          console.error('Unable to determine parcel zoning.', error);
        }
      };

      map.on('click', 'parcel-hit', event => {
        const feature = event.features?.[0];
        if (!feature) { 
          return;
        }

        parcelPopup.remove();

        const { properties } = feature;
        const { lngLat } = event;

        selectedParcel = { properties, featureId: feature.id };
        if (feature.id !== undefined) {
          map.setFeatureState({ source: 'clay_county_parcels', id: feature.id }, { selected: true });
        }

        parcelPopup.setDOMContent(parcelPopupContent(properties, 'Loading zoning districts…'))
          .setLngLat(lngLat).addTo(map);
        void showParcelDetails();
      });

      parcelPopup.on('close', () => {
        if (selectedParcel?.featureId !== undefined) {
          map.setFeatureState({ source: 'clay_county_parcels', id: selectedParcel.featureId }, { selected: false });
        }
        selectedParcel = null;
      });

      map.on('mouseenter', 'parcel-hit', () => { 
        map.getCanvas().style.cursor = 'pointer'; 
      });
      map.on('mouseleave', 'parcel-hit', () => { 
        map.getCanvas().style.cursor = '';
      });

      map.addLayer({
        id: 'city-limits-outline',
        type: 'line',
        source: 'rector_city_limits',
        paint: {
          'line-color': '#000000',
          'line-width': 2,
          'line-dasharray': [2, 2],
        },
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
          'text-size': [
            'interpolate', ['linear'], ['zoom'],
            12, 12,
            15, 14,
            18, 18,
          ],
          'text-padding': [
            'interpolate', ['linear'], ['zoom'],
            12, 24,
            14, 12,
            16, 6,
            18, 4,
          ],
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
        const parcelVisibility = map.getLayoutProperty('parcel-outline', 'visibility') || 'visible';

        if (map.getLayoutProperty('parcel-hit', 'visibility') !== parcelVisibility) {
          map.setLayoutProperty('parcel-hit', 'visibility', parcelVisibility);

          if (parcelVisibility === 'none') {
            parcelPopup.remove();
            map.getCanvas().style.cursor = '';
          }
        }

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
    URL.revokeObjectURL(workerUrl);
    if (status) status.textContent = 'The interactive map could not start. Please use a browser with WebGL support.';
    console.error('Unable to initialize the zoning map.', error);
  }
}
