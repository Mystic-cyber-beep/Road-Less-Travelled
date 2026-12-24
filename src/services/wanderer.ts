import { kvSet } from '../data/db';
import { store, useApp } from '../state/store';

/**
 * Wanderer (the proposed premium plan). There is NO billing in the app: in-app purchase is not
 * built, and nothing can be charged. Test builds can switch on a free preview so the features
 * can be tried and judged before any pricing decision.
 */
export const WANDERER_PRICE = { month: 'A$4.99', year: 'A$39.99', trialDays: 7, provisional: true };

export function useWanderer(): boolean {
  return useApp((s) => s.wandererPreview);
}

export async function setWandererPreview(on: boolean) {
  store.set({ wandererPreview: on });
  await kvSet('wanderer:preview', on);
}

export type FeatureStatus = 'preview' | 'planned';
export interface WandererFeature { icon: string; title: string; text: string; status: FeatureStatus; route?: string }

/** What Wanderer adds. "preview" = built and usable in this test build; "planned" = not built. */
export const WANDERER_FEATURES: WandererFeature[] = [
  { icon: 'sparkles', title: 'Adventure Planner', text: 'Tell it how long you have and what you feel like (coast, lookouts, waterfalls, bush, a picnic). It finds real places at the right distance, favouring areas you have never explored.', status: 'preview', route: '/plan' },
  { icon: 'analytics', title: 'Exploration insights', text: 'Month-by-month adventure, everyday and work driving, new versus familiar road, your favourite day to explore, adventure streaks and the towns you explore most.', status: 'preview', route: '/insights' },
  { icon: 'images', title: 'Story recaps', text: 'Each month and year of exploring told back to you as an illustrated story: new road, why you drove, your biggest trip, your photos and the stamps you collected. Trip photos and Memories themselves are free.', status: 'preview', route: '/memories' },
  { icon: 'trophy', title: 'Custom challenges', text: 'Build your own adventures from real steps (stop at three waterfalls, walk 20 km, explore new streets) with a name, badge and time limit. Starter adventures and family challenges stay free. Challenges with friends outside your family are planned.', status: 'preview', route: '/challenge-new' },
  { icon: 'cloud-download', title: 'Offline discovery packs', text: 'When you download an area for offline use, the places worth exploring there are saved too, so Nearby and place pins work without reception.', status: 'preview', route: '/offline' },
  { icon: 'color-palette', title: 'Map themes and trip colours', text: 'Different map styles and a colour per trip.', status: 'planned' },
  { icon: 'cloud-upload', title: 'More photo backup', text: 'Generous photo storage instead of the free 100 photos.', status: 'planned' },
];

/** Free forever: the core of the app is never behind the paywall. */
export const FREE_FEATURES = [
  'Recording, manual and automatic',
  'Your explored-roads map and full history',
  'Wander mode and unfamiliar roads',
  'Nearby places, Save for later, Surprise me',
  'Discoveries with photos and notes',
  'Adventure Passport stamps',
  'Trip tags: Adventure, Everyday, Work',
  'Family sharing and both widgets',
  'Export and delete your data, always',
];
