import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { kvGet, kvSet, uuid } from '../data/db';
import { cleanJpeg, fromBase64, toBase64 } from '../core/jpeg';
import { mondayOf } from '../core/workReport';
import { dayAt } from '../core/tripTime';
import { Answers, FormPage, formCsv, formFits, formHtml, formName, formPdf } from '../core/workFormPage';
import { FORM_RULES, Opened, StartKey, WorkForm, formFile, formText, newForm, openForm, payKey, tidy } from '../core/workForm';
import { DIR, Review, clearCopies, isReady, review } from './workReport';

/**
 * Timesheet forms on this phone: the ones set up here and the ones opened from a file. Forms and what was typed in
 * their boxes stay in this phone's own store. Nothing here talks to a server: a form, and a filled-in timesheet, each
 * leave only as a file, through the phone's share sheet.
 */
export interface KeptForm { form: WorkForm; /** set up on this phone, so it can be changed here */ mine?: boolean }
interface Kept { forms: KeptForm[]; answers: Record<string, Answers> }
const KEY = 'work:forms', EMPTY: Kept = { forms: [], answers: {} };
let queue: Promise<unknown> = Promise.resolve();
const change = (f: (k: Kept) => Kept) => { const next = queue.then(async () => kvSet(KEY, f({ ...EMPTY, ...(await kvGet<Kept>(KEY, EMPTY)) }))); queue = next.catch(() => {}); return next; };
export const keptForms = async (): Promise<Kept> => { await queue; return { ...EMPTY, ...(await kvGet<Kept>(KEY, EMPTY)) }; };
export const keptForm = async (id: string) => (await keptForms()).forms.find((x) => x.form.id === id) ?? null;

export const saveForm = (form: WorkForm) => change((k) => ({ ...k, forms: k.forms.some((x) => x.form.id === form.id) ? k.forms.map((x) => (x.form.id === form.id ? { ...x, form: tidy(form) } : x)) : [{ form: tidy(form), mine: true }, ...k.forms] }));
export const removeForm = (id: string) => change((k) => ({ forms: k.forms.filter((x) => x.form.id !== id), answers: Object.fromEntries(Object.entries(k.answers).filter(([i]) => i !== id)) }));
export const saveAnswers = (id: string, a: Answers) => change((k) => ({ ...k, answers: { ...k.answers, [id]: a } }));
export const isFull = (k: Kept) => k.forms.length >= FORM_RULES.kept;
export async function startForm(start: StartKey, tz: string): Promise<WorkForm> {
  const f = newForm(start, uuid(), mondayOf(dayAt(Date.now(), tz)));
  await saveForm(f);
  return f;
}

/** A form that came as text. The same one again takes the old one's place; one set up here is never written over. */
export async function addForm(text: string): Promise<Opened & { again?: boolean }> {
  const r = openForm(text);
  if (!r.ok) return r;
  const k = await keptForms(), had = k.forms.find((x) => x.form.id === r.form.id);
  if (!had && isFull(k)) return { ok: false, why: `You have ${FORM_RULES.kept} forms already. Remove one you don’t use first.` };
  const form = had?.mine ? { ...r.form, id: uuid() } : r.form;
  if (had?.mine && isFull(k)) return { ok: false, why: 'That’s a form you set up on this phone. It’s here already.' };
  await change((x) => ({ ...x, forms: had && !had.mine ? x.forms.map((y) => (y.form.id === form.id ? { form } : y)) : [{ form }, ...x.forms] }));
  return { ok: true, form, again: !!had && !had.mine };
}
/** They choose the file in the phone's own picker, which shows us that one file only. Null: changed their mind. */
export async function openFormFile(): Promise<(Opened & { again?: boolean }) | null> {
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  const r = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', 'application/octet-stream'] });
  if (r.canceled) return null;
  // its size first: a big file is never read into memory
  if ((r.result.size ?? 0) > FORM_RULES.file * 4) return { ok: false, why: 'This file is too big to be a timesheet form.' };
  return addForm(await r.result.text());
}

async function out(name: string, text: string, mimeType: string, UTI: string, dialogTitle: string): Promise<'shared' | 'unavailable'> {
  if (!(await Sharing.isAvailableAsync())) return 'unavailable';
  await clearCopies();
  await FileSystem.makeDirectoryAsync(DIR, { intermediates: true });
  await FileSystem.writeAsStringAsync(`${DIR}${name}`, text);
  await Sharing.shareAsync(`${DIR}${name}`, { mimeType, UTI, dialogTitle });
  return 'shared';
}
export const shareForm = (f: WorkForm) => out(`timesheet-form-${f.business.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'business'}.json`, formFile(f), 'application/json', 'public.json', 'Share this form');

/** The worker's report for this form's own pay period. */
export const payReview = (f: WorkForm, key?: string | null, near?: number) => review('week', key, { near, keyOf: payKey(f.period) });
export type PageFormat = 'page' | 'csv';
/** Only what they have just read: if the trips, the hours or the form changed since, nothing is made. */
export async function sharePage(seen: { r: Review; form: WorkForm; page: FormPage }, format: PageFormat): Promise<'shared' | 'changed' | 'unavailable'> {
  const now = await payReview(seen.form, seen.r.period.key), form = (await keptForm(seen.form.id))?.form;
  if (!now || now.period.key !== seen.r.period.key || !isReady(now.report) || JSON.stringify(now.report) !== JSON.stringify(seen.r.report) || JSON.stringify(form) !== JSON.stringify(seen.form)) return 'changed';
  const name = formName(seen.page, seen.r.period.key.slice(5, 15));
  if (format === 'csv') return out(`${name}.csv`, formCsv(seen.page), 'text/csv', 'public.comma-separated-values-text', 'Your timesheet');
  return formFits(seen.page) ? out(`${name}.pdf`, formPdf(seen.page), 'application/pdf', 'com.adobe.pdf', 'Your timesheet') : out(`${name}.html`, formHtml(seen.page), 'text/html', 'public.html', 'Your timesheet');
}

/** A photo or picture they choose, made small and plain: no place, no camera, nothing but the picture. Null: changed their mind. */
export async function pickLogo(): Promise<string | null> {
  const { discardWorking, pickPicture } = require('./profilePicture') as typeof import('./profilePicture'), w = await pickPicture();
  if (!w) return null;
  try {
    const { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
    const side = FORM_RULES.logoSide;
    for (const [size, compress] of [[side, 0.85], [side, 0.6], [320, 0.6], [200, 0.5]]) {
      const ctx = ImageManipulator.manipulate(w.uri);
      if (Math.max(w.width, w.height) > size) ctx.resize(w.width >= w.height ? { width: size } : { height: size });
      const made = await (await ctx.renderAsync()).saveAsync({ compress, format: SaveFormat.JPEG, base64: true });
      await FileSystem.deleteAsync(made.uri, { idempotent: true }).catch(() => {});
      const bytes = fromBase64((made.base64 ?? '').replace(/\s/g, '')), j = bytes && cleanJpeg(bytes, side);
      if (j && j.bytes.length <= FORM_RULES.logoBytes) return toBase64(j.bytes);
    }
    throw new Error('logo_too_big');
  } finally { await discardWorking(w); }
}

/** For the backup file: forms and what was typed in their boxes. */
export const formsForExport = async () => { const k = await keptForms(); return k.forms.length ? k : null; };
/** From a backup file: through the same door as any other form, and never over one that is here. */
export async function restoreForms(data: unknown) {
  const d = data as Partial<Kept> | null, list = Array.isArray(d?.forms) ? d!.forms.slice(0, FORM_RULES.kept) : [];
  for (const x of list) {
    const raw = x?.form as WorkForm | undefined;
    if (!raw || typeof raw !== 'object') continue;
    // one still being set up may have no name yet
    const draft = x.mine === true && raw.business === '', r = openForm(formText({ ...raw, ...(draft ? { business: 'x' } : {}) }));
    if (!r.ok) continue;
    const form = draft ? { ...r.form, business: '' } : r.form, told = (d!.answers as Record<string, unknown> | undefined)?.[form.id];
    const answers = Object.fromEntries(Object.entries(told && typeof told === 'object' ? told : {}).slice(0, 40).filter(([k, v]) => k.length <= FORM_RULES.box + 5 && (typeof v === 'boolean' || typeof v === 'string')).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, FORM_RULES.answer) : v])) as Answers;
    await change((k) => (k.forms.some((y) => y.form.id === form.id) || isFull(k) ? k : { forms: [...k.forms, { form, ...(x.mine === true ? { mine: true } : {}) }], answers: { ...k.answers, [form.id]: answers } }));
  }
}
