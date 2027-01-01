// Daily wins: who has won Today's challenge most often. Days are moved along by setting the browser's date.
import { chromium } from 'playwright';
import path from 'path';
import { startMock } from './mock-firestore.mjs';
const url = 'file://' + path.resolve('test.html');
const mock = await startMock();
const browser = await chromium.launch({ executablePath: process.env.FX_CHROMIUM || '/opt/pw-browsers/chromium' });
const errors = [], assert = (c, m) => { if (!c) errors.push('ASSERT ' + m); }, eq = (a, b, m) => assert(a === b, `${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
const setDay = (p, day, time = '12:00:00') => p.clock.setFixedTime(new Date(`${day}T${time}`));
async function device(label, cloud, day, width = 390) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, deviceScaleFactor: 2 }), p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`pageerror(${label}) ${e.message}`));
  if (cloud) await p.addInitScript(cfg => { window.FX_CLOUD = cfg; }, { projectId: 'demo', apiKey: 'test-key', base: mock.base });
  await setDay(p, day); await p.goto(url); await p.waitForTimeout(250);
  return p;
}
const st = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__fx.state)));
const txt = (p, sel = '#app') => p.textContent(sel);
const settle = async p => { await p.waitForFunction(() => !window.__fx.cloudState.busy, null, { timeout: 20000 }); await p.waitForTimeout(60); };
const sync = async p => { await p.evaluate(() => window.__fx.cloudSync()); await settle(p); };
const join = async (p, code) => { await p.click('[data-act=family]'); await p.fill('#fx-code', code); await p.click('#fx-join-btn'); await p.waitForSelector('#fx-code-shown'); await settle(p); await p.click('[data-act=back]'); };
const enter = async (p, name) => { await p.fill('#fx-name', name); await p.click('#fx-setup [type=submit]'); await p.waitForFunction(() => window.__fx.state.screen === 'rules' || !!document.querySelector('#fx-claim'), null, { timeout: 15000 }); };
const pickFlag = async (p, right) => { const s = await st(p); const i = right ? s.q.options.indexOf(s.q.a2) : s.q.options.findIndex(o => o !== s.q.a2 && !s.q.out.includes(o)); await p.locator('#fx-panel .fx-opt').nth(i).click(); };
const pickBonus = async (p, right) => { const s = await st(p); await p.locator('#fx-panel .fx-opt').nth(right ? s.q.bonus.answer : (s.q.bonus.answer + 1) % 4).click(); };
async function daily(p, miss = 0) {
  await p.click('[data-act=opt][data-k=mode][data-v=daily]'); await p.click('[data-act=play]');
  for (let k = 1; k <= 10; k++) {
    if ((await st(p)).q.phase === 'wager') await p.click('[data-act=wager][data-v="0"]');
    await pickFlag(p, k !== miss);
    if (k !== miss) { await p.click('[data-act=bonus]'); await pickBonus(p, true); }
    await p.click('[data-act=next]');
  }
  await settle(p); return (await st(p)).score;
}
const wins = (p, span) => p.evaluate(s => window.__fx.winsTable(s).map(e => `${e.place} ${e.name} ${e.wins}/${e.played}`).join(' | '), span);
const overflow = async (p, label) => { const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); if (o.sw > o.iw) errors.push(`overflow at ${label}: ${o.sw}>${o.iw}`); };
const openWins = async p => { await p.click('[data-act=board]'); await p.click('[data-act=tab][data-v=wins]'); };
const row = (name, score, t) => ({ name, avatar: '🦊', score, streak: 0, clock: false, perfect: false, t });

// ---- 1. one device, no family: the day's top score becomes a win once the day is over
const L = await device('L', false, '2026-10-14');
eq(await L.evaluate(() => new Date().toDateString()), 'Wed Oct 14 2026', 'the test controls the date');
await enter(L, 'Alex'); const aScore = await daily(L); eq(aScore, 1680, 'Alex plays a perfect challenge');
await L.click('[data-act=change-player]'); await enter(L, 'Robin'); const rScore = await daily(L, 3); assert(rScore < aScore, 'Robin scores less');
await L.click('[data-act=board]'); eq(await L.locator('[data-act=tab]').count(), 4, 'four tables to choose from');
await L.click('[data-act=tab][data-v=wins]'); eq(await L.locator('#fx-wins .fx-hrow:not(.empty)').count(), 0, 'no wins while the day is still running');
assert((await txt(L, '#fx-wins-foot')).includes('No finished days in October yet'), 'and says so'); eq(await L.locator('#fx-days').count(), 0, 'no recent winners yet');
assert((await txt(L, '.fx-band')).includes('Daily wins'), 'heading names the table'); await L.screenshot({ path: 'v1-wins-empty.png', fullPage: true }); await overflow(L, 'wins empty');

await setDay(L, '2026-10-15'); await L.reload(); await L.waitForTimeout(250);
eq(await wins(L, '2026-10'), '1 Alex 1/1 | 2 Robin 0/1', 'the next day, yesterday’s top score has a win');
eq(await L.evaluate(() => window.__fx.tableRows('daily').length), 0, 'and today’s table has started again');
await openWins(L); eq(await L.locator('#fx-wins .fx-hrow:not(.empty)').count(), 2, 'both players listed');
eq((await txt(L, '#fx-wins-foot')).trim(), 'Alex leads October with 1 win.', 'leader named'); eq(await L.locator('#fx-days .fx-day').count(), 1, 'one recent winner');
assert((await txt(L, '#fx-days')).includes('Wed 14 Oct') && (await txt(L, '#fx-days')).includes('Alex') && (await txt(L, '#fx-days')).includes('1,680'), 'with the day, the name and the score');

// ties, a day with one player, and an earlier month
await L.evaluate(rows => { const all = JSON.parse(localStorage.getItem('fx-days'));
  Object.assign(all, rows); localStorage.setItem('fx-days', JSON.stringify(all)); }, {
  '2026-10-12': [row('Alex', 900, 1), row('Robin', 900, 2)],                       // a tie: a win each
  '2026-10-13': [row('Robin', 300, 3)],                                              // alone: still a win
  '2026-09-28': [row('Casey', 1000, 4), row('Alex', 800, 5)], '2026-09-29': [row('Casey', 500, 6)], '2026-09-30': [row('Casey', 0, 7), row('Robin', 0, 8)],
  '2026-10-15': [row('Morgan', 2000, 9)], '2026-10-16': [row('Morgan', 2000, 10)] });   // today and tomorrow never count
await L.reload(); await L.waitForTimeout(250);
eq(await wins(L, '2026-10'), '1 Robin 2/3 | 1 Alex 2/2', 'October: a tie gives each a win, a lone player wins, equal wins share first place');
eq(await wins(L, '2026-09'), '1 Casey 3/3 | 2 Robin 1/1 | 3 Alex 0/1', 'September: a tie on zero still counts for both');
eq(await wins(L, 'all'), '1 Robin 3/4 | 1 Casey 3/3 | 3 Alex 2/3', 'all time adds the months together; third place follows a shared first');
await openWins(L); eq((await txt(L, '#fx-wins-foot')).trim(), 'Robin and Alex share the lead with 2 wins each.', 'shared lead worded');
eq((await txt(L, '#fx-wins-last')).trim(), 'September went to Casey with 3 wins.', 'last month’s winner stays in view');
eq(await L.locator('#fx-days .fx-day').count(), 6, 'recent winners listed'); assert((await L.locator('#fx-days .fx-day').nth(2).textContent()).includes('Alex') && (await L.locator('#fx-days .fx-day').nth(2).textContent()).includes('Robin'), 'a tied day names both');
eq((await L.locator('#fx-wins .fx-hrank').allTextContents()).join(), '1st,1st', 'equal wins show the same place');
await L.screenshot({ path: 'v2-wins-month.png', fullPage: true }); await overflow(L, 'wins month');
await L.click('[data-act=span][data-v=all]'); eq((await txt(L, '#fx-wins-foot')).trim(), 'Robin and Casey share the lead with 3 wins each.', 'all-time view');
// ranked by points: every first try adds up
eq(await L.evaluate(() => window.__fx.winsTable('2026-10', undefined, 'points').map(e => `${e.place} ${e.name} ${e.points}/${e.wins}`).join(' | ')), `1 Robin ${1200 + rScore}/2 | 2 Alex 2580/2`, 'October by points: 900 + 300 + Robin’s round, against 900 + 1,680');
eq(await L.evaluate(() => window.__fx.winsTable('all', undefined, 'points').map(e => `${e.place} ${e.name} ${e.points}`).join(' | ')), `1 Alex 3380 | 2 Robin ${1200 + rScore} | 3 Casey 1500`, 'all time by points, where wins alone would put Casey first');
await L.click('[data-act=rank][data-v=points]'); eq((await txt(L, '#fx-wins-foot')).trim(), 'Alex leads overall with 3,380 points.', 'points leader worded');
assert((await txt(L, '.fx-hhead')).includes('Points'), 'the column says Points'); assert((await txt(L, '#fx-wins .fx-hrow')).includes('2 wins'), 'each row still shows the wins');
assert((await txt(L, '#fx-wins-key')).includes('every day played counts'), 'the key explains points');
await L.screenshot({ path: 'v6-points-all.png', fullPage: true }); await overflow(L, 'points all');
await L.click('[data-act=span][data-v=month]'); eq((await txt(L, '#fx-wins-last')).trim(), 'September went to Casey with 1,500 points.', 'last month by points');
await L.click('[data-act=back]'); await L.click('[data-act=board]'); await L.click('[data-act=tab][data-v=wins]'); eq(await L.locator('[data-act=rank][data-v=points][aria-pressed=true]').count(), 1, 'the choice of ranking is remembered');
await L.click('[data-act=rank][data-v=wins]'); await L.click('[data-act=span][data-v=all]');
// the family summary of a finished day, for a group text
const day12 = await L.evaluate(() => window.__fx.dayText('2026-10-12'));
assert(day12.includes('🏆 Alex and Robin tie for the win with 900!'), 'a tied day names both winners');
assert(day12.includes('🥇 🦊 Alex 900\n🥇 🦊 Robin 900'), 'tied scores share the gold');
assert(day12.includes('📊 October points up to 12 Oct\n1. 🦊 Alex 900\n1. 🦊 Robin 900'), 'points as they stood that day');
const day14 = await L.evaluate(() => window.__fx.dayText('2026-10-14'));
assert(day14.includes('🏆 Alex wins with 1,680!') && day14.includes('🥈') && day14.includes('📊 October points so far'), 'the latest day: winner, places and points so far');
assert(day14.includes(`Robin ${(1200 + rScore).toLocaleString('en-US')}`) && day14.includes('Alex 2,580'), 'the month’s points to that day');
assert(!day14.includes('http'), 'no link when the game is not on its web address');
assert((await L.evaluate(() => window.__fx.dayText('2026-09-30'))).includes('📊 September points, final'), 'a finished month says final');
assert((await txt(L, '#fx-day-share')).includes('Wed 14 Oct'), 'the share box starts on the latest finished day');
await L.click('#fx-days [data-v="2026-10-12"]'); eq(await L.locator('#fx-days [data-v="2026-10-12"][aria-pressed=true]').count(), 1, 'tapping a day chooses it');
assert((await txt(L, '#fx-day-share')).includes('tie for the win'), 'and the share box follows'); eq((await txt(L, '#fx-share-day')).trim(), 'Mon 12 Oct', 'the chosen day is named');
await L.context().grantPermissions(['clipboard-read', 'clipboard-write']); await L.click('#fx-copy-day'); await L.waitForTimeout(300);
eq((await txt(L, '#fx-copy-day')).trim(), 'Copied', 'Copy results copies'); eq(await L.evaluate(() => navigator.clipboard.readText()), await L.evaluate(() => window.__fx.dayText('2026-10-12')), 'exactly the day’s summary');
await L.screenshot({ path: 'v7-share-day.png', fullPage: true }); await overflow(L, 'share day');
eq(await L.locator('#fx-wins-last').count(), 0, 'no last-month line on the all-time view'); eq((await L.locator('#fx-wins .fx-hrank').allTextContents()).join(), '1st,1st,3rd', 'places on the all-time view');
await L.screenshot({ path: 'v3-wins-all.png', fullPage: true }); await overflow(L, 'wins all');
// starting fresh clears the wins too
await L.click('#fx-wipe'); await L.click('#fx-wipe'); eq(await wins(L, 'all'), '', 'start fresh clears the daily wins');

// a narrow phone with long names and the larger text
const N = await device('N', false, '2026-10-15', 320);
await N.evaluate(rows => { localStorage.setItem('fx-days', JSON.stringify(rows)); localStorage.setItem('fx-text', 'true'); }, { '2026-10-13': [row('Bartholomew W', 1680, 1), row('Maximiliana Jo', 1680, 2), row('Al', 100, 3)], '2026-10-14': [row('Maximiliana Jo', 2200, 4)] });
await N.reload(); await N.waitForTimeout(250); await openWins(N); await N.screenshot({ path: 'v4-wins-narrow.png', fullPage: true }); await overflow(N, 'wins on a narrow phone with larger text');

// ---- 2. a family: the standings come from the family's days, the same on every device
const A = await device('A', true, '2026-10-20'); await join(A, 'wins-code-1');
const fid = (await A.evaluate(() => window.__fx.family())).fid;
const typed = r => ({ name: { stringValue: r.name }, avatar: { stringValue: r.avatar }, score: { integerValue: String(r.score) }, streak: { integerValue: '0' }, clock: { booleanValue: false }, perfect: { booleanValue: false }, t: { integerValue: String(r.t) } });
const put = (day, r) => mock.docs.set(`families/${fid}/days/${day}/entries/${r.name.toLowerCase()}`, { fields: typed(r), createTime: 'x', updateTime: 'x' });
put('2026-10-17', row('Alex', 1500, 11)); put('2026-10-17', row('Robin', 1200, 12)); put('2026-10-18', row('Robin', 1000, 13));
put('2026-10-19', row('Alex', 1100, 14)); put('2026-10-19', row('Robin', 1100, 15)); put('2026-10-19', row('Morgan', 400, 16));
put('2026-10-20', row('Morgan', 2300, 17));                                         // today: not counted yet
const dayGets = () => mock.log.filter(l => /^GET families\/[0-9a-f]+\/days\//.test(l) && !l.includes('/days/2026-10-20/') && !l.includes('/days/2026-10-21/')).length;
let before = dayGets(); await setDay(A, '2026-10-20', '12:06:00'); await sync(A);
eq(await wins(A, '2026-10'), '1 Robin 2/3 | 1 Alex 2/2 | 3 Morgan 0/1', 'the family’s finished days are counted');
eq(dayGets() - before, 4, 'only the days that can still change are fetched again');     // joining fetched all nine; days up to the 15th are settled
before = dayGets(); await sync(A); eq(dayGets() - before, 0, 'and not again a moment later');
await A.click('[data-act=board]'); await A.click('[data-act=tab][data-v=daily]'); assert((await txt(A)).includes('The top score at midnight wins the day'), 'today’s table says how the day is won'); await A.click('[data-act=back]');
await openWins(A); assert((await txt(A, '.fx-band')).includes('your family'), 'labelled as the family’s'); assert((await txt(A, '#fx-cloud-note')).includes('Shared with your family'), 'status line on the wins table');
await A.screenshot({ path: 'v5-wins-family.png', fullPage: true }); await A.click('[data-act=back]');
const B = await device('B', true, '2026-10-20'); await join(B, 'wins-code-1');
eq(await wins(B, 'all'), await wins(A, 'all'), 'a second device works out the same standings');
const other = await device('O', true, '2026-10-20'); await join(other, 'another-family'); eq(await wins(other, 'all'), '', 'another family sees none of it');

// a challenge played with no connection still counts once the device is back, even after midnight
const C = await device('C', true, '2026-10-20'); await join(C, 'wins-code-1');
await C.evaluate(rows => localStorage.setItem('fx-days', JSON.stringify(rows)), { '2026-10-12': [row('Casey', 2000, 20)] });      // an old result that never reached the family
mock.state.down = true; await enter(C, 'Casey'); const cScore = await daily(C); eq(cScore, 1680, 'Casey plays offline');
eq(mock.docs.has(`families/${fid}/days/2026-10-20/entries/casey`), false, 'nothing reached the family yet');
await setDay(C, '2026-10-21'); await C.reload(); await C.waitForTimeout(250); await settle(C);
mock.state.down = false; await sync(C);
eq(mock.docs.has(`families/${fid}/days/2026-10-20/entries/casey`), true, 'yesterday’s score is sent the next day');
eq(mock.plain(mock.docs.get(`families/${fid}/days/2026-10-20/entries/casey`)).score, 1680, 'with its score');
eq(mock.docs.has(`families/${fid}/days/2026-10-12/entries/casey`), false, 'a result too old to send is left alone');
assert((await wins(C, '2026-10')).includes('Morgan 1/2'), 'Morgan’s 2,300 on the 20th beats Casey’s late score');
assert((await wins(C, '2026-10')).includes('Casey 0/1'), 'in a family, only what the family holds is counted');
await setDay(A, '2026-10-21'); await A.reload(); await A.waitForTimeout(250); await settle(A);
eq(await wins(A, '2026-10'), await wins(C, '2026-10'), 'the first device agrees after the late score arrives');
// a day settled on a device is fetched again once after an update that asks for it, so a score deleted in the console disappears
mock.docs.delete(`families/${fid}/days/2026-10-17/entries/robin`);
await sync(A); assert((await wins(A, '2026-10')).includes('Robin'), 'a settled day is not normally fetched again');
await A.evaluate(f => { const k = 'fx-cloud-days@' + f, c = JSON.parse(localStorage.getItem(k)); delete c.v; c.at = 0; Object.values(c.days).forEach(d => { d.done = true; }); localStorage.setItem(k, JSON.stringify(c)); }, fid);
let refetch = dayGets(); await sync(A); assert(dayGets() - refetch >= 9, 'a copy from before the update fetches every day again: ' + (dayGets() - refetch));
eq(await A.evaluate(() => window.__fx.daysBook().get('2026-10-17').map(r => r.name).join()), 'Alex', 'and the deleted score is gone');
refetch = dayGets(); await sync(A); eq(dayGets() - refetch, 0, 'once only');
put('2026-10-17', row('Robin', 1200, 12));
// leaving: the device falls back on what it recorded itself
await C.click('[data-act=family]'); await C.click('[data-act=family-leave]'); await C.click('[data-act=family-leave]');
eq(await wins(C, 'all'), '1 Casey 2/2', 'after leaving, the device counts its own days');

// ---- 3. win streaks from 8 November: +250 at three wins in a row, +500 at five and every fifth after, +250 for breaking a streak of three or more
const S2 = await device('S2', false, '2026-11-23');
const days = {}, put2 = (day, ...rs) => { days[day] = rs; };
put2('2026-11-07', row('Alex', 900, 100), row('Robin', 100, 101));                   // before streaks count: no part of any streak
put2('2026-11-08', row('Alex', 900, 102), row('Robin', 100, 103));
put2('2026-11-09', row('Alex', 900, 104), row('Robin', 100, 105));
put2('2026-11-10', row('Alex', 900, 106), row('Robin', 100, 107));                   // Alex: three in a row, +250
put2('2026-11-11', row('Alex', 100, 108), row('Robin', 900, 109));                   // Robin wins with Alex playing: breaks it, +250
put2('2026-11-12', row('Robin', 800, 110), row('Alex', 800, 111));                   // a shared win (no times): both win, Robin 2 in a row
put2('2026-11-13', row('Robin', 900, 112), row('Alex', 100, 113));                   // Robin: three in a row (11, 12, 13), +250
put2('2026-11-14', row('Robin', 900, 114));                                           // four
put2('2026-11-15', row('Casey', 300, 115));                                            // Robin did not play: Casey breaks it, +250
put2('2026-11-16', row('Casey', 300, 116)); put2('2026-11-17', row('Casey', 300, 117)); // Casey 3 in a row on the 17th, +250
put2('2026-11-18', row('Casey', 300, 118)); put2('2026-11-19', row('Casey', 300, 119)); // Casey 5 in a row on the 19th, +500
// 20 November: nobody played, every streak ends, no one gets a breaker bonus
put2('2026-11-21', row('Robin', 500, 120)); put2('2026-11-22', row('Robin', 500, 121)); // Robin 2 in a row
await S2.evaluate(d => localStorage.setItem('fx-days', JSON.stringify(d)), days); await S2.reload(); await S2.waitForTimeout(250);
const ev = await S2.evaluate(() => { const sk = window.__fx.streaksOf(window.__fx.daysBook()); return { ev: Object.fromEntries([...sk.events].map(([d, list]) => [d, list.map(e => `${e.kind}:${e.name}:${e.n}:${e.pts}${e.of ? ':' + e.of : ''}`).join('|')])), cur: [...sk.current] }; });
eq(ev.ev['2026-11-08'], undefined, 'the 8th starts a streak'); eq(ev.ev['2026-11-09'], 'run:Alex:2:0', 'two in a row is noted, no bonus');
eq(ev.ev['2026-11-10'], 'run:Alex:3:250', 'three in a row: +250 (the 7th does not count)');
eq(ev.ev['2026-11-11'], 'break:Robin:3:250:Alex', 'beating a three-day streak: +250');
eq(ev.ev['2026-11-12'], 'run:Robin:2:0', 'a shared win counts as a win for each');
eq(ev.ev['2026-11-13'], 'run:Robin:3:250', 'Robin three in a row through a shared win'); eq(ev.ev['2026-11-14'], 'run:Robin:4:0', 'four');
eq(ev.ev['2026-11-15'], 'break:Casey:4:250:Robin', 'the streak holder not playing: the day’s winner still breaks it');
eq(ev.ev['2026-11-17'], 'run:Casey:3:250', 'Casey three'); eq(ev.ev['2026-11-18'], 'run:Casey:4:0', 'four: noted, no bonus'); eq(ev.ev['2026-11-19'], 'run:Casey:5:500', 'five: +500');
eq(ev.ev['2026-11-21'], undefined, 'after a day nobody played, no breaker bonus and streaks start again');
eq(JSON.stringify(ev.cur), JSON.stringify([['robin', 2]]), 'Robin is on a streak of two');
const nov = await S2.evaluate(() => window.__fx.winsTable('2026-11', undefined, 'points').map(e => `${e.name} ${e.points} +${e.bonus} 🔥${e.streak}`).join(' | '));
assert(nov.includes('Casey 2500 +1000 🔥0') && nov.includes('Alex 4850 +250 🔥0') && nov.includes('Robin 5400 +500 🔥2'), 'bonuses are added to the month’s points: ' + nov);
await openWins(S2); await S2.click('[data-act=rank][data-v=points]'); assert((await txt(S2, '#fx-wins')).includes('🔥2') && (await txt(S2, '#fx-wins')).includes('+1,000 bonus'), 'the standings show the streak and the bonus');
assert((await txt(S2, '#fx-streak-key')).includes('+250'), 'and explain the streak rules'); await S2.screenshot({ path: 'v8-streaks.png', fullPage: true }); await overflow(S2, 'streaks');
const t11 = await S2.evaluate(() => window.__fx.dayText('2026-11-11'));
assert(t11.includes("💥 Robin ended Alex's 3-day win streak! +250"), 'the copied results announce the break: ' + t11.split('\n').slice(3, 6).join(' / '));
const t19 = await S2.evaluate(() => window.__fx.dayText('2026-11-19')); assert(t19.includes('🔥 Casey: 5 wins in a row! +500') && t19.includes('(incl. +1,000 bonus)'), 'and a five-day streak, with the bonus in the points');
const t09 = await S2.evaluate(() => window.__fx.dayText('2026-11-09')); assert(t09.includes('🔥 Alex has won 2 in a row'), 'two in a row builds suspense');
await setDay(S2, '2026-11-25'); await S2.reload(); await S2.waitForTimeout(250);
eq(await S2.evaluate(() => [...window.__fx.streaksOf(window.__fx.daysBook()).current].length), 0, 'days nobody played end a streak, even after the last scores');
const t31 = await S2.evaluate(() => window.__fx.dayText('2026-10-14')); assert(!t31.includes('🔥') && !t31.includes('💥'), 'nothing before streaks began');

// November 2026 is not counted: the rule was announced at the end of it
const K0 = await device('K0', false, '2026-12-05'); const n0 = {}; for (let d = 1; d <= 30; d++) n0[`2026-11-${String(d).padStart(2, '0')}`] = [row('Alex', 300, 900 + d)];
await K0.evaluate(d => localStorage.setItem('fx-days', JSON.stringify(d)), n0); await K0.reload(); await K0.waitForTimeout(250); eq(await K0.evaluate(() => window.__fx.comebacks(window.__fx.daysBook()).size), 0, 'no bonus out of November');
// ---- 4. the comeback bonus: fewest points among those who played every day of the month starts the next month +1,000
const K = await device('K', false, '2026-12-31');
const nov4 = {}; for (let d = 1; d <= 31; d++) { const day = `2026-12-${String(d).padStart(2, '0')}`;
  nov4[day] = [row('Alex', 300, 1000 + d * 10), row('Robin', 200, 1001 + d * 10), row('Casey', 150, 1002 + d * 10)];
  if (d !== 12) nov4[day].push(row('Morgan', 50, 1003 + d * 10)); }                    // Morgan has the fewest points but missed a day
await K.evaluate(d => localStorage.setItem('fx-days', JSON.stringify(d)), nov4); await K.reload(); await K.waitForTimeout(250);
eq(await K.evaluate(() => window.__fx.comebacks(window.__fx.daysBook()).size), 0, 'nothing is awarded while the month is still running');
await setDay(K, '2027-01-01'); await K.reload(); await K.waitForTimeout(250);
const cb = await K.evaluate(() => [...window.__fx.comebacks(window.__fx.daysBook())].map(([m, l]) => `${m}:${l.map(c => `${c.name}+${c.pts}`).join(',')}`).join(' | '));
eq(cb, '2027-01:Casey+5000', 'Casey: the lowest of those who played all 31 days, not Morgan who missed one');
eq(await K.evaluate(() => window.__fx.winsTable('2027-01', undefined, 'points').map(e => `${e.name} ${e.points}/${e.played}`).join(' | ')), 'Casey 5000/0', 'Casey opens January on 5,000 before anyone has played');
assert(!(await K.evaluate(() => window.__fx.winsTable('2026-12', undefined, 'points').map(e => `${e.name} ${e.points}`).join(' | '))).includes('Casey 5650'), 'December’s own totals are unchanged');
await openWins(K); await K.click('[data-act=rank][data-v=points]'); assert((await txt(K, '#fx-comeback')).includes('Casey played every day last month and starts January with +5,000'), 'the standings say who has the head start');
assert((await txt(K, '#fx-comeback-key')).includes('every single day'), 'and explain the rule'); await K.screenshot({ path: 'v9-comeback.png', fullPage: true }); await overflow(K, 'comeback');
// December is played: the bonus counts in January's points, is announced with the first day's results, and all time
await K.evaluate(() => { const d = JSON.parse(localStorage.getItem('fx-days')); d['2027-01-01'] = [{ name: 'Alex', avatar: '🦊', score: 900, streak: 0, clock: false, perfect: false, t: 5000 }, { name: 'Casey', avatar: '🦊', score: 400, streak: 0, clock: false, perfect: false, t: 5001 }]; localStorage.setItem('fx-days', JSON.stringify(d)); });
await setDay(K, '2027-01-02'); await K.reload(); await K.waitForTimeout(250);
eq(await K.evaluate(() => window.__fx.winsTable('2027-01', undefined, 'points').map(e => `${e.name} ${e.points}`).join(' | ')), 'Casey 5650 | Alex 900', 'the head start counts in January (with 250 for Casey as the day’s Rising Star: 400 against a usual 150)');
const d1 = await K.evaluate(() => window.__fx.dayText('2027-01-01')); assert(d1.includes('🍀 Lucky Loser: Casey played every day in December and starts January with +5,000!') && d1.includes('Casey 5,650 (incl. +5,250 bonus)') && d1.includes('⭐ Rising Star: Casey, 250 above their usual 150! +250'), 'the first results of the month announce it: ' + d1.split('\n').slice(3, 6).join(' / '));
eq(await K.evaluate(() => window.__fx.winsTable('all', undefined, 'points').find(e => e.name === 'Casey').points), 31 * 150 + 5000 + 400 + 250, 'and in the all-time points');
// level on the fewest points: each gets it; nobody played every day: nobody does
const tie = await K.evaluate(() => { const b = new Map(); for (let d = 1; d <= 31; d++) b.set(`2026-12-${String(d).padStart(2, '0')}`, [{ name: 'Alex', score: 100, t: d }, { name: 'Robin', score: 100, t: d + 100 }, { name: 'Casey', score: 900, t: d + 200 }]); return (window.__fx.comebacks(b).get('2027-01') || []).map(c => c.name).join(); });
eq(tie, 'Alex,Robin', 'level on the fewest points, each gets the head start');
const none = await K.evaluate(() => { const b = new Map(); for (let d = 1; d <= 30; d++) b.set(`2026-12-${String(d).padStart(2, '0')}`, [{ name: 'Alex', score: 100, t: d }]); return window.__fx.comebacks(b).size; });
eq(none, 0, 'nobody played every day: no bonus');

// ---- 5. record scores: each player's best finished day, highest first, the faster time ahead when level
const recs = await K.evaluate(() => { const b = new Map([['2026-12-01', [{ name: 'Alex', score: 1930, ms: 60000, t: 1 }, { name: 'Robin', score: 2180, ms: 90000, t: 2 }]], ['2026-12-02', [{ name: 'Alex', score: 2180, ms: 70000, t: 3 }, { name: 'Robin', score: 900, ms: 50000, t: 4 }, { name: 'Casey', score: 2180, ms: 95000, t: 5 }]]]);
  return window.__fx.dayRecords(b).map(r => `${r.name} ${r.score} ${r.date.slice(8)}`).join(' | '); });
eq(recs, 'Alex 2180 02 | Robin 2180 01 | Casey 2180 02', 'one line each, the best day, the faster time first');
await openWins(K); eq(await K.locator('#fx-records li').count() > 0, true, 'the Daily wins screen lists the record scores'); assert((await txt(K, '#fx-records')).includes('2,180'), 'and says the most a day can score');
await K.screenshot({ path: 'v10-records.png', fullPage: true }); await overflow(K, 'records');

// ---- 6. Rising Star, from 1 January 2027: beat your own usual score by the most
const RS = await device('RS', false, '2027-01-05');
{ const days = {}, r = (name, score, ms) => ({ name, avatar: '🦊', score, streak: 0, clock: false, t: 1, ms });
  for (let d = 20; d <= 31; d++) { const k = `2026-12-${d}`; days[k] = [r('Alex', 2000, 60000), r('Morgan', d === 30 ? 1500 : 600, 80000), r('Casey', 1100, 70000)]; if (d >= 29) days[k].push(r('Sam', 400, 90000)); }
  days['2027-01-01'] = [r('Alex', 2180, 60000), r('Morgan', 1000, 80000), r('Casey', 1150, 70000), r('Sam', 900, 90000)];      // Alex tops the day; Morgan is 400 up on her usual 600; Sam has only three days behind him
  days['2027-01-02'] = [r('Alex', 1500, 60000), r('Casey', 1900, 70000), r('Morgan', 650, 80000)];                              // Casey wins the day (800 up, but the top scorer cannot take both); Morgan is 50 up
  days['2027-01-03'] = [r('Alex', 1900, 60000), r('Morgan', 500, 80000), r('Casey', 1000, 70000)];                              // nobody beats their usual
  days['2027-01-04'] = [r('Alex', 2100, 60000), r('Morgan', 800, 90000), r('Casey', 1300, 60000)];                              // Morgan and Casey both 200 up: Casey was faster
  await RS.evaluate(d => localStorage.setItem('fx-days', JSON.stringify(d)), days); await RS.reload(); await RS.waitForTimeout(250); }
const rise = await RS.evaluate(() => { const sk = window.__fx.streaksOf(window.__fx.daysBook()); return [...sk.events].flatMap(([d, l]) => l.filter(e => e.kind === 'rise').map(e => `${d.slice(5)} ${e.name} +${e.gain} on ${e.usual} (${e.pts})`)).join(' | '); });
eq(rise, '01-01 Morgan +400 on 600 (250) | 01-02 Morgan +50 on 600 (250) | 01-04 Casey +200 on 1100 (250)', 'the Rising Star each day: not the top scorer, not a new player, nobody on a day no one improves, the faster of two level, and nothing before January');
eq(await RS.evaluate(() => window.__fx.usualFor('Morgan')), 600, 'a usual score is the middle of the last fourteen'); eq(await RS.evaluate(() => window.__fx.usualFor('Sam')), null, 'and needs five days of play');
assert((await RS.evaluate(() => window.__fx.winsTable('2027-01', window.__fx.daysBook(), 'points').find(e => e.name === 'Morgan').points)) === 1000 + 650 + 500 + 800 + 500, 'Morgan’s January points include two Rising Star bonuses');
assert((await RS.evaluate(() => window.__fx.dayText('2027-01-01'))).includes('⭐ Rising Star: Morgan, 400 above their usual 600! +250'), 'the copied results name the Rising Star');
await openWins(RS); assert((await txt(RS, '#fx-rise-key')).includes('whoever beats their own usual score by the most wins +250'), 'the standings explain it'); eq(await RS.locator('.fx-rise').count(), 3, 'recent days name their Rising Star');
await RS.screenshot({ path: 'r2-wins.png', fullPage: true }); await overflow(RS, 'rising star');
await RS.click('[data-act=back]'); await enter(RS, 'Morgan'); assert((await txt(RS, '#fx-usual-card')).includes('Your usual score is 600'), 'the Today’s challenge card shows her usual score: ' + await txt(RS, '#fx-usual-card')); await RS.screenshot({ path: 'r1-card.png' });
await daily(RS); assert(/(above|below) your usual 600|Right on your usual 600/.test(await txt(RS, '#fx-usual')), 'after playing, the result is set against her usual: ' + await txt(RS, '#fx-usual')); await RS.screenshot({ path: 'r3-result.png' });

// where everyone stands: the month's table of stars on Daily wins, and today's race on the Today table (RS has just played the 5 January challenge as Morgan)
await RS.click('[data-act=board]').catch(() => {}); await RS.waitForTimeout(150);
{ await RS.click('[data-act=tab][data-v=wins]'); const t = await txt(RS, '#fx-rise-table');
  assert(/1st.*Morgan.*⭐ 2.*2nd.*Casey.*⭐ 1/s.test(t.replace(/\s+/g, ' ')), 'Daily wins ranks the month’s Rising Stars: ' + t.replace(/\s+/g, ' ')); assert(t.includes('starts next month with +2,500'), 'and says what the most stars wins');
  await RS.screenshot({ path: 'r5-stars.png', fullPage: true }); await overflow(RS, 'rising stars table');
  await RS.click('[data-act=tab][data-v=daily]'); const d = (await txt(RS, '#fx-rise-today')).replace(/\s+/g, ' ');
  assert(d.includes('Rising Star · today so far') && d.includes('Morgan') && d.includes('usual 600') && d.includes('Settled at midnight'), 'the Today table shows each player against their usual: ' + d);
  await RS.screenshot({ path: 'r6-today.png', fullPage: true }); await overflow(RS, 'rising star today'); }
// ---- 7. Rising Star of the Month: the most Rising Stars in a month opens the next with 2,500
eq(await RS.evaluate(() => [...window.__fx.comebacks(window.__fx.daysBook())].flatMap(([m, l]) => l.filter(c => c.kind === 'rise')).length), 0, 'nothing while January is still running');
await setDay(RS, '2027-02-01'); await RS.reload(); await RS.waitForTimeout(250);
const rm = await RS.evaluate(() => [...window.__fx.comebacks(window.__fx.daysBook())].flatMap(([m, l]) => l.filter(c => c.kind === 'rise').map(c => `${m}:${c.name}+${c.pts} (${c.stars} from ${c.from})`)).join(' | '));
eq(rm, '2027-02:Morgan+2500 (2 from 2027-01)', 'Morgan, with two Rising Stars to Casey’s one, opens February with 2,500');
eq(await RS.evaluate(() => window.__fx.winsTable('2027-02', undefined, 'points').map(e => `${e.name} ${e.points}/${e.played}`).join(' | ')), 'Morgan 2500/0', 'counted in February’s points from the first day');
await RS.evaluate(() => { const b = document.querySelector('[data-act=board]'); if (b) b.click(); }); await RS.waitForTimeout(150); if (!(await RS.locator('[data-act=tab][data-v=wins]').count())) { await RS.click('[data-act=home]').catch(() => {}); await openWins(RS); } else await RS.click('[data-act=tab][data-v=wins]');
assert((await txt(RS, '#fx-rise-month')).includes('Rising Star of the Month: Morgan earned the most Rising Stars last month (2) and starts February with +2,500'), 'the standings say so: ' + await txt(RS)); assert((await txt(RS, '#fx-rise-key')).includes('most Rising Stars in a month starts the next month with +2,500'), 'and the rule is explained');
await RS.screenshot({ path: 'r4-month.png', fullPage: true }); await overflow(RS, 'rising star of the month');

await browser.close(); mock.close();
console.log(errors.length ? errors.join('\n') : 'DAILY WINS CHECKS PASSED');
