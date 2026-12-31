/**
 * Achievements are pure functions of a stats snapshot, so they can be re-evaluated any time
 * (e.g. after restoring a backup on a new phone) and always agree with the data.
 */
import { fmtCount } from './units';
export interface StatsSnapshot {
  uniqueKm: number;
  drivenKm: number;
  uniqueRoads: number;
  unsealedKm: number;
  journeys: number;
  longestJourneyKm: number;
  nightJourneys: number;
  earlyJourneys: number;
  places: number; // distinct suburbs/towns
  states: number;
  discoveries: number;
  discoveryCategories: number;
  outback: boolean; // explored north of Port Augusta's latitude in SA or any arid zone point
  familyMembers: number;
  sharedRoads: number; // roads explored by 2+ family members
}

export interface Achievement {
  id: string;
  title: string;
  description: string;
  icon: string; // Ionicons name
  /** progress 0..1 */
  progress: (s: StatsSnapshot) => number;
}

const ratio = (v: number, goal: number) => Math.max(0, Math.min(1, v / goal));

const km = (goal: number, title: string, icon = 'speedometer'): Achievement => ({
  id: `unique_km_${goal}`,
  title,
  description: `Explore ${fmtCount(goal)} km of roads you've never driven before`,
  icon,
  progress: (s) => ratio(s.uniqueKm, goal),
});

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first_drive', title: 'First Steps', description: 'Record your first journey', icon: 'flag', progress: (s) => ratio(s.journeys, 1) },
  km(10, 'Around the Block'),
  km(50, 'Local Legend'),
  km(100, 'Century'),
  km(250, 'Long Way Round'),
  km(500, 'Trailblazer', 'compass'),
  km(1000, 'Thousand Roads', 'trophy'),
  km(2500, 'Great Southern Explorer', 'trophy'),
  km(5000, 'Legend of the Long Road', 'ribbon'),
  { id: 'roads_25', title: 'Street Collector', description: 'Explore 25 different roads', icon: 'git-branch', progress: (s) => ratio(s.uniqueRoads, 25) },
  { id: 'roads_100', title: 'Road Scholar', description: 'Explore 100 different roads', icon: 'library', progress: (s) => ratio(s.uniqueRoads, 100) },
  { id: 'roads_500', title: 'Cartographer', description: 'Explore 500 different roads', icon: 'map', progress: (s) => ratio(s.uniqueRoads, 500) },
  { id: 'gravel_1', title: 'Off the Bitumen', description: 'Drive your first kilometre of unsealed road', icon: 'trail-sign', progress: (s) => ratio(s.unsealedKm, 1) },
  { id: 'gravel_50', title: 'Dust Devil', description: 'Explore 50 km of unsealed roads and tracks', icon: 'trail-sign', progress: (s) => ratio(s.unsealedKm, 50) },
  { id: 'long_haul', title: 'Long Haul', description: 'Drive 300 km in a single journey', icon: 'car-sport', progress: (s) => ratio(s.longestJourneyKm, 300) },
  { id: 'night_owl', title: 'Night Owl', description: 'Record a journey after dark (8pm–4am)', icon: 'moon', progress: (s) => ratio(s.nightJourneys, 1) },
  { id: 'early_bird', title: 'Early Bird', description: 'Start a journey before 7am', icon: 'sunny', progress: (s) => ratio(s.earlyJourneys, 1) },
  { id: 'places_5', title: 'Town Hopper', description: 'Explore roads in 5 different suburbs or towns', icon: 'business', progress: (s) => ratio(s.places, 5) },
  { id: 'places_25', title: 'Country Rambler', description: 'Explore roads in 25 different suburbs or towns', icon: 'business', progress: (s) => ratio(s.places, 25) },
  { id: 'places_100', title: 'Know Every Town', description: 'Explore roads in 100 different suburbs or towns', icon: 'earth', progress: (s) => ratio(s.places, 100) },
  { id: 'outback', title: 'Into the Outback', description: "Explore roads in Australia's outback", icon: 'sunny-outline', progress: (s) => (s.outback ? 1 : 0) },
  { id: 'interstate', title: 'State Line', description: 'Explore roads in a second state or territory', icon: 'airplane', progress: (s) => ratio(s.states, 2) },
  { id: 'gem_1', title: 'Hidden Gem', description: 'Save your first discovery', icon: 'diamond', progress: (s) => ratio(s.discoveries, 1) },
  { id: 'gem_25', title: 'Treasure Map', description: 'Save 25 discoveries', icon: 'diamond', progress: (s) => ratio(s.discoveries, 25) },
  { id: 'gem_variety', title: 'Naturalist', description: 'Save discoveries in 5 different categories', icon: 'leaf', progress: (s) => ratio(s.discoveryCategories, 5) },
  { id: 'family', title: 'Family Expedition', description: 'Join a family group with at least 2 members', icon: 'people', progress: (s) => ratio(s.familyMembers, 2) },
  { id: 'family_roads', title: 'Same Road, Different Day', description: '10 roads explored by more than one family member', icon: 'heart', progress: (s) => ratio(s.sharedRoads, 10) },
];

export function unlocked(s: StatsSnapshot): Set<string> {
  return new Set(ACHIEVEMENTS.filter((a) => a.progress(s) >= 1).map((a) => a.id));
}

/** Port Augusta latitude: anything explored north of it in SA is outback country. */
export const OUTBACK_LAT = -32.45;
