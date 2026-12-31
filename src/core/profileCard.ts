import { Day, JourneyRow } from './journeyDays';
import { groupByDay } from './lifeMapped';

/** The day whose postcard is on Profile: the latest one with a photo of theirs, or simply the latest. Never one still being recorded or worked out. */
export function profileCard(rows: JourneyRow[]): Day | null {
  const days = (groupByDay(rows) as Day[]).filter((d) => d.items.every((j) => j.status === 'complete'));
  return days.find((d) => d.items.some((j) => j.photos?.includes('"local"'))) ?? days[0] ?? null;
}
