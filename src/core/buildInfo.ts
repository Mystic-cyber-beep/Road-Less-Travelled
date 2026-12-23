// The version people see, in one place: Profile, support messages and the CI check all use it.
export function buildLabel(info: { version?: string | null; build?: number | string | null; commit?: string | null }): string {
  const v = info.version || '1.0';
  const parts = [`Version ${v}`];
  if (info.build && !String(v).endsWith(`.${info.build}`)) parts.push(`build ${info.build}`);
  if (info.commit) parts.push(String(info.commit).slice(0, 7));
  return parts.join(' · ');
}

/** Human-readable version for a CI build number: the release file is named the same way. */
export const versionFor = (build: number) => `1.0.${build}`;
