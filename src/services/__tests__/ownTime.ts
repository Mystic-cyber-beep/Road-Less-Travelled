/** For tests that look for pauses: the time this test's own work has taken, in ms. What else the computer is busy with doesn't count, as it would by the clock on the wall. */
export const cpu = () => { const u = ((process as any).threadCpuUsage ?? process.cpuUsage).call(process); return (u.user + u.system) / 1000; };
let last = 0;
/** Call it when something else has just been waited for (the database: on a phone that is not the app's own time), and it isn't counted. */
export const notOurs = () => { last = cpu(); };
/** The longest unbroken work while `job` ran, and all of it. */
export async function longest(job: () => Promise<unknown>): Promise<{ most: number; all: number }> {
  let most = 0; const from = cpu(); last = from;
  const look = () => { const n = cpu(); most = Math.max(most, n - last); last = n; }, t = setInterval(look, 1);
  try { await job(); look(); } finally { clearInterval(t); }
  return { most, all: cpu() - from };
}
