/**
 * How far up the road the lights have got, 0 to 1, asked at every picture drawn. They keep their own time: held up by something
 * else on the phone they wait where they were and carry on from that lamp, so none is ever jumped over. The moment in the dark before them waits in the same way.
 */
const DARK = 700, MOST = 250;
export function lightClock(long: number) {
  let was: number | null = null, gone = 0, k = 0, most = 0;
  return {
    at: (t: number): number => {
      if (was != null) gone += Math.min(MOST, Math.max(0, t - was));
      was = t;
      const x = Math.min(1, Math.max(0, (gone - DARK) / long)), to = x < 0.5 ? 2 * x * x : 1 - (2 - 2 * x) ** 2 / 2;
      most = Math.max(most, to - k);
      return (k = to);
    },
    /** the most of the road that ever lit between two pictures */
    leap: () => most,
  };
}
