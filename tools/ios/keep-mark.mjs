// Is this iPhone build one for the test phones only, with saving online on (docs/BACKUP_SWITCH_ON.md)? Then it goes no further.
//   node keep-mark.mjs archive <build number> <mark in its Info.plist, or nothing>   before an earlier archive is signed and uploaded
//   node keep-mark.mjs run <build number>                                            before a build goes to beta review
// A build's number is the number of the run that made it, and that run's name says which it is. Builds up to LAST are from before there
// was such a switch. A later one that doesn't say is refused: it can be made again. Needs GITHUB_TOKEN for "run". Changes nothing.
const LAST = 174;
const [how, number, mark] = process.argv.slice(2), stop = (m) => { console.log(`::error::${m}`); process.exit(1); };
if (!/^\d+$/.test(number || '') || !['archive', 'run'].includes(how)) stop('usage: keep-mark.mjs archive|run <build number>');
const judge = (said) => {
  if (said === 'yes') stop(`Build ${number} was made with keep_online: for the test iPhone only. Make one without it`);
  if (said === 'no' || (said === '' && Number(number) <= LAST)) return console.log(`build ${number}: not one for the test phones only`);
  stop(`Build ${number} doesn't say whether it was made with keep_online, so it goes no further. Make it again`);
};
if (how === 'archive') judge((mark ?? '').trim());
else {
  const { GITHUB_API_URL: url = 'https://api.github.com', GITHUB_REPOSITORY: repo, GITHUB_TOKEN: token } = process.env;
  let found;
  try {
    for (let page = 1; !found && page <= 50; page++) {
      const r = await fetch(`${url}/repos/${repo}/actions/workflows/ios.yml/runs?per_page=100&page=${page}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const l = (await r.json()).workflow_runs;
      found = l.find((x) => x.run_number === Number(number));
      if (!l.length || l.at(-1).run_number < Number(number)) break;
    }
  } catch (e) { stop(`GitHub didn't say how build ${number} was made (${e.message}). Nothing changed: try again`); }
  judge(/keep_online=(yes|no)$/.exec(found?.display_title ?? '')?.[1] ?? '');
}
