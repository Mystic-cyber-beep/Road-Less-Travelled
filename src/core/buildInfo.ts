// The version people see, in one place: Profile, support messages and the CI check all use it.
export function buildLabel(info: { version?: string | null; build?: number | string | null; commit?: string | null }): string {
  const v = info.version || '1.0';
  const parts = [`Version ${v}`];
  const b = typeof info.build === 'number' || typeof info.build === 'string' ? info.build : null;
  if (b && !String(v).endsWith(`.${b}`)) parts.push(`build ${b}`);
  if (info.commit) parts.push(String(info.commit).slice(0, 7));
  return parts.join(' · ');
}

/** Human-readable version for a CI build number: the release file is named the same way. */
export const versionFor = (build: number) => `1.0.${build}`;
