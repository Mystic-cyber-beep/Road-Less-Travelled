/** The tab a link opens ("/", "/discoveries?q=x"), or null when it isn't one of the tabs. */
export function tabPath(link: string): string | null {
  const m = /^(?:roadlesstravelled:\/\/)?\/*((?:\(tabs\)\/)?)(journeys|discoveries|feed|profile|boards)?\/?(\?.*)?$/.exec(link);
  return m ? `/${m[2] ?? ''}${m[3] ?? ''}` : null;
}
