import React, { memo, useMemo } from 'react';
import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';

/**
 * The map library writes a source's data out as text on every redraw, even when nothing changed.
 * Here that happens once per change. Use this instead of GeoJSONSource everywhere.
 */
export function MapSource({ data, ...rest }: React.ComponentProps<typeof GeoJSONSource>) {
  const text = useMemo(() => (typeof data === 'string' ? data : JSON.stringify(data)), [data]);
  return <GeoJSONSource {...rest} data={text} />;
}

const same = (a: any, b: any): boolean => a === b || (!!a && !!b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b) && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => same(a[k], b[k])));
/** A layer worked out again only when how it looks has changed. The library does every layer over at every redraw of what it stands in, and a map that follows somebody redraws every second. */
export const SteadyLayer = memo(Layer, same) as typeof Layer;
