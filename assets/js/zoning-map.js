import { Map, NavigationControl, ScaleControl, getVersion, setWorkerUrl } from '../vendor/maplibre-gl/maplibre-gl.mjs';

const container = document.getElementById('zoning-map');

if (container) {
  const status = document.getElementById('zoning-map-status');

  setWorkerUrl(new URL(
    `../vendor/maplibre-gl/maplibre-gl-worker.mjs?v=${getVersion()}`,
    import.meta.url,
  ).href);

  try {
    const map = new Map({
      container,
      style: 'https://vector.openstreetmap.org/styles/shortbread/colorful.json',
      center: [-90.29286464320398, 36.259966898805345],
      zoom: 13,
      minZoom: 13,
      maxZoom: 18,
      maxPitch: 0,
    });

    // Keep navigation inside the area visible in the initial zoom-12 view.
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

      map.addLayer({
        id: 'zoning-fill',
        type: 'fill',
        source: 'zoning',
        paint: {
          'fill-color': [
            'match',
            ['get', 'zone'],
            'A', '#c5dfb4',
            'R1', '#ffff99',
            'R2', '#ffd966',
            'C1', '#ff9999',
            'C2', '#e06666',
            '#cccccc'
          ],
          'fill-opacity': 0.45
        }
      }, 'slot-below-streets');

      map.addLayer({
        id: 'parcel-outline',
        type: 'line',
        source: 'clay_county_parcels',
        paint: {
          'line-color': '#999999',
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

      console.log(map.getCenter());
    });
  } catch (error) {
    status.textContent = 'The interactive map could not start. Please use a browser with WebGL support.';
    console.error('Unable to initialize the zoning map.', error);
  }
}
