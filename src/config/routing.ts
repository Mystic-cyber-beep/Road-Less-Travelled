/**
 * Who works out routes for directions inside the app. Nobody, unless a build says otherwise: choosing one
 * means a contract, a price and a line in the privacy policy, so it is the owner's decision
 * (docs/NAVIGATION_FEASIBILITY.md).
 *
 * EXPO_PUBLIC_ROUTE_PROVIDER=valhalla with EXPO_PUBLIC_ROUTE_URL=https://… uses a Valhalla server we run
 * or pay for. Anything half-set or not https counts as nobody.
 */
export type RouteConfig = { kind: 'none' } | { kind: 'valhalla'; url: string; name: string };

/**
 * Free servers put up for demonstrations and testing. Never used, even if a build names one: OSRM's rules
 * say access can be withdrawn at any time and mustn't be sold or put behind a paywall
 * (github.com/Project-OSRM/osrm-backend/wiki/Api-usage-policy, read 30 Dec 2026). The terms of the two
 * openstreetmap.de servers couldn't be opened that day, so they are ruled out until someone has read them.
 */
export const DEMO_SERVERS = /(^|\.)(project-osrm\.org|openstreetmap\.(de|org)|openstreetmap\.fr)$/;

export function routeConfig(kind: string | undefined, url: string | undefined): RouteConfig {
  if (kind !== 'valhalla' || !url) return { kind: 'none' };
  const host = /^https:\/\/([a-z0-9.-]+)(?::\d+)?(?:\/[^\s?#]*)?$/i.exec(url)?.[1].toLowerCase();
  if (!host || !host.includes('.') || DEMO_SERVERS.test(host)) return { kind: 'none' };
  return { kind: 'valhalla', url: url.replace(/\/+$/, ''), name: host };
}
export const ROUTE_CONFIG = routeConfig(process.env.EXPO_PUBLIC_ROUTE_PROVIDER, process.env.EXPO_PUBLIC_ROUTE_URL);
