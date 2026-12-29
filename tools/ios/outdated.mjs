// Which of this tool's earlier profiles and certificates can go: all but the newest run's. Pure, so it can be tested.
export function outdated(profiles) {
  const ours = profiles.map((p) => ({ id: p.id, run: Number(/^RLT CI (\d+) /.exec(p.attributes?.name ?? '')?.[1]), certs: (p.relationships?.certificates?.data ?? []).map((c) => c.id) }));
  const newest = Math.max(...ours.map((p) => p.run).filter(Number.isFinite));
  const old = ours.filter((p) => p.run < newest);
  // never one that any other profile still uses
  const used = new Set(ours.filter((p) => !old.includes(p)).flatMap((p) => p.certs));
  return { profiles: old.map((p) => p.id), certs: [...new Set(old.flatMap((p) => p.certs))].filter((c) => !used.has(c)) };
}
