/**
 * How long a first route near home takes on a phone, on real roads: from a road server, from what the phone has saved, and
 * from the roads that come with the app. Skipped unless REAL_ROADS names the roads and SHIPPED_ROADS the file made from them
 * (tools/roads/pack.ts). The phone is the one in finishBusy.test.ts: 20 times slower than this computer. What is counted is
 * this thread's own work, so other programs change nothing; the wait for a road server isn't in it.
 *   REAL_ROADS=roads.ndjson SHIPPED_ROADS=roads.zip npx jest services/__tests__/phoneSpeed
 */
import * as fs from 'node:fs';
import type { LonLat } from '../../core/geo';
import { longestStep } from '../../core/__tests__/helpers';
import { playServer } from './playServer';

process.env.EXPO_PUBLIC_NAVIGATION = '1';
jest.mock('expo-router', () => ({ router: { push: () => {} } }));
const FILES = process.env.REAL_ROADS, PACK = process.env.SHIPPED_ROADS, PHONE = 20;
const CITY: LonLat = [138.5999, -34.9285];
const TRIPS: [string, LonLat, LonLat][] = [['5 km', CITY, [138.6030, -34.8860]], ['20 km', [138.4810, -34.8385], CITY], ['60 km', CITY, [138.4637, -35.3915]]];

(FILES ? test : test.skip)('a first route, 5, 20 and 60 km', async () => {
  const server = playServer(FILES!), rows: object[] = [], ready = new Map<string, string>(); // answers made before the clock starts: a real server makes them elsewhere
  for (const [name, from, to] of TRIPS) {
    const said: any = {};
    for (const how of (process.env.SPEED_HOW ?? `server saved${PACK ? ' shipped' : ''}`).split(' ')) {
      let asked = 0;
      (globalThis as any).fetch = async (_: string, o: any) => { asked++; const text = ready.get(o.body) ?? server.answer(o.body).text; ready.set(o.body, text); return { ok: true, status: 200, headers: { get: () => null }, text: async () => text, json: async () => JSON.parse(text) }; };
      jest.resetModules(); if (how !== 'saved') require('expo-sqlite').__resetAll();
      if (PACK) (require('../shippedRoads') as any).useRoadsIn(how === 'shipped' ? PACK : null);
      const routing = require('../routing') as typeof import('../routing');
      await (require('../../data/db') as typeof import('../../data/db')).getDb();
      if (how !== 'saved') { await routing.getRoute({ from, to }); jest.resetModules(); require('expo-sqlite').__resetAll(); if (PACK) (require('../shippedRoads') as any).useRoadsIn(how === 'shipped' ? PACK : null); await (require('../../data/db') as typeof import('../../data/db')).getDb(); }
      const routing2 = require('../routing') as typeof import('../routing'); asked = 0;
      const r = await longestStep(() => routing2.getRoute({ from, to })), again = await longestStep(() => routing2.getRoute({ from: r.result.line[Math.floor(r.result.line.length / 3)], to, again: true }));
      said[how] = JSON.stringify([r.result.line, r.result.steps.map((s) => [s.turn, s.road])]);
      rows.push({ trip: name, how, km: +(r.result.distance / 1000).toFixed(1), min: Math.round(r.result.duration / 60), asked, phoneSeconds: +(r.total * PHONE / 1000).toFixed(1), longestMs: Math.round(r.longest * PHONE), againSeconds: +(again.total * PHONE / 1000).toFixed(1), againLongestMs: Math.round(again.longest * PHONE), same: said[how] === said.server, note: r.result.note });
    }
  }
  process.stdout.write(rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  if (process.env.SPEED_OUT) fs.writeFileSync(process.env.SPEED_OUT, JSON.stringify(rows, null, 1));
}, 900_000);
