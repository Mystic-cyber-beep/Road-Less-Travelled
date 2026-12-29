import { WEB_BASE } from './links';

/** The public pages both stores ask for (source in site/rlt/). Written, not published: the owner approves first. */
export const LEGAL = {
  privacy: `${WEB_BASE}/privacy/`,
  terms: `${WEB_BASE}/terms/`,
  support: `${WEB_BASE}/support/`,
  deleteAccount: `${WEB_BASE}/delete-account/`,
} as const;
