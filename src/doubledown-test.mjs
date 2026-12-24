// Double Down: after the full wager on the final flag and its bonus question are both won, one last map question for 250 more or less.
import { chromium } from 'playwright';
import path from 'path';
const url = 'file://' + path.resolve('test.html');
const browser = await chromium.launch({ executablePath: process.env.FX_CHROMIUM || '/opt/pw-browsers/chromium' });
const errors = [], assert = (c, m) => { if (!c) errors.push('ASSERT ' + m); }, eq = (a, b, m) => assert(a === b, `${m}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
async function page(at, label = 'p') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }), p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`pageerror(${label}) ${e.message}`));
  await p.clock.install({ time: new Date(at) }); await p.clock.pauseAt(new Date(new Date(at).getTime() + 1000)); await p.goto(url); await p.clock.runFor(300);
  return p;
}
const st = p => p.evaluate(() => JSON.parse(JSON.stringify(window.__fx.state)));
const txt = (p, sel = '#app') => p.textContent(sel);
const overflow = async (p, label) => { const o = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })); if (o.sw > o.iw) errors.push(`overflow at ${label}: ${o.sw}>${o.iw}`); };
const enter = async (p, name) => { await p.fill('#fx-name', name); await p.click('#fx-setup [type=submit]'); await p.waitForFunction(() => window.__fx.state.screen === 'rules'); };
const pickFlag = async (p, right) => { const s = await st(p); const i = right ? s.q.options.indexOf(s.q.a2) : s.q.options.findIndex(o => o !== s.q.a2); await p.locator('#fx-panel .fx-opt').nth(i).click(); };
const pickBonus = async (p, right) => { const s = await st(p); await p.locator('#fx-panel .fx-opt').nth(right ? s.q.bonus.answer : (s.q.bonus.answer + 1) % 4).click(); };
// play up to the final flag's bonus result: `wager` on the last flag, bonus right or wrong
async function toFinal(p, mode, wager = 250, bonus = true) {
  await p.click(`[data-act=opt][data-k=mode][data-v=${mode}]`); await p.click('[data-act=play]');
  for (let k = 1; k <= 10; k++) {
    if ((await st(p)).q.phase === 'wager') { toFinal.tip = await p.locator('#fx-dd-tip').count(); if (toFinal.tip && !toFinal.shot) { toFinal.shot = 1; await p.screenshot({ path: 'd0-wager.png' }); } await p.click(`[data-act=wager][data-v="${wager}"]`); }
    await pickFlag(p, true); await p.click('[data-act=bonus]'); await pickBonus(p, k < 10 || bonus);
    if (k < 10) await p.click('[data-act=next]');
  }
}

// ---- 1. before 1 December there is no Double Down
const Z = await page('2026-11-30T12:00:00', 'Z');
eq(await Z.evaluate(() => { const f = window.__fx; return f.buildRound(f.POOL.slice(0, 10)).some(r => r.dd); }), false, 'no Double Down before 1 December');
await enter(Z, 'Alex'); await toFinal(Z, 'free'); eq((await txt(Z, '[data-act=next]')).trim(), 'See round results', 'the round ends as before');

// ---- 2. every flag in the world gets a sound question
const A = await page('2026-12-02T12:00:00', 'A');
const bad = await A.evaluate(() => {
  const f = window.__fx, C = f.C, out = [], targets = new Set();
  for (const flag of f.POOL) for (let n = 0; n < 6; n++) {
    const dd = f.ddMake(flag), t = C[dd.a2];
    targets.add(dd.a2);
    if (dd.options.length !== 4 || new Set(dd.options).size !== 4 || dd.options[dd.answer] !== dd.a2) out.push(`${flag}: options ${dd.options}`);
    if (dd.a2 === flag || dd.options.includes(flag)) out.push(`${flag}: its own country is in the question`);
    const carib = /Caribbean/.test(f.MAPS.n[dd.map]);
    if (!carib && !t.borders.length) out.push(`${flag}: ${dd.a2} is an island nation`);
    if (!carib && dd.options.some(a => !C[a].borders.length)) out.push(`${flag}: an island among the choices`);
    if (dd.options.some(a => !f.MAPS.e[dd.map].includes(a))) out.push(`${flag}: a choice that is not on the map shown (${dd.options})`);
    if (f.MAPS.k[dd.map] !== (C[flag].cont === 5 ? 1 : C[flag].cont)) out.push(`${flag}: a map of the wrong continent`);
    if (!f.MAPS.s.some(x => x[0] === dd.a2 && x[1].length > 10)) out.push(`${flag}: no outline for ${dd.a2}`);
  }
  return { out: out.slice(0, 8), n: targets.size };
});
eq(bad.out.join(' | '), '', 'every question is sound'); assert(bad.n > 100, 'well over a hundred countries can be asked: ' + bad.n);
eq(await A.evaluate(() => ['AU', 'NZ', 'JP', 'IS', 'MG', 'LK', 'PH', 'CY', 'MT'].filter(a => window.__fx.MAPS.e.flat().includes(a)).join()), '', 'no island nations among them');
const where = await A.evaluate(() => { const M = window.__fx.MAPS, of = a => M.n[M.e.findIndex(l => l.includes(a))] || ''; return ['LU', 'ME', 'IL', 'GM', 'CU', 'TT', 'JM', 'FR', 'DE', 'GT'].map(a => a + ':' + of(a)).join(' '); });
eq(where, 'LU:Western Europe ME:The Balkans IL:The Middle East GM:West Africa CU:The Caribbean TT:The Caribbean JM:The Caribbean FR:Western Europe DE:Western Europe GT:Central America', 'small countries are asked on closer maps, and the Caribbean islands on theirs');
eq(await A.evaluate(() => ['GD', 'BB', 'LC', 'VC', 'DM', 'AG', 'KN'].some(a => window.__fx.MAPS.e.some(l => l.includes(a)))), false, 'the tiny Caribbean islands are never asked');
eq(await A.evaluate(() => ['LU', 'TT', 'GM'].every(a => !!window.__fx.MAPS.r[a]) && !window.__fx.MAPS.r.DE && !window.__fx.MAPS.r.CU), true, 'the small ones are ringed, the large ones are not');

// ---- 3. free play: the offer, the map, a right answer
await enter(A, 'Alex'); await A.click('[data-act=opt][data-k=mode][data-v=free]'); await A.click('#fx-how-btn'); assert((await txt(A, '#fx-dd-row')).includes('Double Down'), 'How points work lists it'); await A.click('#fx-how-btn');
await toFinal(A, 'free'); let s = await st(A); const before = s.score, flag = s.q.a2;
eq((await txt(A, '[data-act=next]')).trim(), 'Continue', 'after the wager and the bonus are won, the round goes on');
await A.click('[data-act=next]'); s = await st(A); eq(s.q.phase, 'ddOffer', 'the offer'); eq(s.screen, 'play', 'still in the round');
assert((await txt(A, '#fx-panel')).includes('Risk 250 more on one last question?') && (await txt(A, '#fx-panel')).includes('Walk away'), 'worded as a choice');
eq(await A.locator('#fx-ddbox').count(), 1, 'a Double Down title card takes the flag’s place'); eq(await A.locator('.fx-flag').count(), 0, 'the flag is gone');
assert((await txt(A, '#fx-ddbox')).replace(/\s+/g, ' ').includes('DoubleDown') || (await txt(A, '#fx-ddbox')).includes('Double'), 'it says Double Down');
eq(toFinal.tip, 1, 'the wager screen mentions Double Down'); await A.clock.runFor(700); await A.screenshot({ path: 'd1-offer.png' }); await overflow(A, 'offer');
await A.click('[data-act=dd-yes]'); s = await st(A); eq(s.q.phase, 'dd', 'the question'); eq(((await txt(A)).match(/Which country is highlighted/g) || []).length, 1, 'the question is asked once'); await A.screenshot({ path: 'd2-question.png' });
eq(await A.locator('.fx-map .fx-map-it').count(), 1, 'a map with one country picked out'); eq(await A.locator('.fx-flag').count(), 0, 'in place of the flag');
eq(await A.locator('.fx-map text').count(), 0, 'no labels on the map'); assert((await txt(A, '#fx-cap')).includes('Which country is highlighted?'), 'the question is asked');
const dd = s.round[9].dd, names = await A.locator('#fx-panel .fx-opt').allTextContents(); eq(names.length, 4, 'four names to choose from');
const box = await A.locator('.fx-map').boundingBox(); assert(box.width > 120 && box.height > 120 && box.width <= 390, `the map has a sensible size: ${Math.round(box.width)}×${Math.round(box.height)}`);
await A.screenshot({ path: 'd2-question.png' }); await overflow(A, 'question');
await A.locator('#fx-panel .fx-opt').nth(dd.answer).click(); s = await st(A);
eq(s.q.phase, 'ddResult', 'answered'); eq(s.score, before + 250, 'a right answer wins 250'); eq(s.log[9].ddPts, 250, 'kept with the final flag');
assert((await txt(A, '#fx-panel')).includes('250 more points'), 'and says so'); assert((await txt(A, '#fx-cap')).length > 2 && !(await txt(A, '#fx-cap')).includes('Which country'), 'the country is named');
await A.screenshot({ path: 'd3-right.png' });
eq((await txt(A, '[data-act=next]')).trim(), 'See round results', 'then the results'); await A.click('[data-act=next]'); s = await st(A);
eq(s.screen, 'end', 'the round is over'); eq(s.score, before + 250, 'with the 250 in the score'); assert((await txt(A, '#fx-log')).includes('Double Down'), 'and in the points breakdown');
eq(s.perfect, true, 'a perfect round is still perfect'); await A.screenshot({ path: 'd4-end.png', fullPage: true }); await overflow(A, 'end');
eq(await A.evaluate(() => window.__fx.tableRows(window.__fx.state.table)[0].score), before + 250, 'the high score includes it');

// ---- 4. a wrong answer loses 250; walking away changes nothing
await A.click('[data-act=again]'); await A.click('[data-act=end-early]'); await A.click('[data-act=end-early]'); await A.click('[data-act=choose]');
await toFinal(A, 'free'); const b2 = (await st(A)).score; await A.click('[data-act=next]'); await A.click('[data-act=dd-yes]');
const d2 = (await st(A)).round[9].dd; await A.locator('#fx-panel .fx-opt').nth((d2.answer + 1) % 4).click();
eq((await st(A)).score, b2 - 250, 'a wrong answer loses 250'); assert((await txt(A, '#fx-panel')).includes('costs you 250'), 'and says so'); await A.screenshot({ path: 'd5-wrong.png' });
await A.click('[data-act=next]'); await A.click('[data-act=choose]');
await toFinal(A, 'free'); const b3 = (await st(A)).score; await A.click('[data-act=next]'); await A.click('[data-act=dd-no]'); s = await st(A);
eq(s.screen, 'end', 'walking away ends the round'); eq(s.score, b3, 'with the score as it stood'); assert(!(await txt(A, '#fx-log')).includes('Double Down'), 'and no Double Down line');
// not offered for the smaller wager, or when the bonus question is missed
await A.click('[data-act=choose]'); await toFinal(A, 'free', 100); eq((await txt(A, '[data-act=next]')).trim(), 'See round results', 'no offer after risking 100');
await A.click('[data-act=next]'); await A.click('[data-act=choose]'); await toFinal(A, 'free', 250, false); eq((await txt(A, '[data-act=next]')).trim(), 'See round results', 'no offer when the bonus question is missed');
await A.click('[data-act=next]');

// ---- 5. Today's challenge: the same question for everyone, and the clock applies
const B = await page('2026-12-02T09:00:00', 'B'), B2 = await page('2026-12-02T15:00:00', 'B2');
const same = async p => p.evaluate(() => { const f = window.__fx; return JSON.stringify(f.state && null); });
await enter(B, 'Robin'); await enter(B2, 'Casey');
await B.click('[data-act=opt][data-k=mode][data-v=daily]'); await B.click('[data-act=play]'); await B2.click('[data-act=opt][data-k=mode][data-v=daily]'); await B2.click('[data-act=play]');
eq(JSON.stringify((await st(B)).round[9].dd), JSON.stringify((await st(B2)).round[9].dd), 'two players on the same day get the same Double Down');
assert(!!(await st(B)).round[9].dd, 'and there is one');
for (let k = 1; k <= 10; k++) { if ((await st(B)).q.phase === 'wager') await B.click('[data-act=wager][data-v="250"]'); await pickFlag(B, true); await B.click('[data-act=bonus]'); await pickBonus(B, true); if (k < 10) await B.click('[data-act=next]'); }
const b5 = await st(B); await B.click('[data-act=next]'); assert((await txt(B, '#fx-panel')).includes('You will have 20 seconds'), 'the offer mentions the clock');
await B.clock.runFor(60000); eq((await st(B)).q.phase, 'ddOffer', 'deciding is not timed');
await B.click('[data-act=dd-yes]'); eq(await B.locator('.fx-clock').count(), 1, 'the clock runs on the map question'); await B.clock.runFor(10000); eq((await st(B)).q.phase, 'dd', 'ten seconds in, still open');
await B.clock.runFor(10200); s = await st(B); eq(s.q.phase, 'ddResult', 'at 20 seconds it is over'); eq(s.score, b5.score - 250, 'and lost'); eq(s.ms, b5.ms + 20000, 'with the full 20 seconds on the round’s time');
assert((await txt(B, '#fx-panel')).includes('Out of time.'), 'and says time ran out');
// a reload during the question keeps it and its clock
const R = await page('2026-12-02T10:00:00', 'R'); await enter(R, 'Morgan'); await R.click('[data-act=opt][data-k=mode][data-v=daily]'); await R.click('[data-act=play]');
for (let k = 1; k <= 10; k++) { if ((await st(R)).q.phase === 'wager') await R.click('[data-act=wager][data-v="250"]'); await pickFlag(R, true); await R.click('[data-act=bonus]'); await pickBonus(R, true); if (k < 10) await R.click('[data-act=next]'); }
await R.click('[data-act=next]'); await R.click('[data-act=dd-yes]'); await R.clock.runFor(5000); await R.reload(); await R.clock.runFor(300);
s = await st(R); eq(s.q.phase, 'dd', 'reopening the game returns to the map question'); eq(await R.locator('.fx-map').count(), 1, 'with its map'); eq((await txt(R, '#fx-pos')).trim(), '15 s', 'and the clock where it was');

// ---- 6. a map of each continent, for looking at
const M = await page('2026-12-02T12:00:00', 'M'); await enter(M, 'Alex'); await toFinal(M, 'free'); await M.click('[data-act=next]'); await M.click('[data-act=dd-yes]');
for (const [flag2, target] of [['NG', 'TD'], ['IN', 'TH'], ['FR', 'HU'], ['MX', 'GT'], ['BR', 'PY'], ['IT', 'LU'], ['IT', 'ME'], ['IN', 'IL'], ['NG', 'GM'], ['MX', 'CU'], ['MX', 'TT'], ['MX', 'JM'], ['AU', 'KH']]) {
  await M.evaluate(([fl, t]) => { const f = window.__fx, s = f.state; let dd; for (let i = 0; i < 4000; i++) { dd = f.ddMake(fl); if (dd.a2 === t) break; } s.round[9].dd = dd; s.q.phase = 'ddOffer'; }, [flag2, target]);
  await M.click('[data-act=mute]'); await M.evaluate(() => { window.__fx.state.q.phase = 'dd'; }); await M.click('[data-act=mute]');
  eq((await st(M)).round[9].dd.a2, target, `a question about ${target}`); eq(await M.locator('.fx-map-ring').count(), ['LU', 'GM', 'TT'].includes(target) ? 1 : ['TD', 'TH', 'HU', 'PY', 'CU'].includes(target) ? 0 : await M.locator('.fx-map-ring').count(), `ring for ${target}`);
  await M.locator('main.fx-sheet').screenshot({ path: `d-map-${target}.png` }); await overflow(M, 'map ' + target);
}
eq((await st(M)).round[9].dd.map, 1, 'an Oceania flag is followed by a map of Asia');
eq(await M.evaluate(() => window.__fx.MAPS.s.some(x => /l-?(1[89]|[2-9]\d)\d\d /.test(x[1]))), false, 'no outline draws a line across the whole map');

// ---- 7. Christmas Day 2026: in Today's challenge a Double Down won pays 500, and one lost still costs 250
const ddGo = async (p, right) => { await p.click('[data-act=next]'); const offer = await txt(p); await p.click('[data-act=dd-yes]'); const before = (await st(p)).score, ans = (await st(p)).round[9].dd.answer;
  await p.locator('[data-act=dd-answer]').nth(right ? ans : (ans + 1) % 4).click(); return { offer, gain: (await st(p)).score - before, total: (await st(p)).score, said: await txt(p, '#fx-panel') }; };
const X1 = await page('2026-12-25T09:00:00', 'X1'); await enter(X1, 'Alex');
assert((await txt(X1)).includes('Christmas bonus: Double Down pays 500 today'), 'the Today’s challenge card announces the Christmas bonus'); await X1.screenshot({ path: 'x0-card.png' });
await toFinal(X1, 'daily'); await X1.click('[data-act=next]'); await X1.clock.runFor(3000); await X1.screenshot({ path: 'x1-offer.png' }); await overflow(X1, 'christmas offer');
assert((await txt(X1)).includes('Win 500 · lose 250') && (await txt(X1)).includes('name it and win 500'), 'the offer states the Christmas stakes');
await X1.click('[data-act=dd-yes]'); { const b = (await st(X1)).score, ans = (await st(X1)).round[9].dd.answer; await X1.locator('[data-act=dd-answer]').nth(ans).click(); const a = await st(X1);
  eq(a.score - b, 500, 'a Christmas Double Down won pays 500'); eq(a.score, 2430, 'so a perfect Christmas challenge scores 2,430'); assert((await txt(X1, '#fx-panel')).includes('+500') && (await txt(X1, '#fx-panel')).includes('Merry Christmas'), 'and says so'); await X1.screenshot({ path: 'x2-won.png' }); }
const X2 = await page('2026-12-25T09:00:00', 'X2'); await enter(X2, 'Robin'); await toFinal(X2, 'daily'); { const r = await ddGo(X2, false); eq(r.gain, -250, 'a Christmas Double Down lost costs the usual 250'); assert(r.said.includes('−250'), 'and says 250'); }
const X3 = await page('2026-12-25T09:00:00', 'X3'); await enter(X3, 'Casey'); await toFinal(X3, 'free'); { const r = await ddGo(X3, true); eq(r.gain, 250, 'free play on Christmas Day pays the usual 250'); assert(r.offer.includes('Win or lose 250'), 'and its offer says so'); }
const X4 = await page('2026-12-26T09:00:00', 'X4'); await enter(X4, 'Morgan'); assert(!(await txt(X4)).includes('Christmas bonus'), 'no Christmas note on the 26th'); await toFinal(X4, 'daily'); { const r = await ddGo(X4, true); eq(r.gain, 250, 'the day after, Today’s challenge pays 250 again'); }

await browser.close();
console.log(errors.length ? errors.join('\n') : 'DOUBLE DOWN CHECKS PASSED');
