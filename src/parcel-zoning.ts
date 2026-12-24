/**
 * @file
 * Looks up zoning codes for a given parcel feature ID based on the provided 
 * parcel and zoning GeoJSON sources.
 */

import bbox from '@turf/bbox';
import intersect from '@turf/intersect';
import { featureCollection } from '@turf/helpers';
import type { BBox, Feature, GeoJSON, MultiPolygon, Polygon } from 'geojson';

/**
 * A GeoJSON feature that is either a Polygon or MultiPolygon.
 */
type PolygonFeature = Feature<Polygon | MultiPolygon>;

/**
 * A function that takes a parcel feature ID and returns a list of zoning codes.
 */
export type ParcelZoningLookup = (featureId: string | number | undefined) => string[];

/**
 * Checks if the given feature is a polygon or multipolygon feature.
 * 
 * @param feature - The GeoJSON feature to check.
 * 
 * @returns True if the feature is a polygon or multipolygon, false otherwise.
 */
function isPolygon(feature: Feature): feature is PolygonFeature {
  return feature.geometry?.type === 'Polygon' || feature.geometry?.type === 'MultiPolygon';
}

/**
 * Checks if two bounding boxes overlap.
 * 
 * @param a - The first bounding box.
 * @param b - The second bounding box.
 * 
 * @returns True if the bounding boxes overlap, false otherwise.
 */
function boundsOverlap(a: BBox, b: BBox): boolean {
  return a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];
}

/**
 * Creates a function that returns the zoning codes for a given feature ID.
 * 
 * @param parcels - A GeoJSON feature collection of parcel polygons.
 * @param zoning - A GeoJSON feature collection of zoning polygons with a 'zone' property.
 * 
 * @returns A lookup function that returns the zoning codes for a given parcel feature ID.
 */
export function createParcelZoningLookup(parcels: GeoJSON, zoning: GeoJSON): ParcelZoningLookup {
  if (parcels.type !== 'FeatureCollection' || zoning.type !== 'FeatureCollection') {
    throw new Error('Parcel and zoning sources must be GeoJSON feature collections.');
  }

  const districts = zoning.features.filter(isPolygon).map(feature => ({
    feature,
    code: feature.properties?.zone as unknown,
    bounds: bbox(feature),
  }));

  return (featureId) => {
    // MapLibre generateId uses the original feature's index, preserving its full
    // geometry rather than the simplified or clipped geometry returned on click.
    if (typeof featureId !== 'number' || !Number.isInteger(featureId)) {
      throw new Error('Selected parcel is missing its generated feature ID.');
    }

    const parcel = parcels.features[featureId];
    if (!parcel || !isPolygon(parcel)) {
      throw new Error('Original parcel polygon is unavailable.');
    }

    const bounds = bbox(parcel);
    const codes = new Set<string>();

    for (const district of districts) {
      // Skip districts with invalid or duplicate codes.
      if (typeof district.code !== 'string' || !district.code || codes.has(district.code)) {
        continue;
      }

      // Skip districts that do not overlap the parcel's bounding box.
      if (!boundsOverlap(bounds, district.bounds)) {
        continue;
      }

      // Intersection returns null for disjoint polygons and boundary-only contact.
      if (intersect(featureCollection([parcel, district.feature]))) {
        codes.add(district.code);
      }
    }
    return [...codes].sort();
  };
}
