const SHORT: [RegExp, string][] = [[/\bRd\b/g, 'Road'], [/\bAve?\b/g, 'Avenue'], [/\bHwy\b/g, 'Highway'], [/\bTce\b/g, 'Terrace'], [/\bPde\b/g, 'Parade'], [/\bMt\b/g, 'Mount']];
/** Written short, said in full; and a road number is read out letter by letter ("A 1"). */
export const forEar = (s: string): string => SHORT.reduce((x, [a, b]) => x.replace(a, b), s).replace(/\b([ABCM])(\d{1,3})\b/g, '$1 $2');
