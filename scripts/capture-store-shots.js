// ストア用のゲーム画面を、言語ごとに自動操作で撮る(Web 版のテスト用フックを使う)
//   npm run build:web && (cd www && python3 -m http.server 8766) を別に動かしてから
//   node scripts/capture-store-shots.js store-shots http://localhost:8766 [ja,en,...]
const { chromium } = require('playwright');
const [out, base, langsArg] = process.argv.slice(2);
const LANGS = (langsArg || 'ja,en,es,pt,de,fr,it,ko,zh-TW,id,ru,vi,tr,th,ar').split(',');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  for (const l of LANGS) {
    const ctx = await b.newContext({ viewport: { width: 960, height: 540 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.log(l, 'pageerror', e.message));
    await p.goto(`${base}/?lang=${l}`);
    // ストア画像に Web 版だけの表示(Google Play へのリンク・音の案内)を入れない
    await p.addStyleTag({ content: '#storeLink{display:none!important}' });
    await p.evaluate(() => { window.I18N_LANGS[I18N.lang]['title.sound'] = ''; localStorage.setItem('centerfly.nav', '1'); Sound.init(); });
    await p.waitForTimeout(2500);
    const shot = async (name, wait = 700) => { await p.waitForTimeout(wait); await p.screenshot({ path: `${out}/${l}-${name}.png` }); };
    await shot('1-title');
    // 自動操作: 着地点へ走り、フェンス際はジャンプ、届かない打球はダイブ
    await p.evaluate(() => {
      const C = window.CenterFly;
      C.setBot((s) => {
        const ball = s.ball, f = s.fielder;
        if (s.phase !== 'flight' || !ball || !ball.nav) return {};
        const n = ball.nav, rem = n.t - ball.t, dx = n.x - f.x, dy = n.y - f.y, d = Math.hypot(dx, dy);
        // 3 球に 1 球は一歩目を遅らせ、前に落ちる打球をダイビングキャッチする場面を作る
        const late = !n.jump && s.index % 3 === 0 && s.index >= 30 && s.index < 80;
        if (late && ball.t < 1.6) return {};
        const o = d > 0.25 ? { mx: dx / d, my: dy / d, dash: d > 1.2 || late } : {};
        if (n.jump && d < 1.2 && rem < 0.5) o.jump = true;
        if (late && rem < 0.45 && d > 1.2) o.dive = true;
        return o;
      });
      C.hold = true;
      C.newGame(7);
      C.state.nav = true;
    });
    // 条件を満たすまでシミュレーションを進める(描画は止めずに、更新だけ早送り)
    const ff = (cond, after = 0) => p.evaluate(([cond, after]) => {
      const C = window.CenterFly, f = new Function('s', 'return ' + cond);
      for (let i = 0; i < 2e6; i++) { if (f(C.state)) break; C.update(C.DT); }
      for (let i = 0; i < after / C.DT; i++) C.update(C.DT);
      return [C.state.index, C.state.phase, JSON.stringify(C.state.tech)];
    }, [cond, after]);
    console.log(l, 'chase', await ff("s.index >= 8 && s.phase === 'flight' && s.ball.nav && s.ball.t > s.ball.nav.t * 0.4 && Math.hypot(s.ball.nav.x, s.ball.nav.y) < Math.hypot(s.fielder.x, s.fielder.y) - 6 && Math.hypot(s.ball.nav.x - s.fielder.x, s.ball.nav.y - s.fielder.y) > 5"));
    await shot('2-chase');
    // 捕球の場面は、その球の打ち上げ直後まで早送りし、そこから実時間で動かして(カメラも自然に追う)捕った瞬間に止める
    const live = async (cond) => {
      const at = await p.evaluate((cond) => {
        const C = window.CenterFly, f = new Function('s', 'return ' + cond);
        C.newGame(7); C.state.nav = true;
        for (let i = 0; i < 2e6; i++) { if (f(C.state)) return C.state.index; C.update(C.DT); }
        return -1;
      }, cond);
      await p.evaluate((at) => {
        const C = window.CenterFly;
        C.newGame(7); C.state.nav = true;
        while (!(C.state.index === at && C.state.phase === 'flight')) C.update(C.DT);
        C.hold = false;
      }, at);
      await p.waitForFunction((cond) => {
        const C = window.CenterFly;
        if (new Function('s', 'return ' + cond)(C.state)) { C.hold = true; return true; }
        return false;
      }, cond, { polling: 'raf', timeout: 30000 });
      return at;
    };
    console.log(l, 'hr', await live("s.tech.hr >= 1 && s.popups.length && s.popups[0].t > 0.25"));
    await shot('4-hr-catch', 300);
    // ダイビングキャッチする球を探し、その球で野手が飛び込んでいる最中を撮る
    const diveAt = await live("s.tech.dive >= 1 && s.popups.length");
    await p.evaluate((at) => {
      const C = window.CenterFly;
      C.hold = true; C.newGame(7); C.state.nav = true;
      while (!(C.state.index === at && C.state.phase === 'flight')) C.update(C.DT);
      C.hold = false;
    }, diveAt);
    await p.waitForFunction(() => { const C = window.CenterFly, f = C.state.fielder; if (f.mode === 'dive' && f.t > 0.08) { C.hold = true; return true; } return false; }, null, { polling: 'raf', timeout: 30000 });
    console.log(l, 'dive', diveAt);
    await shot("3-diving", 30);
    await p.evaluate(() => { const C = window.CenterFly; C.newGame(7); C.state.nav = true; });
    console.log(l, 'over', await ff("s.phase === 'over'", 1.2));
    await p.evaluate(() => { window.CenterFly.hold = false; });
    await p.waitForTimeout(1500);
    await shot('5-result');
    await ctx.close();
  }
  await b.close();
})();
