import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { kvGet, uuid } from '../data/db';
import { changeHeld, holder } from './heldSetting';
import { cleanJpeg, fromBase64, toBase64 } from '../core/jpeg';
import { onWhite } from '../core/pngWhite';
import { mondayOf } from '../core/workReport';
import { dayAt } from '../core/tripTime';
import { Answers, FormPage, formCsv, formFits, formHtml, formName, formPdf, noteBox } from '../core/workFormPage';
import { FORM_RULES, Opened, StartKey, WorkForm, formFile, formText, newForm, openForm, payDays, payKey, tidy } from '../core/workForm';
import { DIR, Review, clearCopies, isReady, review } from './workReport';

/**
 * Work hours forms on this phone: the ones set up here and the ones opened from a file. Forms and what was typed in
 * their boxes stay in this phone's own store. Nothing here talks to a server: a form, and a filled-in one, each
 * leave only as a file, through the phone's share sheet.
 */
export interface KeptForm { form: WorkForm; /** set up on this phone, so it can be changed here */ mine?: boolean }
interface Kept { forms: KeptForm[]; answers: Record<string, Answers> }
const KEY = 'work:forms', EMPTY: Kept = { forms: [], answers: {} };
let queue: Promise<unknown> = Promise.resolve();
const change = (f: (k: Kept) => Kept, who = holder()) => { const next = changeHeld<Kept>(who, KEY, (k) => f({ ...EMPTY, ...k })); queue = next.catch(() => {}); return next; };
export const keptForms = async (): Promise<Kept> => { await queue; return { ...EMPTY, ...(await kvGet<Kept>(KEY, EMPTY)) }; };
export const keptForm = async (id: string) => (await keptForms()).forms.find((x) => x.form.id === id) ?? null;

export const saveForm = (form: WorkForm) => change((k) => ({ ...k, forms: k.forms.some((x) => x.form.id === form.id) ? k.forms.map((x) => (x.form.id === form.id ? { ...x, form: tidy(form) } : x)) : [{ form: tidy(form), mine: true }, ...k.forms] }));
export const removeForm = (id: string) => change((k) => ({ forms: k.forms.filter((x) => x.form.id !== id), answers: Object.fromEntries(Object.entries(k.answers).filter(([i]) => i !== id)) }));
export const saveAnswers = (id: string, a: Answers) => change((k) => ({ ...k, answers: { ...k.answers, [id]: a } }));
/** All journeys are being deleted: a form's note goes with a pay period that has no typed hours or client times left. */
export const forgetFormNotes = (times: { start: number }[], tz: string, who = holder()) => { const days = times.map((x) => dayAt(x.start, tz)); return change((k) => ({ ...k, answers: Object.fromEntries(Object.entries(k.answers).map(([id, a]) => {
  // by the days it was written for, which may be from before the form's pay period was changed
  const left = (box: string) => { const [from, to] = payDays(box.slice(noteBox('').length)); return days.some((d) => d >= from && d <= to); };
  return [id, Object.fromEntries(Object.entries(a).filter(([box]) => !box.startsWith(noteBox('')) || left(box)))];
})) }), who); };
/** Their hours are being deleted: so is everything typed on a form. The forms themselves stay. */
export const forgetFormWords = (who = holder()) => change((k) => ({ ...k, answers: {} }), who);
export const isFull = (k: Kept) => k.forms.length >= FORM_RULES.kept;
export async function startForm(start: StartKey, tz: string): Promise<WorkForm> {
  const f = newForm(start, uuid(), mondayOf(dayAt(Date.now(), tz)));
  await saveForm(f);
  return f;
}

/** A form that came as text. The same one again takes the old one's place; one set up here stays as it is, and there is never a second of it. */
export async function addForm(text: string): Promise<Opened & { again?: boolean }> {
  const r = openForm(text);
  if (!r.ok) return r;
  const who = holder(), k = await keptForms(), had = k.forms.find((x) => x.form.id === r.form.id);
  if (had?.mine) return { ok: false, why: 'You set this form up on this phone. It’s here already.' };
  if (!had && isFull(k)) return { ok: false, why: `You have ${FORM_RULES.kept} forms already. Remove one you don’t use first.` };
  const form = r.form;
  await change((x) => ({ ...x, forms: had ? x.forms.map((y) => (y.form.id === form.id ? { form } : y)) : [{ form }, ...x.forms] }), who);
  return { ok: true, form, again: !!had };
}
/** They choose the file in the phone's own picker, which shows us that one file only. Null: changed their mind. */
export async function openFormFile(): Promise<(Opened & { again?: boolean }) | null> {
  const { File } = require('expo-file-system') as typeof import('expo-file-system');
  const r = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', 'application/octet-stream'] });
  if (r.canceled) return null;
  // its size first: a big file is never read into memory
  if ((r.result.size ?? 0) > FORM_RULES.file * 4) return { ok: false, why: 'This file is too big to be a work hours form.' };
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
export const shareForm = (f: WorkForm) => out(`work-hours-form-${f.business.normalize('NFD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'business'}.json`, formFile(f), 'application/json', 'public.json', 'Share this form');

/** The worker's report for this form's own pay period. */
export const payReview = (f: WorkForm, key?: string | null, near?: number) => review('week', key, { near, keyOf: payKey(f.period) });
export type PageFormat = 'page' | 'csv';
/** Only what they have just read: if the trips, the hours or the form changed since, nothing is made. */
export async function sharePage(seen: { r: Review; form: WorkForm; page: FormPage }, format: PageFormat): Promise<'shared' | 'changed' | 'unavailable'> {
  const now = await payReview(seen.form, seen.r.period.key), form = (await keptForm(seen.form.id))?.form;
  if (!now || now.period.key !== seen.r.period.key || !isReady(now.report) || JSON.stringify(now.report) !== JSON.stringify(seen.r.report) || JSON.stringify(form) !== JSON.stringify(seen.form)) return 'changed';
  const name = formName(seen.page, seen.r.period.key.slice(5, 15));
  if (format === 'csv') return out(`${name}.csv`, formCsv(seen.page), 'text/csv', 'public.comma-separated-values-text', 'Your work hours');
  return formFits(seen.page) ? out(`${name}.pdf`, formPdf(seen.page), 'application/pdf', 'com.adobe.pdf', 'Your work hours') : out(`${name}.html`, formHtml(seen.page), 'text/html', 'public.html', 'Your work hours');
}

/**
 * A picture they choose, made small and plain: no place, no camera, nothing but the picture. What was see-through is
 * put on white first, because a JPEG would make it black. Null: changed their mind.
 */
export async function pickLogo(): Promise<string | null> {
  const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker'), { ImageManipulator, SaveFormat } = require('expo-image-manipulator') as typeof import('expo-image-manipulator');
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, exif: false }), a = r.canceled ? null : r.assets?.[0], temp: string[] = [];
  if (!a) return null;
  const cache = FileSystem.cacheDirectory;
  // the picker's own copy still says where the picture was taken; never the one in their gallery
  if (cache && a.uri.startsWith(cache)) temp.push(a.uri);
  const save = async (uri: string, size: number | null, o: { compress: number; format: import('expo-image-manipulator').SaveFormat }) => {
    const c = ImageManipulator.manipulate(uri); let img = await c.renderAsync();
    if (size && Math.max(img.width, img.height) > size) { c.resize(img.width >= img.height ? { width: size } : { height: size }); img = await c.renderAsync(); }
    const made = await img.saveAsync({ ...o, base64: true }); temp.push(made.uri);
    return fromBase64((made.base64 ?? '').replace(/\s/g, ''));
  };
  try {
    const side = FORM_RULES.logoSide, png = await save(a.uri, side, { compress: 1, format: SaveFormat.PNG }), white = png && onWhite(png, side);
    if (!white || !cache) throw new Error('logo_unread');
    const flat = `${cache}logo-${uuid()}.png`; temp.push(flat);
    await FileSystem.writeAsStringAsync(flat, toBase64(white), { encoding: FileSystem.EncodingType.Base64 });
    for (const [size, compress] of [[side, 0.85], [side, 0.6], [320, 0.6], [200, 0.5]]) {
      const bytes = await save(flat, size, { compress, format: SaveFormat.JPEG }), j = bytes && cleanJpeg(bytes, side);
      if (j && j.bytes.length <= FORM_RULES.logoBytes) return toBase64(j.bytes);
    }
    throw new Error('logo_too_big');
  } finally { for (const x of temp) await FileSystem.deleteAsync(x, { idempotent: true }).catch(() => {}); }
}

/** For the backup file: forms and what was typed in their boxes. */
export const formsForExport = async () => { const k = await keptForms(); return k.forms.length ? k : null; };
/** From a backup file: through the same door as any other form, and never over one that is here: what was typed on that one is filled in only where it has nothing. */
export async function restoreForms(data: unknown) {
  const who = holder();
  const d = data as Partial<Kept> | null, list = Array.isArray(d?.forms) ? d!.forms.slice(0, FORM_RULES.kept) : [];
  for (const x of list) {
    const raw = x?.form as WorkForm | undefined;
    if (!raw || typeof raw !== 'object') continue;
    // one still being set up may have no name yet
    const draft = x.mine === true && raw.business === '', r = openForm(formText({ ...raw, ...(draft ? { business: 'x' } : {}) }));
    if (!r.ok) continue;
    const form = draft ? { ...r.form, business: '' } : r.form, told = (d!.answers as Record<string, unknown> | undefined)?.[form.id];
    const answers = Object.fromEntries(Object.entries(told && typeof told === 'object' ? told : {}).slice(0, 400).filter(([k, v]) => k.length <= FORM_RULES.box + 5 && (typeof v === 'boolean' || typeof v === 'string')).map(([k, v]) => [k, typeof v === 'string' ? v.slice(0, k.startsWith('note:') ? FORM_RULES.note : FORM_RULES.answer) : v])) as Answers;
    await change((k) => (k.forms.some((y) => y.form.id === form.id) ? { ...k, answers: { ...k.answers, [form.id]: { ...answers, ...k.answers[form.id] } } } : isFull(k) ? k : { forms: [...k.forms, { form, ...(x.mine === true ? { mine: true } : {}) }], answers: { ...k.answers, [form.id]: answers } }), who);
  }
}
