/**
 * A short public web address for people who see a shared postcard, such as "example.com": printed small beside our name on the
 * picture (a picture can't be tapped). OFF (null) until there is a real public page that anybody may open. Never the test
 * download page, an invitation page or a made-up address. While it is null nothing is printed, and no space is left for it.
 */
export const PUBLIC_PAGE: string | null = null;
/** As it is printed: no "https://", no slash on the end, and nothing at all unless it is plain and short enough to type. */
export function pageWords(page: string | null = PUBLIC_PAGE): string | null {
  const s = page?.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '') ?? '';
  return /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/[\w-]{1,20})?$/i.test(s) && s.length <= 32 && !/github\.io|expo\.|\btest\b/i.test(s) ? s : null;
}
