# Turns an artifact build (made with FX_KEEP_DEBUG=1) into the private Double Down test copy.
import sys
p=sys.argv[1]; s=open(p).read()
a="const DD_FROM = '2026-12-01'"; assert s.count(a)==1; s=s.replace(a,"const DD_FROM = '2026-01-01'")
a="<title>Flag Explorer</title>"; assert s.count(a)==1; s=s.replace(a,"<title>Double Down Test</title>")
helper = """
<script>
// Test copy only: two buttons. One plays a round by itself and stops at the Double Down offer; the other shows a
// Double Down map straight away, one region after another.
(function () {
  var order = ['The Eastern Caribbean', 'The Caribbean', 'Western Europe', 'The Balkans', 'The Middle East', 'West Africa', 'Central America', 'Europe', 'Africa', 'Asia', 'South America'], n = 0;
  var bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:0;right:0;bottom:10px;z-index:80;display:flex;gap:8px;justify-content:center;pointer-events:none';
  var mk = function (t) { var b = document.createElement('button'); b.textContent = t; b.dataset.t = t;
    b.style.cssText = 'pointer-events:auto;padding:.55rem .9rem;border-radius:999px;border:2px solid #CFAE66;background:#16264A;color:#fff;font:600 .85rem system-ui,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.3)'; bar.appendChild(b); return b; };
  var bOffer = mk('★ Skip to Double Down'), bMap = mk('🗺 Next map');
  var note = function (b, t) { b.textContent = t; setTimeout(function () { b.textContent = b.dataset.t; }, 2600); };
  // plays a free round with every answer right and 250 risked on the last flag, stopping at the offer
  var skip = function () {
    var f = window.__fx; if (!f || !f.player || !f.player.name) return false;
    f.opts.mode = 'free'; f.opts.clock = false; f.newRound();
    for (var guard = 0; guard < 60; guard++) {
      var s = f.state, q = s.q; if (!q) return false;
      if (q.phase === 'ddOffer') break;
      if (q.phase === 'wager') f.setWager(250);
      else if (q.phase === 'guess') f.answer(q.a2);
      else if (q.phase === 'result') f.beginBonus();
      else if (q.phase === 'bonus') f.answerBonus(q.bonus.answer);
      else if (q.phase === 'bonusResult') f.next();
      else return false;
    }
    return f.state.q && f.state.q.phase === 'ddOffer';
  };
  bOffer.onclick = function () {
    if (!skip()) return note(bOffer, 'Pick your player first');
    window.__fx.render(); window.scrollTo(0, 0);
  };
  bMap.onclick = function () {
    var f = window.__fx, s = f && f.state;
    if (!(s && s.screen === 'play' && s.q && /^dd/.test(s.q.phase)) && !skip()) return note(bMap, 'Pick your player first');
    s = f.state;
    var want = order[n++ % order.length], wi = f.MAPS.n.indexOf(want), dd = null;
    for (var i = 0; i < 6000 && !dd; i++) { var c = f.POOL[Math.floor(Math.random() * f.POOL.length)], d = f.ddMake(c); if (d.map === wi) dd = d; }
    if (!dd) return note(bMap, 'No map found, tap again');
    s.round[s.i].dd = dd; s.q.ddDone = false; s.q.ddPick = undefined; s.q.phase = 'dd'; s.q.t0 = Date.now();
    var e = s.log[s.log.length - 1]; if (e && e.ddPts) { s.score -= e.ddPts; delete e.ddPts; }
    f.render(); window.scrollTo(0, 0);
  };
  document.body.appendChild(bar); document.body.style.paddingBottom = '70px';
})();
</script>
"""
i=s.rindex("</body>") if "</body>" in s else len(s)
open(p,'w').write(s[:i]+helper+s[i:])
