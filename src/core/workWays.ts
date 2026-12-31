/** How somebody works, in their words. It only decides what a report leads with: nothing recorded is ever hidden by it. */
export type WorkWay = 'drive' | 'people' | 'move' | 'mix';
export const WORK_WAYS: { key: WorkWay; label: string }[] = [
  { key: 'drive', label: 'I drive for work' },
  { key: 'people', label: 'I’m with people or at one place' },
  { key: 'move', label: 'I walk or cycle' },
  { key: 'mix', label: 'A mix' },
];
/** Kilometres and driving first for somebody who drives, or who hasn't said. Everybody else's report starts with hours. */
export const drivesForWork = (ways?: WorkWay[] | null) => !ways?.length || ways.includes('drive') || ways.includes('mix');
