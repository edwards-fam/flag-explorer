// One person who played under several names: the Combine names tool makes one player of them, for every device,
// without moving or deleting anything in the database.
import { chromium } from 'playwright';
import path from 'path';
import { startMock } from './mock-firestore.mjs';
const url = 'file://' + path.resolve('test.html');
const mock = await startMock();
const browser = await chromium.launch({ executablePath: process.env.FX_CHROMIUM || '/opt/pw-browsers/chromium' });
const errors = [], assert = (c, m) => { if (!c) errors.push('ASSERT ' + m); }, eq = (a, b, m) => assert(a === b, `${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
const DAY = '2026-10-27', CODE = 'names-test';
const st = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__fx.state)));
const txt = (p, sel = '#app') => p.textContent(sel);
const settle = async p => { await p.waitForFunction(() => !window.__fx.cloudState.busy, null, { timeout: 20000 }); await p.waitForTimeout(80); };
const sync = async p => { await p.evaluate(() => window.__fx.cloudSync()); await settle(p); };
const overflow = async (p, label) => { const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); if (o.sw > o.iw) errors.push(`overflow at ${label}: ${o.sw}>${o.iw}`); };
async function device(label, seed) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`pageerror(${label}) ${e.message}`));
  await p.addInitScript(cfg => { window.FX_CLOUD = cfg; }, { projectId: 'demo', apiKey: 'test-key', base: mock.base });
  await p.clock.setFixedTime(new Date(`${DAY}T12:00:00`)); await p.goto(url); await p.waitForTimeout(200);
  await p.evaluate(seed.fn, seed.arg); await p.reload(); await p.waitForTimeout(250); await sync(p);
  return p;
}
const fid = await (async () => { const { createHash } = await import('crypto'); return createHash('sha256').update('flag-explorer/family/' + CODE).digest('hex').slice(0, 32); })();
const S = v => ({ stringValue: v }), I = v => ({ integerValue: String(v) }), L = a => ({ arrayValue: { values: a.map(S) } });
const put = (p, fields) => mock.docs.set(`families/${fid}/${p}`, { fields, createTime: 'x', updateTime: 'x' });
const score = (name, score, t, ms) => ({ name: S(name), avatar: S('🦊'), score: I(score), streak: I(0), clock: { booleanValue: false }, perfect: { booleanValue: false }, t: I(t), ms: I(ms || 60000) });
const at = (day, hm) => new Date(`${day}T${hm}:00`).getTime();
// the family as it stands: Nick has played as Nick, Saint Nick and St Nick
put('players/nick', { name: S('Nick'), avatar: S('🐻'), stamps: L(['FR', 'DE']) });
put('players/saint_nick', { name: S('Saint Nick'), avatar: S('🎅'), stamps: L(['IT']) });
put('players/st_nick', { name: S('St Nick'), avatar: S('🦌'), stamps: L(['ES']), perfect: L(['x|ES']) });
put('players/casey', { name: S('Casey'), avatar: S('🐢'), stamps: L(['JP']) });
put('days/2026-10-24/entries/saint_nick', score('Saint Nick', 1200, at('2026-10-24', '09:00')));
put('days/2026-10-24/entries/casey', score('Casey', 600, at('2026-10-24', '10:00')));
put('days/2026-10-25/entries/nick', score('Nick', 500, at('2026-10-25', '09:00')));
put('days/2026-10-25/entries/casey', score('Casey', 700, at('2026-10-25', '10:00')));
put('days/2026-10-26/entries/st_nick', score('St Nick', 900, at('2026-10-26', '08:00')));          // his first try that day
put('days/2026-10-26/entries/nick', score('Nick', 1000, at('2026-10-26', '08:30')));               // and a second, under another name
put('days/2026-10-26/entries/casey', score('Casey', 800, at('2026-10-26', '10:00')));
put(`days/${DAY}/entries/nick`, score('Nick', 400, at(DAY, '07:00')));
put(`tables/world/entries/nick_${at('2026-10-25', '11:00')}`, score('Nick', 1100, at('2026-10-25', '11:00')));

// ---- 1. another family member's device: three players before, one after
const joined = { fn: ([code, fid, who]) => { localStorage.setItem('fx-family', JSON.stringify({ code, fid })); localStorage.setItem('fx-people', JSON.stringify(who.people)); localStorage.setItem('fx-player', JSON.stringify(who.player));
  for (const [k, v] of Object.entries(who.more || {})) localStorage.setItem(k, JSON.stringify(v)); }, arg: null };
const A = await device('A', { fn: joined.fn, arg: [CODE, fid, { people: { alex: { name: 'Alex', avatar: '🦊' } }, player: { name: 'Alex', avatar: '🦊' } }] });
const wins = p => p.evaluate(() => window.__fx.winsTable('all', window.__fx.daysBook(), 'points').map(e => `${e.name} ${e.points}/${e.wins}`).join(' | '));
eq((await wins(A)).split(' | ').sort().join(' | '), 'Casey 2100/1 | Nick 1500/1 | Saint Nick 1200/1 | St Nick 900/0', 'before: three separate players');
await A.click('[data-act=family]'); await A.waitForSelector('#fx-combine-open'); await A.click('#fx-combine-open'); await settle(A);
await A.selectOption('#fx-keep', 'st_nick'); await A.locator('.fx-aka[value=nick]').check(); await A.locator('.fx-aka[value=saint_nick]').check();
await A.screenshot({ path: 'n1-combine.png', fullPage: true }); await overflow(A, 'combine');
await A.click('#fx-combine-go'); assert((await txt(A, '#fx-combine-go')).includes('Nick and Saint Nick will count as St Nick'), 'it asks once more: ' + await txt(A, '#fx-combine-go'));
assert(!mock.plain(mock.docs.get(`families/${fid}/players/st_nick`)).perfect.includes('a|nick'), 'nothing is saved on the first tap');
await A.click('#fx-combine-go'); await A.waitForSelector('#fx-combine-said'); await settle(A);
const kept = mock.plain(mock.docs.get(`families/${fid}/players/st_nick`));
assert(kept.perfect.includes('a|nick') && kept.perfect.includes('a|saint_nick') && kept.perfect.includes('x|ES'), 'the kept player’s record lists the other names, and keeps what it had: ' + kept.perfect); eq(kept.name, 'St Nick', 'its name is unchanged'); eq(kept.avatar, '🦌', 'and its picture');
assert((await txt(A, '#fx-combine-said')).includes('now count as St Nick'), 'it says so'); await A.screenshot({ path: 'n2-done.png', fullPage: true });
eq(await wins(A), 'St Nick 2600/2 | Casey 2100/1', 'after: one player. Saint Nick’s win on the 24th is his; on the 26th his first try (900, not the later 1,000) counts; the 25th is his 500');
eq(await A.evaluate(() => window.__fx.daysBook().get('2026-10-26').map(r => r.name + ' ' + r.score).sort().join()), 'Casey 800,St Nick 900', 'the first try of the day stands');
eq(await A.evaluate(() => window.__fx.tableRows('daily').map(r => r.name + ' ' + r.score).join()), 'St Nick 400', 'today’s table shows his score under the kept name');
eq(await A.evaluate(() => window.__fx.tableRows('world').map(r => r.name + ' ' + r.score).join()), 'St Nick 1100', 'and the high scores');
assert(!(await A.evaluate(() => window.__fx.dayText('2026-10-24'))).includes('Saint Nick'), 'the copied results use the kept name');
eq(mock.docs.has(`families/${fid}/days/2026-10-25/entries/nick`), true, 'nothing in the database was moved or deleted');
await A.click('[data-act=combine-close]');

// ---- 2. Nick's own phone: the three names become one, with everything they had
const N = await device('N', { fn: joined.fn, arg: [CODE, fid, { people: { nick: { name: 'Nick', avatar: '🐻' }, 'saint nick': { name: 'Saint Nick', avatar: '🎅' }, 'st nick': { name: 'St Nick', avatar: '🦌' } }, player: { name: 'Nick', avatar: '🐻' },
  more: { 'fx-passport': { nick: ['FR', 'DE', 'BR'], 'saint nick': ['IT'], 'st nick': ['ES'] }, 'fx-bests': { 'world|nick': { score: 1100, streak: 4 }, 'world|st nick': { score: 300, streak: 6 } },
    'fx-daily': { date: DAY, rows: [{ name: 'Nick', avatar: '🐻', score: 400, streak: 1, clock: false, t: at(DAY, '07:00'), ms: 60000 }] } } }] });
await sync(N);
const n = await N.evaluate(() => ({ people: Object.keys(JSON.parse(localStorage.getItem('fx-people'))).join(), stamps: JSON.parse(localStorage.getItem('fx-passport'))['st nick'].slice().sort().join(), others: Object.keys(JSON.parse(localStorage.getItem('fx-passport'))).join(),
  best: JSON.parse(localStorage.getItem('fx-bests'))['world|st nick'], last: JSON.parse(localStorage.getItem('fx-player')).name, daily: JSON.parse(localStorage.getItem('fx-daily')).rows.map(r => r.name).join(), played: !!window.__fx.playedToday('St Nick') }));
eq(n.people, 'st nick', 'his phone keeps one name'); eq(n.stamps, 'BR,DE,ES,FR,IT', 'with every stamp from the three'); eq(n.others, 'st nick', 'and no passport left under the old names');
eq(JSON.stringify(n.best), JSON.stringify({ score: 1100, streak: 6 }), 'the better of each personal best'); eq(n.last, 'St Nick', 'he will be playing as St Nick');
eq(n.daily, 'St Nick', 'today’s score is his'); eq(n.played, true, 'so he cannot play today’s challenge again under the kept name');
await sync(N);
assert(['BR', 'DE', 'ES', 'FR', 'IT'].every(a => mock.plain(mock.docs.get(`families/${fid}/players/st_nick`)).stamps.includes(a)), 'the family’s record of St Nick gets all his stamps: ' + mock.plain(mock.docs.get(`families/${fid}/players/st_nick`)).stamps);
assert(mock.plain(mock.docs.get(`families/${fid}/players/st_nick`)).perfect.includes('a|nick'), 'and still lists the names');
await N.screenshot({ path: 'n3-phone.png' }); assert(!(await txt(N)).includes('Saint Nick'), 'the old names are not offered on his phone');

await browser.close(); mock.close();
if (errors.length) { console.log(errors.join('\n')); process.exit(1); }
console.log('COMBINE NAMES CHECKS PASSED');
