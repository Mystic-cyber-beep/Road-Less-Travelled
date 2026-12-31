import { CONTACT } from './gems';

/**
 * Does a note look as if it names somebody, or says where they live? Only ever a nudge to look again: it can miss a
 * name and it can be wrong, so it never blocks anything, never changes what was typed, and stays on this phone.
 */
const NAMES = new Set(('aaron abdul adam ahmed aisha alan alex alice ali alison amanda amy andrew angela ann anna anne anthony arthur barbara barry ben betty beverley bob brenda brian bruce carol caroline catherine charles charlotte chloe chris christine colin craig daniel dave david dawn deborah debbie denise dennis diane donna doris dorothy doug edith edward eileen elaine elizabeth ella ellen emily emma eric ethan evelyn fatima fiona frank fred gary geoff george gerald gloria gordon graham greg hannah harold harry hassan heather helen henry ian irene isabella jacob james jan jane janet jason jean jeff jennifer jenny jeremy jessica jim joan joe john jordan joseph joshua joyce judith judy julia julie karen kate kathleen keith kelly ken kevin kim kylie larry laura lauren leanne lee leo liam linda lisa liz lorraine louise lucas lucy luke lyn lynette malcolm margaret maria marie marilyn martin mary matthew maureen megan mia michael michelle mike mohamed mohammed monica nancy natalie nathan neil nguyen nicole nina noah norma olivia oliver oscar pam pamela patricia patrick paul pauline peter philip phil phyllis priya rachel ralph raymond rebecca richard rita robert robyn rodney roger ron ronald rosemary ross roy russell ruth ryan sally sam samantha samuel sandra sarah scott sean sharon shane sheila shirley simon sophie stephanie stephen steve steven stuart sue susan suzanne sylvia tanya terry thelma theresa thomas tim timothy tina tom tony tracey tracy trevor valerie vera veronica vicki victoria vincent virginia walter wayne wendy william yvonne zoe').split(' '));
/** Capitals that aren't people: days, months, and words that belong to roads, places and work. */
const FINE = new Set(('i i’m i’ll i’ve i’d ok gps am pm km monday tuesday wednesday thursday friday saturday sunday mon tue wed thu fri sat sun january february march april may june july august september october november december jan feb mar apr jun jul aug sep sept oct nov dec christmas easter anzac australia adelaide sydney melbourne brisbane perth hobart darwin canberra').split(' '));
const PLACE = new Set(('road rd street st avenue ave highway hwy freeway fwy expressway terrace tce drive dr lane way bridge tunnel airport hospital station depot centre center beach hills hill river creek park mall plaza library port north south east west mount mt lake island bay valley gardens school university shops council bunnings coles woolworths aldi officeworks ikea').split(' '));
const TITLE = /\b(?:mr|mrs|ms|miss|mx|dr|nurse|uncle|aunty|auntie)\.? ([\p{L}][\p{L}’'-]+)/giu;

/** The words that look like a name, a phone number, an email or a street address, in the order they were typed. */
export function nameHints(text: string | null | undefined): string[] {
  if (!text?.trim()) return [];
  const out: string[] = [], add = (s: string) => { const x = s.trim().replace(/[’']s?$/, ''); if (x && !out.some((o) => o.toLowerCase().includes(x.toLowerCase()))) out.push(x); };
  for (const r of CONTACT) { const m = r.exec(text); if (m) add(m[0]); }
  for (const m of text.matchAll(TITLE)) add(m[0]);
  for (const line of text.split(/[\n.!?]+/)) {
    const words = line.match(/[\p{L}][\p{L}’'-]*/gu) ?? [];
    let run: string[] = [];
    const end = () => { if (run.length) add(run.join(' ')); run = []; };
    words.forEach((w, i) => {
      const low = w.toLowerCase(), bare = low.replace(/[’']s?$/, ''), capital = /^\p{Lu}/u.test(w) && !/^\p{Lu}{2,}$/u.test(w);
      const place = [words[i + 1], words[i + 2], w, words[i - 1]].some((x) => x && /^\p{Lu}/u.test(x) && PLACE.has(x.toLowerCase()));
      const known = NAMES.has(bare), start = i === 0;
      if (place || FINE.has(bare) || FINE.has(low)) end();
      else if (known || (capital && !start) || (capital && start && (/[’']s$/.test(low) && !/^(it|that|there|here|what|let|who|he|she)[’']s$/.test(low)))) run.push(w);
      else end();
    });
    end();
  }
  return out.slice(0, 4);
}

export function nameWarning(text: string | null | undefined): string | null {
  const h = nameHints(text);
  return h.length ? `${h.map((x) => `“${x}”`).join(', ')} looks like it could say who somebody is or where they live. Take it out unless they’ve said it’s fine.` : null;
}
