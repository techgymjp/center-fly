'use strict';
// センターフライ — 3D 描画(野手の背中越しにホームを見る視点)
// ワールド座標 (x, y, z-up) は three.js の (x, z, -y) に対応させる。
window.Scene3D = (() => {
  const H = 640;
  let W = 960;
  const FENCE = 122;
  const MOUND = { x: 0, y: 18.44 };
  const BASE = 27.43 / Math.SQRT2; // 塁間を45°回転したときの座標
  const BALL_R = 0.12;             // 見やすさのため実物の約3倍

  let renderer, scene, camera, ready = false;
  let fielderRig, ballMesh, ballShadow, fielderShadow, trailLine, trailPts = [];
  let batter, pitcher, scoreboard, fenceMat, navRing, navDot;
  const cam = { fx: 0, fy: -1, pitch: 0.12, init: false };

  const V = (x, y, z = 0) => new THREE.Vector3(x, z, -y);

  // ---------- テクスチャ ----------
  function canvasTex(w, h, draw, repeat) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
    return t;
  }

  // 地面のフィールド描画範囲
  const GX0 = -112, GX1 = 112, GY0 = -30, GY1 = 140, GK = 9.2;

  function groundTexture() {
    const w = Math.round((GX1 - GX0) * GK), h = Math.round((GY1 - GY0) * GK);
    return canvasTex(w, h, (g) => {
      const tx = (x) => (x - GX0) * GK, ty = (y) => (GY1 - y) * GK, m = (v) => v * GK;
      // ファウルゾーンの芝
      g.fillStyle = '#2d6a2c';
      g.fillRect(0, 0, w, h);
      // フェアゾーン(扇形)
      const wedge = () => {
        g.beginPath();
        g.moveTo(tx(0), ty(0));
        for (let a = -Math.PI / 4; a <= Math.PI / 4 + 1e-6; a += Math.PI / 90) g.lineTo(tx(Math.sin(a) * FENCE), ty(Math.cos(a) * FENCE));
        g.closePath();
      };
      g.save();
      wedge(); g.clip();
      g.fillStyle = '#3a8a36';
      g.fillRect(0, 0, w, h);
      // チェック模様の芝刈り跡
      const band = 7;
      for (let x = -140; x < 140; x += band * 2) {
        g.fillStyle = 'rgba(255,255,255,0.07)';
        g.fillRect(tx(x), 0, m(band), h);
      }
      for (let y = -10; y < 140; y += band * 2) {
        g.fillStyle = 'rgba(0,0,0,0.06)';
        g.fillRect(0, ty(y + band), w, m(band));
      }
      g.restore();
      // 芝のざらつき
      for (let i = 0; i < 90000; i++) {
        const v = Math.random();
        g.fillStyle = v < 0.5 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,230,0.05)';
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      // ウォーニングトラック
      g.save();
      wedge(); g.clip();
      g.beginPath();
      g.arc(tx(0), ty(0), m(FENCE + 2), 0, Math.PI * 2);
      g.arc(tx(0), ty(0), m(FENCE - 5), 0, Math.PI * 2, true);
      g.fillStyle = '#a8794a';
      g.fill();
      g.restore();
      // 内野の土
      g.save();
      g.beginPath();
      g.moveTo(tx(0), ty(-3));
      g.lineTo(tx(-60), ty(57)); g.lineTo(tx(60), ty(57));
      g.closePath(); g.clip();
      g.beginPath();
      g.arc(tx(MOUND.x), ty(MOUND.y), m(29), 0, Math.PI * 2);
      g.fillStyle = '#b5814f';
      g.fill();
      g.restore();
      // 内野の芝
      const ins = 2.2;
      g.beginPath();
      g.moveTo(tx(0), ty(ins * 1.4));
      g.lineTo(tx(BASE - ins), ty(BASE));
      g.lineTo(tx(0), ty(BASE * 2 - ins * 1.4));
      g.lineTo(tx(-BASE + ins), ty(BASE));
      g.closePath();
      g.fillStyle = '#3a8a36';
      g.fill();
      // マウンドとホーム周り
      g.fillStyle = '#b5814f';
      g.beginPath(); g.arc(tx(MOUND.x), ty(MOUND.y), m(2.8), 0, Math.PI * 2); g.fill();
      g.beginPath(); g.arc(tx(0), ty(0), m(4.2), 0, Math.PI * 2); g.fill();
      // ファウルライン
      g.strokeStyle = '#f4f4f0';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(tx(0), ty(0)); g.lineTo(tx(-FENCE), ty(FENCE));
      g.moveTo(tx(0), ty(0)); g.lineTo(tx(FENCE), ty(FENCE));
      g.stroke();
      // バッターボックス
      g.lineWidth = 2;
      g.strokeRect(tx(-1.75), ty(0.9), m(1.2), m(1.8));
      g.strokeRect(tx(0.55), ty(0.9), m(1.2), m(1.8));
      // ベース
      g.fillStyle = '#ffffff';
      for (const [x, y] of [[BASE, BASE], [0, BASE * 2], [-BASE, BASE]]) {
        g.save(); g.translate(tx(x), ty(y)); g.rotate(Math.PI / 4);
        g.fillRect(-m(0.2), -m(0.2), m(0.4), m(0.4)); g.restore();
      }
      g.beginPath();
      g.moveTo(tx(-0.22), ty(0.22)); g.lineTo(tx(0.22), ty(0.22)); g.lineTo(tx(0.22), ty(0));
      g.lineTo(tx(0), ty(-0.22)); g.lineTo(tx(-0.22), ty(0)); g.closePath(); g.fill();
      g.fillRect(tx(-0.3), ty(MOUND.y + 0.1), m(0.6), m(0.15));
    });
  }

  function crowdTexture() {
    return canvasTex(512, 512, (g, w, h) => {
      const rows = 16, rh = h / rows;
      const shirts = ['#e53935', '#fdd835', '#1e88e5', '#ffffff', '#43a047', '#fb8c00', '#8e24aa', '#212121', '#f06292', '#90caf9'];
      for (let r = 0; r < rows; r++) {
        g.fillStyle = r % 2 ? '#24324a' : '#2b3b57';
        g.fillRect(0, r * rh, w, rh);
        g.fillStyle = 'rgba(0,0,0,0.35)';
        g.fillRect(0, r * rh + rh - 4, w, 4);
        for (let x = 2; x < w; x += 9) {
          if (Math.random() < 0.18) continue;
          const sx = x + (Math.random() - 0.5) * 3;
          g.fillStyle = shirts[(Math.random() * shirts.length) | 0];
          g.fillRect(sx, r * rh + rh * 0.45, 7, rh * 0.45);
          g.fillStyle = Math.random() < 0.8 ? '#e8bf9a' : '#6d4c41';
          g.beginPath(); g.arc(sx + 3.5, r * rh + rh * 0.32, 3, 0, Math.PI * 2); g.fill();
        }
      }
    }, true);
  }

  function skyTexture() {
    return canvasTex(2048, 512, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#060a1f');
      gr.addColorStop(0.35, '#16224f');
      gr.addColorStop(0.48, '#3a3a78');
      gr.addColorStop(0.5, '#7a5a7c');
      gr.addColorStop(0.52, '#1a1a2a');
      gr.addColorStop(1, '#0a0a12');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
  }

  function glowTexture() {
    return canvasTex(128, 128, (g, w, h) => {
      const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(255,255,240,1)');
      gr.addColorStop(0.2, 'rgba(255,250,220,0.8)');
      gr.addColorStop(0.5, 'rgba(255,240,200,0.18)');
      gr.addColorStop(1, 'rgba(255,240,200,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    });
  }

  // ---------- 球場 ----------
  // 観客席の内側の輪郭(ホームからの極座標、φ=0 がセンター)
  function innerR(phi) {
    const a = Math.abs(phi);
    const PMIN = 54.1 * Math.PI / 180;
    if (a <= Math.PI / 4) return FENCE;
    if (a < PMIN) {
      const r1 = 16 / Math.sin(PMIN - Math.PI / 4);
      const u = (a - Math.PI / 4) / (PMIN - Math.PI / 4);
      return FENCE + (r1 - FENCE) * u;
    }
    return Math.max(20, 16 / Math.sin(a - Math.PI / 4));
  }

  function buildStadium() {
    const N = 240;
    const ring = [];
    for (let i = 0; i <= N; i++) {
      const phi = -Math.PI + (2 * Math.PI) * i / N;
      const r = innerR(phi);
      ring.push({ phi, r, x: Math.sin(phi) * r, y: Math.cos(phi) * r });
    }
    // 累積距離(テクスチャの u)
    let acc = 0;
    ring.forEach((p, i) => { if (i) acc += Math.hypot(p.x - ring[i - 1].x, p.y - ring[i - 1].y); p.s = acc; });

    // フェンス/ラバー
    {
      const pos = [], uv = [], idx = [];
      const wallH = 3.0;
      ring.forEach((p, i) => {
        pos.push(p.x, 0, -p.y, p.x, wallH, -p.y);
        uv.push(p.s / 4, 0, p.s / 4, 1);
        if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const tex = canvasTex(128, 64, (g, w, h) => {
        g.fillStyle = '#1d4a2b'; g.fillRect(0, 0, w, h);
        g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, 0, 4, h);
        g.fillStyle = '#f2d23c'; g.fillRect(0, 0, w, 5);
      }, true);
      fenceMat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
      scene.add(new THREE.Mesh(geo, fenceMat));
    }

    // 観客席(すり鉢状)
    {
      const D = 46, RISE = 30, BASEH = 3.0, STEPS = 10;
      const pos = [], uv = [], idx = [];
      const cols = STEPS + 1;
      ring.forEach((p, i) => {
        const nx = Math.sin(p.phi), ny = Math.cos(p.phi);
        const depth = Math.abs(p.phi) < Math.PI / 4 ? 26 : D;
        const rise = Math.abs(p.phi) < Math.PI / 4 ? 14 : RISE;
        for (let j = 0; j <= STEPS; j++) {
          const u = j / STEPS;
          const gap = Math.abs(p.phi) < Math.PI / 4 ? 9 : 1; // 外野はフェンス裏に通路
          const d = gap + depth * u, hgt = BASEH + 0.5 + rise * u;
          pos.push(p.x + nx * d, hgt, -(p.y + ny * d));
          uv.push(p.s / 22, u * 3);
        }
        if (i) {
          for (let j = 0; j < STEPS; j++) {
            const a = (i - 1) * cols + j, b = i * cols + j;
            idx.push(a, b, a + 1, b, b + 1, a + 1);
          }
        }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const mat = new THREE.MeshLambertMaterial({ map: crowdTexture(), side: THREE.DoubleSide, emissive: 0x222838 });
      scene.add(new THREE.Mesh(geo, mat));

      // 最上段の壁と屋根のふち
      const top = [], tidx = [];
      ring.forEach((p, i) => {
        const nx = Math.sin(p.phi), ny = Math.cos(p.phi);
        const outfield = Math.abs(p.phi) < Math.PI / 4;
        const d = (outfield ? 9 + 26 : 1 + D), hgt = BASEH + 0.5 + (outfield ? 14 : RISE);
        top.push(p.x + nx * d, hgt, -(p.y + ny * d), p.x + nx * d, hgt + (outfield ? 4 : 9), -(p.y + ny * d));
        if (i) { const k = i * 2; tidx.push(k - 2, k, k - 1, k - 1, k, k + 1); }
      });
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.Float32BufferAttribute(top, 3));
      tg.setIndex(tidx);
      tg.computeVertexNormals();
      scene.add(new THREE.Mesh(tg, new THREE.MeshLambertMaterial({ color: 0x3a4660, side: THREE.DoubleSide })));
    }

    // ポール
    for (const sx of [-1, 1]) {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 30, 8), new THREE.MeshBasicMaterial({ color: 0xffd400 }));
      pole.position.copy(V(sx * FENCE * Math.SQRT1_2, FENCE * Math.SQRT1_2, 15));
      scene.add(pole);
    }

    // 照明塔
    const glow = glowTexture();
    glowTex = glow;
    const towers = [-150, -112, -70, 70, 112, 150, -25, 25];
    for (const deg of towers) {
      const phi = deg * Math.PI / 180;
      const outfield = Math.abs(phi) < Math.PI / 4;
      const r = innerR(phi) + (outfield ? 30 : 50);
      const x = Math.sin(phi) * r, y = Math.cos(phi) * r;
      const h = outfield ? 40 : 52;
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, h, 6), new THREE.MeshLambertMaterial({ color: 0x555b66 }));
      post.position.copy(V(x, y, h / 2));
      scene.add(post);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 0.6), new THREE.MeshBasicMaterial({ color: 0xfffbe6 }));
      panel.position.copy(V(x, y, h + 2));
      panel.lookAt(V(0, 60, 0));
      scene.add(panel);
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      sp.position.copy(V(x, y, h + 2));
      sp.scale.set(36, 36, 1);
      scene.add(sp);
    }

    // バックスクリーン代わりのオーロラビジョン(ホーム後方スタンド上)
    {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 192;
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(32, 12), new THREE.MeshBasicMaterial({ map: tex }));
      const r = innerR(Math.PI) + 52;
      mesh.position.copy(V(0, -r, 42));
      mesh.lookAt(V(0, 60, 30));
      scene.add(mesh);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(34, 14, 1), new THREE.MeshLambertMaterial({ color: 0x20242c }));
      frame.position.copy(V(0, -r - 0.8, 42));
      frame.lookAt(V(0, 60, 30));
      scene.add(frame);
      const leg = new THREE.Mesh(new THREE.BoxGeometry(3, 30, 3), new THREE.MeshLambertMaterial({ color: 0x30343c }));
      leg.position.copy(V(0, -r - 1, 21));
      scene.add(leg);
      scoreboard = { canvas: c, tex, key: '' };
    }
  }

  function updateScoreboard(state) {
    const key = `${state.phase}|${state.index}|${state.catches}|${state.misses}|${I18N.lang}`;
    if (key === scoreboard.key) return;
    scoreboard.key = key;
    const g = scoreboard.canvas.getContext('2d');
    g.fillStyle = '#05070c'; g.fillRect(0, 0, 512, 192);
    g.fillStyle = '#ffd54f';
    g.font = 'bold 40px sans-serif';
    g.textAlign = 'center';
    g.fillText('CENTER FLY', 256, 52);
    g.font = 'bold 36px sans-serif';
    g.fillStyle = '#ffffff';
    const n = Math.min(state.index + 1, 100);
    g.fillText(I18N.t('ready.pitch', { n }), 140, 118, 240);
    g.fillStyle = '#7fe0ff';
    g.fillText(I18N.t('hud.catches', { n: state.catches }), 370, 118, 260);
    g.fillStyle = '#ff8a80';
    g.font = 'bold 28px sans-serif';
    g.fillText(I18N.t('hud.misses', { n: state.misses }), 370, 166, 260);
    g.fillStyle = '#b0bec5';
    g.fillText('/ 100', 140, 166);
    scoreboard.tex.needsUpdate = true;
  }

  // ---------- 人物 ----------
  function numberTexture(num, bg, fg) {
    return canvasTex(128, 160, (g, w, h) => {
      g.fillStyle = bg; g.fillRect(0, 0, w, h);
      g.fillStyle = fg;
      g.font = 'bold 110px sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(num, w / 2, h / 2 + 8);
    });
  }

  // 前方 = ローカル +Z
  function makePlayer(opt) {
    const uni = new THREE.MeshLambertMaterial({ color: opt.uniform });
    const dark = new THREE.MeshLambertMaterial({ color: opt.cap });
    const skin = new THREE.MeshLambertMaterial({ color: 0xe0b48c });
    const root = new THREE.Group();
    root.rotation.order = 'YXZ';
    const body = new THREE.Group(); // 体全体(ダイブで傾ける)
    root.add(body);

    const legGeo = new THREE.BoxGeometry(0.17, 0.85, 0.2);
    legGeo.translate(0, -0.42, 0);
    const legL = new THREE.Mesh(legGeo, uni), legR = new THREE.Mesh(legGeo, uni);
    legL.position.set(0.13, 0.92, 0); legR.position.set(-0.13, 0.92, 0);
    const sockGeo = new THREE.BoxGeometry(0.18, 0.3, 0.21); sockGeo.translate(0, -0.7, 0);
    legL.add(new THREE.Mesh(sockGeo, dark)); legR.add(new THREE.Mesh(sockGeo, dark));
    body.add(legL, legR);

    const torsoMats = [uni, uni, uni, uni, uni, opt.back ? new THREE.MeshLambertMaterial({ map: numberTexture(opt.back, '#' + opt.uniform.toString(16).padStart(6, '0'), opt.numColor || '#1d2f6f') }) : uni];
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.62, 0.28), torsoMats);
    torso.position.set(0, 1.25, 0);
    body.add(torso);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.06, 0.29), dark);
    belt.position.set(0, 0.95, 0);
    body.add(belt);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 10), skin);
    head.position.set(0, 1.7, 0);
    body.add(head);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), dark);
    cap.position.set(0, 1.72, 0);
    body.add(cap);
    const brim = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.14), dark);
    brim.position.set(0, 1.73, 0.15);
    body.add(brim);

    const armGeo = new THREE.BoxGeometry(0.12, 0.6, 0.13);
    armGeo.translate(0, -0.28, 0);
    const armL = new THREE.Mesh(armGeo, uni), armR = new THREE.Mesh(armGeo, uni);
    armL.position.set(0.31, 1.52, 0); armR.position.set(-0.31, 1.52, 0);
    body.add(armL, armR);
    let glove = null;
    if (opt.glove) {
      glove = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshLambertMaterial({ color: 0x9a6430 }));
      glove.scale.set(1, 1.2, 0.7);
      glove.position.set(0, -0.62, 0.02);
      armL.add(glove);
    }
    return { root, body, legL, legR, armL, armR, torso, glove };
  }

  // 外野手(画面の主役)。膝・肘が曲がる関節つきの体。遠くの内野の選手は makePlayer の簡単な形のまま
  // 前 = ローカル +Z、背中 = -Z。返すものは makePlayer と同じ形(+ 膝・肘)
  function makeFielder(opt) {
    const lam = (color) => new THREE.MeshLambertMaterial({ color });
    const uni = lam(opt.uniform), navy = lam(opt.cap), skin = lam(0xd9a57e);
    const shoeMat = lam(0x15171c), leather = lam(0x8a5526), leatherDark = lam(0x5e3616), lace = lam(0xc9a06a);
    const cap = (r, len, mat) => {
      const g = new THREE.CapsuleGeometry(r, len, 4, 12);
      g.translate(0, -len / 2 - r * 0.4, 0); // 上端を関節の位置に
      return new THREE.Mesh(g, mat);
    };
    const root = new THREE.Group();
    root.rotation.order = 'YXZ';
    const body = new THREE.Group();
    root.add(body);

    // 腰(ベルトから下)
    const hips = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.12, 4, 12), uni);
    hips.rotation.z = Math.PI / 2; hips.scale.set(1, 1.2, 0.85);
    hips.position.set(0, 0.97, 0);
    body.add(hips);
    const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.165, 0.05, 16), navy);
    belt.scale.set(1.08, 1, 0.82); belt.position.set(0, 1.05, 0);
    body.add(belt);

    // 脚: 太もも → 膝 → すね(ストッキング) → 靴
    const makeLeg = (side) => {
      const hip = new THREE.Group();
      hip.position.set(0.1 * side, 0.95, 0);
      const thigh = cap(0.085, 0.3, uni); hip.add(thigh);
      const knee = new THREE.Group(); knee.position.set(0, -0.44, 0); hip.add(knee);
      const pantsLow = cap(0.072, 0.1, uni); knee.add(pantsLow); // 膝下まで届くパンツ
      const shin = cap(0.06, 0.28, navy); shin.position.y = -0.06; knee.add(shin); // ストッキング
      const foot = new THREE.Group(); foot.position.set(0, -0.44, 0); knee.add(foot);
      const shoe = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.15, 4, 10), shoeMat);
      shoe.rotation.x = Math.PI / 2; shoe.scale.set(1, 1, 0.75);
      shoe.position.set(0, -0.02, 0.06); foot.add(shoe);
      body.add(hip);
      return { hip, knee };
    };
    const L = makeLeg(1), R = makeLeg(-1);

    // 胴: 肩が広く腰に向かって細い
    const torsoGeo = new THREE.CylinderGeometry(0.2, 0.15, 0.5, 16, 1);
    const torso = new THREE.Mesh(torsoGeo, uni);
    torso.scale.set(1, 1, 0.66); torso.position.set(0, 1.31, 0);
    body.add(torso);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), uni);
    chest.scale.set(1.1, 0.45, 0.68); chest.position.set(0, 1.555, 0);
    body.add(chest);
    // 背番号(背中に貼る)
    if (opt.back) {
      const num = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.26), new THREE.MeshLambertMaterial({
        map: numberTexture(opt.back, '#' + opt.uniform.toString(16).padStart(6, '0'), opt.numColor || '#1d2f6f'),
        polygonOffset: true, polygonOffsetFactor: -2,
      }));
      num.position.set(0, 1.34, -0.125); num.rotation.y = Math.PI; num.rotation.x = -0.08;
      body.add(num);
    }
    // 首・頭・帽子
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.055, 0.1, 10), skin);
    neck.position.set(0, 1.6, 0); body.add(neck);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.108, 16, 12), skin);
    head.scale.set(0.92, 1.08, 1); head.position.set(0, 1.72, 0.005); body.add(head);
    for (const sx of [1, -1]) {
      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.025, 8, 6), skin);
      ear.scale.set(0.5, 1, 0.8); ear.position.set(0.1 * sx, 1.71, -0.005); body.add(ear);
    }
    const hat = new THREE.Mesh(new THREE.SphereGeometry(0.112, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), navy);
    hat.scale.set(0.96, 0.9, 1.04); hat.position.set(0, 1.755, 0); body.add(hat);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.012, 16, 1, false, -Math.PI / 2, Math.PI), navy);
    brim.scale.set(0.95, 1, 0.85); brim.position.set(0, 1.757, 0.06); brim.rotation.x = 0.12; body.add(brim);
    const button = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 4), navy);
    button.position.set(0, 1.86, 0); body.add(button);

    // 腕: 肩 → 半袖 → アンダーシャツの腕 → 肘 → 前腕 → 手(左手はグラブ)
    const makeArm = (side) => {
      const shoulder = new THREE.Group();
      shoulder.position.set(0.225 * side, 1.5, 0);
      const delt = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8), uni);
      delt.scale.set(1, 0.95, 0.9); shoulder.add(delt);
      const sleeve = cap(0.066, 0.1, uni); sleeve.position.y = 0.02; shoulder.add(sleeve);
      const upper = cap(0.052, 0.2, navy); shoulder.add(upper);
      const elbow = new THREE.Group(); elbow.position.set(0, -0.3, 0); shoulder.add(elbow);
      const fore = cap(0.046, 0.18, navy); elbow.add(fore);
      const hand = new THREE.Group(); hand.position.set(0, -0.28, 0); elbow.add(hand);
      body.add(shoulder);
      return { shoulder, elbow, hand };
    };
    const AL = makeArm(1), AR = makeArm(-1);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), skin);
    fist.scale.set(0.85, 1.1, 0.9); fist.position.y = -0.02; AR.hand.add(fist);

    // グラブ: 手のひら側(前)が開いたポケット + 4本の指 + 親指 + 網
    let glove = null;
    if (opt.glove) {
      const g = new THREE.Group();
      g.position.set(0, -0.06, 0.02);
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10), leather);
      palm.scale.set(1, 1.15, 0.5); g.add(palm);
      const pocket = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), leatherDark);
      pocket.rotation.x = Math.PI / 2; pocket.scale.set(1, 1, 0.35); pocket.position.set(0, 0.01, 0.045); g.add(pocket);
      for (let i = 0; i < 4; i++) {
        const fing = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.11, 3, 8), leather);
        const x = -0.055 + i * 0.037;
        fing.position.set(x, -0.13, 0.005); fing.rotation.z = x * 1.6; g.add(fing);
      }
      const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.028, 0.1, 3, 8), leather);
      thumb.position.set(0.1, -0.03, 0.02); thumb.rotation.z = 0.7; g.add(thumb);
      const web = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.012), lace);
      web.position.set(0.065, -0.1, 0.02); web.rotation.z = 0.5; g.add(web);
      AL.hand.add(g);
      glove = g;
    }
    return {
      root, body, torso, glove,
      legL: L.hip, legR: R.hip, kneeL: L.knee, kneeR: R.knee,
      armL: AL.shoulder, armR: AR.shoulder, elbowL: AL.elbow, elbowR: AR.elbow,
    };
  }

  function buildPlayers() {
    fielderRig = makeFielder({ uniform: 0xf4f4f4, cap: 0x1d2f6f, back: '8', glove: true });
    fielderRig.root.scale.setScalar(1.05);
    scene.add(fielderRig.root);

    const shadowMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false });
    fielderShadow = new THREE.Mesh(new THREE.CircleGeometry(0.55, 20), shadowMat);
    fielderShadow.rotation.x = -Math.PI / 2;
    scene.add(fielderShadow);

    // 内野の登場人物(遠景)
    const scale = 1.15; // 遠くでも見えるよう少し大きめ
    pitcher = makePlayer({ uniform: 0xf4f4f4, cap: 0x1d2f6f, glove: true });
    pitcher.root.position.copy(V(MOUND.x, MOUND.y, 0.25));
    pitcher.root.rotation.y = 0; // ホーム方向(-y)を向く
    pitcher.root.scale.setScalar(scale);
    scene.add(pitcher.root);

    batter = makePlayer({ uniform: 0x9e9e9e, cap: 0xc62828 });
    batter.root.position.copy(V(-0.95, 0.1, 0));
    batter.root.rotation.y = Math.PI / 2; // ホーム方向を見て +x 向き
    batter.root.scale.setScalar(scale);
    const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.02, 0.9, 6), new THREE.MeshLambertMaterial({ color: 0xd7b98e }));
    bat.geometry.translate(0, 0.45, 0);
    batter.bat = new THREE.Group();
    batter.bat.add(bat);
    batter.bat.position.set(0, 1.35, 0.1);
    batter.root.add(batter.bat);
    scene.add(batter.root);

    const catcher = makePlayer({ uniform: 0x37474f, cap: 0x1d2f6f });
    catcher.root.position.copy(V(0, -1.3, 0));
    catcher.root.scale.set(scale, scale * 0.6, scale);
    scene.add(catcher.root);
    const ump = makePlayer({ uniform: 0x1b1b1b, cap: 0x1b1b1b });
    ump.root.position.copy(V(0, -2.3, 0));
    ump.root.scale.set(scale, scale * 0.85, scale);
    scene.add(ump.root);
  }

  function buildBall() {
    ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    scene.add(ballMesh);
    ballShadow = new THREE.Mesh(new THREE.CircleGeometry(0.3, 16), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.5, depthWrite: false }));
    ballShadow.rotation.x = -Math.PI / 2;
    scene.add(ballShadow);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 40), 3));
    trailLine = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35 }));
    trailLine.frustumCulled = false;
    scene.add(trailLine);
  }

  // ---------- 花火(ホーム後方のスタンド上空) ----------
  // 途中で新しいジオメトリやシェーダーを作るとカクつくので、最初にまとめて用意して使い回す
  const ROCKET_T = 0.9;
  const FW_COLORS = [0xff5252, 0xffd740, 0x69f0ae, 0x40c4ff, 0xe040fb, 0xffffff, 0xff9100];
  const FW_MAX = 8, FW_N = 260;
  let clock = 0, glowTex = null;
  const pendingFw = [], rocketPool = [], burstPool = [];

  function buildFireworks() {
    for (let i = 0; i < FW_MAX + 2; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xfff3c0, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      sp.scale.set(3, 3, 1);
      sp.visible = false;
      scene.add(sp);
      rocketPool.push({ sp, active: false, x: 0, y: 0, z0: 0, z1: 0, t: 0, big: false });
    }
    for (let i = 0; i < FW_MAX; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(FW_N * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(FW_N * 3), 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 4, map: glowTex, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      pts.frustumCulled = false;
      pts.visible = false;
      scene.add(pts);
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
      flash.scale.set(55, 55, 1);
      flash.visible = false;
      scene.add(flash);
      burstPool.push({ pts, flash, vel: new Float32Array(FW_N * 3), n: 0, t: 0, life: 2.4, active: false });
    }
  }

  function firework(delay, big) { pendingFw.push({ at: clock + delay, big }); }

  function spawnRocket(big) {
    const r = rocketPool.find((q) => !q.active);
    if (!r) return;
    Object.assign(r, { active: true, x: (Math.random() - 0.5) * 120, y: -40 - Math.random() * 35, z0: 35, z1: (big ? 75 : 62) + Math.random() * 22, t: 0, big });
    r.sp.visible = true;
  }

  const tmpColor1 = new THREE.Color(), tmpColor2 = new THREE.Color();
  function spawnBurst(x, y, z, big) {
    // 空きがなければ一番古いものを再利用
    let bu = burstPool.find((q) => !q.active);
    if (!bu) bu = burstPool.reduce((a, q) => (q.t > a.t ? q : a));
    const n = big ? FW_N : 180;
    const pos = bu.pts.geometry.attributes.position.array, col = bu.pts.geometry.attributes.color.array, vel = bu.vel;
    tmpColor1.setHex(FW_COLORS[(Math.random() * FW_COLORS.length) | 0]);
    tmpColor2.setHex(FW_COLORS[(Math.random() * FW_COLORS.length) | 0]);
    const speed = big ? 36 : 28;
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      const sv = speed * (0.85 + Math.random() * 0.3);
      vel[i * 3] = r * Math.cos(a) * sv; vel[i * 3 + 1] = u * sv; vel[i * 3 + 2] = r * Math.sin(a) * sv;
      pos[i * 3] = x; pos[i * 3 + 1] = z; pos[i * 3 + 2] = -y;
      const c = i % 3 === 0 ? tmpColor2 : tmpColor1;
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
    }
    bu.pts.geometry.setDrawRange(0, n);
    bu.pts.geometry.attributes.position.needsUpdate = true;
    bu.pts.geometry.attributes.color.needsUpdate = true;
    bu.pts.material.size = big ? 4.5 : 3.6;
    bu.pts.material.opacity = 1;
    bu.pts.visible = true;
    bu.flash.material.color.copy(tmpColor1);
    bu.flash.material.opacity = 1;
    bu.flash.position.set(x, z, -y);
    bu.flash.visible = true;
    Object.assign(bu, { n, t: 0, active: true });
  }

  function updateFireworks(dt) {
    clock += dt;
    for (let i = pendingFw.length - 1; i >= 0; i--) {
      if (pendingFw[i].at <= clock) { spawnRocket(pendingFw[i].big); pendingFw.splice(i, 1); }
    }
    for (const r of rocketPool) {
      if (!r.active) continue;
      r.t += dt;
      const u = Math.min(1, r.t / ROCKET_T);
      const z = r.z0 + (r.z1 - r.z0) * (1 - (1 - u) * (1 - u));
      r.sp.position.set(r.x + Math.sin(r.t * 20) * 0.3, z, -r.y);
      if (u >= 1) {
        r.active = false; r.sp.visible = false;
        spawnBurst(r.x, r.y, z, r.big);
      }
    }
    const drag = Math.exp(-1.6 * dt), g = 5 * dt;
    for (const bu of burstPool) {
      if (!bu.active) continue;
      bu.t += dt;
      const arr = bu.pts.geometry.attributes.position.array, vel = bu.vel;
      for (let k = 0; k < bu.n * 3; k += 3) {
        vel[k] *= drag; vel[k + 1] = vel[k + 1] * drag - g; vel[k + 2] *= drag;
        arr[k] += vel[k] * dt; arr[k + 1] += vel[k + 1] * dt; arr[k + 2] += vel[k + 2] * dt;
      }
      bu.pts.geometry.attributes.position.needsUpdate = true;
      const fade = 1 - bu.t / bu.life;
      bu.pts.material.opacity = Math.max(0, fade < 0.4 ? fade / 0.4 * (0.6 + 0.4 * Math.random()) : 1);
      bu.flash.material.opacity = Math.max(0, 1 - bu.t * 4);
      if (bu.t >= bu.life) { bu.active = false; bu.pts.visible = false; bu.flash.visible = false; }
    }
  }

  function buildNav() {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffe14d, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, fog: false });
    navRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 48), mat);
    navRing.rotation.x = -Math.PI / 2;
    navDot = new THREE.Mesh(new THREE.CircleGeometry(0.35, 20), mat.clone());
    navDot.rotation.x = -Math.PI / 2;
    navRing.renderOrder = navDot.renderOrder = 2;
    scene.add(navRing, navDot);
  }

  // 着地点ナビ: 最初は大きな輪で、落下が近づくほど落下点に絞られる
  function updateNav(state) {
    const b = state.ball;
    const on = state.nav && state.phase === 'flight' && b && b.nav && !b.waiting && !b.caught && !b.landed && b.t > 0.25;
    navRing.visible = navDot.visible = !!on;
    if (!on) return;
    const n = b.nav;
    const u = Math.max(0, Math.min(1, (n.t - b.t) / n.t));
    const r = 1.1 + 9 * u * u;
    navRing.position.set(n.x, 0.07, -n.y);
    navRing.scale.setScalar(r);
    navDot.position.set(n.x, 0.08, -n.y);
    const pulse = 0.65 + 0.3 * Math.sin(state.time * 10);
    navRing.material.opacity = pulse;
    navDot.material.opacity = 0.35 + 0.5 * (1 - u);
    navRing.material.color.setHex(n.jump ? 0xff7043 : 0xffe14d);
    navDot.material.color.copy(navRing.material.color);
  }

  // ---------- 初期化 ----------
  function init(canvas) {
    // スマホは描画解像度を抑える(高精細画面ではアンチエイリアスも省く)
    const dpr = window.devicePixelRatio || 1;
    const touch = window.matchMedia('(pointer: coarse)').matches;
    quality.max = Math.min(dpr, touch ? 1.5 : 2);
    quality.pr = quality.max;
    renderer = new THREE.WebGLRenderer({ canvas, antialias: dpr < 2, powerPreference: 'high-performance' });
    renderer.setPixelRatio(quality.pr);
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0a0d1c);
    scene.fog = new THREE.Fog(0x141a33, 180, 520);
    camera = new THREE.PerspectiveCamera(64, W / H, 0.1, 1200);

    const sky = new THREE.Mesh(new THREE.SphereGeometry(800, 24, 16), new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false }));
    scene.add(sky);
    const starPos = [];
    for (let i = 0; i < 500; i++) {
      const az = Math.random() * Math.PI * 2, el = 0.12 + Math.random() * 1.4;
      starPos.push(Math.cos(el) * Math.cos(az) * 700, Math.sin(el) * 700, Math.cos(el) * Math.sin(az) * 700);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
    scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.8 })));

    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x2a3a20, 1.6));
    const key = new THREE.DirectionalLight(0xfff4e0, 2.2);
    key.position.set(30, 80, 40);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xd0dcff, 0.8);
    fill.position.set(-40, 60, -80);
    scene.add(fill);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(GX1 - GX0, GY1 - GY0),
      new THREE.MeshLambertMaterial({ map: groundTexture() })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.copy(V((GX0 + GX1) / 2, (GY0 + GY1) / 2, 0));
    scene.add(ground);
    // 観客席の下を埋める地面
    const under = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshLambertMaterial({ color: 0x1a1f2a }));
    under.rotation.x = -Math.PI / 2;
    under.position.y = -0.05;
    scene.add(under);

    buildStadium();
    buildPlayers();
    buildBall();
    buildNav();
    buildFireworks();
    prewarm();
    ready = true;
  }

  // 最初のプレイ中に初めて表示する物(ボール・ナビ・花火)のシェーダーを先に準備しておく
  function prewarm() {
    const hidden = [];
    scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    renderer.compile(scene, camera);
    for (const o of hidden) o.visible = false;
  }

  // 重い端末では描画解像度を自動で下げる
  const quality = { max: 1, pr: 1, frames: 0, time: 0, warm: 0, w: 0, h: 0 };
  function adaptQuality(dt) {
    quality.warm += dt;
    if (quality.warm < 3 || quality.pr <= 1) return;
    quality.frames++; quality.time += dt;
    if (quality.time < 2) return;
    const avg = quality.time / quality.frames;
    quality.frames = 0; quality.time = 0;
    if (avg > 1 / 48) {
      quality.pr = Math.max(1, quality.pr - 0.25);
      renderer.setPixelRatio(quality.pr);
      renderer.setSize(quality.w, quality.h, false);
    }
  }

  function resize(cssW, cssH, logicalW) {
    if (!ready) return;
    quality.w = cssW; quality.h = cssH;
    W = logicalW;
    camera.aspect = cssW / cssH;
    camera.updateProjectionMatrix();
    renderer.setSize(cssW, cssH, false);
  }

  // ---------- 毎フレーム ----------
  const gait = { ph: 0, t: undefined }; // 走りの位相
  function poseFielder(f, jumpH, time, b) {
    const r = fielderRig;
    r.root.position.set(f.x, jumpH, -f.y);
    r.root.rotation.y = Math.PI - f.face;
    const speed = Math.hypot(f.vx, f.vy);
    r.body.rotation.set(0, 0, 0);
    r.body.position.set(0, 0, 0);
    r.armL.rotation.set(0, 0, 0); r.armR.rotation.set(0, 0, 0);
    r.legL.rotation.set(0, 0, 0); r.legR.rotation.set(0, 0, 0);
    r.kneeL.rotation.set(0, 0, 0); r.kneeR.rotation.set(0, 0, 0);
    r.elbowL.rotation.set(0, 0, 0); r.elbowR.rotation.set(0, 0, 0);
    // 角度の向き: 脚・腕の rotation.x がマイナスで前へ、膝はプラスで曲がる(かかとが後ろ)、肘はマイナスで曲がる
    if (f.mode === 'dive' || f.mode === 'down') {
      // 頭から飛び込み、両腕をまっすぐ前へ伸ばす
      const t = f.mode === 'dive' ? Math.min(1, f.t / 0.2) : 1;
      r.body.rotation.x = 1.45 * t;
      r.body.position.set(0, -0.15 * t, 0);
      r.armL.rotation.x = -2.95 * t; r.armR.rotation.x = -2.7 * t; r.armR.rotation.z = -0.15 * t;
      r.elbowR.rotation.x = -0.25 * t;
      r.legL.rotation.x = 0.15; r.legR.rotation.x = -0.05;
      r.kneeL.rotation.x = 0.5 * t; r.kneeR.rotation.x = 0.9 * t;
    } else if (f.mode === 'jump') {
      // フェンス際のジャンプ: グラブの腕を真上へ伸ばし、片膝を引き上げる
      r.armL.rotation.x = -3.0; r.armL.rotation.z = 0.2;
      r.armR.rotation.x = -0.7; r.elbowR.rotation.x = -1.2;
      r.legL.rotation.x = -0.9; r.kneeL.rotation.x = 1.3;
      r.legR.rotation.x = 0.25; r.kneeR.rotation.x = 0.35;
    } else {
      // 走り: 腿を上げて膝を曲げ、肘を曲げて腕を振る。止まっているときは軽く構える
      const swing = Math.min(1, speed / 6);
      // 足の運びの位相は毎フレーム少しずつ進める(経過時間×速さにすると、速さが変わった瞬間に位相が飛んで腕がばたつく)
      // 1 秒あたりの歩数は全力でも約 4.4 歩(脚の 1 往復 = 2 歩)
      const dt = Math.min(0.1, Math.max(0, time - (gait.t ?? time)));
      gait.t = time;
      gait.ph += dt * Math.PI * 2 * (0.9 + Math.min(speed, 9) * 0.15);
      const ph = gait.ph;
      const sL = Math.sin(ph), sR = -sL;
      r.legL.rotation.x = -sL * swing * 0.85;
      r.legR.rotation.x = -sR * swing * 0.85;
      // 後ろへ蹴った脚(腿が後ろ)は膝を大きく曲げる
      r.kneeL.rotation.x = (0.15 + Math.max(0, Math.cos(ph)) * 1.1 + Math.max(0, sL) * 0.5) * swing + 0.08;
      r.kneeR.rotation.x = (0.15 + Math.max(0, -Math.cos(ph)) * 1.1 + Math.max(0, sR) * 0.5) * swing + 0.08;
      // 腕は肘を約 90° に曲げたまま、肩から前後に振る(振り幅は脚より小さめ)
      r.armL.rotation.x = sL * swing * 0.6 - (speed < 1 ? 0.35 : 0);
      r.armR.rotation.x = sR * swing * 0.6;
      r.armL.rotation.z = 0.08; r.armR.rotation.z = -0.08;
      r.elbowL.rotation.x = -(speed < 1 ? 0.9 : 0.5 + 0.8 * swing);
      r.elbowR.rotation.x = -(0.3 + 1.0 * swing);
      r.body.rotation.x = Math.min(0.35, speed * 0.03) + (speed < 1 ? 0.12 : 0);
      r.body.position.y = Math.abs(Math.sin(ph)) * 0.05 * swing - (speed < 1 ? 0.03 : 0);
      if (speed < 1) { r.kneeL.rotation.x = r.kneeR.rotation.x = 0.28; r.legL.rotation.x = r.legR.rotation.x = -0.15; }
    }
    // 捕ったらグラブを高く掲げる
    if (b && b.caught && f.mode !== 'dive' && f.mode !== 'down') {
      r.armL.rotation.x = -2.9; r.armL.rotation.z = 0.15; r.elbowL.rotation.x = -0.1;
    }
    // ボールが近づいたらグラブを差し出す
    if (b && !b.waiting && !b.landed && !b.caught && f.mode !== 'dive' && f.mode !== 'down') {
      const dx = b.x - f.x, dy = b.y - f.y, dh = Math.hypot(dx, dy);
      if (dh < 4.5 && b.z < 6 && b.vz < 0) {
        const sf = Math.sin(f.face), cf = Math.cos(f.face);
        const fwd = dx * sf + dy * cf, right = dx * cf - dy * sf;
        const elev = Math.atan2(b.z - 1.5 - jumpH * 0.5, Math.max(0.3, fwd));
        const w = Math.min(1, (4.5 - dh) / 2);
        r.armL.rotation.x = r.armL.rotation.x * (1 - w) + Math.max(-3.1, Math.min(-0.4, -(Math.PI / 2 + elev))) * w;
        r.armL.rotation.z = Math.max(-1.0, Math.min(1.0, -Math.atan2(right, 1.2))) * w;
        r.elbowL.rotation.x = r.elbowL.rotation.x * (1 - w) - 0.15 * w;
      }
    }
    fielderShadow.position.set(f.x, 0.03, -f.y);
    const s = 1 - Math.min(0.5, jumpH * 0.3);
    fielderShadow.scale.setScalar(f.mode === 'down' || f.mode === 'dive' ? 1.5 : s);
  }

  function render(state, dt, info) {
    if (!ready) return;
    const f = state.fielder;
    const b = state.ball;
    updateScoreboard(state);

    poseFielder(f, info.jumpHeight(f), state.time, b);
    updateFireworks(dt);
    updateNav(state);
    adaptQuality(dt);

    // ピッチャーとバッター
    const pt = state.phase === 'ready' ? state.phaseT : 9;
    pitcher.armR.rotation.x = pt < 1.3 ? -Math.min(1, pt / 1.0) * 3.0 : -0.5;
    const sw = state.phase === 'flight' || state.phase === 'result' ? Math.min(1, (b && !b.waiting ? b.t : 0) / 0.15) : 0;
    batter.bat.rotation.set(-0.4 - sw * 1.0, 0, 0.6 - sw * 3.4);

    // ボール
    const show = b && !b.waiting;
    ballMesh.visible = show;
    ballShadow.visible = show && !b.caught;
    if (show) {
      if (b.caught) {
        fielderRig.root.updateMatrixWorld(true);
        fielderRig.glove.getWorldPosition(ballMesh.position);
        ballMesh.position.y += 0.12; // グラブからのぞかせる
      } else {
        ballMesh.position.set(b.x, b.z + BALL_R * 0.5, -b.y);
      }
      ballShadow.position.set(b.x, 0.04, -b.y);
      const s = Math.max(0.6, 1 - b.z * 0.012);
      ballShadow.scale.setScalar(s);
      ballShadow.material.opacity = Math.max(0.3, 0.6 - b.z * 0.01);
      if (!b.caught && !b.landed) {
        const last = trailPts[trailPts.length - 1];
        if (!last || Math.hypot(last.x - b.x, last.y - b.y, last.z - b.z) > 1.2) {
          trailPts.push({ x: b.x, y: b.y, z: b.z });
          if (trailPts.length > 40) trailPts.shift();
        }
      }
    }
    if (!show || (b && b.t < 0.05)) trailPts = [];
    const arr = trailLine.geometry.attributes.position.array;
    for (let i = 0; i < 40; i++) {
      const p = trailPts[Math.min(i, trailPts.length - 1)];
      if (p) { arr[i * 3] = p.x; arr[i * 3 + 1] = p.z; arr[i * 3 + 2] = -p.y; }
    }
    trailLine.geometry.attributes.position.needsUpdate = true;
    trailLine.geometry.setDrawRange(0, trailPts.length);
    trailLine.visible = trailPts.length > 1 && !(b && b.caught);

    // カメラ: 野手の背中越しにホームを見る
    const F = info.forward(f);
    const k = 1 - Math.exp(-5 * dt);
    if (!cam.init) { cam.fx = F.x; cam.fy = F.y; cam.init = true; }
    cam.fx += (F.x - cam.fx) * k; cam.fy += (F.y - cam.fy) * k;
    const fl = Math.hypot(cam.fx, cam.fy); cam.fx /= fl; cam.fy /= fl;
    // フェンス際ではカメラがフェンスの外(通路の上)に出るので、少し高くしてフェンスを半透明にする
    const back = 7.5;
    const cx = f.x - cam.fx * back, cy = f.y - cam.fy * back;
    const out = Math.max(0, Math.hypot(cx, cy) - (FENCE - 1));
    const camH = 3.0 + Math.min(3.5, out * 0.6);
    fenceMat.opacity += ((out > 0.5 ? 0.3 : 1) - fenceMat.opacity) * k;
    fenceMat.transparent = fenceMat.opacity < 0.99;
    fenceMat.depthWrite = !fenceMat.transparent;
    // 野手の上半身が画面から切れない範囲でボールを追って見上げる
    const halfV = camera.fov * Math.PI / 360;
    const maxPitch = halfV - Math.atan2(camH - 0.9, back) - 0.05;
    let pitch = Math.min(state.phase === 'result' && b && b.caught ? 0.3 : 0.08, maxPitch);
    if (show && !b.caught) {
      const along = (b.x - cx) * cam.fx + (b.y - cy) * cam.fy;
      const elev = Math.atan2(b.z - camH, Math.max(0.5, along));
      pitch = Math.min(maxPitch, Math.max(pitch, elev - halfV * 0.6));
    }
    cam.pitch += (pitch - cam.pitch) * (1 - Math.exp(-3 * dt));
    camera.position.set(cx, camH, -cy);
    const look = 40;
    camera.lookAt(cx + cam.fx * look, camH + Math.tan(cam.pitch) * look, -(cy + cam.fy * look));

    renderer.render(scene, camera);
  }

  const tmp = new THREE.Vector3();
  function project(x, y, z) {
    tmp.set(x, z, -y).project(camera);
    return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H, behind: tmp.z > 1 };
  }

  return { init, render, resize, project, firework, ROCKET_T, get info() { return renderer.info; }, get pixelRatio() { return quality.pr; } };
})();
