import React, { useMemo } from 'react';
import { GeoJSONSource } from '@maplibre/maplibre-react-native';

/**
 * The map library writes a source's data out as text on every redraw, even when nothing changed.
 * Here that happens once per change. Use this instead of GeoJSONSource everywhere.
 */
export function MapSource({ data, ...rest }: React.ComponentProps<typeof GeoJSONSource>) {
  const text = useMemo(() => (typeof data === 'string' ? data : JSON.stringify(data)), [data]);
  return <GeoJSONSource {...rest} data={text} />;
}
