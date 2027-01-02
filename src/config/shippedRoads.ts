/**
 * The road map that comes with the app (docs/ROAD_DATA_OPTIONS.md), so a first route near home needs no road server. Only
 * in a test build with directions: any other build leaves the file out altogether. The one in the repository is empty;
 * the test build puts in the real one (.github/workflows/live-test.yml), so the code isn't carrying megabytes of map.
 */
export const SHIPPED_ROADS: number | null = process.env.EXPO_PUBLIC_NAVIGATION === '1' && process.env.EXPO_PUBLIC_STORE !== '1' ? require('../../assets/roads/roads.zip') : null;
