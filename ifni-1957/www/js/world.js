// Mundo 3D: terreno del Anti-Atlas / Sáhara, vegetación, parapetos, fuerte, soldados y avión.
// Gestión de color: los colores se escriben en sRGB y se convierten a lineal (salida sRGB + tone mapping ACES).
const World = (() => {
  const C = THREE;
  let M = null, seed = 1;
  const lin = h => new C.Color(h).convertSRGBToLinear();
  const mats = {};
  function mat(c, tipo, extra) {
    const k = c + '|' + (tipo || '') + '|' + (extra ? JSON.stringify(extra) : '');
    if (mats[k]) return mats[k];
    const o = Object.assign({ color: lin(c) }, extra || {});
    return mats[k] = tipo === 'phong' ? new C.MeshPhongMaterial(o) : new C.MeshLambertMaterial(o);
  }
  function rng(s) {
    s = Math.floor(s * 100000) | 0;
    return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  }

  // ---------- ruido y altura ----------
  function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); }
  function vnoise(x, z) {
    const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, z) { let s = 0, a = 1, f = 1, t = 0; for (let i = 0; i < 4; i++) { s += a * vnoise(x * f, z * f); t += a; a *= 0.5; f *= 2.03; } return s / t; }
  function pathX(z) { return Math.sin(z * 0.013 + seed) * 14 + Math.sin(z * 0.031) * 5; }
  function height(x, z) {
    if (!M) return 0;
    if (M.sierra) { let hs = Sierra.alto(x, z); for (let i = 0; i < M.bumps.length; i++) { const b = M.bumps[i], dx = x - b[0], dz = z - b[1]; hs += b[3] * Math.exp(-(dx * dx + dz * dz) / (b[2] * b[2] * 0.5)); } return hs; }
    let h = (fbm(x * 0.011 + 50, z * 0.011 + 50) - 0.5) * 2 * M.amp + (fbm(x * 0.05, z * 0.05) - 0.5) * M.amp * 0.22;
    const side = Math.abs(x);
    const lad = M.mapa ? 185 : 110; if (side > lad) h += (Math.min(side, 430) - lad) * (M.desierto ? 0.04 : 0.22); // las laderas dejan de subir lejos del valle
    for (let i = 0; i < M.bumps.length; i++) {
      const b = M.bumps[i], dx = x - b[0], dz = z - b[1];
      h += b[3] * Math.exp(-(dx * dx + dz * dz) / (b[2] * b[2] * 0.5));
    }
    if (M.mar) h = Math.max(-7, h - Math.max(0, z - 228) * 0.35);
    return h;
  }
  function pendiente(x, z) { return (Math.abs(height(x + 2, z) - height(x - 2, z)) + Math.abs(height(x, z + 2) - height(x, z - 2))) / 4; }

  // ---------- colisiones (círculos en rejilla) y obstáculos para balas ----------
  const CELL = 8, grid = new Map(), blockers = [], circulos = [];
  function addCircle(x, z, r) {
    const c = { x, z, r }; circulos.push(c);
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++)
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const k = i + ',' + j; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(c);
      }
  }
  // casas con piso alto: devuelve la altura del suelo que pisa quien está en (x,z) a la altura y
  const pisos = [];
  function piso(x, z, y, h) {
    for (const c of pisos) { const dx = x - c.x, dz = z - c.z; if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue;
      const u = c.c2 * dx - c.s2 * dz, v = c.s2 * dx + c.c2 * dz; if (Math.abs(u) > c.wd / 2) continue;
      if (v > c.dp / 2 - 0.2 && v < c.dp / 2 + 1.35 && y > c.y + 1.7) return c.y + 3.05; // balcón
      if (Math.abs(v) > c.dp / 2) continue;
      if (v < -c.dp / 2 + 1.55 && u <= c.u0 && u >= c.u1) return Math.max(h, c.y + (c.u0 - u) / (c.u0 - c.u1) * 3.05);
      return y > c.y + 1.7 ? c.y + 3.05 : h; }
    return h;
  }
  // ciudad levantada sobre un plano real: rejilla de alturas de edificio (0 = calle)
  let MP = null;
  const mpAlt = (x, z) => { const i = Math.floor((x - MP.x0) / MP.c), j = Math.floor((z - MP.z0) / MP.c); return i < 0 || j < 0 || i >= MP.nx || j >= MP.nz ? 0 : MP.alt[i * MP.nz + j]; };
  function mpColisiona(p, r, tq) {
    const c = MP.c, i0 = Math.floor((p.x - MP.x0) / c), j0 = Math.floor((p.z - MP.z0) / c);
    const n = Math.ceil(r / c); for (let i = i0 - n; i <= i0 + n; i++) for (let j = j0 - n; j <= j0 + n; j++) {
      if (i < 0 || j < 0 || i >= MP.nx || j >= MP.nz || !MP.alt[i * MP.nz + j] || (tq && MP.alt[i * MP.nz + j] < 1.7)) continue; // un carro pasa por encima del escombro
      const ax = MP.x0 + i * c, az = MP.z0 + j * c, qx = Math.max(ax, Math.min(p.x, ax + c)), qz = Math.max(az, Math.min(p.z, az + c)), dx = p.x - qx, dz = p.z - qz, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); p.x = qx + dx / d * r; p.z = qz + dz / d * r; }
      else { const ex = [p.x - ax, ax + c - p.x, p.z - az, az + c - p.z], m = Math.min(...ex); if (m === ex[0]) p.x = ax - r; else if (m === ex[1]) p.x = ax + c + r; else if (m === ex[2]) p.z = az - r; else p.z = az + c + r; }
    }
  }
  function libreCerca(x, z) { // la calle más próxima a un punto que ha caído dentro de un edificio
    if (!MP || !mpAlt(x, z)) return null;
    for (let r = 1; r < 40; r++) for (let a = 0; a < 16; a++) { const X = x + Math.cos(a * 0.3927) * r * MP.c * 0.7, Z = z + Math.sin(a * 0.3927) * r * MP.c * 0.7; if (!mpAlt(X, Z) && !mpAlt(X + 0.7, Z) && !mpAlt(X - 0.7, Z) && !mpAlt(X, Z + 0.7) && !mpAlt(X, Z - 0.7)) return [X, Z]; }
    return null;
  }
  function calle(x, z) { if (!MP) return ''; let m = '', md = 26 * 26; for (const q of MP.calles) { const d = (q[0] - x) * (q[0] - x) + (q[1] - z) * (q[1] - z); if (d < md) { md = d; m = q[2]; } } return m; }
  // modo 1 (vehículos): pasan por encima de sacos y barricadas; modo 2 (carro del jugador): además revienta tabiques
  function colisiona(p, r, modo) {
    if (modo == null) modo = r >= 1.3 ? 1 : 0;
    if (MP) mpColisiona(p, r, modo > 0);
    const l = grid.get(Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL));
    if (!l) return;
    for (let n = 0; n < l.length; n++) {
      const c = l[n]; if (modo && c.r < 1 && (modo === 2 || c.r >= 0.6)) continue;
      const dx = p.x - c.x, dz = p.z - c.z, m = c.r + r, d2 = dx * dx + dz * dz;
      if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2); p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
    }
  }
  // obstáculo útil como cobertura más cercano a (x,z)
  function coberturaCerca(x, z, rad) {
    let mejor = null, md = rad * rad;
    for (let i = Math.floor((x - rad) / CELL); i <= Math.floor((x + rad) / CELL); i++)
      for (let j = Math.floor((z - rad) / CELL); j <= Math.floor((z + rad) / CELL); j++) {
        const l = grid.get(i + ',' + j); if (!l) continue;
        for (const c of l) { if (c.r < 0.55) continue; const d = (c.x - x) ** 2 + (c.z - z) ** 2; if (d < md) { md = d; mejor = c; } }
      }
    return mejor;
  }
  const ray = new C.Raycaster();
  function obstaculo(o, dir, maxD) {
    ray.set(o, dir); ray.far = maxD;
    const hits = ray.intersectObjects(blockers, false);
    let d = hits.length ? hits[0].distance : maxD;
    if (MP) for (let t = 0.6; t < d; t += 0.9) { const x = o.x + dir.x * t, z = o.z + dir.z * t, a = mpAlt(x, z); if (a && o.y + dir.y * t < MP.y0 + a) { d = Math.max(0, t - 0.5); break; } }
    for (let t = 1.5; t < d; t += 2) {
      if (o.y + dir.y * t < height(o.x + dir.x * t, o.z + dir.z * t)) return Math.max(0, t - 1);
    }
    return d;
  }

  // ---------- texturas procedurales ----------
  function canvasTex(w, h, pinta, srgb) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; pinta(c.getContext('2d'), w, h);
    const t = new C.CanvasTexture(c); if (srgb !== false) t.encoding = C.sRGBEncoding; return t;
  }
  const TEX = {};
  function tex() {
    if (TEX.humo) return TEX;
    TEX.humo = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(32, 32, 2, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.5, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
    TEX.fogon = canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,250,225,1)'); r.addColorStop(0.25, 'rgba(255,205,90,.95)'); r.addColorStop(1, 'rgba(255,120,0,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });
    TEX.marca = canvasTex(64, 64, (g) => { g.fillStyle = '#f2b90f'; g.strokeStyle = '#1d1710'; g.lineWidth = 5; g.beginPath(); g.moveTo(8, 10); g.lineTo(56, 10); g.lineTo(32, 54); g.closePath(); g.stroke(); g.fill(); });
    TEX.bandera = canvasTex(96, 64, (g) => { g.fillStyle = '#c60b1e'; g.fillRect(0, 0, 96, 64); g.fillStyle = '#ffc400'; g.fillRect(0, 16, 96, 32); });
    TEX.suelo = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = 'rgb(232,232,232)'; g.fillRect(0, 0, w, h);
      const id = g.getImageData(0, 0, w, h), d = id.data;
      for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 30; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
      g.putImageData(id, 0, 0);
      const rep = (fn) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) fn(ox, oy); };
      // manchas grandes de tierra más clara y más oscura
      for (let i = 0; i < 26; i++) { const x = Math.random() * w, y = Math.random() * h, r = 30 + Math.random() * 60, osc = Math.random() < 0.5; rep((ox, oy) => { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, osc ? 'rgba(150,140,125,.22)' : 'rgba(255,252,244,.22)'); gr.addColorStop(1, 'rgba(200,200,200,0)'); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); }); }
      // grietas de tierra seca
      g.lineWidth = 1; g.strokeStyle = 'rgba(120,105,90,.35)';
      for (let i = 0; i < 34; i++) { let x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6.28; const pts = [[x, y]]; for (let k = 0; k < 7; k++) { a += (Math.random() - 0.5) * 1.3; x += Math.cos(a) * (6 + Math.random() * 12); y += Math.sin(a) * (6 + Math.random() * 12); pts.push([x, y]); } rep((ox, oy) => { g.beginPath(); pts.forEach((p, k) => k ? g.lineTo(p[0] + ox, p[1] + oy) : g.moveTo(p[0] + ox, p[1] + oy)); g.stroke(); }); }
      // guijarros con su sombra
      for (let i = 0; i < 900; i++) {
        const x = Math.random() * w, y = Math.random() * h, r = 0.8 + Math.random() * (i < 60 ? 5 : 2.4), c = 150 + Math.random() * 100 | 0, an = Math.random() * 3;
        rep((ox, oy) => { g.fillStyle = 'rgba(70,60,50,.35)'; g.beginPath(); g.ellipse(x + ox + r * 0.35, y + oy + r * 0.35, r, r * 0.7, an, 0, 6.3); g.fill(); g.fillStyle = 'rgba(' + c + ',' + (c - 6) + ',' + (c - 14) + ',.85)'; g.beginPath(); g.ellipse(x + ox, y + oy, r, r * 0.7, an, 0, 6.3); g.fill(); });
      }
    }, false);
    TEX.suelo.wrapS = TEX.suelo.wrapT = C.RepeatWrapping; TEX.suelo.repeat.set(70, 70); TEX.suelo.anisotropy = 8;
    TEX.adoquin = canvasTex(256, 256, (g, w, h) => { // adoquín gris de medina, en hiladas trabadas
      g.fillStyle = 'rgb(150,150,148)'; g.fillRect(0, 0, w, h);
      for (let j = 0; j < 8; j++) for (let i = -1; i < 4; i++) { const x = i * 64 + (j % 2) * 32, y = j * 32, c = 196 + Math.random() * 50 | 0; g.fillStyle = 'rgb(' + c + ',' + c + ',' + (c - 4) + ')'; g.fillRect(x + 2, y + 2, 60, 28); g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x + 2, y + 2, 60, 3); g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(x + 2, y + 26, 60, 4); }
      const id = g.getImageData(0, 0, w, h), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 22; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(id, 0, 0);
    }, false);
    TEX.adoquin.wrapS = TEX.adoquin.wrapT = C.RepeatWrapping; TEX.adoquin.repeat.set(400, 400); TEX.adoquin.anisotropy = 8;
    TEX.revoco = TEX.suelo.clone(); TEX.revoco.needsUpdate = true; TEX.revoco.repeat.set(2, 1);
    TEX.hierba = canvasTex(64, 64, (g) => {
      for (let i = 0; i < 26; i++) {
        const x = 6 + Math.random() * 52, hgt = 22 + Math.random() * 38, inc = (Math.random() - 0.5) * 22, c = Math.random();
        g.strokeStyle = 'rgb(' + (150 + c * 70 | 0) + ',' + (130 + c * 55 | 0) + ',' + (70 + c * 30 | 0) + ')'; g.lineWidth = 1.2 + Math.random() * 1.4;
        g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x + inc * 0.3, 64 - hgt * 0.6, x + inc, 64 - hgt); g.stroke();
      }
    });
    TEX.hierba.anisotropy = 4;
    TEX.madera = canvasTex(64, 256, (g, w, h) => {
      g.fillStyle = '#6b4526'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 26; i++) { g.strokeStyle = 'rgba(' + (150 + Math.random() * 50 | 0) + ',' + (96 + Math.random() * 30 | 0) + ',52,' + (0.1 + Math.random() * 0.16) + ')'; g.lineWidth = 1 + Math.random() * 2.5; const x = Math.random() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 6, h * 0.3, x - 6, h * 0.7, x + 3, h); g.stroke(); }
      for (let i = 0; i < 3; i++) { const x = 8 + Math.random() * (w - 16), y = Math.random() * h; for (let r = 9; r > 1; r -= 2) { g.strokeStyle = 'rgba(36,20,8,' + (0.5 - r * 0.04) + ')'; g.lineWidth = 1; g.beginPath(); g.ellipse(x, y, r * 0.6, r * 1.6, 0, 0, 6.3); g.stroke(); } }
      for (let i = 0; i < 70; i++) { g.strokeStyle = 'rgba(' + (40 + Math.random() * 40 | 0) + ',22,8,' + (0.2 + Math.random() * 0.3) + ')'; g.lineWidth = 0.5 + Math.random() * 1.5; const x = Math.random() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 4, h * 0.3, x - 4, h * 0.7, x + 2, h); g.stroke(); }
    });
    // ruido de grano fino sobre un lienzo (multiplicador de luminancia)
    const grano = (g, w, h, amp) => { const id = g.getImageData(0, 0, w, h), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * amp; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(id, 0, 0); };
    const rw = (t, rx, ry) => { t.wrapS = t.wrapT = C.RepeatWrapping; t.repeat.set(rx || 1, ry || 1); t.anisotropy = 4; return t; };
    // bocanada de humo o polvo: varios lóbulos irregulares en vez de un disco
    TEX.bocanada = canvasTex(128, 128, (g, w) => {
      for (let i = 0; i < 22; i++) { const a = Math.random() * 6.28, d = Math.random() * 30, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = 14 + Math.random() * 22, c = 215 + Math.random() * 40 | 0, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(' + c + ',' + c + ',' + c + ',.5)'); gr.addColorStop(0.6, 'rgba(' + c + ',' + c + ',' + c + ',.2)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }
      const m = g.createRadialGradient(64, 64, 40, 64, 64, 64); m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(1, 'rgba(0,0,0,1)'); g.globalCompositeOperation = 'destination-out'; g.fillStyle = m; g.fillRect(0, 0, w, w); g.globalCompositeOperation = 'source-over';
    });
    // roca: vetas, grietas y líquenes
    TEX.roca = rw(canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = 'rgb(205,203,198)'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) { const x = Math.random() * w, y = Math.random() * h, r = 10 + Math.random() * 40, o = Math.random() < 0.55; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, o ? 'rgba(105,98,90,.3)' : 'rgba(255,252,244,.28)'); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); } }
      g.lineWidth = 1;
      for (let i = 0; i < 46; i++) { let x = Math.random() * w, y = Math.random() * h, a = Math.random() * 6.28; g.strokeStyle = 'rgba(60,52,46,' + (0.25 + Math.random() * 0.4) + ')'; g.lineWidth = 0.6 + Math.random() * 1.4; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 9; k++) { a += (Math.random() - 0.5) * 1.1; x += Math.cos(a) * (5 + Math.random() * 12); y += Math.sin(a) * (5 + Math.random() * 12); g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 700; i++) { const c = Math.random() < 0.5 ? 90 : 235; g.fillStyle = 'rgba(' + c + ',' + c + ',' + (c - 10) + ',' + (0.15 + Math.random() * 0.3) + ')'; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2.5, 1 + Math.random() * 2); }
      grano(g, w, h, 26);
    }, false), 2, 2);
    // muro de adobe o encalado: zócalo húmedo, chorreones desde la cornisa, desconchones y paja
    TEX.adobe = canvasTex(512, 256, (g, w, h) => {
      g.fillStyle = 'rgb(236,234,228)'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 60; i++) { const x = Math.random() * w, y = Math.random() * h, r = 14 + Math.random() * 46, o = Math.random() < 0.6; for (const ox of [-w, 0, w]) { const gr = g.createRadialGradient(x + ox, y, 0, x + ox, y, r); gr.addColorStop(0, o ? 'rgba(150,135,112,.2)' : 'rgba(255,255,250,.3)'); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(x + ox - r, y - r, r * 2, r * 2); } }
      for (let i = 0; i < 9; i++) { const x = Math.random() * w, y = 30 + Math.random() * (h - 70), n = 7 + (Math.random() * 5 | 0); for (const ox of [-w, 0, w]) { g.fillStyle = 'rgba(150,128,100,.32)'; g.strokeStyle = 'rgba(90,74,56,.3)'; g.lineWidth = 1; g.beginPath(); for (let k = 0; k < n; k++) { const a = k / n * 6.28, r = (5 + Math.random() * 9) * (1 + 0.4 * Math.sin(a * 2 + i)); const px = x + ox + Math.cos(a) * r * 1.5, py = y + Math.sin(a) * r; k ? g.lineTo(px, py) : g.moveTo(px, py); } g.closePath(); g.fill(); g.stroke(); } }
      for (let i = 0; i < 70; i++) { const x = Math.random() * w, l = 20 + Math.random() * 110, gr = g.createLinearGradient(0, 0, 0, l); gr.addColorStop(0, 'rgba(92,78,62,' + (0.12 + Math.random() * 0.22) + ')'); gr.addColorStop(1, 'rgba(92,78,62,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + Math.random() * 7, l); }
      const z = g.createLinearGradient(0, h - 70, 0, h); z.addColorStop(0, 'rgba(110,88,62,0)'); z.addColorStop(0.6, 'rgba(110,88,62,.3)'); z.addColorStop(1, 'rgba(84,66,46,.62)'); g.fillStyle = z; g.fillRect(0, h - 70, w, 70);
      const c = g.createLinearGradient(0, 0, 0, 16); c.addColorStop(0, 'rgba(70,58,46,.4)'); c.addColorStop(1, 'rgba(70,58,46,0)'); g.fillStyle = c; g.fillRect(0, 0, w, 16);
      for (let i = 0; i < 900; i++) { g.strokeStyle = 'rgba(' + (Math.random() < 0.5 ? '90,74,52' : '250,246,232') + ',' + (0.2 + Math.random() * 0.3) + ')'; g.lineWidth = 0.7; const x = Math.random() * w, y = Math.random() * h, a = Math.random() * 3.14; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 4, y + Math.sin(a) * 4); g.stroke(); }
      grano(g, w, h, 18);
    }, false);
    TEX.adobe.wrapS = C.RepeatWrapping; TEX.adobe.anisotropy = 4;
    // saco terrero: trama de arpillera y costura
    TEX.saco = rw(canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = 'rgb(222,220,212)'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) { g.fillStyle = 'rgba(96,84,62,.3)'; g.fillRect(0, y, w, 1); } for (let x = 0; x < w; x += 3) { g.fillStyle = 'rgba(96,84,62,.24)'; g.fillRect(x, 0, 1, h); }
      for (let i = 0; i < 14; i++) { const x = Math.random() * w, y = Math.random() * h, r = 10 + Math.random() * 26, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(96,80,56,.35)'); gr.addColorStop(1, 'rgba(96,80,56,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
      g.strokeStyle = 'rgba(60,48,34,.7)'; g.lineWidth = 2; g.setLineDash([5, 4]); g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke(); g.setLineDash([]);
      grano(g, w, h, 30);
    }, false), 2, 1);
    // follaje: hojas pequeñas claras y oscuras
    TEX.follaje = rw(canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = 'rgb(150,150,140)'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 1300; i++) { const c = 80 + Math.random() * 175 | 0, x = Math.random() * w, y = Math.random() * h, a = Math.random() * 3.14; g.fillStyle = 'rgba(' + c + ',' + c + ',' + (c * 0.8 | 0) + ',.8)'; g.beginPath(); g.ellipse(x, y, 1.2 + Math.random() * 3, 0.8 + Math.random() * 1.4, a, 0, 6.3); g.fill(); }
    }, false), 3, 3);
    // palma: raquis con foliolos, recortada por alfa
    TEX.palma = canvasTex(64, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.lineCap = 'round';
      for (let y = 6; y < h - 4; y += 4) { const t = y / h, l = (0.25 + 0.75 * Math.sin(Math.min(1, t * 1.25) * Math.PI) ** 0.6) * 30; const c = 110 + Math.random() * 90 | 0; g.strokeStyle = 'rgb(' + (c * 0.72 | 0) + ',' + c + ',' + (c * 0.42 | 0) + ')'; g.lineWidth = 2.2; for (const sg of [-1, 1]) { g.beginPath(); g.moveTo(32, y); g.lineTo(32 + sg * l, y - 9 - Math.random() * 4); g.stroke(); } }
      g.strokeStyle = 'rgb(120,116,60)'; g.lineWidth = 3; g.beginPath(); g.moveTo(32, 0); g.lineTo(32, h); g.stroke();
    });
    // mata seca del desierto: ramas desde el pie y hoja menuda, recortada por alfa
    TEX.mata = canvasTex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.lineCap = 'round';
      const rama = (x, y, a, l, gr) => { if (l < 5) { for (let k = 0; k < 4; k++) { const c = 120 + Math.random() * 90 | 0; g.fillStyle = 'rgb(' + (c * 0.8 | 0) + ',' + c + ',' + (c * 0.5 | 0) + ')'; g.beginPath(); g.ellipse(x + (Math.random() - 0.5) * 9, y + (Math.random() - 0.5) * 9, 2.6, 1.4, Math.random() * 3, 0, 6.3); g.fill(); } return; }
        const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; g.strokeStyle = 'rgb(' + (96 + Math.random() * 40 | 0) + ',' + (80 + Math.random() * 30 | 0) + ',52)'; g.lineWidth = gr; g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
        rama(x2, y2, a - 0.25 - Math.random() * 0.5, l * 0.72, gr * 0.7); rama(x2, y2, a + 0.25 + Math.random() * 0.5, l * 0.72, gr * 0.7); };
      for (let i = 0; i < 7; i++) rama(64 + (i - 3) * 4, 128, -Math.PI / 2 + (i - 3) * 0.3 + (Math.random() - 0.5) * 0.2, 26 + Math.random() * 12, 3);
    });
    TEX.mata.anisotropy = 4;
    // copa de argán: masa de hoja menuda con huecos, recortada por alfa
    TEX.copa = canvasTex(128, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      for (let i = 0; i < 1500; i++) { const a = Math.random() * 6.28, d = Math.sqrt(Math.random()) * 56, x = 64 + Math.cos(a) * d, y = 62 + Math.sin(a) * d * 0.78, c = 70 + Math.random() * 120 | 0; g.fillStyle = 'rgba(' + (c * 0.86 | 0) + ',' + c + ',' + (c * 0.58 | 0) + ',.95)'; g.beginPath(); g.ellipse(x, y, 1.6 + Math.random() * 3.2, 1 + Math.random() * 1.6, Math.random() * 3.14, 0, 6.3); g.fill(); }
      g.strokeStyle = 'rgba(70,54,36,.9)'; g.lineWidth = 2; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(64, 120); g.quadraticCurveTo(64 + (i - 3) * 9, 90, 64 + (i - 3) * 16, 62 + Math.random() * 14); g.stroke(); }
    });
    TEX.copa.anisotropy = 4;
    // tronco de palmera: cicatrices de las hojas viejas
    TEX.tronco = rw(canvasTex(64, 64, (g, w, h) => {
      g.fillStyle = 'rgb(200,196,186)'; g.fillRect(0, 0, w, h);
      for (let f = 0; f < 4; f++) for (let k = 0; k < 4; k++) { const x = k * 16 + (f % 2) * 8, y = f * 16; for (const ox of [-64, 0]) { g.fillStyle = 'rgba(70,52,34,.55)'; g.beginPath(); g.moveTo(x + ox, y + 16); g.lineTo(x + ox + 8, y + 3); g.lineTo(x + ox + 16, y + 16); g.closePath(); g.fill(); g.fillStyle = 'rgba(255,246,220,.35)'; g.fillRect(x + ox + 3, y + 13, 10, 2); } }
      grano(g, w, h, 30);
    }, false), 2, 1);
    // puerta de tablas con clavos y ventana con reja (se tiñen con el color del material)
    TEX.puerta = canvasTex(64, 128, (g, w, h) => {
      g.fillStyle = 'rgb(214,210,204)'; g.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 11) { g.fillStyle = 'rgba(30,22,14,.55)'; g.fillRect(x, 0, 1.5, h); g.fillStyle = 'rgba(' + (Math.random() < 0.5 ? '70,56,40' : '255,250,235') + ',.16)'; g.fillRect(x + 2, 0, 9, h); }
      for (const y of [22, 104]) { g.fillStyle = 'rgba(40,30,20,.5)'; g.fillRect(0, y, w, 9); for (let x = 5; x < w; x += 11) { g.fillStyle = 'rgba(20,18,16,.9)'; g.beginPath(); g.arc(x, y + 4.5, 2, 0, 6.3); g.fill(); } }
      g.strokeStyle = 'rgba(28,20,14,.9)'; g.lineWidth = 4; g.strokeRect(1, 1, w - 2, h - 2); g.fillStyle = 'rgba(20,18,16,.9)'; g.beginPath(); g.arc(w - 12, h * 0.52, 3, 0, 6.3); g.fill();
      grano(g, w, h, 22);
    }, false);
    TEX.ventana = canvasTex(64, 64, (g, w, h) => {
      g.fillStyle = 'rgb(226,222,214)'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgb(16,15,16)'; g.fillRect(7, 7, w - 14, h - 14);
      g.strokeStyle = 'rgb(60,56,52)'; g.lineWidth = 2.5; for (let x = 17; x < w - 8; x += 10) { g.beginPath(); g.moveTo(x, 7); g.lineTo(x, h - 7); g.stroke(); } for (const y of [22, 42]) { g.beginPath(); g.moveTo(7, y); g.lineTo(w - 7, y); g.stroke(); }
      g.fillStyle = 'rgba(60,48,36,.35)'; g.fillRect(4, h - 6, w - 8, 6);
    }, false);
    // pintura de vehículo: polvo, desconchones, churretes y remaches
    TEX.pintura = rw(canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = 'rgb(206,206,200)'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 50; i++) { const x = Math.random() * w, y = Math.random() * h, r = 12 + Math.random() * 44, o = Math.random() < 0.5; for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r); gr.addColorStop(0, o ? 'rgba(92,88,70,.11)' : 'rgba(255,244,214,.13)'); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2); } }
      for (let i = 0; i < 36; i++) { const x = Math.random() * w, y = Math.random() * h, l = 14 + Math.random() * 60, gr = g.createLinearGradient(0, y, 0, y + l); gr.addColorStop(0, 'rgba(70,52,34,' + (0.18 + Math.random() * 0.2) + ')'); gr.addColorStop(1, 'rgba(70,52,34,0)'); g.fillStyle = gr; g.fillRect(x, y, 1.5 + Math.random() * 3, l); }
      for (let i = 0; i < 110; i++) { const x = Math.random() * w, y = Math.random() * h, r = 0.5 + Math.random() * 1.6; g.fillStyle = Math.random() < 0.6 ? 'rgba(60,54,48,.5)' : 'rgba(150,96,60,.45)'; g.beginPath(); g.ellipse(x, y, r * 1.6, r, Math.random() * 3, 0, 6.3); g.fill(); }
      grano(g, w, h, 16);
    }, false), 1, 1);
    // eslabones de la cadena y dibujo del neumático
    TEX.oruga = rw(canvasTex(64, 64, (g, w, h) => {
      g.fillStyle = 'rgb(150,146,138)'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) { g.fillStyle = 'rgb(58,54,50)'; g.fillRect(0, y, w, 4); g.fillStyle = 'rgb(214,206,190)'; g.fillRect(0, y + 5, w, 3); g.fillStyle = 'rgb(96,90,82)'; g.fillRect(6, y + 8, 10, 8); g.fillRect(48, y + 8, 10, 8); g.fillStyle = 'rgb(40,38,36)'; g.fillRect(27, y + 6, 10, 9); }
      grano(g, w, h, 30);
    }, false), 1, 1);
    TEX.lona = rw(canvasTex(128, 128, (g, w, h) => {
      g.fillStyle = 'rgb(214,212,202)'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 2) { g.fillStyle = 'rgba(80,76,58,.16)'; g.fillRect(0, y, w, 1); }
      for (let i = 0; i < 16; i++) { const x = Math.random() * w, gr = g.createLinearGradient(x - 8, 0, x + 8, 0); gr.addColorStop(0, 'rgba(60,56,40,0)'); gr.addColorStop(0.5, 'rgba(60,56,40,.28)'); gr.addColorStop(1, 'rgba(255,250,230,.14)'); g.fillStyle = gr; g.fillRect(x - 8, 0, 16, h); }
      grano(g, w, h, 22);
    }, false), 2, 2);
    return TEX;
  }
  // material de muro (adobe o cal) con la textura ajustada a cada cara por caja()
  const muros = {};
  // fachadas con vida: regueros de agua, manchas grandes, humedad en la base y sombra de contacto en el arranque del muro.
  // Todo se calcula en el shader a partir de la posición en el mundo, sin texturas nuevas.
  function sucio(m, base) {
    m.onBeforeCompile = sh => { sh.uniforms.uBase = { value: base == null ? -999 : base };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFp; varying vec3 vFn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFp=(modelMatrix*vec4(transformed,1.)).xyz; vFn=normalize(mat3(modelMatrix)*normal);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vFp; varying vec3 vFn; uniform float uBase;
float fh(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float fn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(fh(i),fh(i+vec2(1,0)),f.x),mix(fh(i+vec2(0,1)),fh(i+vec2(1,1)),f.x),f.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
  { float pared=1.-smoothstep(.55,.9,abs(vFn.y)); float u=dot(vFp.xz,vec2(-vFn.z,vFn.x))+vFp.x*.13+vFp.z*.17; // coordenada a lo largo del muro
    float gr=fn(vec2(u*.35,vFp.y*.3))*.6+fn(vec2(u*1.1,vFp.y*.9))*.4;                // manchas grandes de la cal
    float reg=smoothstep(.62,.9,fn(vec2(u*2.6,vFp.y*.12)))*fn(vec2(u*9.,vFp.y*.6));   // regueros verticales
    float d=length(vFp-cameraPosition), ce=1.-smoothstep(60.,170.,d);
    vec3 c=diffuseColor.rgb*(.86+.26*gr);
    c=mix(c,c*vec3(.60,.56,.50),reg*.55*pared*ce);
    if(uBase>-900.){ float hb=vFp.y-uBase; c=mix(c,c*vec3(.60,.62,.56),(1.-smoothstep(.0,1.25+fn(vec2(u*.8,3.))*0.9,hb))*.5*pared);  // humedad y salpicaduras
      c*=mix(.72,1.,smoothstep(0.,.35,hb)); }                                                                                    // sombra de contacto con el suelo
    diffuseColor.rgb=mix(diffuseColor.rgb,c,mix(.35,1.,pared)); }`); };
    return m;
  }
  function muro(c) { if (muros[c]) return muros[c]; const m = sucio(new C.MeshLambertMaterial({ color: lin(c), map: tex().adobe })); m.userData.muro = true; return muros[c] = m; }
  // material con textura de detalle que se tiñe con el color
  function matT(c, t, extra) {
    const k = 'T' + c + '|' + t + '|' + (extra ? JSON.stringify(extra) : ''); if (mats[k]) return mats[k];
    return mats[k] = new C.MeshLambertMaterial(Object.assign({ color: lin(c), map: tex()[t] }, extra || {}));
  }
  let gMata = null;
  function geoMata() {
    if (gMata) return gMata; const P = [], U = [], N = [], I = [];
    for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3, cx = Math.cos(a) * 0.5, cz = Math.sin(a) * 0.5, b = k * 4; P.push(-cx, 0, -cz, cx, 0, cz, cx, 1, cz, -cx, 1, -cz); U.push(0, 0, 1, 0, 1, 1, 0, 1); for (let q = 0; q < 4; q++) N.push(0, 1, 0); I.push(b, b + 1, b + 2, b, b + 2, b + 3, b + 2, b + 1, b, b + 3, b + 2, b); }
    gMata = new C.BufferGeometry(); gMata.setAttribute('position', new C.Float32BufferAttribute(P, 3)); gMata.setAttribute('uv', new C.Float32BufferAttribute(U, 2)); gMata.setAttribute('normal', new C.Float32BufferAttribute(N, 3)); gMata.setIndex(I); return gMata;
  }
  // une varias geometrías (cada una con su matriz) en una sola malla: menos llamadas de dibujo
  function fusion(lista) {
    const P = [], N = [], U = [], v = new C.Vector3(), nm = new C.Matrix3();
    for (const [g0, m] of lista) {
      const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv; if (m) nm.getNormalMatrix(m);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i); if (m) v.applyMatrix4(m); P.push(v.x, v.y, v.z);
        v.fromBufferAttribute(n, i); if (m) v.applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
        U.push(u ? u.getX(i) : 0, u ? u.getY(i) : 0);
      }
    }
    const o = new C.BufferGeometry(); o.setAttribute('position', new C.Float32BufferAttribute(P, 3)); o.setAttribute('normal', new C.Float32BufferAttribute(N, 3)); o.setAttribute('uv', new C.Float32BufferAttribute(U, 2)); return o;
  }

  // ---------- utilidades de construcción ----------
  const tmpO = new C.Object3D();
  function mtx(x, y, z, rx, ry, rz, sx, sy, sz) { tmpO.position.set(x, y, z); tmpO.rotation.set(rx, ry, rz); tmpO.scale.set(sx, sy, sz); tmpO.updateMatrix(); return tmpO.matrix.clone(); }
  function mtxY(...a) { tmpO.rotation.order = 'YXZ'; const r = mtx(...a); tmpO.rotation.order = 'XYZ'; return r; }
  function instancias(scn, geo, material, lista, sombra, bloquea) {
    if (!lista.length) return null;
    const im = new C.InstancedMesh(geo, material, lista.length);
    lista.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = !!sombra; im.receiveShadow = true; scn.add(im);
    if (bloquea) blockers.push(im);
    return im;
  }
  function geoRoca(semilla, det) {
    const g = new C.IcosahedronGeometry(1, det || 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      let n = 0.72 + 0.5 * Math.abs(Math.sin(x * 4.1 + semilla) * Math.cos(y * 3.7 - semilla) + Math.sin(z * 5.3 + semilla * 2) * 0.5);
      n += 0.09 * Math.sin(x * 9.3 + semilla * 3) * Math.sin(z * 8.1 - semilla) + 0.06 * Math.sin(y * 13.7 + x * 7.9 + semilla);
      p.setXYZ(i, x * n, y * n * 0.75, z * n);
    }
    // normales suavizadas: se promedian las de los vértices que comparten posición
    g.computeVertexNormals(); const nn = g.attributes.normal, acc = {};
    for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) * 500) + '|' + Math.round(p.getY(i) * 500) + '|' + Math.round(p.getZ(i) * 500), a = acc[k] || (acc[k] = [0, 0, 0]); a[0] += nn.getX(i); a[1] += nn.getY(i); a[2] += nn.getZ(i); }
    for (let i = 0; i < p.count; i++) { const k = Math.round(p.getX(i) * 500) + '|' + Math.round(p.getY(i) * 500) + '|' + Math.round(p.getZ(i) * 500), a = acc[k], l = Math.hypot(a[0], a[1], a[2]) || 1; nn.setXYZ(i, a[0] / l, a[1] / l, a[2] / l); }
    return g;
  }
  function caja(w, h, d, material, x, y, z, ry, scn, bloquea) {
    const bg = new C.BoxGeometry(w, h, d);
    if (material.userData && material.userData.muro) { // la textura se repite cada 5 m a lo ancho y cubre el alto una vez; tejado y suelo, de la zona limpia
      const uv = bg.attributes.uv, u0 = ((x * 0.37 + z * 0.23) % 1 + 1) % 1;
      for (let i = 0; i < uv.count; i++) { const cara = i >> 2; if (cara === 2 || cara === 3) uv.setXY(i, u0 + uv.getX(i) * w / 5, 0.45 + uv.getY(i) * 0.12); else uv.setX(i, u0 + uv.getX(i) * (cara < 2 ? d : w) / 5); }
    }
    const m = new C.Mesh(bg, material);
    m.position.set(x, y, z); m.rotation.y = ry || 0; m.castShadow = true; m.receiveShadow = true;
    scn.add(m); if (bloquea) blockers.push(m); if (grupoEd) grupoEd.push(m);
    return m;
  }
  // carpintería y remates de las casas: puerta de tablas con su marco, ventanas con reja y cabezas de viga bajo la cornisa
  function puerta(scn, x, y, z, face, w, h, color) {
    const sn = Math.sin(face), cs = Math.cos(face);
    caja(w + 0.3, h + 0.18, 0.1, mat(0x3a2c1e), x - sn * 0.03, y + (h + 0.18) / 2 - 0.02, z - cs * 0.03, face, scn, false);
    caja(w, h, 0.1, matT(color || 0x7a5a3c, 'puerta'), x + sn * 0.03, y + h / 2, z + cs * 0.03, face, scn, false);
    caja(w + 0.5, 0.14, 0.5, mat(0x8a7a66), x + sn * 0.2, y + 0.02, z + cs * 0.2, face, scn, false);
  }
  function ventana(scn, x, y, z, face, w, h, color) { caja(w, h, 0.12, matT(color || 0xb8a890, 'ventana'), x, y, z, face, scn, false); }
  function vigas(scn, x, y, z, face, ancho, fondo) {
    const l = [], n = Math.max(3, Math.round(ancho / 0.9)), m4 = new C.Matrix4(), gv = new C.CylinderGeometry(0.075, 0.075, 0.5, 6); gv.rotateX(Math.PI / 2);
    for (const sd of [-1, 1]) for (let i = 0; i < n; i++) l.push([gv, m4.clone().makeTranslation((i + 0.5) / n * ancho - ancho / 2, 0, sd * (fondo / 2 + 0.16))]);
    const v = new C.Mesh(fusion(l), matT(0x6a5038, 'madera')); v.position.set(x, y, z); v.rotation.y = face; v.castShadow = true; scn.add(v); if (grupoEd) grupoEd.push(v);
  }
  // edificios que el cañón y las bombas pueden echar abajo: la primera pieza es el cuerpo, las demás (tejado, puerta...) caen con él
  let grupoEd = null; const edificios = [];
  function edificio(x, z, r, vida) { if (grupoEd && grupoEd.length) edificios.push({ p: grupoEd, x, z, r, vida, v0: vida }); grupoEd = null; }
  function danar(p, fuerza, radio) {
    const caidos = [];
    for (const e of edificios) {
      if (e.vida <= 0 || Math.hypot(e.x - p.x, e.z - p.z) > e.r + radio * 0.45) continue;
      e.vida -= fuerza; const c = e.p[0];
      if (!c.userData.propio) { c.material = c.material.clone(); c.userData.propio = true; }
      if (e.vida > 0) { if (!e.tiznado || fuerza >= 1) { e.tiznado = true; c.material.color.multiplyScalar(0.72); } continue; }
      // ruina: el cuerpo queda en un muñón renegrido y lo demás desaparece
      const alto = c.geometry.parameters.height || 3, base = c.position.y - alto / 2;
      c.scale.y = 0.22; c.position.y = base + alto * 0.11 + 0.5; c.material.color.multiplyScalar(0.5); c.rotation.z = 0.06; c.updateMatrixWorld();
      const piezas = []; for (let i = 1; i < e.p.length; i++) { const q = e.p[i], k = blockers.indexOf(q); if (k >= 0) blockers.splice(k, 1); if (q.isMesh && q.geometry.parameters && q.geometry.parameters.width) piezas.push(q); else q.visible = false; } // muros, techo y forjados caen a trozos; lo menudo desaparece bajo el polvo
      for (let i = pisos.length - 1; i >= 0; i--) if (Math.hypot(pisos[i].x - e.x, pisos[i].z - e.z) < 1.5) pisos.splice(i, 1); // sin escalera ni piso alto
      caidos.push({ x: e.x, y: base + 1, z: e.z, r: e.r, alto, blanco: !!e.blanco, piezas });
    }
    if (MP && MP.brecha && radio >= 10 && MP.brecha(p, radio * 0.42)) caidos.push({ x: p.x, y: MP.y0 + 2, z: p.z, r: 2.5, alto: 7, blanco: false, masa: true });
    return caidos;
  }
  // blancos del campamento enemigo, grandes y visibles desde el aire: jaimas, depósitos y camiones
  function blancos(scn, f, face, R) {
    const lona = mat(0xd8cba6), lona2 = mat(0x8a7a5c), madera = mat(0x6b5236), bidon = mat(0x4b5a3a), osc = mat(0x23262a), verde = mat(0x5a5f3c);
    const cs = Math.cos(face), sn = Math.sin(face), P2 = (lx, lz) => [f.x + lx * cs + lz * sn, f.z - lx * sn + lz * cs];
    const pon = (x, z, r, vida) => { edificio(x, z, r, vida); edificios[edificios.length - 1].blanco = f; edificios[edificios.length - 1].alto = 3; addCircle(x, z, r * 0.7); };
    if (f.base) { // base aérea militar: hangares, torre de control, depósitos de combustible, radar y cazas aparcados
      const horm = mat(0x9a978c), chapa = mat(0x6f7a6a), chapa2 = mat(0x59624f), blanco = mat(0xdedbd0), gris = mat(0x4a4e52), rojoB = mat(0x8a3a2c), asf = mat(0x3c3d3f), cristal = mat(0x2a3c48);
      { const [x, z] = P2(0, -34), y = height(x, z); caja(70, 3, 62, asf, x, y - 1.05, z, face, scn, false); for (let k = -3; k <= 3; k++) { const q = P2(k * 9, -34); caja(1.2, 0.14, 5, blanco, q[0], y + 0.45, q[1], face, scn, false); } } // plataforma
      [[-22, -52], [6, -54]].forEach(([lx, lz]) => { const [x, z] = P2(lx, lz), y = height(x, z); grupoEd = []; // hangares
        caja(22, 7, 16, chapa, x, y + 3.5, z, face, scn, true); const t = new C.Mesh(new C.CylinderGeometry(8, 8, 22, 14, 1, false, 0, Math.PI), chapa2); t.rotation.set(0, face, Math.PI / 2, 'YXZ'); t.scale.set(0.45, 1, 1); t.position.set(x, y + 7, z); t.castShadow = true; scn.add(t); grupoEd.push(t);
        caja(14, 5.4, 0.3, gris, x + sn * 8.05, y + 2.7, z + cs * 8.05, face, scn, false); pon(x, z, 11, 2); });
      { const [x, z] = P2(30, -44), y = height(x, z); grupoEd = []; // torre de control
        caja(5, 13, 5, horm, x, y + 6.5, z, face, scn, true); caja(7.4, 2.6, 7.4, cristal, x, y + 14.3, z, face, scn, false); caja(8, 0.4, 8, horm, x, y + 15.8, z, face, scn, false); caja(0.2, 4, 0.2, gris, x, y + 18, z, 0, scn, false); pon(x, z, 4.5, 2); }
      [[-30, -18], [-22, -14], [-14, -18]].forEach(([lx, lz]) => { const [x, z] = P2(lx, lz), y = height(x, z); grupoEd = []; // depósitos de combustible
        const c = new C.Mesh(new C.CylinderGeometry(3.6, 3.6, 6, 16), blanco); c.position.set(x, y + 3, z); c.castShadow = true; scn.add(c); blockers.push(c); grupoEd.push(c);
        const b = new C.Mesh(new C.CylinderGeometry(3.65, 3.65, 0.7, 16), rojoB); b.position.set(x, y + 4.4, z); scn.add(b); grupoEd.push(b); pon(x, z, 4, 1); });
      { const [x, z] = P2(32, -16), y = height(x, z); grupoEd = []; // radar
        caja(4, 3, 4, chapa2, x, y + 1.5, z, face, scn, true); caja(0.5, 5, 0.5, gris, x, y + 5.5, z, 0, scn, false); const d = new C.Mesh(new C.SphereGeometry(3.4, 14, 8, 0, Math.PI * 2, 0, 0.9), blanco); d.rotation.set(1.9, face + 0.6, 0, 'YXZ'); d.position.set(x, y + 9.4, z); d.castShadow = true; scn.add(d); grupoEd.push(d); pon(x, z, 3.6, 1); }
      [[-6, -26], [10, -28]].forEach(([lx, lz]) => { const [x, z] = P2(lx, lz), y = height(x, z); grupoEd = []; // cazas aparcados
        caja(1.5, 1.5, 12, gris, x, y + 1.9, z, face, scn, true); caja(9, 0.25, 4.6, gris, x - sn * 1.5, y + 1.8, z - cs * 1.5, face, scn, false); caja(0.25, 2.6, 2.4, gris, x - sn * 4.6, y + 3.4, z - cs * 4.6, face, scn, false); caja(0.9, 0.7, 2.2, cristal, x + sn * 2.6, y + 2.8, z + cs * 2.6, face, scn, false);
        for (const k of [-1, 1]) caja(0.18, 1.2, 0.18, osc, x + cs * k * 1.6 - sn * 1.5, y + 0.6, z - sn * k * 1.6 - cs * 1.5, 0, scn, false); pon(x, z, 5.5, 1); });
      return;
    }
    [[-30, -18], [-11, -30], [11, -32], [30, -20]].forEach(([lx, lz], i) => { // jaimas grandes
      const [x, z] = P2(lx, lz), y = height(x, z); grupoEd = [];
      const t = new C.Mesh(new C.ConeGeometry(7.5, 5.6, 4), i % 2 ? lona : lona2); t.position.set(x, y + 2.8, z); t.rotation.y = face + Math.PI / 4; t.castShadow = true; scn.add(t); blockers.push(t); grupoEd.push(t);
      caja(0.16, 6.6, 0.16, madera, x, y + 3.3, z, 0, scn, false);
      pon(x, z, 6.5, 1);
    });
    [[-20, -46], [20, -48]].forEach(([lx, lz]) => { // depósitos de munición y bidones
      const [x, z] = P2(lx, lz), y = height(x, z); grupoEd = [];
      caja(7.5, 3.4, 5.5, madera, x, y + 1.7, z, face, scn, true); caja(5, 1.8, 3.6, madera, x, y + 4.3, z, face + 0.3, scn, false);
      for (let k = 0; k < 4; k++) { const b = new C.Mesh(new C.CylinderGeometry(0.8, 0.8, 1.9, 8), bidon); b.position.set(x + Math.cos(k * 1.6) * 5.6, y + 0.95, z + Math.sin(k * 1.6) * 5.6); b.castShadow = true; scn.add(b); grupoEd.push(b); }
      pon(x, z, 5.8, 1);
    });
    { const [x, z] = P2(0, -58), y = height(x, z); grupoEd = []; // camión capturado
      caja(3.6, 2.2, 9.6, verde, x, y + 1.9, z, face, scn, true); caja(3.3, 2, 2.4, verde, x + sn * 3.4, y + 3.9, z + cs * 3.4, face, scn, false); caja(3.8, 2.5, 5.6, lona2, x - sn * 1.8, y + 4.2, z - cs * 1.8, face, scn, false);
      for (const lz of [-3.4, 3.4]) for (const lx of [-1.8, 1.8]) { const r = new C.Mesh(new C.CylinderGeometry(0.8, 0.8, 0.5, 10), osc); r.rotation.z = Math.PI / 2; r.rotation.y = face; r.position.set(x + lx * cs + lz * sn, y + 0.8, z - lx * sn + lz * cs); scn.add(r); grupoEd.push(r); }
      pon(x, z, 5.6, 1.5);
    }
  }
  function blancosVivos(f) { let n = 0; for (const e of edificios) if (e.blanco === f && e.vida > 0) n++; return n; }
  function blancosDe(f) { return edificios.filter(e => e.blanco === f && e.vida > 0); }
  // decorado de ciudad: cajas con color por vértice que se funden en una sola malla (una llamada de dibujo)
  let DEC = null; const _dq = new C.Quaternion(), _de = new C.Euler(), _dv = new C.Vector3(), _dcol = {};
  const dcol = h => _dcol[h] || (_dcol[h] = new C.Color(lin(h)));
  const CARAS = [[1, 3, 7, 5], [0, 4, 6, 2], [2, 6, 7, 3], [0, 1, 5, 4], [4, 5, 7, 6], [0, 2, 3, 1]], FRENTE = [CARAS[4]], SALIENTE = [CARAS[4], CARAS[2], CARAS[3]], SIN_FONDO = CARAS.slice(0, 5);
  function cajaEn(T, w, h, d, x, y, z, ry, col, rx, rz, solo) {
    _dq.setFromEuler(_de.set(rx || 0, ry || 0, rz || 0, 'YXZ')); const q = [];
    for (let i = 0; i < 8; i++) { _dv.set((i & 1 ? 0.5 : -0.5) * w, (i & 2 ? 0.5 : -0.5) * h, (i & 4 ? 0.5 : -0.5) * d).applyQuaternion(_dq); q.push([_dv.x + x, _dv.y + y, _dv.z + z]); }
    for (const f of (solo || CARAS)) { const a = q[f[0]], b = q[f[1]], c2 = q[f[2]], e = q[f[3]], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c2[0] - a[0], vy = c2[1] - a[1], vz = c2[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const t of [a, b, c2, a, c2, e]) { T.P.push(t[0], t[1], t[2]); T.N.push(nx, ny, nz); T.K.push(col.r, col.g, col.b); } }
  }
  const dCaja = (w, h, d, x, y, z, ry, hex, rx, rz) => cajaEn(DEC, w, h, d, x, y, z, ry, dcol(hex), rx, rz);
  function decMalla(scn) {
    if (!DEC || !DEC.P.length) return; const g = new C.BufferGeometry(); g.setAttribute('position', new C.Float32BufferAttribute(DEC.P, 3)); g.setAttribute('normal', new C.Float32BufferAttribute(DEC.N, 3)); g.setAttribute('color', new C.Float32BufferAttribute(DEC.K, 3));
    const m = new C.Mesh(g, sucio(new C.MeshLambertMaterial({ vertexColors: true }), MP ? MP.y0 : null)); m.castShadow = true; m.receiveShadow = true; scn.add(m); DEC = null;
  }
  function bloqueInvisible(scn, w, h, d, x, y, z, ry) {
    const m = new C.Mesh(new C.BoxGeometry(w, h, d), mat(0x000000)); m.visible = false;
    m.position.set(x, y, z); m.rotation.y = ry; scn.add(m); m.updateMatrixWorld(); blockers.push(m);
  }

  // ---------- construcción del escenario ----------
  let refs = {}, aguaInfo = null;
  const piedras = [], sacosL = []; let sacosIM = null;
  function aplasta(x, z, r) { // los sacos que pisa un carro quedan aplastados
    if (!sacosIM) return; const a = sacosIM.instanceMatrix.array, r2 = r * r; let n = 0;
    for (let i = 0; i < sacosIM.count; i++) { const o = i * 16, dx = a[o + 12] - x, dz = a[o + 14] - z; if (dx * dx + dz * dz > r2 || a[o + 5] * a[o + 5] + a[o + 4] * a[o + 4] + a[o + 6] * a[o + 6] < 0.006) continue; a[o + 4] *= 0.3; a[o + 5] *= 0.3; a[o + 6] *= 0.3; a[o + 13] = height(a[o + 12], a[o + 14]) + 0.05 + (i % 3) * 0.03; n++; }
    if (n) sacosIM.instanceMatrix.needsUpdate = true;
  }
  function embiste(p, r) { let out = []; for (const e of edificios) if (e.vida > 0 && !e.blanco && Math.hypot(e.x - p.x, e.z - p.z) < e.r + r) out = out.concat(danar({ x: e.x, z: e.z }, 9, 1)); return out; }
  function brecha(p, r) { return MP && MP.brecha ? MP.brecha(p, r) : 0; }
  let HOY = false;
  function build(m, scn) {
    sacosIM = null; DEC = m.mapa ? { P: [], N: [], K: [] } : null; M = m; HOY = !!m.moderno; seed = m.seed; edificios.length = 0; grupoEd = null; grid.clear(); blockers.length = 0; circulos.length = 0; pisos.length = 0; MP = null; piedras.length = 0; sacosL.length = 0;
    Sierra.prepara(m); const sie = !!m.sierra;
    const T = tex(), R = rng(seed), noche = !!m.noche, des = !!m.desierto;
    const siroco = m.clima === 'siroco', tarde = m.clima === 'atardecer';
    const skyCol = noche ? 0x111a2c : siroco ? 0xd6b488 : tarde ? 0xf0b888 : des ? 0xe2d3b6 : 0xd3d6cc;
    scn.background = lin(skyCol);
    scn.fog = new C.Fog(lin(skyCol), noche ? 25 : siroco ? 14 : 70, noche ? 210 : siroco ? 150 : m.salto ? 400 : 520);

    // bóveda celeste
    const solDir = new C.Vector3(noche ? -0.4 : tarde ? 0.85 : 0.55, noche ? 0.55 : tarde ? 0.2 : 0.62, noche ? -0.7 : tarde ? -0.35 : 0.4).normalize();
    let domo = null, cieloTop = 0; aguaInfo = null;
    if (sie) scn.fog = null; else {
    const sg = new C.SphereGeometry(800, 32, 16), sc = [], top = new C.Color(noche ? 0x02040c : siroco ? 0xcaa878 : tarde ? 0x4f6596 : des ? 0x7fa3c2 : 0x5f8fbd), hor = new C.Color(skyCol), tc = new C.Color();
    for (let i = 0; i < sg.attributes.position.count; i++) { const y = sg.attributes.position.getY(i) / 800; tc.copy(hor).lerp(top, Math.min(1, Math.max(0, y * 2.4)) ** 0.8).convertSRGBToLinear(); sc.push(tc.r, tc.g, tc.b); }
    sg.setAttribute('color', new C.Float32BufferAttribute(sc, 3));
    domo = new C.Mesh(sg, new C.MeshBasicMaterial({ vertexColors: true, side: C.BackSide, fog: false, depthWrite: false })); cieloTop = top.getHex(); scn.add(domo);
    const astro = new C.Sprite(new C.SpriteMaterial({ map: noche ? T.humo : T.fogon, color: noche ? lin(0xdfe6ff) : lin(0xfff6e0), fog: false, depthWrite: false, transparent: true, blending: C.AdditiveBlending }));
    astro.scale.setScalar(noche ? 40 : 160); astro.position.copy(solDir).multiplyScalar(700); scn.add(astro);
    if (noche) {
      const sp = []; for (let i = 0; i < 900; i++) { const a = R() * Math.PI * 2, e = 0.1 + R() * 1.35; sp.push(Math.cos(a) * Math.cos(e) * 760, Math.sin(e) * 760, Math.sin(a) * Math.cos(e) * 760); }
      const g = new C.BufferGeometry(); g.setAttribute('position', new C.Float32BufferAttribute(sp, 3));
      scn.add(new C.Points(g, new C.PointsMaterial({ color: 0xdfe6ff, size: 1.4, sizeAttenuation: false, fog: false })));
    } else {
      for (let i = 0; i < 14; i++) {
        const nube = new C.Sprite(new C.SpriteMaterial({ map: T.bocanada, color: lin(0xffffff), opacity: 0.5 + R() * 0.3, fog: false, depthWrite: false, transparent: true }));
        const a = R() * 6.28, r = 250 + R() * 350; nube.position.set(Math.cos(a) * r, 150 + R() * 90, Math.sin(a) * r); nube.scale.set(120 + R() * 140, 30 + R() * 30, 1); scn.add(nube);
      }
    }
    // sierras lejanas en capas (perspectiva aérea)
    sierra(scn, 760, des ? 25 : 70, noche ? 0x1c2436 : des ? 0xc9b48f : 0x9c8f80, hor, 1.3);
    sierra(scn, 900, des ? 40 : 120, noche ? 0x161d2c : des ? 0xd4c4a4 : 0xb3ad9f, hor, 4.7);

    }
    // luces
    const hemi = new C.HemisphereLight(lin(noche ? 0x6a7fae : tarde ? 0xe8c8b8 : 0xdfe8f6), lin(noche ? 0x1a1820 : 0x8a6440), noche ? 0.75 : 0.92);
    scn.add(hemi);
    const sun = new C.DirectionalLight(lin(noche ? 0xb0c4ee : tarde ? 0xffa868 : siroco ? 0xffd9a8 : 0xffeccc), noche ? 0.55 : siroco ? 1.5 : tarde ? 2.1 : 2.5);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sh = sun.shadow.camera; sh.left = -50; sh.right = 50; sh.top = 50; sh.bottom = -50; sh.near = 1; sh.far = 300; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    if (m.mapa) { hemi.intensity = 0.66; sun.intensity = 3.0; scn.fog.near = 38; scn.fog.far = 360; } // ciudad: sombra dura en los callejones y bruma al fondo
    scn.add(sun); scn.add(sun.target);
    const flare = new C.PointLight(lin(0xfff1c8), 0, 300, 1.6); scn.add(flare);

    // terreno con color por vértice + textura de detalle
    const S = 640, N = 200, g = new C.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), cc = new C.Color(), tmp = new C.Color();
    const base = m.mapa ? new C.Color(0xa9a8a2) : des ? new C.Color(0xd9b07a) : new C.Color(0xb88b5a);
    const roca = new C.Color(0x8a6450), roca2 = new C.Color(0x7d7368), matorral = new C.Color(0x7d7a4a), pista = new C.Color(0xd2b48a), arenaM = new C.Color(0xa69276), sombraC = new C.Color(0x8d6a45);
    const sHx = solDir.x / Math.hypot(solDir.x, solDir.z), sHz = solDir.z / Math.hypot(solDir.x, solDir.z), sTan = solDir.y / Math.hypot(solDir.x, solDir.z);
    const sombraRel = (x, z, y) => { let q = 1; for (const d of [7, 15, 26, 40, 60, 85, 120]) { const k = (y + 0.5 + d * sTan - height(x + sHx * d, z + sHz * d)) / (d * 0.07); if (k < q) { q = k; if (q <= 0) return 0; } } return q; }; // las lomas dan sombra larga con el sol bajo
    const pinta = (x, z, y, col, i) => {
      const s = pendiente(x, z), n = fbm(x * 0.09, z * 0.09), n2 = fbm(x * 0.02 + 7, z * 0.02 - 3);
      cc.copy(base).lerp(sombraC, n2 * 0.62).multiplyScalar(0.8 + 0.36 * n + 0.1 * (vnoise(x * 0.9, z * 0.9) - 0.5));
      if (m.mapa) cc.copy(base).multiplyScalar(0.84 + 0.22 * n); // adoquín gris, sin tierra
      else if (!des) {
        if (s > 0.3) cc.lerp(n > 0.5 ? roca : roca2, Math.min(1, (s - 0.3) * 2.4));
        if (fbm(x * 0.035 + 9, z * 0.035) > 0.58) cc.lerp(matorral, 0.4);
        const dp = Math.abs(x - pathX(z)); if (dp < 3.5) cc.lerp(pista, 0.6 * (1 - dp / 3.5));
      } else {
        cc.lerp(tmp.setHex(0xead1a2), Math.max(0, Math.min(1, y * 0.15))); // crestas de duna más claras
        if (s > 0.25) cc.lerp(tmp.setHex(0xb88d5e), Math.min(0.6, (s - 0.25) * 2));
      }
      if (m.mar && y < 0.4) cc.lerp(arenaM, 0.7);
      if (noche) cc.multiplyScalar(0.9);
      if (!sie && !m.mapa) cc.multiplyScalar(0.6 + 0.4 * sombraRel(x, z, y));
      cc.convertSRGBToLinear();
      col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
    };
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i), y = height(x, z); pos.setY(i, y); pinta(x, z, y, col, i); }
    g.setAttribute('color', new C.BufferAttribute(col, 3)); g.computeVertexNormals();
    const matTerr = Sierra.matSuelo(m.mapa ? T.adoquin : T.suelo, !!m.mapa); const terr = new C.Mesh(g, matTerr); terr.receiveShadow = true; scn.add(terr);
    if (!sie) { // terreno lejano: el mismo relieve y los mismos colores siguen mucho más allá de la zona de combate, para que desde el aire no se vea el borde
      const S2 = 2400, N2 = 120, g2 = new C.PlaneGeometry(S2, S2, N2, N2); g2.rotateX(-Math.PI / 2);
      const p2 = g2.attributes.position, c2 = new Float32Array(p2.count * 3), uv = g2.attributes.uv;
      for (let i = 0; i < p2.count; i++) {
        const x = p2.getX(i), z = p2.getZ(i), y = height(x, z);
        p2.setY(i, Math.abs(x) < 318 && Math.abs(z) < 318 ? y - 4 : y); pinta(x, z, y, c2, i);
        uv.setXY(i, uv.getX(i) * S2 / S, uv.getY(i) * S2 / S);
      }
      g2.setAttribute('color', new C.BufferAttribute(c2, 3)); g2.computeVertexNormals();
      const lejos = new C.Mesh(g2, m.mapa ? new C.MeshLambertMaterial({ vertexColors: true, map: T.suelo }) : matTerr); lejos.receiveShadow = false; scn.add(lejos);
      // fondo por si queda alguna rendija entre las dos mallas
      const ll = new C.Mesh(new C.PlaneGeometry(2600, 2600), new C.MeshLambertMaterial({ color: lin(noche ? 0x3a3a3c : des ? 0xcdb58a : 0xa89474) }));
      ll.rotation.x = -Math.PI / 2; ll.position.y = -9; scn.add(ll);
      // rocas y matas dispersas fuera de la zona de combate
      const Rf = rng(seed + 91), rocasF = [], matasF = [];
      for (let i = 0; i < 520; i++) {
        const a = Rf() * 6.283, r = 330 + Rf() * 620, x = Math.cos(a) * r * (Rf() < 0.5 ? 1 : 0.8), z = Math.sin(a) * r; if (Math.abs(x) < 322 && Math.abs(z) < 322) continue;
        const y = height(x, z); if (m.mar && y < 0) continue; const s = 0.8 + Rf() * 2.6;
        if (Rf() < 0.55) rocasF.push(mtx(x, y + s * 0.2, z, Rf() * 0.4, Rf() * 6, Rf() * 0.4, s * 1.3, s * 0.8, s * 1.2));
        else matasF.push(mtx(x, y - 0.1, z, 0, Rf() * 6, 0, s * 2.6, s * 1.5, s * 2.6));
      }
      instancias(scn, geoRoca(5.1), matT(des ? 0xc4a073 : 0xa58a74, 'roca'), rocasF, false, false);
      instancias(scn, geoMata(), new C.MeshLambertMaterial({ map: T.mata, alphaTest: 0.4, color: lin(des ? 0xf2ecc8 : 0xd8e8b0) }), matasF, false, false);
    }
    if (m.mar) { const w = new C.Mesh(new C.PlaneGeometry(2600, 1000), new C.MeshPhongMaterial({ color: lin(noche ? 0x16303e : 0x2c6378), shininess: 80, specular: lin(0x99aabb), transparent: true, opacity: 0.94 })); w.rotation.x = -Math.PI / 2; w.position.set(0, -1.1, 730); scn.add(w); aguaInfo = { malla: w, x0: -1300, x1: 1300, z0: 228, z1: 1230, y: -1.1, fondo: true }; }

    // zonas libres
    const libres = m.fases.map(f => [f.x, f.z, f.poblado ? 36 : f.pos === 'barrio' ? 86 : m.caza && f.tipo === 'take' ? 66 : 16]).concat([[m.inicio[0], m.inicio[1], m.mapa ? 900 : 10]]);
    if (m.fuerte) libres.push([m.fuerte[0], m.fuerte[1], 26]);
    const libre = (x, z, r) => libres.every(l => (x - l[0]) ** 2 + (z - l[1]) ** 2 > (l[2] - (r || 0)) ** 2) && Math.abs(x - pathX(z)) > 4.5;
    const punto = (r) => { for (let t = 0; t < 20; t++) { const x = (R() - 0.5) * 300, z = 268 - R() * 540; if (libre(x, z, r)) return [x, z]; } return null; };

    // rocas (3 formas, 2 tonos)
    const rocasGeo = [geoRoca(1.3, 2), geoRoca(4.1, 2), geoRoca(7.7, 2)], rocasGeoP = [geoRoca(1.3), geoRoca(4.1), geoRoca(7.7)];
    const rocaMat = [matT(des ? 0xc4a073 : 0xa98468, 'roca'), matT(des ? 0xb3956e : 0x9c8f80, 'roca')];
    const listas = [[], [], [], [], [], []], listasG = [[], [], [], [], [], []];
    for (let i = 0; i < (des ? 130 : 420); i++) {
      const p = punto(); if (!p) continue; const [x, z] = p;
      const s = R() < 0.14 ? 1.3 + R() * 1.6 : 0.2 + R() * 0.75;
      (s > 0.9 ? listasG : listas)[(i % 3) + 3 * (R() < 0.5 ? 0 : 1)].push(mtx(x, height(x, z) + s * 0.15, z, R() * 0.4, R() * 6, R() * 0.4, s * (0.9 + R() * 0.5), s * (0.7 + R() * 0.5), s * (0.9 + R() * 0.5)));
      if (s > 0.9) addCircle(x, z, s * 0.95);
    }
    listas.forEach((l, i) => instancias(scn, rocasGeoP[i % 3], rocaMat[i < 3 ? 0 : 1], l, true, true));
    listasG.forEach((l, i) => instancias(scn, rocasGeo[i % 3], rocaMat[i < 3 ? 0 : 1], l, true, true));

    // hierba seca (esparto)
    const gH = new C.BufferGeometry();
    gH.setAttribute('position', new C.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5], 3));
    gH.setAttribute('uv', new C.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
    gH.setAttribute('normal', new C.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    gH.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 2, 1, 0, 3, 2, 0, 6, 5, 4, 7, 6, 4]);
    const hierba = [];
    for (let i = 0; i < (m.mapa ? 0 : des ? 900 : 4200); i++) {
      const x = (R() - 0.5) * 300, z = 268 - R() * 540; if (pendiente(x, z) > 0.55) continue;
      const s = 0.4 + R() * 0.6; hierba.push(mtx(x, height(x, z) - 0.03, z, 0, R() * 6, 0, s * 1.2, s, s * 1.2));
    }
    const ih = instancias(scn, gH, new C.MeshLambertMaterial({ map: T.hierba, alphaTest: 0.4, color: lin(des ? 0xf0dca4 : 0xf6e4b0) }), hierba, false, false); if (ih) ih.receiveShadow = false;

    if (!des) {
      // chumberas con higos
      const pads = [], higos = [];
      for (let i = 0; i < 90; i++) {
        const p = punto(); if (!p) continue; const [x, z] = p, y0 = height(x, z), k = 5 + Math.floor(R() * 5);
        for (let q = 0; q < k; q++) {
          const a = R() * 6.28, rr = q === 0 ? 0 : 0.3 + R() * 0.45, hy = q === 0 ? 0.45 : 0.6 + R() * 0.9, tilt = (R() - 0.5) * 0.9;
          pads.push(mtx(x + Math.cos(a) * rr, y0 + hy, z + Math.sin(a) * rr, tilt, a, (R() - 0.5) * 0.6, 0.36, 0.46, 0.08));
          if (R() < 0.5) higos.push(mtx(x + Math.cos(a) * rr, y0 + hy + 0.44, z + Math.sin(a) * rr, 0, 0, 0, 0.05, 0.065, 0.05));
        }
        addCircle(x, z, 0.75);
      }
      instancias(scn, new C.SphereGeometry(1, 10, 7), matT(0x8a9c5c, 'follaje'), pads, true, false);
      instancias(scn, new C.SphereGeometry(1, 5, 4), mat(0xb4503a), higos, false, false);
      // euforbias en cojín (típicas del Anti-Atlas)
      const cols = [];
      for (let i = 0; i < 45; i++) {
        const p = punto(); if (!p) continue; const [x, z] = p, y0 = height(x, z), rad = 0.6 + R() * 0.8;
        for (let q = 0; q < 26; q++) { const a = R() * 6.28, r = Math.sqrt(R()) * rad, hh = (1 - (r / rad) ** 2) * (0.5 + rad * 0.5) + 0.15; cols.push(mtx(x + Math.cos(a) * r, y0 + hh / 2, z + Math.sin(a) * r, (R() - 0.5) * 0.2, 0, (R() - 0.5) * 0.2, 0.06, hh, 0.06)); }
        addCircle(x, z, rad * 0.8);
      }
      instancias(scn, new C.CylinderGeometry(1, 1, 1, 5), mat(0x7b8a55), cols, true, false);
      // arganes
      const tr = [], cr = [];
      for (let i = 0; i < 60; i++) {
        const p = punto(); if (!p) continue; const [x, z] = p, y0 = height(x, z), s = 0.8 + R() * 0.7;
        tr.push(mtx(x, y0 + 0.8 * s, z, (R() - 0.5) * 0.3, R() * 6, (R() - 0.5) * 0.3, s, s, s));
        tr.push(mtx(x + 0.3 * s, y0 + 1.5 * s, z, 0, R() * 6, 0.7, s * 0.6, s * 0.7, s * 0.6));
        for (let q = 0; q < 6; q++) cr.push(mtx(x + (R() - 0.5) * 2.6 * s, y0 + (1.15 + R() * 0.8) * s, z + (R() - 0.5) * 2.6 * s, (R() - 0.5) * 0.3, R() * 6, (R() - 0.5) * 0.3, (2.4 + R() * 1.2) * s, (1.6 + R() * 0.7) * s, (2.4 + R() * 1.2) * s));
        addCircle(x, z, 0.35);
      }
      instancias(scn, new C.CylinderGeometry(0.12, 0.2, 1.7, 7), matT(0x7a6048, 'tronco'), tr, true, true);
      { const ic = instancias(scn, geoMata(), new C.MeshLambertMaterial({ map: T.copa, alphaTest: 0.45, color: lin(noche ? 0x6a7658 : 0x8f9a6c) }), cr, true, false); if (ic) ic.receiveShadow = false; }
    } else {
      const mt = [];
      for (let i = 0; i < 150; i++) { const p = punto(); if (!p) continue; const [x, z] = p, s = 0.5 + R() * 0.9; mt.push(mtx(x, height(x, z) - 0.05, z, 0, R() * 6, 0, s * 2.1, s * 1.25, s * 2.1)); }
      const im = instancias(scn, geoMata(), new C.MeshLambertMaterial({ map: T.mata, alphaTest: 0.4, color: lin(0xf2ecc8) }), mt, true, false); if (im) im.receiveShadow = false;
    }

    // palmeras datileras: palmeral junto al fuerte y sueltas por las vaguadas
    {
      const troncos = [], hojas = [], sitios = [];
      if (m.fuerte) for (let i = 0; i < 9; i++) { const a = R() * 6.28, r = 30 + R() * 16; sitios.push([m.fuerte[0] + Math.cos(a) * r, m.fuerte[1] + Math.sin(a) * r]); }
      for (let i = 0; i < (des ? 14 : 22); i++) { const p = punto(3); if (p) sitios.push(p); }
      m.fases.forEach(f => { if (f.poblado) for (let i = 0; i < 26; i++) { const a = R() * 6.28, r = 38 + R() * 22; sitios.push([f.x + Math.cos(a) * r, f.z + Math.sin(a) * r]); } });
      for (const [x, z] of sitios) {
        if (!libre(x, z, 2)) continue;
        const y0 = height(x, z), alto = 4.5 + R() * 3.5, inc = (R() - 0.5) * 0.25, ay = R() * 6.28;
        for (let q = 0; q < 5; q++) { const t = (q + 0.5) / 5; troncos.push(mtx(x + Math.sin(ay) * inc * alto * t * t, y0 + alto * t, z + Math.cos(ay) * inc * alto * t * t, 0, R() * 6, 0, 1 - t * 0.35, alto / 5 + 0.05, 1 - t * 0.35)); }
        const cx = x + Math.sin(ay) * inc * alto, cz = z + Math.cos(ay) * inc * alto;
        for (let q = 0; q < 11; q++) { const a = q / 11 * 6.28 + R() * 0.3, cae = 0.35 + R() * 0.55; hojas.push(mtxY(cx + Math.sin(a) * 1.25 * Math.cos(cae), y0 + alto + 0.25 - Math.sin(cae) * 1.1, cz + Math.cos(a) * 1.25 * Math.cos(cae), cae, a, 0, 1.15, 1, 2.9)); }
        for (let q = 0; q < 7; q++) { const a = q / 7 * 6.28 + R() * 0.5, cae = -0.5 + R() * 0.4; hojas.push(mtxY(cx + Math.sin(a) * 0.9 * Math.cos(cae), y0 + alto + 0.3 - Math.sin(cae) * 0.9, cz + Math.cos(a) * 0.9 * Math.cos(cae), cae, a, 0, 0.95, 1, 2.2)); }
        addCircle(x, z, 0.4);
      }
      instancias(scn, new C.CylinderGeometry(0.2, 0.24, 1, 8), matT(0x8a7252, 'tronco'), troncos, true, true);
      // palma: tira curvada con los foliolos en V, vista por las dos caras
      const gHoja = new C.PlaneGeometry(1, 1, 2, 6); gHoja.rotateX(-Math.PI / 2);
      { const hp = gHoja.attributes.position; for (let i = 0; i < hp.count; i++) { const t = hp.getZ(i) + 0.5; hp.setY(i, Math.abs(hp.getX(i)) * 0.32 - t * t * 0.16 + 0.04); } gHoja.computeVertexNormals(); const hn = gHoja.attributes.normal; for (let i = 0; i < hn.count; i++) hn.setXYZ(i, hn.getX(i) * 0.3, 1, hn.getZ(i) * 0.3); const ix = Array.from(gHoja.index.array), n0 = ix.length; for (let i = 0; i < n0; i += 3) ix.push(ix[i + 2], ix[i + 1], ix[i]); gHoja.setIndex(ix); }
      const ih2 = instancias(scn, gHoja, new C.MeshLambertMaterial({ map: T.palma, alphaTest: 0.35, color: lin(noche ? 0x7a8a60 : 0xb4c48c) }), hojas, true, false); if (ih2) ih2.receiveShadow = false;
    }

    if (m.desembarco) { // playa defendida: barcazas varadas con la rampa caída, erizos de acero y tetraedros de hormigón
      const casco = mat(0x55606a), casco2 = mat(0x3c444b), acero = mat(0x3a3530), horm = mat(0x8f8b80);
      for (const bx of [0, -26, 24, -52, 50]) { const z = 241 + Math.abs(bx) * 0.06, y = -1.0; // el fondo de la barcaza queda a ras de agua
        caja(4.6, 0.3, 11, casco2, bx, y, z, 0, scn, false); for (const l of [-1, 1]) caja(0.3, 2.2, 11, casco, bx + l * 2.3, y + 1.1, z, 0, scn, true);
        caja(4.6, 2.6, 0.3, casco, bx, y + 1.3, z + 5.5, 0, scn, true); caja(4.4, 2.4, 2.6, casco2, bx, y + 2.2, z + 4, 0, scn, false); // popa y puente
        const r = new C.Mesh(new C.BoxGeometry(4.4, 0.25, 4), casco2); r.position.set(bx, y - 0.25, z - 7.3); r.rotation.x = 0.16; r.castShadow = true; scn.add(r); } // rampa
      for (let i = 0; i < 26; i++) { const x = -78 + (i % 13) * 13 + (R() - 0.5) * 6, z = 188 + Math.floor(i / 13) * 17 + R() * 8, y = height(x, z);
        if (Math.abs(x) < 3 && z > 215) continue;
        if (i % 3 === 0) { caja(1.9, 1.15, 1.9, horm, x, y + 0.5, z, R() * 3, scn, true); addCircle(x, z, 1.1); } // tetraedro: sirve de parapeto
        else { for (const [rx, rz] of [[0.78, 0], [-0.78, 0], [0, 0.78]]) { const v = new C.Mesh(new C.BoxGeometry(0.16, 2.3, 0.16), acero); v.position.set(x, y + 0.75, z); v.rotation.set(rx, R() * 3, rz); v.castShadow = true; scn.add(v); } addCircle(x, z, 0.75); } }
    }
    // casas encaladas de Sidi Ifni (estilo colonial, carpintería azul)
    if (m.mar && !m.desembarco) {
      const encalado = muro(0xf1ece0), azul = mat(0x2d5a80);
      for (let i = 0; i < 16; i++) {
        const x = -70 + i * 9 + (R() - 0.5) * 3; if (Math.abs(x) < 7) continue;
        const z = 222 + R() * 14, w = 5 + R() * 4, h = 3 + R() * 3, dd = 5 + R() * 3, y = height(x, z);
        caja(w, h + 2, dd, encalado, x, y + h / 2 - 1, z, 0, scn, true);
        caja(w + 0.3, 0.4, dd + 0.3, encalado, x, y + h + 0.2, z, 0, scn, false);
        puerta(scn, x - w * 0.2, y, z - dd / 2 - 0.03, Math.PI, 1, 2, 0x3f7fb0);
        ventana(scn, x + w * 0.25, y + h * 0.6, z - dd / 2 - 0.03, 0, 0.9, 1, 0x4f8fc0); if (w > 7) ventana(scn, x + w * 0.02, y + h * 0.6, z - dd / 2 - 0.03, 0, 0.9, 1, 0x4f8fc0);
        caja(w + 0.34, 0.5, dd + 0.34, mat(0x9db4c4), x, y + 0.2, z, 0, scn, false);
        addCircle(x, z, Math.max(w, dd) * 0.55);
      }
    }

    // posiciones: parapetos de piedra seca, sacos terreros, cobertura de emboscadas
    m.fases.forEach((f, i) => {
      const prev = i === 0 ? { x: m.inicio[0], z: m.inicio[1] } : m.fases[i - 1];
      if (f.tipo === 'take' && m.caza) blancos(scn, f, Math.atan2(prev.x - f.x, prev.z - f.z), R);
      if (f.tipo === 'take') f._spots = (f.poblado ? poblado : ({ rocas, morabito, aldea, trinchera, barrio })[f.pos] || parapeto)(scn, f, f.cara != null ? f.cara : Math.atan2(prev.x - f.x, prev.z - f.z), R);
      else if (f.tipo === 'hold') { sacos(scn, f, R); if (f.frontera) valla(scn, f); }
      else if (f.tipo === 'ambush') {
        f._spots = [];
        for (let k = 0; k < f.n; k++) {
          const lado = k % 2 ? 1 : -1, x = f.x + lado * (28 + R() * 26), z = f.z + (R() - 0.5) * 70, s = 1.1 + R() * 0.6, rx = x - lado * 1.6;
          const r = new C.Mesh(rocasGeo[k % 3], rocaMat[k % 2]); r.position.set(rx, height(rx, z) + s * 0.2, z); r.rotation.set(R(), R() * 6, R()); r.scale.set(s * 1.4, s, s * 1.2);
          r.castShadow = r.receiveShadow = true; scn.add(r); r.updateMatrixWorld(); blockers.push(r); addCircle(rx, z, s);
          f._spots.push({ x, z, yaw: Math.atan2(lado, 0) });
        }
      }
    });
    if (m.mapa && window.TANGER) { ciudadReal(scn, m, R); m.fases.forEach(f => { if (f._spots) f._spots = f._spots.filter(q => !mpAlt(q.x, q.z)); }); }
    instancias(scn, geoRoca(6.3, 1), matT(des ? 0xc2a47c : 0xab9880, 'roca'), piedras, true, false);
    { const gs = new C.SphereGeometry(1, 10, 6), sp = gs.attributes.position; for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), z = sp.getZ(i), k = 1 / Math.pow(Math.pow(Math.abs(x), 4) + Math.pow(Math.abs(y), 4) + Math.pow(Math.abs(z), 4), 0.25); sp.setXYZ(i, x * (0.55 + 0.45 * k), y * (0.7 + 0.3 * k), z * (0.55 + 0.45 * k)); } gs.computeVertexNormals(); sacosIM = instancias(scn, gs, matT(0xcdb483, 'saco'), sacosL, true, false); }
    if (m.fuerte) fuerte(scn, m.fuerte[0], m.fuerte[1]);

    let pistaY = 0;
    if (m.pista) { // pista de tierra apisonada del aeródromo, algo levantada sobre el terreno
      const P = m.pista, largo = Math.abs(P.z1 - P.z0), zc = (P.z0 + P.z1) / 2; let hm = -99;
      for (let z = Math.min(P.z0, P.z1); z <= Math.max(P.z0, P.z1); z += 6) for (const dx of [-9, 0, 9]) hm = Math.max(hm, height(P.x + dx, z));
      pistaY = hm + 0.25;
      const pm = new C.Mesh(new C.BoxGeometry(22, 6, largo + 30), new C.MeshLambertMaterial({ color: lin(des ? 0xb9a27c : 0x9a8a6c), map: T.suelo })); pm.position.set(P.x, pistaY - 3, zc); pm.receiveShadow = true; scn.add(pm);
      for (let z = Math.min(P.z0, P.z1) + 8; z < Math.max(P.z0, P.z1); z += 16) { const r = new C.Mesh(new C.PlaneGeometry(0.7, 7), new C.MeshBasicMaterial({ color: lin(0xe8e0c8) })); r.rotation.x = -Math.PI / 2; r.position.set(P.x, pistaY + 0.03, z); scn.add(r); }
      // manga de viento y barracón
      const palo = new C.Mesh(new C.CylinderGeometry(0.06, 0.06, 6, 6), mat(0x555555)); palo.position.set(P.x + 16, pistaY + 3, P.z0 - 10); scn.add(palo);
      const manga = new C.Mesh(new C.ConeGeometry(0.5, 2.4, 8, 1, true), new C.MeshLambertMaterial({ color: lin(0xd9482b), side: C.DoubleSide })); manga.rotation.z = Math.PI / 2; manga.position.set(P.x + 17.2, pistaY + 5.7, P.z0 - 10); scn.add(manga);
      caja(14, 4, 8, muro(0xcfc6ad), P.x + 26, height(P.x + 26, P.z0 + 6) + 1.5, P.z0 + 6, 0, scn, false);
    }
    refs = { sun, hemi, flare, terr, solDir, pistaY };
    if (sie) Sierra.viste(scn, m, refs, Humanos.detalle === 'baja'); else Sierra.tierra(scn, m, refs, { domo, top: cieloTop, cielo: skyCol, noche, siroco, tarde, agua: aguaInfo, alto: height }, Humanos.detalle === 'baja');
    return refs;
  }

  function sierra(scn, Rr, alto, color, horizonte, sem) {
    const n = 160, p = [], c = [], idx = [], cTop = new C.Color(color), cBot = horizonte.clone(), t = new C.Color();
    for (let i = 0; i <= n; i++) {
      const a = i / n * Math.PI * 2, h = alto * (0.25 + fbm(Math.cos(a) * 2.5 + sem, Math.sin(a) * 2.5 + sem) * 1.1);
      p.push(Math.cos(a) * Rr, h, Math.sin(a) * Rr, Math.cos(a) * Rr, -40, Math.sin(a) * Rr);
      t.copy(cTop).convertSRGBToLinear(); c.push(t.r, t.g, t.b); t.copy(cBot).lerp(cTop, 0.3).convertSRGBToLinear(); c.push(t.r, t.g, t.b);
      if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new C.BufferGeometry(); g.setAttribute('position', new C.Float32BufferAttribute(p, 3)); g.setAttribute('color', new C.Float32BufferAttribute(c, 3)); g.setIndex(idx);
    scn.add(new C.Mesh(g, new C.MeshBasicMaterial({ vertexColors: true, fog: false, side: C.DoubleSide })));
  }

  // muro de piedra seca: bloque invisible para balas + piedras apiladas visibles
  function muroPiedra(scn, cx, cz, largo, alto, grueso, ang, R) {
    const y = height(cx, cz);
    bloqueInvisible(scn, largo, alto + 0.4, grueso, cx, y + alto / 2 - 0.2, cz, ang);
    const tx = Math.cos(ang), tz = -Math.sin(ang);
    const filas = Math.round(alto / 0.3);
    for (let f = 0; f < filas; f++) {
      const n = Math.round(largo / 0.5), desf = f % 2 ? 0.25 : 0;
      for (let i = 0; i < n; i++) {
        const o = -largo / 2 + (i + 0.5) * largo / n + desf * (i === n - 1 ? 0 : 1) * 0.5;
        for (const lado of [-0.22, 0.22]) {
          const nx = Math.sin(ang) * lado, nz = Math.cos(ang) * lado;
          piedras.push(mtx(cx + tx * o + nx, y + 0.12 + f * 0.3 + R() * 0.04, cz + tz * o + nz, R() * 0.5, ang + R() * 0.6, R() * 0.5, 0.28 + R() * 0.08, 0.17 + R() * 0.05, 0.24 + R() * 0.06));
        }
      }
    }
    const nc = Math.max(1, Math.round(largo / 1.1));
    for (let i = 0; i < nc; i++) { const o = (i + 0.5) / nc * largo - largo / 2; addCircle(cx + tx * o, cz + tz * o, grueso * 0.75); }
  }
  function parapeto(scn, f, face, R) {
    const spots = [], Rr = 10; let k = 0;
    for (let a = face - 1.3; a <= face + 1.31; a += 0.29, k++) {
      if (k > 1 && R() < 0.12) continue; // portillos
      muroPiedra(scn, f.x + Math.sin(a) * Rr, f.z + Math.cos(a) * Rr, 3.2, 1.15, 0.8, a, R);
      if (k % 2 === 0) spots.push({ x: f.x + Math.sin(a) * (Rr - 1.3), z: f.z + Math.cos(a) * (Rr - 1.3), yaw: a + Math.PI, muro: true });
    }
    // casamata de piedra con techo de vigas
    const y = height(f.x, f.z), cx = f.x - Math.sin(face) * 2, cz = f.z - Math.cos(face) * 2;
    grupoEd = [];
    caja(4.2, 3, 3.2, muro(0x8a7660), cx, y + 0.9, cz, face, scn, true);
    caja(4.8, 0.22, 3.8, matT(0x7a6248, 'madera'), cx, y + 2.45, cz, face, scn, false);
    vigas(scn, cx, y + 2.2, cz, face, 4.2, 3.2);
    puerta(scn, cx + Math.sin(face) * 1.62, y, cz + Math.cos(face) * 1.62, face, 1, 1.6);
    edificio(cx, cz, 2.6, 2);
    addCircle(cx, cz, 2.2);
    for (let i = 0; i < 4; i++) { const a = face + (i - 1.5) * 0.6; spots.push({ x: f.x + Math.sin(a) * 5.5, z: f.z + Math.cos(a) * 5.5, yaw: a + Math.PI, muro: false }); }
    return spots;
  }
  // poblado fortificado de adobe: tapia exterior con brecha, torres, casas y una alcazaba al fondo
  function poblado(scn, f, face, R) {
    const spots = [], adobe = muro(0xb48a5e), adobe2 = muro(0xa67c52), oscuro = mat(0x1d1710), viga = mat(0x4f3f2c);
    const Rr = 25, N = 16;
    for (let k = 0; k < N; k++) {
      const a = face + (k + 0.5) / N * Math.PI * 2, brecha = k === 0 || k === N - 1, cx = f.x + Math.sin(a) * Rr, cz = f.z + Math.cos(a) * Rr, y = height(cx, cz);
      if (!brecha) {
        grupoEd = []; caja(9.6, 2.4, 0.7, k % 2 ? adobe : adobe2, cx, y + 0.1, cz, a, scn, true); edificio(cx, cz, 4, 1);
        for (let i = -2; i <= 2; i++) addCircle(cx + Math.cos(a) * i * 2.1, cz - Math.sin(a) * i * 2.1, 1.1);
        spots.push({ x: f.x + Math.sin(a) * (Rr - 1.4), z: f.z + Math.cos(a) * (Rr - 1.4), yaw: a + Math.PI, muro: true });
      }
      if (k % 4 === 2) { // torre de vigía
        const b = face + k / N * Math.PI * 2, tx = f.x + Math.sin(b) * Rr, tz = f.z + Math.cos(b) * Rr, ty = height(tx, tz);
        grupoEd = [];
        caja(3.4, 8, 3.4, adobe2, tx, ty + 3, tz, b, scn, true); caja(3.9, 0.5, 3.9, adobe, tx, ty + 7.2, tz, b, scn, false);
        for (const [ox, oz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) caja(0.7, 0.8, 0.7, adobe, tx + ox, ty + 7.8, tz + oz, b, scn, false);
        edificio(tx, tz, 2.4, 2);
        addCircle(tx, tz, 2.4);
      }
    }
    // sacos a los lados de la brecha
    for (const s of [-1, 1]) { const a = face + s * 0.42, x = f.x + Math.sin(a) * (Rr - 5), z = f.z + Math.cos(a) * (Rr - 5); muroPiedra(scn, x, z, 3.4, 1.15, 0.8, a, R); spots.push({ x: x - Math.sin(a) * 1.3, z: z - Math.cos(a) * 1.3, yaw: a + Math.PI, muro: true }); }
    // casas
    const casas = [[-13, 4, 6, 5], [12, 6, 7, 5], [-11, -9, 5, 6], [10, -8, 6, 6], [-3, 12, 5, 4], [16, -1, 4, 5]];
    const cs = Math.cos(face), sn = Math.sin(face);
    casas.forEach(([lx, lz, wd, dp], i) => {
      const x = f.x + lx * cs + lz * sn, z = f.z - lx * sn + lz * cs, y = height(x, z), h = 2.8 + R() * 1.2;
      grupoEd = [];
      caja(wd, h + 1.5, dp, i % 2 ? adobe : adobe2, x, y + h / 2 - 0.75, z, face, scn, true);
      caja(wd + 0.3, 0.4, dp + 0.3, i % 2 ? adobe2 : adobe, x, y + h + 0.12, z, face, scn, false);
      vigas(scn, x, y + h - 0.3, z, face, wd, dp);
      puerta(scn, x + sn * (dp / 2 + 0.02), y, z + cs * (dp / 2 + 0.02), face, 0.9, 1.7, [0x7a5a3c, 0x3f6f8a, 0x5a7a4a][i % 3]);
      ventana(scn, x + sn * (dp / 2 + 0.02) + cs * wd * 0.3, y + h * 0.62, z + cs * (dp / 2 + 0.02) - sn * wd * 0.3, face, 0.6, 0.6);
      ventana(scn, x - sn * (dp / 2 + 0.02) - cs * wd * 0.2, y + h * 0.62, z - cs * (dp / 2 + 0.02) + sn * wd * 0.2, face, 0.6, 0.6);
      (f._casas = f._casas || []).push({ x, z, px: x + sn * (dp / 2 + 1.7), pz: z + cs * (dp / 2 + 1.7), alto: h });
      edificio(x, z, Math.max(wd, dp) * 0.6, 2);
      addCircle(x, z, Math.max(wd, dp) * 0.6);
      spots.push({ x: x + cs * (wd / 2 + 1), z: z - sn * (wd / 2 + 1), yaw: face + Math.PI, muro: false });
    });
    // alcazaba al fondo, con dos torres
    const ax = f.x - sn * 14, az = f.z - cs * 14, ay = height(ax, az);
    grupoEd = []; caja(13, 6.5, 8, adobe, ax, ay + 2.2, az, face, scn, true); caja(13.6, 0.5, 8.6, adobe2, ax, ay + 5.6, az, face, scn, false); puerta(scn, ax + sn * 4.03, ay, az + cs * 4.03, face, 1.6, 2.6); for (const q of [-4, -2, 2, 4]) ventana(scn, ax + sn * 4.03 + cs * q, ay + 3.6, az + cs * 4.03 - sn * q, face, 0.5, 0.8); vigas(scn, ax, ay + 5.1, az, face, 13, 8); edificio(ax, az, 6, 4);
    for (const s of [-1, 1]) { const tx = ax + cs * s * 6.5, tz = az - sn * s * 6.5; grupoEd = []; caja(3.6, 10, 3.6, adobe2, tx, ay + 4, tz, face, scn, true); caja(4.1, 0.5, 4.1, adobe, tx, ay + 9.2, tz, face, scn, false); edificio(tx, tz, 2.5, 2); addCircle(tx, tz, 2.5); }
    addCircle(ax, az, 6);
    for (let i = 0; i < 4; i++) { const a = face + (i - 1.5) * 0.5; spots.push({ x: f.x + Math.sin(a) * 7, z: f.z + Math.cos(a) * 7, yaw: a + Math.PI, muro: false }); }
    return spots;
  }
  // --- otras posiciones enemigas, para que cada asalto sea distinto ---
  // cresta de peñascos: los defensores tiran asomándose por los lados de las rocas
  function rocas(scn, f, face, R) {
    const spots = [], m1 = matT(0xa08874, 'roca'), m2 = matT(0x958779, 'roca');
    for (let k = 0; k < 9; k++) {
      const a = face - 1.25 + k * 0.31 + (R() - 0.5) * 0.1, rr = 9 + (R() - 0.5) * 4, x = f.x + Math.sin(a) * rr, z = f.z + Math.cos(a) * rr, s = 1.5 + R() * 1.1;
      const r = new C.Mesh(geoRoca(1.3 + k, 2), k % 2 ? m1 : m2); r.position.set(x, height(x, z) + s * 0.35, z); r.rotation.set(R(), R() * 6, R()); r.scale.set(s * 1.3, s * 1.15, s); r.castShadow = r.receiveShadow = true; scn.add(r); r.updateMatrixWorld(); blockers.push(r); addCircle(x, z, s * 1.05);
      const lado = k % 2 ? 1 : -1; spots.push({ x: x - Math.sin(a) * 1.2 + Math.cos(a) * lado * (s + 0.7), z: z - Math.cos(a) * 1.2 - Math.sin(a) * lado * (s + 0.7), yaw: a + Math.PI, muro: false });
    }
    for (let i = 0; i < 3; i++) { const a = face + (i - 1) * 0.7; spots.push({ x: f.x + Math.sin(a) * 4, z: f.z + Math.cos(a) * 4, yaw: a + Math.PI, muro: false }); }
    return spots;
  }
  // morabito: santuario encalado con cúpula, rodeado de una cerca de piedra
  function morabito(scn, f, face, R) {
    const spots = [], cal = muro(0xefe9da), y = height(f.x, f.z);
    grupoEd = [];
    caja(4.6, 4.2, 4.6, cal, f.x, y + 1.3, f.z, face, scn, true);
    const cup = new C.Mesh(new C.SphereGeometry(2.2, 22, 10, 0, Math.PI * 2, 0, Math.PI / 2), cal); cup.position.set(f.x, y + 3.4, f.z); cup.castShadow = true; scn.add(cup); grupoEd.push(cup);
    puerta(scn, f.x + Math.sin(face) * 2.33, y, f.z + Math.cos(face) * 2.33, face, 1, 1.9, 0x3f7a55);
    caja(4.8, 0.3, 4.8, cal, f.x, y + 3.3, f.z, face, scn, false);
    for (const [ox, oz] of [[-2.2, -2.2], [2.2, -2.2], [-2.2, 2.2], [2.2, 2.2]]) caja(0.5, 0.7, 0.5, cal, f.x + ox, y + 3.6, f.z + oz, 0, scn, false);
    edificio(f.x, f.z, 3.3, 3);
    addCircle(f.x, f.z, 3.3);
    let k = 0;
    for (let a = face - 2.2; a <= face + 2.21; a += 0.31, k++) {
      if (k === 7 || (k > 2 && R() < 0.1)) continue; // la entrada y algún portillo
      muroPiedra(scn, f.x + Math.sin(a) * 11, f.z + Math.cos(a) * 11, 3.3, 1.15, 0.8, a, R);
      if (k % 2 === 0) spots.push({ x: f.x + Math.sin(a) * 9.7, z: f.z + Math.cos(a) * 9.7, yaw: a + Math.PI, muro: true });
    }
    for (const s of [-1, 1]) spots.push({ x: f.x + Math.cos(face) * s * 3.6, z: f.z - Math.sin(face) * s * 3.6, yaw: face + Math.PI, muro: false });
    return spots;
  }
  // aduar: cuatro casas de adobe unidas por tapias bajas
  function aldea(scn, f, face, R) {
    const spots = [], ad = muro(0xb48a5e), ad2 = muro(0xa67c52), viga = mat(0x4f3f2c), osc = mat(0x1d1710);
    const cs = Math.cos(face), sn = Math.sin(face), P2 = (lx, lz) => [f.x + lx * cs + lz * sn, f.z - lx * sn + lz * cs];
    [[-9, 5, 5, 4.5], [8, 6, 5.5, 4], [-6, -6, 4.5, 5], [7, -5, 5, 5]].forEach(([lx, lz, wd, dp], i) => {
      const [x, z] = P2(lx, lz), y = height(x, z), h = 2.7 + R();
      grupoEd = [];
      caja(wd, h + 1.5, dp, i % 2 ? ad : ad2, x, y + h / 2 - 0.75, z, face, scn, true); caja(wd + 0.3, 0.4, dp + 0.3, i % 2 ? ad2 : ad, x, y + h + 0.12, z, face, scn, false); vigas(scn, x, y + h - 0.3, z, face, wd, dp);
      puerta(scn, x + sn * (dp / 2 + 0.02), y, z + cs * (dp / 2 + 0.02), face, 0.9, 1.7, [0x7a5a3c, 0x3f6f8a][i % 2]);
      ventana(scn, x + sn * (dp / 2 + 0.02) + cs * wd * 0.28, y + h * 0.62, z + cs * (dp / 2 + 0.02) - sn * wd * 0.28, face, 0.55, 0.55);
      (f._casas = f._casas || []).push({ x, z, px: x + sn * (dp / 2 + 1.7), pz: z + cs * (dp / 2 + 1.7), alto: h });
      edificio(x, z, Math.max(wd, dp) * 0.6, 2);
      addCircle(x, z, Math.max(wd, dp) * 0.6);
      spots.push({ x: x + cs * (wd / 2 + 0.9) * (lx < 0 ? 1 : -1), z: z - sn * (wd / 2 + 0.9) * (lx < 0 ? 1 : -1), yaw: face + Math.PI, muro: false });
    });
    [[-3.5, 8.5, 6], [1.5, 9.5, 5], [-12, 0, 5, 1.57], [11.5, 0.5, 5, 1.57]].forEach(([lx, lz, lg, g]) => {
      const [x, z] = P2(lx, lz), y = height(x, z), a = face + (g || 0);
      caja(lg, 2.3, 0.6, ad2, x, y + 0.15, z, a, scn, true); for (let i = -1; i <= 1; i++) addCircle(x + Math.cos(a) * i * lg / 3, z - Math.sin(a) * i * lg / 3, 0.9);
      spots.push({ x: x - Math.sin(a) * 1.2 * (g ? (lx < 0 ? -1 : 1) : 1), z: z - Math.cos(a) * 1.2 * (g ? (lx < 0 ? -1 : 1) : 1), yaw: g ? face + Math.PI : a + Math.PI, muro: !g });
    });
    for (let i = 0; i < 3; i++) { const [x, z] = P2((i - 1) * 3.5, 1); spots.push({ x, z, yaw: face + Math.PI, muro: false }); }
    return spots;
  }
  // ciudad sobre plano real (OpenStreetMap): todo lo que no es calle ni plaza es manzana edificada, partida en solares de altura y color distintos
  function ciudadReal(scn, m, R) {
    const T = window.TANGER, c = T.c, nx = T.nx, nz = T.nz, bin = atob(T.libre), alt = new Float32Array(nx * nz), lot = new Uint16Array(nx * nz);
    const libre = (i, j) => (bin.charCodeAt((i * nz + j) >> 3) >> ((i * nz + j) & 7)) & 1, h3 = (a, b, k) => { const v = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453; return v - Math.floor(v); };
    const pasillos = m.fases.filter(f => f.pos === 'barrio').map(f => ({ x: f.x, z: f.z, sn: Math.sin(f.cara || 0), cs: Math.cos(f.cara || 0) }));
    const y0 = height(m.inicio[0], m.inicio[1]) - 0.6;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = T.x0 + (i + 0.5) * c, z = T.z0 + (j + 0.5) * c; let lb = libre(i, j);
      if (!lb) for (const p of pasillos) { const dx = x - p.x, dz = z - p.z, lat = dx * p.cs - dz * p.sn, al = dx * p.sn + dz * p.cs; if (Math.abs(lat) < 18.5 && Math.abs(al) < 49) { lb = 1; break; } }
      if (!lb && Math.hypot(x - m.inicio[0], z - m.inicio[1]) < 14) lb = 1;
      if (!lb && m.puerto && x > m.puerto[0] - 21 && x < m.puerto[0] + 21 && z < m.puerto[1]) lb = 1; // explanada que baja al muelle
      if (!lb) lot[i * nz + j] = 1;
    }
    const ed = (i, j) => i >= 0 && j >= 0 && i < nx && j < nz && lot[i * nz + j] > 0, blo = (i, j) => ed(i, j) && ed(i + 1, j) && ed(i, j + 1) && ed(i + 1, j + 1);
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      if (!lot[i * nz + j]) continue; if (!(blo(i, j) || blo(i - 1, j) || blo(i, j - 1) || blo(i - 1, j - 1))) { lot[i * nz + j] = 0; continue; }
      const li = Math.floor((i + (Math.floor(j / 5) % 2) * 2) / 4), lj = Math.floor(j / 5), r = h3(li, lj, 1); // solar de unos 8 × 10 m
      alt[i * nz + j] = 6.6 + Math.floor(r * 3.2) * 3 + (h3(li, lj, 2) < 0.08 ? 6 : 0) + 0.6; lot[i * nz + j] = 1 + Math.floor(h3(li, lj, 3) * 7);
    }
    for (let k = 0; k < nx * nz; k++) if (!alt[k]) lot[k] = 0;
    MP = { c, x0: T.x0, z0: T.z0, nx, nz, alt, y0, calles: T.calles.concat(T.puertas) };
    // enlucidos de medina: blancos y cremas, con ocres, rosas y azules entre medias
    const PAL = [0xf1ece0, 0xe9dfc8, 0xe2d2ae, 0xd9b98a, 0xe6c4b0, 0xc9d8e2, 0xefe6d2, 0xd2c3a2, 0x6f665a].map(v => new C.Color(lin(v))), MAD = [0x3f7fb0, 0x2d6a55, 0x7a5a3c, 0x8a3a2c, 0x2f5f86].map(v => new C.Color(lin(v))), VID = new C.Color(lin(0x22323e)); const PER = [0x8c9094, 0x7d858a, 0x9a978c, 0x5c6165].map(v => new C.Color(lin(v)));
    const ruta = [[m.inicio[0], m.inicio[1]]].concat(m.fases.filter(f => f.x != null).map(f => [f.x, f.z]));
    const cercaRuta = (x, z) => { let md = 1e9; for (let k = 0; k + 1 < ruta.length; k++) { const a = ruta[k], b = ruta[k + 1], ex = b[0] - a[0], ez = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * ex + (z - a[1]) * ez) / (ex * ex + ez * ez || 1))); md = Math.min(md, Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t)); } return md; };
    const K_ = v => new C.Color(lin(v)), ZOC = [0x3f7fb0, 0x5f8f6a, 0x8a8478, 0x2f5f86, 0x9aa0a4, 0x6f8f9a].map(K_), CORN = [0xf4f0e6, 0xd8d2c4].map(K_), VIDRIO = [0x1c2630, 0xcfc4a8, 0x8a5a48].map(K_), MARCO = K_(0xf2efe6), HIERRO = K_(0x23262a), AMBAR = K_(0xe8c46a), TEJA = K_(0x9a4a30), AIRE = K_(0xd9dcdc);
    const ROT = [0x1f4f7a, 0x7a1f1f, 0x1f6a4a, 0xd9b23a, 0x2a2a2a, 0xe6e2d6].map(K_), TOLDO = [0xa84432, 0x3d6a8a, 0x2d6a55, 0xd8c08a].map(K_), ALF = [0x9a2f2a, 0x2f5f86, 0xc98a2a, 0x5a2f6a, 0xe6dcc0, 0x2d6a55].map(K_);
    MP.altos = [];
    const malla = (primera) => {
    const P = [], N = [], U = [], K = [], P2 = [], N2 = [], K2 = [], D2 = { P: P2, N: N2, K: K2 };
    const quad = (A, Nn, Kk, a, b, c2, d, n, col) => { for (const q of [a, b, c2, a, c2, d]) { A.push(q[0], q[1], q[2]); Nn.push(n[0], n[1], n[2]); Kk.push(col.r, col.g, col.b); } };
    const A = (i, j) => i < 0 || j < 0 || i >= nx || j >= nz ? 0 : alt[i * nz + j];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const a = alt[i * nz + j]; if (!a) continue; const col = PAL[lot[i * nz + j]], xa = T.x0 + i * c, za = T.z0 + j * c, xb = xa + c, zb = za + c, yt = y0 + a;
      if (!j || alt[i * nz + j - 1] !== a || lot[i * nz + j - 1] !== lot[i * nz + j]) { let j2 = j; while (j2 + 1 < nz && alt[i * nz + j2 + 1] === a && lot[i * nz + j2 + 1] === lot[i * nz + j]) j2++; // azotea: una tira por tramo igual
        const zc = T.z0 + (j2 + 1) * c; quad(P, N, K, [xa, yt, za], [xa, yt, zc], [xb, yt, zc], [xb, yt, za], [0, 1, 0], col); for (let q = 0; q < 6; q++) U.push(0.3, 0.6); }
      for (const [di, dj, n, e0, e1] of [[-1, 0, [-1, 0, 0], [xa, za], [xa, zb]], [1, 0, [1, 0, 0], [xb, zb], [xb, za]], [0, -1, [0, 0, -1], [xb, za], [xa, za]], [0, 1, [0, 0, 1], [xa, zb], [xb, zb]]]) {
        const b = A(i + di, j + dj); if (b >= a) continue; const yb = b ? y0 + b : y0 - 1.2;
        quad(P, N, K, [e0[0], yb, e0[1]], [e1[0], yb, e1[1]], [e1[0], yt, e1[1]], [e0[0], yt, e0[1]], n, col);
        const u0 = (e0[0] + e0[1]) / 9, u1 = (e1[0] + e1[1]) / 9, v0 = b ? 0.45 : 0.02; U.push(u0, v0, u1, v0, u1, 0.98, u0, v0, u1, 0.98, u0, 0.98);
        if (b) continue; // fachada a la calle: puerta o ventana abajo, ventanas en cada piso
        const mx = (e0[0] + e1[0]) / 2 + n[0] * 0.04, mz = (e0[1] + e1[1]) / 2 + n[2] * 0.04, tx = (e1[0] - e0[0]) / c, tz = (e1[1] - e0[1]) / c, r0 = h3(i * 3 + di, j * 3 + dj, 5);
        const hueco = (w, y1, y2, col2, o) => quad(P2, N2, K2, [mx - tx * w / 2, y1, mz - tz * w / 2], [mx + tx * w / 2, y1, mz + tz * w / 2], [mx + tx * w / 2, y2, mz + tz * w / 2], [mx - tx * w / 2, y2, mz - tz * w / 2], n, col2);
        if (r0 < 0.3) { hueco(1.7, y0 + 0.6, y0 + 2.9, PER[Math.floor(r0 * 10)]); for (let q = 1; q < 6; q++) hueco(1.7, y0 + 0.6 + q * 0.38, y0 + 0.64 + q * 0.38, PER[3]); } // cierre metálico de tienda, echado: no es una puerta que se abra else if (r0 < 0.6) hueco(0.85, y0 + 1.7, y0 + 2.8, VID);
        for (let k = 1; y0 + 1.5 + k * 3 + 1.3 < yt; k++) if (h3(i + k * 7, j - k * 3, 6 + di + dj * 2) < 0.62) { hueco(0.85, y0 + 1.6 + k * 3, y0 + 2.8 + k * 3, VID); if (h3(i, j, k + 9) < 0.3) { const cm = MAD[Math.floor(h3(i, j, k) * 5)]; for (const sd of [-1, 1]) quad(P2, N2, K2, [mx + tx * sd * 0.47 - tx * 0.06, y0 + 1.55 + k * 3, mz + tz * sd * 0.47 - tz * 0.06], [mx + tx * sd * 0.47 + tx * 0.06, y0 + 1.55 + k * 3, mz + tz * sd * 0.47 + tz * 0.06], [mx + tx * sd * 0.47 + tx * 0.06, y0 + 2.85 + k * 3, mz + tz * sd * 0.47 + tz * 0.06], [mx + tx * sd * 0.47 - tx * 0.06, y0 + 2.85 + k * 3, mz + tz * sd * 0.47 - tz * 0.06], n, cm); } }
        // relieve de fachada, solo cerca del recorrido de la misión: zócalo, cornisa, marcos, rejas, balcones, rótulos, tejadillos, aparatos de aire, bajantes y desconchones
        if (cercaRuta(mx, mz) > 34) continue;
        const ry = Math.atan2(n[0], n[2]), li = lot[i * nz + j], hh = (q) => h3(i * 5 + di + q, j * 7 + dj - q, 20 + q);
        const F = (u, yc, w, h, pr, col, off) => cajaEn(D2, w, h, pr, mx + tx * u + n[0] * ((off || 0) + pr / 2), yc, mz + tz * u + n[2] * ((off || 0) + pr / 2), ry, col, 0, 0, pr < 0.1 ? FRENTE : pr < 0.25 ? SALIENTE : SIN_FONDO);
        const yg = y0 + 0.6, tienda = r0 < 0.3;
        F(0, yt - 0.13, c, 0.26, 0.2, CORN[li % 2]);
        if (!tienda) { F(0, yg + 0.5, c, 1.0, 0.05, ZOC[li % ZOC.length]); if (r0 < 0.6) { F(0, y0 + 2.25, 1.05, 1.34, 0.03, MARCO); F(0, y0 + 1.62, 1.12, 0.08, 0.13, CORN[1]); for (const u of [-0.3, 0, 0.3]) F(u, y0 + 2.25, 0.035, 1.14, 0.035, HIERRO, 0.07); for (const yy of [1.95, 2.55]) F(0, y0 + yy, 0.9, 0.035, 0.035, HIERRO, 0.07); } // reja en la ventana baja
          else if (hh(1) < 0.3) { const cd = hh(2) < 0.5 ? col.clone().multiplyScalar(0.78) : PAL[7]; F(hh(3) * 0.8 - 0.4, yg + 1.5 + hh(4), 0.6 + hh(5) * 0.5, 0.35 + hh(6) * 0.4, 0.045, cd); F(hh(4) * 0.6 - 0.5, yg + 1.1 + hh(3) * 0.6, 0.4, 0.28, 0.045, cd); } // desconchones
          else if (hh(1) > 0.9) { F(0.3, yg + 1.45, 0.8, 1.5, 0.05, ALF[Math.floor(hh(2) * ALF.length)]); for (const yy of [0.95, 1.45, 1.95]) F(0.3, yg + yy, 0.82, 0.12, 0.06, ALF[Math.floor(hh(3) * ALF.length)]); F(0.3, yg + 2.24, 0.9, 0.05, 0.1, MAD[2]); } // alfombra colgada
          if (hh(7) < 0.08) { F(0.72, yg + 2.95, 0.05, 0.05, 0.5, HIERRO); F(0.72, yg + 2.72, 0.2, 0.32, 0.2, AMBAR, 0.36); F(0.72, yg + 2.9, 0.26, 0.05, 0.26, HIERRO, 0.33); } // farol de forja
        } else { F(0, yg + 2.62, 1.9, 0.44, 0.08, ROT[Math.floor(hh(1) * ROT.length)]); F(0, yg + 2.62, 1.3, 0.14, 0.1, CORN[0]);
          if (hh(2) < 0.4) cajaEn(D2, 1.96, 0.07, 1.0, mx + n[0] * 0.5, yg + 3.02, mz + n[2] * 0.5, ry, hh(3) < 0.5 ? TEJA : TOLDO[Math.floor(hh(4) * TOLDO.length)], 0.38); // tejadillo de teja o toldo
          if (hh(5) < 0.35) { F(-0.72, yg + 1.5, 0.42, 1.2, 0.07, ALF[Math.floor(hh(6) * ALF.length)], 0.08); F(-0.72, yg + 1.5, 0.44, 0.12, 0.08, ALF[Math.floor(hh(7) * ALF.length)], 0.08); } } // género colgado a la puerta
        if (hh(8) < 0.13) F(-0.93, (yg + yt) / 2, 0.09, yt - yg, 0.09, HIERRO); // bajante
        for (let k = 1; y0 + 1.5 + k * 3 + 1.3 < yt; k++) { if (!(h3(i + k * 7, j - k * 3, 6 + di + dj * 2) < 0.62)) continue; const y1 = y0 + 1.6 + k * 3, hb = h3(i * 3 + k, j * 3 - k, 31 + di);
          F(0, y1 + 0.6, 1.05, 1.34, 0.03, MARCO);
          { const hv = h3(i * 5 - k, j * 7 + k, 47 + di), mad = MAD[Math.floor(hv * 4.99)]; // hueco con fondo: jambas y dintel que dan sombra, vidrio oscuro, cortina o luz dentro, y contraventanas
            F(0, y1 + 0.6, 0.86, 1.16, 0.036, hv < 0.12 ? AMBAR : hv < 0.4 ? VIDRIO[1] : hv < 0.55 ? VIDRIO[2] : VIDRIO[0]);
            F(0, y1 + 0.6, 0.04, 1.16, 0.05, MARCO); F(0, y1 + 0.78, 0.86, 0.04, 0.05, MARCO);
            for (const u of [-0.5, 0.5]) F(u, y1 + 0.6, 0.11, 1.4, 0.15, MARCO); F(0, y1 + 1.31, 1.12, 0.1, 0.17, MARCO);
            if (hb >= 0.3 && hv > 0.45) for (const u of [-0.8, 0.8]) { F(u, y1 + 0.6, 0.46, 1.3, 0.045, mad); for (const yy of [0.2, 0.6, 1.0]) F(u, y1 + yy, 0.38, 0.05, 0.06, MARCO.clone().lerp(mad, 0.7)); } }
          if (hb < 0.3) { F(0, y1 - 0.16, 1.7, 0.12, 0.8, CORN[1]); F(0, y1 + 0.72, 1.7, 0.05, 0.05, HIERRO, 0.75); for (const u of [-0.83, -0.42, 0, 0.42, 0.83]) F(u, y1 + 0.3, 0.04, 0.86, 0.04, HIERRO, 0.75); for (const u of [-0.83, 0.83]) F(u, y1 + 0.72, 0.04, 0.05, 0.75, HIERRO);
            if (primera && k === 1) MP.altos.push({ x: mx + n[0] * 0.42, z: mz + n[2] * 0.42, y: y1 - 0.1, yaw: ry, bal: true }); } // balcón con barandilla: sirve de puesto de tiro
          else { F(0, y1 - 0.03, 1.12, 0.08, 0.13, CORN[1]); if (hb > 0.84) { F(0.55, y1 - 0.45, 0.7, 0.46, 0.34, AIRE); F(0.55, y1 - 0.45, 0.36, 0.3, 0.02, HIERRO, 0.34); } } // alféizar y aparato de aire
        }
        if (a <= 7.3 && hh(9) < 0.5) { F(0, yt + 0.35, c, 0.7, 0.22, col, -0.22); if (primera && hh(10) < 0.5) MP.altos.push({ x: mx - n[0] * 0.95, z: mz - n[2] * 0.95, y: yt, yaw: ry, bal: false }); } // pretil de azotea baja
      }
    }
    if (primera) {
    // puertas de la muralla, donde las sitúa el plano: arco de piedra con almenas cruzando la calle
    const pie = muro(0xd6c096), pie2 = muro(0xc2ab82), osc = mat(0x2a2620);
    for (const q of T.puertas) {
      let gx = q[0], gz = q[1]; if (mpAlt(gx, gz)) { const l = libreCerca(gx, gz); if (!l) continue; gx = l[0]; gz = l[1]; }
      const run = (dx, dz) => { let k = 0; while (k < 12 && !mpAlt(gx + dx * (k + 1) * 0.5, gz + dz * (k + 1) * 0.5)) k++; return k * 0.5; };
      const xa = run(-1, 0), xb = run(1, 0), za = run(0, -1), zb = run(0, 1), enX = xa + xb < za + zb; // el arco cruza el lado estrecho
      const w = Math.max(3, Math.min(11, enX ? xa + xb : za + zb)), cx = enX ? gx + (xb - xa) / 2 : gx, cz = enX ? gz : gz + (zb - za) / 2, ry = enX ? 0 : Math.PI / 2, yb = y0 + 0.6;
      const L = (u) => enX ? [cx + u, cz] : [cx, cz + u];
      for (const sd of [-1, 1]) { const pq = L(sd * (w / 2 + 0.7)); caja(1.9, 7.4, 2.6, pie, pq[0], yb + 3.7, pq[1], ry, scn, true); addCircle(pq[0], pq[1], 1.2); caja(2.2, 0.5, 2.9, pie2, pq[0], yb + 7.6, pq[1], ry, scn, false); const iq = L(sd * (w / 2 - 0.25)); caja(0.5, 0.9, 2.3, pie2, iq[0], yb + 4.3, iq[1], ry, scn, false); }
      caja(w + 3.4, 2.6, 2.4, pie, cx, yb + 6.1, cz, ry, scn, true); caja(w - 0.6, 0.7, 2.5, pie2, cx, yb + 4.75, cz, ry, scn, false); caja(w + 3.8, 0.35, 2.8, pie2, cx, yb + 7.5, cz, ry, scn, false);
      for (let u = -(w + 3) / 2; u <= (w + 3) / 2 + 0.01; u += 1.1) { const mq = L(u); caja(0.6, 0.75, 2.4, pie, mq[0], yb + 8.0, mq[1], ry, scn, false); }
    }
    // el puerto al fondo: muelle, mar, un carguero atracado y dos grúas que asoman por encima de las azoteas
    if (m.puerto) {
      const px = m.puerto[0], pz = T.z0 - 4, horm = mat(0x8d8a82), casco = mat(0x2c3a46), rojo = mat(0x7a2a22), blanco = mat(0xe6e4dc), grua = mat(0xc9a227), gris = mat(0x55595c);
      const mar = new C.Mesh(new C.PlaneGeometry(1400, 520), new C.MeshPhongMaterial({ color: lin(0x2c6378), shininess: 80, specular: lin(0x99aabb) })); mar.rotation.x = -Math.PI / 2; mar.position.set(px, y0 + 0.5, pz - 262); scn.add(mar); aguaInfo = { malla: mar, x0: px - 700, x1: px + 700, z0: pz - 522, z1: pz - 2, y: Math.max(y0 + 0.5, 0.45) }; // por encima del llano: antes quedaba enterrada
      caja(420, 1.5, 6, horm, px, y0 + 0.75, pz + 1, 0, scn, true); bloqueInvisible(scn, 420, 6, 1, px, y0 + 3, pz - 1.5, 0); // cantil del muelle
      for (let k = -4; k <= 4; k++) caja(0.5, 0.7, 0.5, gris, px + k * 9, y0 + 1.85, pz + 2.6, 0, scn, false); // norays
      const bx = px + 6, bz = pz - 13; caja(62, 5, 10, casco, bx, y0 + 2.6, bz, 0, scn, true); caja(62.2, 1.1, 10.2, rojo, bx, y0 + 0.9, bz, 0, scn, false); caja(9, 7, 8.4, blanco, bx - 22, y0 + 8.6, bz, 0, scn, false); caja(10, 0.5, 9.4, gris, bx - 22, y0 + 12.3, bz, 0, scn, false); caja(2.4, 3.6, 2.4, rojo, bx - 23, y0 + 14.3, bz, 0, scn, false);
      for (let k = 0; k < 4; k++) caja(7.5, 2.4 + (k % 2) * 2.4, 7, mat([0x8a3a2c, 0x2f5f86, 0x4d6b3a, 0xb07a2a][k]), bx - 8 + k * 9, y0 + 6.3 + (k % 2) * 1.2, bz, 0, scn, false); // contenedores en cubierta
      for (const gx of [px - 62, px + 58]) { for (const [a, c2] of [[-4, -3], [4, -3], [-4, 3], [4, 3]]) caja(0.9, 24, 0.9, grua, gx + a, y0 + 13, pz + 5 + c2, 0, scn, false); caja(10, 1.2, 8, grua, gx, y0 + 25, pz + 5, 0, scn, false); caja(1.2, 1.4, 34, grua, gx, y0 + 27, pz - 5, 0, scn, false); caja(3, 2.6, 3.4, blanco, gx, y0 + 24, pz - 1, 0, scn, false); caja(0.2, 9, 0.2, gris, gx, y0 + 22, pz - 17, 0, scn, false); }
      for (let k = 0; k < 5; k++) caja(6, 2.5, 2.5, mat([0x8a3a2c, 0x2f5f86, 0x4d6b3a, 0xb07a2a, 0x6a6f74][k]), px - 16 + (k % 3) * 2.7 - 12, y0 + 1.85 + Math.floor(k / 3) * 2.5, pz + 9, Math.PI / 2, scn, true); // contenedores en el muelle
    }
    }
    const geo = (p, n, k, u) => { const g = new C.BufferGeometry(); g.setAttribute('position', new C.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new C.Float32BufferAttribute(n, 3)); g.setAttribute('color', new C.Float32BufferAttribute(k, 3)); if (u) g.setAttribute('uv', new C.Float32BufferAttribute(u, 2)); return g; };
    for (const o of MP.mallas || []) { scn.remove(o); o.geometry.dispose(); }
    const masa = new C.Mesh(geo(P, N, K, U), MP.mat1 || (MP.mat1 = sucio(new C.MeshLambertMaterial({ vertexColors: true, map: tex().adobe }), MP.y0))); masa.castShadow = true; masa.receiveShadow = true; scn.add(masa);
    const hue = new C.Mesh(geo(P2, N2, K2), MP.mat2 || (MP.mat2 = new C.MeshLambertMaterial({ vertexColors: true }))); scn.add(hue); MP.mallas = [masa, hue];
    };
    malla(true);
    { // vestido de ciudad: plaza del Zoco Grande, alminar, cables, taxis, avenida del puerto. Todo va a la malla de decorado
      const yS = (x, z) => height(x, z), claro = (x, z, r) => { if (mpAlt(x, z)) return false; for (let a = 0; a < 8; a++) if (mpAlt(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r)) return false; return true; };
      const palmera = (x, z, hg) => { const y = yS(x, z); for (let k = 0; k < 4; k++) dCaja(0.36 - k * 0.03, hg / 4 + 0.05, 0.36 - k * 0.03, x + k * 0.07, y + hg / 8 + k * hg / 4, z, k * 0.5, k % 2 ? 0x7a6548 : 0x6a583e);
        for (let k = 0; k < 8; k++) { const a = k * 0.785 + x, L = 2.7; dCaja(0.55, 0.05, L, x + 0.21 + Math.sin(a) * L * 0.42, y + hg - 0.4, z + Math.cos(a) * L * 0.42, a, k % 2 ? 0x3f6a34 : 0x4f7a3a, 0.55); }
        dCaja(0.6, 0.5, 0.6, x + 0.21, y + hg - 0.1, z, 0.4, 0x5a6a34); addCircle(x, z, 0.7); };
      const araucaria = (x, z) => { const y = yS(x, z); dCaja(0.4, 11, 0.4, x, y + 5.5, z, 0.3, 0x4a3a2a); for (let k = 0; k < 7; k++) { const L = 5.2 - k * 0.62; for (const a of [0, 0.785, 1.57, 2.356]) dCaja(0.5, 0.12, L, x, y + 3 + k * 1.25, z, a + k * 0.3, k % 2 ? 0x2f5a34 : 0x24482a); } addCircle(x, z, 0.7); };
      const farola = (x, z, ry) => { const y = yS(x, z); dCaja(0.4, 0.5, 0.4, x, y + 0.25, z, 0, 0x2a2e30); dCaja(0.14, 6, 0.14, x, y + 3.2, z, 0, 0x2a2e30); dCaja(2.4, 0.08, 0.08, x, y + 6.1, z, ry, 0x2a2e30); for (const u of [-1.1, 1.1]) { dCaja(0.34, 0.46, 0.34, x + Math.cos(ry) * u, y + 5.8, z - Math.sin(ry) * u, ry, 0xf2e6b8); dCaja(0.42, 0.07, 0.42, x + Math.cos(ry) * u, y + 6.06, z - Math.sin(ry) * u, ry, 0x2a2e30); } addCircle(x, z, 0.62); };
      const coche = (x, z, ry, col, taxi) => { const y = yS(x, z), sn = Math.sin(ry), cs = Math.cos(ry), L = (u, v) => [x + cs * u + sn * v, z - sn * u + cs * v];
        dCaja(1.72, 0.62, 4.2, x, y + 0.62, z, ry, col); const [cx, cz] = L(0, -0.2); dCaja(1.6, 0.56, 2.2, cx, y + 1.2, cz, ry, 0x1e2a32); dCaja(1.64, 0.08, 2.1, cx, y + 1.5, cz, ry, col); for (const u of [-0.8, 0.8]) for (const v of [-1.5, -0.4, 0.9]) { const [px2, pz2] = L(u, v - 0.2 + (v > 0 ? -0.05 : 0)); if (v !== -0.4) continue; dCaja(0.06, 0.56, 0.1, px2, y + 1.2, pz2, ry, col); }
        for (const u of [-0.82, 0.82]) for (const v of [-1.35, 1.35]) { const [wx, wz] = L(u, v); dCaja(0.24, 0.64, 0.64, wx, y + 0.32, wz, ry, 0x15171a); }
        for (const u of [-0.6, 0.6]) { const [fx2, fz2] = L(u, 2.11), [tx2, tz2] = L(u, -2.11); dCaja(0.3, 0.16, 0.04, fx2, y + 0.72, fz2, ry, 0xf2ecd0); dCaja(0.3, 0.16, 0.04, tx2, y + 0.72, tz2, ry, 0x9a2a22); }
        if (taxi) { dCaja(0.5, 0.16, 0.24, cx, y + 1.62, cz, ry, 0xe6c84a); dCaja(1.74, 0.1, 4.22, x, y + 0.66, z, ry, 0xe6c84a); }
        bloqueInvisible(scn, 1.72, 1.5, 4.2, x, y + 0.75, z, ry); for (const v of [-1.1, 1.1]) { const [qx, qz] = L(0, v); addCircle(qx, qz, 0.95); } };
      const cable = (ax, az, bx, bz, y) => { const mx = (ax + bx) / 2, mz = (az + bz) / 2, hl = Math.hypot(bx - ax, bz - az) / 2, caida = 0.25 + hl * 0.06, l = Math.hypot(hl, caida), rx = Math.atan2(caida, hl);
        dCaja(0.035, 0.035, l, (ax + mx) / 2, y - caida / 2, (az + mz) / 2, Math.atan2(mx - ax, mz - az), 0x18191b, rx); dCaja(0.035, 0.035, l, (bx + mx) / 2, y - caida / 2, (bz + mz) / 2, Math.atan2(mx - bx, mz - bz), 0x18191b, rx); };
      // cables de fachada a fachada en los callejones cercanos al recorrido
      let nc = 0; const A = (i, j) => i < 0 || j < 0 || i >= nx || j >= nz ? 0 : alt[i * nz + j];
      for (let i = 1; i < nx - 1 && nc < 150; i++) for (let j = 1; j < nz - 1; j++) { if (A(i, j) || h3(i, j, 40) > 0.16) continue; const x = T.x0 + (i + 0.5) * c, z = T.z0 + (j + 0.5) * c; if (cercaRuta(x, z) > 40) continue;
        for (const [di, dj] of [[1, 0], [0, 1]]) { if (!A(i - di, j - dj)) continue; let k = 1; while (k < 6 && !A(i + di * k, j + dj * k)) k++; if (k >= 6 || Math.min(A(i - di, j - dj), A(i + di * k, j + dj * k)) < 5) continue;
          const yy = y0 + 0.6 + 4.4 + h3(i, j, 41) * 1.6, off = (h3(i, j, 42) - 0.5) * 1.2; cable(x - di * c / 2 + dj * off, z - dj * c / 2 + di * off, x + di * (k - 0.5) * c - dj * off, z + dj * (k - 0.5) * c - di * off, yy); nc++; } }
      // Zoco Grande: fuente, césped, palmeras, araucarias y taxis
      const i0 = m.inicio, f1 = m.fases[0]; let fu = null;
      for (let t = 0.1; t < 0.75 && !fu; t += 0.05) for (const lt of [0, 5, -5, 9, -9]) { const dx = f1.x - i0[0], dz = f1.z - i0[1], l = Math.hypot(dx, dz), x = i0[0] + dx * t - dz / l * lt, z = i0[1] + dz * t + dx / l * lt; if (claro(x, z, 7)) { fu = [x + dz / l * 4.5, z - dx / l * 4.5]; if (!claro(fu[0], fu[1], 4)) fu = [x, z]; break; } }
      if (fu) { const [x, z] = fu, y = yS(x, z);
        for (const a of [0, 0.785]) { dCaja(4.6, 0.7, 4.6, x, y + 0.35, z, a, 0xe6e2d6); dCaja(4.0, 0.1, 4.0, x, y + 0.68, z, a, 0x3f8fa8); } dCaja(0.9, 1.5, 0.9, x, y + 1.2, z, 0.4, 0xe6e2d6); dCaja(1.8, 0.16, 1.8, x, y + 1.95, z, 0.4, 0xe6e2d6); dCaja(1.5, 0.06, 1.5, x, y + 2.04, z, 0.4, 0x3f8fa8); dCaja(0.3, 0.7, 0.3, x, y + 2.4, z, 0, 0xe6e2d6);
        addCircle(x, z, 2.7); bloqueInvisible(scn, 4.4, 1.4, 4.4, x, y + 0.7, z, 0);
        for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.785, gx = x + Math.cos(a) * 7.6, gz = z + Math.sin(a) * 7.6; if (!claro(gx, gz, 3.4)) continue; dCaja(5.2, 0.14, 5.2, gx, yS(gx, gz) + 0.06, gz, a, k % 2 ? 0x5f8a44 : 0x6a964a); dCaja(5.6, 0.2, 5.6, gx, yS(gx, gz) + 0.02, gz, a, 0xcfcabc); if (k % 2) araucaria(gx, gz); else palmera(gx, gz, 6.5 + k); }
        for (let k = 0; k < 8; k++) { const a = k * 0.785 + 0.3, gx = x + Math.cos(a) * 12.5, gz = z + Math.sin(a) * 12.5; if (claro(gx, gz, 1.4) && cercaRuta(gx, gz) > 2.5) palmera(gx, gz, 6 + (k % 3)); }
        let nt = 0; for (let k = 0; k < 10 && nt < 3; k++) { const a = k * 0.63 + 1.1, gx = x + Math.cos(a) * 16.5, gz = z + Math.sin(a) * 16.5; if (claro(gx, gz, 3) && cercaRuta(gx, gz) > 4.5) { coche(gx, gz, a + 1.3, nt % 2 ? 0xe6dcc0 : 0x3fb0b0, true); nt++; } } }
      // alminar de azulejos junto a la plaza (referencia: mezquita de Sidi Bou Abib)
      { let q = null; for (let r = 15; r < 30 && !q; r += 3) for (let a = 0; a < 16; a++) { const x = i0[0] + Math.cos(a * 0.3927) * r, z = i0[1] + Math.sin(a * 0.3927) * r; if (mpAlt(x, z) && mpAlt(x + 2, z) && mpAlt(x - 2, z) && mpAlt(x, z + 2) && mpAlt(x, z - 2) && cercaRuta(x, z) > 9 && z < i0[1] + 6) { q = [x, z]; break; } }
        if (q) { const [x, z] = q, y = y0 + 0.6, AZ = [0x2d7a55, 0xd9a23a, 0x2f5f86, 0xf1ece0];
          dCaja(4.2, 25, 4.2, x, y + 12.5, z, 0, 0xe9dfc8);
          for (let f = 0; f < 4; f++) { const a = f * 1.5708, sn = Math.sin(a), cs = Math.cos(a); for (let r = 0; r < 9; r++) for (let q2 = 0; q2 < 5; q2++) dCaja(0.5, 0.5, 0.08, x + sn * 2.12 + cs * (q2 - 2) * 0.56, y + 13 + r * 0.56 + ((q2 + r) % 2) * 0.0, z + cs * 2.12 - sn * (q2 - 2) * 0.56, a, AZ[(q2 + r * 2 + f) % 4]); dCaja(3.2, 0.3, 0.1, x + sn * 2.12, y + 12.5, z + cs * 2.12, a, 0x2d7a55); dCaja(3.2, 0.3, 0.1, x + sn * 2.12, y + 18.3, z + cs * 2.12, a, 0x2d7a55); dCaja(0.8, 1.6, 0.08, x + sn * 2.12, y + 21, z + cs * 2.12, a, 0x2a2620); }
          dCaja(5, 0.5, 5, x, y + 25.2, z, 0, 0xf1ece0); for (let k = 0; k < 4; k++) for (const u of [-2.1, -0.7, 0.7, 2.1]) { const a = k * 1.5708; dCaja(0.7, 0.8, 0.4, x + Math.sin(a) * 2.3 + Math.cos(a) * u, y + 25.85, z + Math.cos(a) * 2.3 - Math.sin(a) * u, a, 0xf1ece0); }
          dCaja(2, 5, 2, x, y + 27.9, z, 0, 0xe9dfc8); dCaja(2.1, 0.8, 2.1, x, y + 29.2, z, 0, 0x2d7a55); dCaja(1.5, 0.9, 1.5, x, y + 30.8, z, 0.785, 0xf1ece0); dCaja(0.9, 0.6, 0.9, x, y + 31.5, z, 0, 0xf1ece0); dCaja(0.12, 1.8, 0.12, x, y + 32.6, z, 0, 0xd9b23a); } }
      // avenida del puerto: asfalto con marcas, coches en batería, farolas dobles, palmeras, balaustrada y el hotel blanco
      if (m.puerto) { const px = m.puerto[0], zq = T.z0 - 4;
        for (let z = m.puerto[1] - 6; z > T.z0 + 4; z -= 8) { const y = yS(px, z); dCaja(15, 0.1, 8.02, px, y + 0.07, z, 0, 0x3a3c40); for (const u of [-7.2, 7.2]) dCaja(0.16, 0.11, 8.02, px + u, y + 0.08, z, 0, 0xe8e6de); dCaja(0.16, 0.11, 3.2, px, y + 0.08, z, 0, 0xe8e6de);
          for (const sd of [-1, 1]) { dCaja(5, 0.1, 8.02, px + sd * 10.1, y + 0.065, z, 0, 0x4a4c50); for (const dz of [-2.7, 0, 2.7]) { dCaja(4.6, 0.11, 0.1, px + sd * 10.1, y + 0.075, z + dz + 1.35, 0, 0xe8e6de); if (h3(z, sd + dz, 50) < 0.55) coche(px + sd * 10.2, z + dz, Math.PI / 2 + (sd > 0 ? Math.PI : 0), [0xd9d6ce, 0x2a2e34, 0x7a2a22, 0x2f5f86, 0x8a8f92, 0xe6dcc0][Math.floor(h3(z, dz, 51 + sd) * 6)], false); } } }
        for (let z = m.puerto[1] - 10; z > T.z0 + 6; z -= 16) for (const sd of [-1, 1]) { if (claro(px + sd * 14, z, 0.8)) farola(px + sd * 14, z, 0); if (claro(px + sd * 16.5, z - 8, 1)) palmera(px + sd * 16.5, z - 8, 7.5); }
        const yb = y0 + 1.5; dCaja(124, 0.14, 0.3, px, yb + 1.0, zq + 3.4, 0, 0xf0ece2); dCaja(124, 0.2, 0.36, px, yb + 0.1, zq + 3.4, 0, 0xf0ece2); for (let u = -62; u <= 62; u += 1.55) dCaja(u % 12.4 === 0 ? 0.4 : 0.16, 0.9, u % 12.4 === 0 ? 0.4 : 0.16, px + u, yb + 0.55, zq + 3.4, 0, 0xf0ece2);
        const hx = px + 46, hz = m.puerto[1] - 30, hy = y0 + 17.4; dCaja(30, 11, 13, hx, hy + 5.5, hz, 0, 0xf4f1e8); dCaja(31, 0.5, 14, hx, hy + 11.2, hz, 0, 0xe0dccf); dCaja(18, 1.5, 0.3, hx, hy + 9.6, hz + 6.6, 0, 0x1f4f7a);
        for (let r = 0; r < 3; r++) for (let q = -6; q <= 6; q++) { dCaja(1.0, 1.5, 0.1, hx + q * 2.2, hy + 1.6 + r * 2.9, hz + 6.52, 0, 0x22323e); dCaja(1.2, 1.5, 0.1, hx - 15.02, hy + 1.6 + r * 2.9, hz + (q / 6) * 5.5, Math.PI / 2, 0x22323e); if (r && q % 2) dCaja(1.5, 0.1, 0.6, hx + q * 2.2, hy + 0.8 + r * 2.9, hz + 6.8, 0, 0xe0dccf); } }
    }
    decMalla(scn);
    // un cañonazo o una bomba abren brecha en la manzana: las celdas alcanzadas quedan en escombro
    MP.brecha = (p, r) => { let n = 0; const i0 = Math.floor((p.x - r - T.x0) / c), i1 = Math.floor((p.x + r - T.x0) / c), j0 = Math.floor((p.z - r - T.z0) / c), j1 = Math.floor((p.z + r - T.z0) / c);
      for (let i = Math.max(0, i0); i <= Math.min(nx - 1, i1); i++) for (let j = Math.max(0, j0); j <= Math.min(nz - 1, j1); j++) { const k = i * nz + j; if (alt[k] > 1.7 && Math.hypot(T.x0 + (i + 0.5) * c - p.x, T.z0 + (j + 0.5) * c - p.z) <= r) { alt[k] = 0.9 + h3(i, j, 4) * 0.7; lot[k] = 8; n++; } }
      if (n) malla(false); return n; };
  }
  // calle de ciudad: dos hileras de casas encaladas, barricadas cruzando la calzada y manzanas enteras detrás.
  // Las casas marcadas son huecas: muros, techo y una puerta con hoja que se abre para entrar a tomarlas.
  function barrio(scn, f, face, R) {
    const spots = [], cal = M.mapa ? [0xf1ece0, 0xe2d2ae, 0xd9b98a, 0xe6c4b0, 0xc9d8e2, 0xefe6d2, 0xd8c8a4].map(muro) : [muro(0xf1ece0), muro(0xe6dcc6), muro(0xdcd3c0)], zoc = mat(M.mapa ? 0x8a8478 : 0x8fa9bb), osc = mat(0x2a2620), suelo = mat(0x9a8f7c);
    const cs = Math.cos(face), sn = Math.sin(face), P2 = (lx, lz) => [f.x + lx * cs + lz * sn, f.z - lx * sn + lz * cs];
    let n = 0; const U1 = new C.BoxGeometry(1, 1, 1), M4 = new C.Matrix4(), mob = [[], [], [], []], EY = new C.Vector3(0, 1, 0);
    for (const lado of [-1, 1]) for (let k = 0; k < 9; k++) {
      if (k === 4) continue; // bocacalle: una travesía corta la avenida a media altura
      const lz = 41.6 - k * 10.4, wd = 7.4 + R() * 0.8, dp = 6.5 + R() * 1.5, alto = (k + (lado > 0 ? 1 : 0)) % 3 === 0 ? 3.6 + R() : 6 + R() * 2, [x, z] = P2(lado * (7.2 + dp / 2), lz), y = height(x, z);
      const fc = face - lado * Math.PI / 2, s2 = Math.sin(fc), c2 = Math.cos(fc), fx = x + s2 * (dp / 2 + 0.03), fz = z + c2 * (dp / 2 + 0.03); // fachada a la calle
      const L = (u, v) => [x + c2 * u + s2 * v, z - s2 * u + c2 * v], ud = -wd * 0.22, marcada = (k + (lado > 0 ? 1 : 0)) % 2 === 0 && k > 0, pared = cal[n % cal.length];
      grupoEd = [];
      { // todas las casas de la calle son huecas: muros, techo, puerta con hoja y, si tienen dos alturas, escalera al piso de arriba
        const g = 0.3, H0 = alto + 1.5, yc = y + alto / 2 - 0.75, dos = alto > 5, u0 = wd / 2 - 1, u1 = u0 - 4.8, mur = (u, v, w, d, h, yy, m) => { const [X, Z] = L(u, v); return caja(w, h || H0, d, m || pared, X, yy == null ? yc : yy, Z, fc, scn, true); };
        mur(0, -dp / 2 + g / 2, wd, g); mur(-wd / 2 + g / 2, 0, g, dp); mur(wd / 2 - g / 2, 0, g, dp);
        const a0 = -wd / 2, a1 = ud - 0.75, b0 = ud + 0.75, b1 = wd / 2, tch = cal[(n + 1) % cal.length];
        const vf = dp / 2 - g / 2, vent = [-0.25 * wd, 0.25 * wd];
        if (dos) { // fachada con dos ventanales abiertos en el piso alto: se dispara a la calle desde ellas
          mur((a0 + a1) / 2, vf, a1 - a0, g, 5.4, y + 1.2); mur((b0 + b1) / 2, vf, b1 - b0, g, 5.4, y + 1.2); mur(ud, vf, 1.5, g, 0.97, y + 2.565);
          mur(0, dp / 2 + 0.65, wd, 1.3, 0.15, y + 2.97, tch); mur(0, dp / 2 + 1.25, wd, 0.1, 0.9, y + 3.5, tch); mur(-wd / 2 + 0.05, dp / 2 + 0.65, 0.1, 1.3, 0.9, y + 3.5, tch); mur(wd / 2 - 0.05, dp / 2 + 0.65, 0.1, 1.3, 0.9, y + 3.5, tch); // balcón corrido con antepecho: se sale por encima de la puerta
          const cortes = [a0, vent[0] - 1.15, vent[0] + 1.15, vent[1] - 1.15, vent[1] + 1.15, b1];
          for (let q = 0; q < 6; q += 2) mur((cortes[q] + cortes[q + 1]) / 2, vf, cortes[q + 1] - cortes[q], g, 1.25, y + 4.5);
          mur(0, vf, wd, g, alto - 5.1, y + 5.1 + (alto - 5.1) / 2);
          for (const u of vent) for (const sx of [-1.2, 1.2]) { const [X, Z] = L(u + sx, dp / 2 + 0.04); caja(0.1, 1.3, 0.1, mat(0x3f7fb0), X, y + 4.5, Z, fc, scn, false); } // jambas azules
        } else { mur((a0 + a1) / 2, vf, a1 - a0, g); mur((b0 + b1) / 2, vf, b1 - b0, g); mur(ud, vf, 1.5, g, H0 - 3.6, y + 2.1 + (H0 - 3.6) / 2 - 0.02); }
        { // muebles, fundidos en cuatro mallas por tramo: 0 madera, 1 rojo, 2 azul, 3 crema
          const Qf = new C.Quaternion().setFromAxisAngle(EY, fc), mb = (i, u, v, w, h, d, yb) => { const [X, Z] = L(u, v); mob[i].push([U1, M4.clone().compose(new C.Vector3(X, y + (yb || 0) + h / 2, Z), Qf, new C.Vector3(w, h, d))]); };
          mb(n % 2 ? 1 : 2, 0.8, 0.9, 2.4, 0.03, 1.6); mb(0, wd / 2 - 0.75, 1.1, 0.7, 0.42, 2.1); mb(3, wd / 2 - 0.75, 1.1, 0.62, 0.12, 2, 0.42); mb(n % 2 ? 2 : 1, wd / 2 - 0.45, 1.1, 0.14, 0.5, 2, 0.5); // alfombra y banco con cojines
          mb(0, -wd / 2 + 0.5, -0.6, 0.36, 1.8, 1.5); for (let i = 0; i < 3; i++) mb(3, -wd / 2 + 0.52, -1.1 + i * 0.5, 0.3, 0.26, 0.26, 0.6 + (i % 2) * 0.55); // alacena con cacharros
          mb(0, 1.2, 0.9, 0.9, 0.5, 0.9); mb(3, 1.2, 0.9, 0.3, 0.14, 0.3, 0.5); for (const [du, dv] of [[-0.75, 0], [0.75, 0.2], [0, 0.8]]) mb(0, 1.2 + du, 0.9 + dv, 0.34, 0.3, 0.34); // mesa baja y taburetes
          mb(0, wd / 2 - 0.6, -0.9, 0.6, 0.6, 0.6); mb(3, -1.2, dp / 2 - 0.6, 0.4, 0.55, 0.4); // cajón y tinaja
          if (dos) { const p = 3.05; mb(0, -wd / 2 + 0.95, 1.2, 1.05, 0.38, 2.05, p); mb(n % 2 ? 1 : 2, -wd / 2 + 0.95, 1.35, 1.07, 0.1, 1.5, p + 0.38); mb(3, -wd / 2 + 0.95, 0.4, 0.8, 0.14, 0.4, p + 0.38); // cama
            mb(0, wd / 2 - 0.62, 0.2, 0.55, 1.9, 1.3, p); mb(n % 2 ? 2 : 1, 0.3, 0.6, 2.2, 0.03, 1.5, p); mb(0, 0.9, -0.2, 0.7, 0.6, 0.5, p); mb(3, 0.9, -0.2, 0.2, 0.25, 0.2, p + 0.6); } // armario, alfombra y arcón
        }
        for (const [q0, q1] of [[a0, a1], [b0, b1]]) { const [X, Z] = L((q0 + q1) / 2, dp / 2 + 0.02); caja(q1 - q0 + 0.03, 0.9, 0.08, zoc, X, y + 0.3, Z, fc, scn, false); } // zócalo azul, sin cruzar la puerta
        if (dos) { // forjado con el hueco de la escalera, y la rampa pegada al muro del fondo
          mur(0, 0.775, wd - 0.1, dp - 1.65, 0.2, y + 2.95, suelo); mur((a0 + u1 - 0.1) / 2, -dp / 2 + 0.85, u1 - 0.1 - a0, 1.5, 0.2, y + 2.95, suelo); mur((u0 + 0.3 + b1) / 2, -dp / 2 + 0.85, b1 - u0 - 0.3, 1.5, 0.2, y + 2.95, suelo);
          const [X, Z] = L((u0 + u1) / 2, -dp / 2 + 0.92), rampa = new C.Mesh(new C.BoxGeometry(5.72, 0.16, 1.2), mat(0x8a7a66)); rampa.position.set(X, y + 1.45, Z); rampa.rotation.set(0, fc, -Math.atan2(3.05, 4.8), 'YXZ'); rampa.castShadow = true; scn.add(rampa); grupoEd.push(rampa);
          for (let i = 0; i < 9; i++) { const [sx, sz] = L(u0 - 0.27 - i * 0.533, -dp / 2 + 0.92); caja(0.1, 0.08, 1.2, osc, sx, y + 0.2 + (i + 0.5) * 0.339, sz, fc, scn, false); } // peldaños
          for (let t = u1 + 0.2; t <= u1 + 3.3; t += 0.7) { const [X2, Z2] = L(t, -dp / 2 + 1.75); addCircle(X2, Z2, 0.3); } // la parte alta de la rampa no se cruza de lado: hace de barandilla arriba
          pisos.push({ x, z, s2, c2, wd, dp, y, u0, u1 });
        } else mur(0, 0, wd - 0.1, dp - 0.1, 0.2, y + 2.95, tch);
        { const [X, Z] = L(-wd * 0.3, dp * 0.12); caja(1.3, 0.8, 0.8, osc, X, y + 0.4, Z, fc + n, scn, true); addCircle(X, Z, 0.6); } // un mueble para cubrirse
        for (let t = -wd / 2 + 0.4; t <= wd / 2 - 0.39; t += 0.8) { let [X, Z] = L(t, -dp / 2 + 0.2); addCircle(X, Z, 0.45); if (Math.abs(t - ud) > 1.15) { [X, Z] = L(t, dp / 2 - 0.2); addCircle(X, Z, 0.45); } }
        for (let t = -dp / 2 + 0.4; t <= dp / 2 - 0.39; t += 0.8) for (const u of [-wd / 2 + 0.2, wd / 2 - 0.2]) { const [X, Z] = L(u, t); addCircle(X, Z, 0.45); }
        const [hx, hz] = L(ud - 0.72, dp / 2 - 0.05), eje = new C.Group(); eje.position.set(hx, y, hz); eje.rotation.y = fc; scn.add(eje); grupoEd.push(eje); // hoja de la puerta, con la bisagra a un lado
        const hoja = new C.Mesh(new C.BoxGeometry(1.44, 2.08, 0.08), matT([0x3f7fb0, 0x2d6a55, 0x7a5a3c][n % 3], 'puerta')); hoja.position.set(0.72, 1.04, 0); hoja.castShadow = true; eje.add(hoja);
        const [dx, dz] = L(ud, dp / 2 + 1.5), pc = L(ud, dp / 2 - 0.15);
        (f._casas = f._casas || []).push({ x, z, px: dx, pz: dz, alto, eje, opc: !marcada, pc, nx: s2, nz: c2, dentro: [L(ud + 2.4, 0.3), L(ud + 1, -dp * 0.12)], civ: [L(ud - 0.3, dp * 0.1), L(ud + 0.3, -dp * 0.05)], arriba: dos ? [L(-wd * 0.25, dp * 0.2), L(wd * 0.22, dp * 0.05)] : null, yArr: y + 3.05, azotea: dos ? null : L(wd * 0.15, dp / 2 - 0.9), yAzo: y + alto + 0.4 });
        if (!marcada && k > 0) spots.push({ x: fx + s2 * 1.1 + c2 * wd * 0.4, z: fz + c2 * 1.1 - s2 * wd * 0.4, yaw: face + Math.PI, muro: false });
      }
      caja(wd + 0.3, 0.45, dp + 0.3, cal[(n + 1) % cal.length], x, y + alto + 0.15, z, fc, scn, false);
      ventana(scn, fx + c2 * wd * 0.24, y + 1.6, fz - s2 * wd * 0.24, fc, 0.9, 1, 0x4f8fc0);
      if (n % 4 === 1) caja(2.6, 0.08, 1.5, mat([0xa84432, 0x3d6a8a][n % 2]), fx + s2 * 0.75 + c2 * wd * 0.24, y + 2.5, fz + c2 * 0.75 - s2 * wd * 0.24, fc, scn, false); // toldo
      if (DEC) { // fachada vestida: tejadillo de teja sobre la puerta, farol, cornisa, bajante, reja, género colgado y aparato de aire
        const D = (u, v, yy, w, h, d, hex, rx) => { const [X, Z] = L(u, dp / 2 + v); dCaja(w, h, d, X, y + yy, Z, fc, hex, rx); };
        D(ud, 0.5, 2.5, 2.2, 0.08, 1.05, n % 3 ? 0x9a4a30 : 0x7a5a3c, 0.36); for (const u of [-1, 1]) D(ud + u, 0.45, 2.3, 0.07, 0.07, 0.95, 0x4a3626, 0.36);
        D(ud, 0.03, 1.12, 1.74, 2.3, 0.1, 0xe6e2d6); D(0, 0.1, alto + 0.42, wd + 0.5, 0.2, 0.3, 0xf4f0e6);
        D(wd / 2 - 0.25, 0.06, alto / 2, 0.1, alto, 0.1, 0x23262a);
        if (n % 2) { D(ud + 1.5, 0.28, 2.9, 0.05, 0.05, 0.5, 0x23262a); D(ud + 1.5, 0.5, 2.68, 0.2, 0.32, 0.2, 0xe8c46a); }
        { const u = wd * 0.24; for (const q of [-0.3, 0, 0.3]) D(u + q, 0.1, 1.6, 0.035, 1.0, 0.035, 0x23262a); for (const q of [1.3, 1.9]) D(u, 0.1, q, 0.95, 0.035, 0.035, 0x23262a); D(u, 0.08, 1.06, 1.1, 0.08, 0.16, 0xd8d2c4); }
        if (n % 3 === 0) { const hx = [0x9a2f2a, 0x2f5f86, 0xc98a2a, 0x5a2f6a][n % 4]; D(ud - 1.45, 0.07, 1.45, 0.8, 1.5, 0.05, hx); for (const q of [0.95, 1.45, 1.95]) D(ud - 1.45, 0.08, q, 0.82, 0.12, 0.06, 0xe6dcc0); }
        if (alto > 5 && n % 2 === 0) { D(-wd / 2 + 0.7, 0.2, alto - 0.9, 0.7, 0.46, 0.34, 0xd9dcdc); }
      }
      mob.forEach((l, i) => { if (!l.length) return; const mm = new C.Mesh(fusion(l), mat([0x6a5038, 0x9a3b2e, 0x3d6a8a, 0xd8ceb4][i])); mm.castShadow = true; mm.receiveShadow = true; scn.add(mm); grupoEd.push(mm); l.length = 0; }); // los muebles son de su casa: caen con ella
      edificio(x, z, Math.max(wd, dp) * 0.6, 3);
      n++;
    }
    for (const [lz, lx0] of [[27, -2.5], [8, 2.5], [-12, -2], [-31, 2], [-44, 0]]) { // barricadas: dejan paso por un lado
      const [x, z] = P2(lx0, lz); muroPiedra(scn, x, z, 7.5, 1.15, 0.8, face, R);
      for (const u of [-2.4, 0, 2.4]) { const [sx, sz] = P2(lx0 + u, lz - 1.3); spots.push({ x: sx, z: sz, yaw: face + Math.PI, muro: true }); }
    }
    if (DEC) { // cables de fachada a fachada, ropa tendida y puestos de mercado a los lados de la calle
      for (let k = 0; k < 9; k++) { if (k === 4) continue; const lz = 41.6 - k * 10.4 + (k % 2 ? 2.5 : -2.5), a = P2(-7.1, lz), b = P2(7.1, lz + (k % 3 - 1) * 2), yy = height(f.x, f.z) + 4.6 + (k % 3) * 0.7, hl = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, ca = 0.9, l = Math.hypot(hl, ca), rx = Math.atan2(ca, hl), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        dCaja(0.035, 0.035, l, (a[0] + mx) / 2, yy - ca / 2, (a[1] + mz) / 2, Math.atan2(mx - a[0], mz - a[1]), 0x18191b, rx); dCaja(0.035, 0.035, l, (b[0] + mx) / 2, yy - ca / 2, (b[1] + mz) / 2, Math.atan2(mx - b[0], mz - b[1]), 0x18191b, rx);
        if (k % 2) for (let q = 0; q < 4; q++) { const t = 0.2 + q * 0.2, X = a[0] + (b[0] - a[0]) * t, Z = a[1] + (b[1] - a[1]) * t, dy = ca * (1 - Math.abs(t - 0.5) * 2); dCaja(0.55, 0.7, 0.03, X, yy - dy - 0.4, Z, face + Math.PI / 2, [0xe6e2d6, 0x9a2f2a, 0x2f5f86, 0xd9b23a][(q + k) % 4]); } }
      for (const [lx, lz, kc] of [[5.4, 20, 0], [-5.4, 1.5, 1], [5.4, -27, 2]]) { const [x, z] = P2(lx, lz), y = height(x, z), ry = face + (lx > 0 ? -1 : 1) * Math.PI / 2, sn = Math.sin(ry), cs2 = Math.cos(ry), Q = (u, v) => [x + cs2 * u + sn * v, z - sn * u + cs2 * v];
        dCaja(2.3, 0.08, 1.1, x, y + 0.85, z, ry, 0x7a5a3c); for (const u of [-1.05, 1.05]) for (const v of [-0.45, 0.45]) { const [qx, qz] = Q(u, v); dCaja(0.07, 2.2, 0.07, qx, y + 1.1, qz, ry, 0x4a3626); }
        for (let q = 0; q < 4; q++) { const [qx, qz] = Q(-0.98 + q * 0.65, 0.3); dCaja(0.66, 0.06, 1.7, qx, y + 2.2, qz, ry, q % 2 ? 0xe6e2d6 : [0xa84432, 0x3d6a8a, 0x2d6a55][kc], 0.22); }
        for (let q = 0; q < 3; q++) { const [qx, qz] = Q(-0.7 + q * 0.7, 0); dCaja(0.6, 0.22, 0.8, qx, y + 1.0, qz, ry, 0x8a6a44); dCaja(0.5, 0.12, 0.7, qx, y + 1.14, qz, ry, [0xd9822a, 0x7a9a3a, 0xb03a2a, 0xe6c84a][(q + kc) % 4]); }
        dCaja(2.2, 0.8, 1.0, x, y + 0.42, z, ry, 0x5a4632); bloqueInvisible(scn, 2.3, 1.0, 1.1, x, y + 0.5, z, ry); addCircle(x, z, 0.95); }
    }
    for (const [lx, lz] of [[-4, 17], [4.5, -2], [-4.5, -22], [4, -38]]) { const [x, z] = P2(lx, lz), y = height(x, z); caja(1.5, 1.1, 1.1, osc, x, y + 0.45, z, face + lx, scn, true); addCircle(x, z, 0.9); } // cajones en la calzada
    mob.forEach((l, i) => { if (!l.length) return; const m = new C.Mesh(fusion(l), mat([0x6a5038, 0x9a3b2e, 0x3d6a8a, 0xd8ceb4][i])); m.castShadow = true; m.receiveShadow = true; scn.add(m); });
    if (M.mapa) return spots; // con plano real, el resto de la ciudad sale del callejero
    // el resto de la ciudad: manzanas detrás de las dos hileras, cada vez más altas, fundidas en dos mallas
    const cuerpos = [[], []], huecos = [], portales = [], m4 = new C.Matrix4(), unidad = new C.BoxGeometry(1, 1, 1), Q = new C.Quaternion().setFromAxisAngle(new C.Vector3(0, 1, 0), face);
    const pon = (lista, w, h, d, X, Y, Z) => lista.push([unidad, m4.clone().compose(new C.Vector3(X, Y, Z), Q, new C.Vector3(w, h, d))]);
    for (const lado of [-1, 1]) for (let r = 0; r < 4; r++) for (let k = 0; k < 7; k++) {
      const lat = lado * (27 + r * 15 + R() * 2), lz = 43 - k * 14.3 + (r % 2) * 3, w = 10.5 + R() * 2.5, d = 10 + R() * 3, h = 5 + R() * 3 + r * (2 + R() * 2.5), [X, Z] = P2(lat, lz), y = height(X, Z);
      if (Math.abs(X) > 146) continue;
      pon(cuerpos[(r + k) % 2], w, h + 2, d, X, y + h / 2 - 1, Z); pon(cuerpos[(r + k + 1) % 2], w + 0.4, 0.5, d + 0.4, X, y + h + 0.2, Z);
      const cara = -lado * (w / 2 + 0.03), [wx, wz] = [cs * cara, -sn * cara];
      for (let pz = 0; pz * 3 + 2 < h; pz++) for (const u of [-0.3, 0, 0.3]) pon(huecos, 0.12, 1.1, 0.9, X + wx + sn * d * u, y + 1.7 + pz * 3, Z + wz + cs * d * u);
      pon(portales, 0.14, 2.1, 1.2, X + wx + sn * d * 0.15, y + 1.05, Z + wz + cs * d * 0.15); pon(portales, 0.14, 2.1, 1.2, X - wx - sn * d * 0.15, y + 1.05, Z - wz - cs * d * 0.15); // portal a cada calle
      addCircle(X, Z, Math.min(w, d) * 0.55); if (r === 0) bloqueInvisible(scn, w, h + 2, d, X, y + h / 2 - 1, Z, face);
    }
    cuerpos.forEach((l, i) => { if (!l.length) return; const m = new C.Mesh(fusion(l), mat(i ? 0xe4dac4 : 0xefe9db)); m.castShadow = true; m.receiveShadow = true; scn.add(m); });
    if (huecos.length) scn.add(new C.Mesh(fusion(huecos), mat(0x2f5f86)));
    if (portales.length) scn.add(new C.Mesh(fusion(portales), mat(0x5a4330)));
    return spots;
  }
  // línea de trinchera con sacos terreros en zigzag
  function trinchera(scn, f, face, R) {
    const spots = [];
    for (let k = -4; k <= 4; k++) {
      const a = face + k * 0.24, rr = 10 + (k % 2 ? 1.6 : 0), x = f.x + Math.sin(a) * rr, z = f.z + Math.cos(a) * rr, y = height(x, z), g = a + (k % 2 ? 0.35 : -0.35);
      bloqueInvisible(scn, 2.6, 1.4, 0.9, x, y + 0.45, z, g);
      for (let fl = 0; fl < 4; fl++) for (let s = 0; s < 4; s++) { const o = -0.95 + s * 0.63 + (fl % 2) * 0.3; sacosL.push(mtx(x + Math.cos(g) * o, y + 0.13 + fl * 0.26, z - Math.sin(g) * o, 0, g + (R() - 0.5) * 0.15, 0, 0.38, 0.14, 0.27)); }
      addCircle(x - Math.cos(g) * 0.6, z + Math.sin(g) * 0.6, 0.65); addCircle(x + Math.cos(g) * 0.6, z - Math.sin(g) * 0.6, 0.65);
      spots.push({ x: f.x + Math.sin(a) * (rr - 1.3), z: f.z + Math.cos(a) * (rr - 1.3), yaw: a + Math.PI, muro: true });
    }
    for (let i = 0; i < 3; i++) { const a = face + (i - 1) * 0.8; spots.push({ x: f.x + Math.sin(a) * 4.5, z: f.z + Math.cos(a) * 4.5, yaw: a + Math.PI, muro: false }); }
    return spots;
  }
  function valla(scn, f) { // doble valla fronteriza con brechas, 50 m por delante del puesto
    const malla = new C.MeshBasicMaterial({ map: canvasTex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(150,156,160,0.95)'; g.lineWidth = 2; for (let i = -64; i < 128; i += 12) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); } }, true), transparent: true, alphaTest: 0.3, side: C.DoubleSide });
    malla.map.wrapS = malla.map.wrapT = C.RepeatWrapping; malla.map.repeat.set(6, 4);
    const acero = mat(0x8a9094), postes = [];
    for (const fila of [0, 1]) for (let x = -140; x < 140; x += 10) {
      const z = f.z - 50 - fila * 7, alto = fila ? 6 : 4.5; postes.push(mtx(x, height(x, z) + alto / 2, z, 0, 0, 0, 0.14, alto, 0.14));
      if (Math.abs(((x + 145) % 70) - 35) < 8) continue; // brecha abierta
      const y0 = height(x, z), y1 = height(x + 10, z), p = new C.Mesh(new C.PlaneGeometry(10, alto), malla); p.position.set(x + 5, (y0 + y1) / 2 + alto / 2, z); p.rotation.z = Math.atan2(y1 - y0, 10); scn.add(p);
    }
    instancias(scn, new C.BoxGeometry(1, 1, 1), acero, postes, false, false);
  }
  function sacos(scn, f, R) {
    for (let i = -6; i <= 6; i++) {
      if (i === 0) continue;
      const x = f.x + i * 2.1, z = f.z - 5 + Math.abs(i) * 0.25, y = height(x, z);
      bloqueInvisible(scn, 2.2, 1.45, 0.9, x, y + 0.5, z, 0);
      for (let fl = 0; fl < 4; fl++) for (let s = 0; s < 3; s++) {
        sacosL.push(mtx(x - 0.7 + s * 0.7 + (fl % 2) * 0.3 - 0.15, y + 0.13 + fl * 0.26, z + (R() - 0.5) * 0.06, 0, (R() - 0.5) * 0.15, 0, 0.38, 0.14, 0.27));
      }
      addCircle(x - 0.55, z, 0.65); addCircle(x + 0.55, z, 0.65);
    }
  }
  function fuerte(scn, fx, fz) {
    const L = 30, H = 4.6, h = L / 2;
    const cal = muro(0xece5d3), zocalo = mat(0xa8957a), almenas = [];
    const lado = (x0, z0, x1, z1, hueco) => {
      const n = 7;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n; if (hueco && Math.abs(t - 0.5) < 0.08) continue;
        const cx = x0 + (x1 - x0) * t, cz = z0 + (z1 - z0) * t, a = Math.atan2(-(z1 - z0), x1 - x0), y = height(cx, cz);
        caja(L / n + 0.1, H + 2, 1, cal, cx, y + H / 2 - 1, cz, a, scn, true);
        caja(L / n + 0.12, 0.8, 1.06, zocalo, cx, y + 0.1, cz, a, scn, false);
        for (let q = 0; q < 2; q++) { const o = (q - 0.5) * (L / n) * 0.5; almenas.push(mtx(cx + Math.cos(a) * o, y + H + 1.25, cz - Math.sin(a) * o, 0, a, 0, 0.9, 0.5, 1)); }
        addCircle(cx, cz, 2.3);
      }
    };
    lado(fx - h, fz + h, fx + h, fz + h, true); lado(fx - h, fz - h, fx + h, fz - h); lado(fx - h, fz - h, fx - h, fz + h); lado(fx + h, fz - h, fx + h, fz + h);
    instancias(scn, new C.BoxGeometry(1, 1, 1), cal, almenas, true, false);
    [[-h, -h], [h, -h], [-h, h], [h, h]].forEach(([dx, dz]) => { const y = height(fx + dx, fz + dz); caja(4.5, 8, 4.5, cal, fx + dx, y + 3, fz + dz, 0, scn, true); caja(4.9, 0.4, 4.9, zocalo, fx + dx, y + 7.1, fz + dz, 0, scn, false); addCircle(fx + dx, fz + dz, 3); });
    if (M.nido) { // adarve de madera tras la muralla norte para la ametralladora y los tiradores
      const ya = height(fx, fz - h + 1.7);
      caja(L - 2, 0.3, 2.4, mat(0x6b5236), fx, ya + 4.25, fz - h + 1.7, 0, scn, false);
      for (let i = -3; i <= 3; i++) caja(0.25, 4.2, 0.25, mat(0x4f3f2c), fx + i * 4, ya + 2.1, fz - h + 2.7, 0, scn, false);
    }
    const y = height(fx, fz);
    caja(10, 5, 7, cal, fx, y + 1.8, fz - 4, 0, scn, true); addCircle(fx, fz - 4, 5);
    const asta = new C.Mesh(new C.CylinderGeometry(0.06, 0.06, 9, 6), mat(0x444444)); asta.position.set(fx + h, height(fx + h, fz + h) + 11, fz + h); scn.add(asta);
    const bg = new C.PlaneGeometry(2.4, 1.6, 12, 4);
    const ban = new C.Mesh(bg, new C.MeshLambertMaterial({ map: tex().bandera, side: C.DoubleSide }));
    ban.position.set(fx + h + 1.2, asta.position.y + 3.6, fz + h); scn.add(ban); refs.bandera = ban;
  }

  // ---------- soldados articulados ----------
  const GEO = {};
  function geo() {
    if (GEO.muslo) return GEO;
    GEO.muslo = new C.CylinderGeometry(0.085, 0.072, 0.46, 8); GEO.muslo.translate(0, -0.23, 0);
    GEO.pierna = new C.CylinderGeometry(0.07, 0.058, 0.44, 8); GEO.pierna.translate(0, -0.22, 0);
    GEO.bota = new C.BoxGeometry(0.12, 0.11, 0.27); GEO.bota.translate(0, -0.47, -0.04);
    GEO.alpargata = new C.BoxGeometry(0.1, 0.05, 0.25); GEO.alpargata.translate(0, -0.47, -0.04);
    GEO.torso = new C.CylinderGeometry(0.21, 0.17, 0.58, 10); GEO.torso.scale(1, 1, 0.62);
    GEO.brazo = new C.CylinderGeometry(0.062, 0.055, 0.31, 7); GEO.brazo.translate(0, -0.155, 0);
    GEO.antebrazo = new C.CylinderGeometry(0.052, 0.042, 0.29, 7); GEO.antebrazo.translate(0, -0.145, 0);
    GEO.mano = new C.SphereGeometry(0.048, 6, 5); GEO.mano.translate(0, -0.31, 0);
    GEO.cabeza = new C.SphereGeometry(0.112, 12, 10); GEO.cabeza.scale(0.92, 1.08, 1);
    GEO.cuello = new C.CylinderGeometry(0.05, 0.055, 0.1, 7);
    GEO.chilaba = new C.CylinderGeometry(0.2, 0.34, 1.08, 12, 1, true);
    GEO.capucha = new C.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6);
    GEO.turbante = new C.TorusGeometry(0.105, 0.045, 6, 12);
    GEO.gorrillo = new C.CylinderGeometry(0.11, 0.125, 0.1, 10); GEO.gorrillo.scale(0.8, 1, 1.15);
    GEO.casco = new C.SphereGeometry(0.155, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
    GEO.borla = new C.SphereGeometry(0.028, 6, 5);
    GEO.caja = new C.BoxGeometry(1, 1, 1);
    return GEO;
  }
  // soldado con el modelo esculpido y esqueleto (si está cargado); si no, el modelo sencillo
  function soldado(team, k, av) {
    if (typeof Humanos !== 'undefined' && Humanos.listo) {
      const h = HOY ? (team === 'L' ? Humanos.legionarioHoy(k) : Humanos.combatienteHoy(k)) : team === 'L' ? (av ? Humanos.legionarioDe(av) : Humanos.legionario(k)) : Humanos.enemigo(k), B = h.B, g = h.g; g.rotation.order = 'YXZ';
      const arma = new C.Group(); g.add(arma);
      const madera = mat(0x6a4426), hierro = mat(0x2a2a2a, 'phong', { shininess: 40 }), Gm = geo();
      const pz = (m, x, y, z, sx, sy, sz) => { const o = new C.Mesh(Gm.caja, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; arma.add(o); };
      const cil = (m, r, l, y, z) => { const o = new C.Mesh(Gm.canon || (Gm.canon = new C.CylinderGeometry(1, 1, 1, 7).rotateX(Math.PI / 2)), m); o.position.set(0, y, z); o.scale.set(r, r, l); o.castShadow = true; arma.add(o); };
      if (HOY && team === 'L') { // fusil de asalto actual: polímero negro, asa con visor y cargador
        const neg = mat(0x1c1d1e, 'phong', { shininess: 20 });
        pz(neg, 0, 0, 0.1, 0.05, 0.085, 0.5); pz(neg, 0, 0, -0.26, 0.052, 0.062, 0.28); pz(neg, 0, -0.01, 0.5, 0.042, 0.1, 0.26); pz(neg, 0, 0.072, 0.08, 0.03, 0.036, 0.3);
        pz(mat(0x2c2e2c), 0, -0.115, 0.1, 0.034, 0.17, 0.07); pz(neg, 0, -0.085, 0.3, 0.035, 0.1, 0.045); cil(hierro, 0.011, 0.24, 0.01, -0.5);
      } else if (HOY) { // fusil de asalto con guardamanos y culata de madera y cargador curvo
        pz(hierro, 0, 0, 0.12, 0.045, 0.07, 0.42); pz(madera, 0, -0.005, -0.2, 0.048, 0.06, 0.24); pz(madera, 0, -0.03, 0.5, 0.04, 0.1, 0.28); pz(madera, 0, -0.085, 0.3, 0.034, 0.1, 0.045);
        pz(hierro, 0, -0.09, 0.07, 0.03, 0.1, 0.06); pz(hierro, 0, -0.165, 0.035, 0.03, 0.09, 0.055); cil(hierro, 0.011, 0.32, 0.015, -0.46); cil(hierro, 0.012, 0.22, 0.042, -0.22);
      } else {
        pz(madera, 0, 0, 0.02, 0.045, 0.06, 0.66); pz(madera, 0, -0.035, 0.4, 0.045, 0.1, 0.2); pz(madera, 0, -0.05, 0.52, 0.048, 0.125, 0.1);
        cil(hierro, 0.012, 0.62, 0.03, -0.46); cil(hierro, 0.02, 0.2, 0.035, 0.1); if (team === 'L') pz(mat(0xaab0b4, 'phong', { shininess: 110 }), 0, 0.012, -0.9, 0.005, 0.026, 0.25); pz(hierro, 0.035, 0.04, 0.12, 0.05, 0.012, 0.012); pz(hierro, 0, 0.05, -0.74, 0.006, 0.025, 0.012); pz(hierro, 0, -0.045, 0.12, 0.012, 0.05, 0.1);
      }
      if (HOY) { // chaleco con portacargadores (el legionario) o pechera (el combatiente), sujeto al pecho
        const L = team === 'L', tela = mat(L ? 0x6a6446 : [0x2c2e2a, 0x4a4234, 0x3a3f30][k % 3]), ch = new C.Group(); ch.position.set(0, 0.06, 0); B.pecho.add(ch);
        const pc = (gm, m, x, y, z, sx, sy, sz) => { const o = new C.Mesh(gm, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; ch.add(o); };
        const gc = Gm.chaleco || (Gm.chaleco = new C.CylinderGeometry(1, 0.9, 1, 12));
        if (L || k % 2) { pc(gc, tela, 0, -0.06, -0.005, 0.2, L ? 0.36 : 0.26, 0.145); for (let i = -1; i <= 1; i++) pc(Gm.caja, mat(L ? 0x5a553c : 0x2a2a26), i * 0.085, -0.13, -0.15, 0.07, 0.13, 0.05); }
        if (L) { pc(Gm.caja, tela, 0, 0.09, -0.11, 0.2, 0.06, 0.04); pc(Gm.caja, mat(0x3a3a34), 0.13, -0.02, -0.13, 0.05, 0.08, 0.04); }
      }
      return { g, cadera: B.cadera, torso: B.columna, cabeza: B.cabeza, legL: B.musloI, legR: B.musloD, rodL: B.piernaI, rodR: B.piernaD, armL: B.brazoI, armR: B.brazoD, codoL: B.antebrazoI, codoR: B.antebrazoD, arma, humano: true };
    }
    const Gm = geo(), g = new C.Group(); g.rotation.order = 'YXZ';
    const L = team === 'L';
    const pielC = (L ? [0xd8a984, 0xc4946c, 0xb98860] : [0x9c6c4a, 0x875a3a, 0xa87754])[k % 3];
    const uniC = L ? [0x7a7350, 0x726c49, 0x807854][k % 3] : [0x8d7b62, 0x6e6352, 0xbcae90, 0x5a5046, 0x9c8a6c][k % 5];
    const piel = mat(pielC), uni = mat(uniC), cuero = mat(0x5a3f25);
    const add = (geo_, m, padre, x, y, z, sx, sy, sz) => { const o = new C.Mesh(geo_, m); o.position.set(x || 0, y || 0, z || 0); if (sx) o.scale.set(sx, sy, sz); o.castShadow = true; (padre || g).add(o); return o; };
    const cadera = new C.Group(); cadera.position.y = 0.95; g.add(cadera);
    const pierna = (x) => {
      const p = new C.Group(); p.position.set(x, 0, 0); cadera.add(p);
      add(Gm.muslo, L ? uni : mat(0x40362b), p);
      const rod = new C.Group(); rod.position.y = -0.46; p.add(rod);
      add(Gm.pierna, L ? mat(0x6a6446) : mat(0x40362b), rod);
      add(L ? Gm.bota : Gm.alpargata, L ? mat(0x2a2118) : mat(0x6a5236), rod);
      if (L) add(Gm.caja, mat(0x8a8466), rod, 0, -0.33, 0, 0.15, 0.16, 0.15); // polainas
      return { p, rod };
    };
    const pl = pierna(-0.1), pr = pierna(0.1);
    const torso = new C.Group(); torso.position.y = 0.95; g.add(torso);
    add(Gm.torso, uni, torso, 0, 0.3, 0);
    if (L) {
      add(Gm.caja, piel, torso, 0, 0.5, -0.115, 0.12, 0.12, 0.02);                // camisa abierta, pecho al aire
      add(Gm.caja, cuero, torso, 0, 0.02, 0, 0.42, 0.08, 0.28);                   // cinturón
      add(Gm.caja, cuero, torso, -0.11, 0.06, -0.135, 0.11, 0.1, 0.06);           // cartucheras
      add(Gm.caja, cuero, torso, 0.11, 0.06, -0.135, 0.11, 0.1, 0.06);
      const t = add(Gm.caja, cuero, torso, 0, 0.32, 0, 0.05, 0.62, 0.3); t.rotation.z = 0.55; // tirante
      add(Gm.caja, mat(0x5d5a3c), torso, 0.16, 0.08, 0.1, 0.1, 0.16, 0.1);        // cantimplora
    } else {
      add(Gm.chilaba, uni, g, 0, 0.78, 0).material = mat(uniC, null, { side: C.DoubleSide });
      const b = add(Gm.caja, mat(0x4b3a24), torso, 0, 0.32, 0, 0.06, 0.66, 0.3); b.rotation.z = -0.6; // canana
      if (k % 3 === 0) add(Gm.caja, mat(0x3c3226), torso, 0, 0.32, 0, 0.4, 0.42, 0.27);             // chaleco
    }
    add(Gm.cuello, piel, torso, 0, 0.63, 0);
    const cabeza = new C.Group(); cabeza.position.y = 0.73; torso.add(cabeza);
    add(Gm.cabeza, piel, cabeza);
    add(Gm.caja, piel, cabeza, 0, -0.01, -0.105, 0.025, 0.045, 0.03);  // nariz
    add(Gm.caja, mat(0x1a1410), cabeza, -0.04, 0.025, -0.1, 0.022, 0.012, 0.01);
    add(Gm.caja, mat(0x1a1410), cabeza, 0.04, 0.025, -0.1, 0.022, 0.012, 0.01);
    if (L) {
      if (k % 3 === 2) add(Gm.casco, mat(0x535a3e), cabeza, 0, 0.02, 0);
      else { add(Gm.gorrillo, mat(0x3c4a33), cabeza, 0, 0.115, 0); const b = add(Gm.borla, mat(0xb3261e), cabeza, 0, 0.12, -0.14); b.scale.y = 1.3; } // gorrillo con borla roja
    } else {
      const col = [0xece4d0, 0xd2c6a8, 0x6b5c45][k % 3];
      if (k % 4 === 3) add(Gm.capucha, uni, cabeza, 0, 0.0, 0.01).rotation.x = -0.3;
      else { const t = add(Gm.turbante, mat(col), cabeza, 0, 0.07, 0); t.rotation.x = Math.PI / 2; add(Gm.cabeza, mat(col), cabeza, 0, 0.1, 0, 0.85, 0.5, 0.9); }
      if (k % 2) add(Gm.caja, mat(0x221a12), cabeza, 0, -0.07, -0.08, 0.14, 0.07, 0.05); // barba
    }
    const brazo = (x) => {
      const p = new C.Group(); p.position.set(x, 0.55, 0); torso.add(p);
      add(Gm.brazo, uni, p);
      const codo = new C.Group(); codo.position.y = -0.31; p.add(codo);
      add(Gm.antebrazo, L ? piel : uni, codo); // remangado en la Legión
      add(Gm.mano, piel, codo);
      return { p, codo };
    };
    const bl = brazo(-0.25), br = brazo(0.25);
    // fusil
    const arma = new C.Group(); g.add(arma);
    const madera = mat(0x6a4426), hierro = mat(0x2a2a2a, 'phong', { shininess: 40 });
    add(Gm.caja, madera, arma, 0, 0, 0.08, 0.05, 0.07, 0.78);
    add(Gm.caja, madera, arma, 0, -0.05, 0.47, 0.055, 0.13, 0.22);
    add(Gm.caja, hierro, arma, 0, 0.035, -0.5, 0.025, 0.025, 0.5);
    add(Gm.caja, hierro, arma, 0, 0.05, 0.12, 0.04, 0.04, 0.16);
    return { g, cadera, torso, cabeza, legL: pl.p, legR: pr.p, rodL: pl.rod, rodR: pr.rod, armL: bl.p, armR: br.p, codoL: bl.codo, codoR: br.codo, arma };
  }

  // ---------- vehículos ----------
  // piezas: listas [geometría, matriz] por material que se funden en una sola malla
  const _m4 = new C.Matrix4(), _e = new C.Euler(), _q = new C.Quaternion(), _v1 = new C.Vector3(), _v2 = new C.Vector3();
  const tm = (x, y, z, rx, ry, rz, sx, sy, sz) => new C.Matrix4().compose(_v1.set(x || 0, y || 0, z || 0), _q.setFromEuler(_e.set(rx || 0, ry || 0, rz || 0)), _v2.set(sx || 1, sy || sx || 1, sz || sx || 1));
  const bx = (w, h, d, x, y, z, rx, ry, rz) => [new C.BoxGeometry(w, h, d), tm(x, y, z, rx, ry, rz)];
  // cilindro con el eje en X (ruedas), Y o Z (tubos)
  const cl = (r1, r2, l, n, eje, x, y, z) => [new C.CylinderGeometry(r1, r2, l, n), tm(x, y, z, eje === 'z' ? Math.PI / 2 : 0, 0, eje === 'x' ? Math.PI / 2 : 0)];
  function malla(lista, material, padre, sombra) { if (!lista.length) return null; const o = new C.Mesh(fusion(lista), material); o.castShadow = sombra !== false; o.receiveShadow = true; padre.add(o); return o; }
  function matV(c, t, brillo) { const k = 'V' + c + t + brillo; return mats[k] || (mats[k] = new C.MeshPhongMaterial({ color: lin(c), map: t ? tex()[t] : null, shininess: brillo || 10, specular: lin(0x2a2a24) })); }
  // neumático con hombros redondeados y llanta de disco; eje en X
  function rueda(r, ancho, x, y, z, goma, llanta) {
    const pg = [[r * 0.58, -ancho / 2], [r * 0.9, -ancho / 2], [r, -ancho * 0.3], [r, ancho * 0.3], [r * 0.9, ancho / 2], [r * 0.58, ancho / 2]].map(p => new C.Vector2(p[0], p[1]));
    goma.push([new C.LatheGeometry(pg, 18), tm(x, y, z, 0, 0, Math.PI / 2)]);
    const pl = [[0, -ancho * 0.36], [r * 0.2, -ancho * 0.36], [r * 0.3, -ancho * 0.22], [r * 0.6, -ancho * 0.3], [r * 0.6, ancho * 0.3], [r * 0.3, ancho * 0.22], [r * 0.2, ancho * 0.36], [0, ancho * 0.36]].map(p => new C.Vector2(p[0], p[1]));
    llanta.push([new C.LatheGeometry(pl, 14), tm(x, y, z, 0, 0, Math.PI / 2)]);
  }
  // perfil lateral (z hacia delante negativo, y) extruido a lo ancho en X
  function perfil(pts, ancho, bisel) {
    const sh = new C.Shape(); pts.forEach((p, i) => i ? sh.lineTo(-p[0], p[1]) : sh.moveTo(-p[0], p[1])); sh.closePath();
    const g = new C.ExtrudeGeometry(sh, { depth: ancho, bevelEnabled: !!bisel, bevelSize: bisel || 0, bevelThickness: bisel || 0, bevelSegments: 2 }); g.translate(0, 0, -ancho / 2); g.rotateY(Math.PI / 2); return g;
  }
  function texMatricula(txt) { return canvasTex(128, 32, (g, w, h) => { g.fillStyle = '#e9e6dc'; g.fillRect(0, 0, w, h); g.fillStyle = '#16140f'; g.font = 'bold 22px monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h / 2 + 1); }); }
  // tripulante sentado o de pie con el modelo esculpido (si está cargado)
  function tripulante(padre, x, y, z, sentado, k) {
    if (typeof Humanos === 'undefined' || !Humanos.listo) {
      const f = new C.Group(), caqui = mat(0x8a8355), alto = sentado ? 0.6 : 1.25;
      const t = new C.Mesh(new C.BoxGeometry(0.46, alto, 0.28), caqui); t.position.y = alto / 2; f.add(t); const c = new C.Mesh(new C.SphereGeometry(0.13, 8, 6), mat(0xc99a74)); c.position.y = alto + 0.15; f.add(c);
      f.position.set(x, y + (sentado ? 0.28 : 0), z); padre.add(f); return f;
    }
    const h = Humanos.legionario(k), B = h.B; h.g.rotation.y = 0;
    if (sentado) { for (const l of ['I', 'D']) { B['muslo' + l].rotation.x = 1.45; B['pierna' + l].rotation.x = -1.35; B['brazo' + l].rotation.x = 1.0; B['antebrazo' + l].rotation.x = 0.5; } h.g.position.set(x, y - 0.62, z); }
    else { for (const l of ['I', 'D']) { B['brazo' + l].rotation.x = 1.25; B['antebrazo' + l].rotation.x = 0.35; B['brazo' + l].rotation.z = l === 'I' ? 0.25 : -0.25; } h.g.position.set(x, y, z); }
    padre.add(h.g); return h.g;
  }

  // carro ligero M-24 Chaffee: barcaza con glacis inclinado, tren de rodaje completo, torre fundida y cañón de 75 mm
  function carro(col) {
    const g = new C.Group(), verde = matV(col || 0x6c7248, 'pintura', 14), oscuro = matV(0x33342c, 'pintura', 8), goma = mat(0x1e1e1c), acero = matV(0x54564c, null, 40), cadena = new C.MeshPhongMaterial({ color: lin(0x6a665c), map: tex().oruga.clone(), shininess: 24, specular: lin(0x33322e) });
    cadena.map.needsUpdate = true; cadena.map.repeat.set(7, 2.3);
    const barcaza = new C.Group(); g.add(barcaza);
    const V = [], O = [], A = [], Gm = [], Cd = [];
    // casco: perfil con glacis, techo y trasera en cuña
    V.push([perfil([[-2.95, 0.78], [-2.72, 1.02], [-1.55, 1.52], [2.25, 1.52], [2.78, 1.2], [2.7, 0.62], [2.2, 0.42], [-2.5, 0.42]], 2.0, 0.03), null]);
    // guardabarros con faldón delantero y trasero
    for (const l of [-1, 1]) {
      V.push(bx(0.62, 0.05, 5.1, l * 1.27, 1.3, 0.05)); V.push(bx(0.62, 0.05, 0.55, l * 1.27, 1.14, -2.72, 0.62)); V.push(bx(0.62, 0.05, 0.4, l * 1.27, 1.17, 2.76, -0.62));
      V.push(bx(0.04, 0.18, 5.1, l * 1.57, 1.22, 0.05));
      // cofres y herramientas sobre el guardabarros
      V.push(bx(0.42, 0.24, 0.9, l * 1.3, 1.45, 1.2)); V.push(bx(0.4, 0.2, 0.6, l * 1.3, 1.43, -0.2));
      O.push(bx(0.05, 0.05, 1.3, l * 1.45, 1.36, -1.35)); A.push(bx(0.16, 0.03, 0.22, l * 1.45, 1.35, -1.95));
      // faros con su defensa
      A.push(cl(0.085, 0.07, 0.12, 10, 'z', l * 0.78, 1.42, -2.2)); O.push(bx(0.26, 0.03, 0.03, l * 0.78, 1.56, -2.2)); O.push(bx(0.03, 0.22, 0.03, l * 0.92, 1.45, -2.2)); O.push(bx(0.03, 0.22, 0.03, l * 0.64, 1.45, -2.2));
      // tren de rodaje: cinco ruedas de apoyo dobles, tractora delante, tensora detrás y tres rodillos de retorno
      for (let i = 0; i < 5; i++) { rueda(0.32, 0.36, l * 1.27, 0.43, -1.9 + i * 0.93, Gm, A); A.push(cl(0.06, 0.06, 0.52, 8, 'x', l * 1.2, 0.43, -1.9 + i * 0.93)); O.push(bx(0.08, 0.1, 0.5, l * 1.0, 0.56, -1.9 + i * 0.93 + 0.25, -0.5)); }
      A.push(cl(0.3, 0.3, 0.14, 14, 'x', l * 1.17, 0.74, -2.62)); A.push(cl(0.3, 0.3, 0.14, 14, 'x', l * 1.39, 0.74, -2.62)); A.push(cl(0.16, 0.16, 0.4, 10, 'x', l * 1.27, 0.74, -2.62));
      for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; A.push(bx(0.4, 0.07, 0.07, l * 1.27, 0.74 + Math.sin(a) * 0.31, -2.62 + Math.cos(a) * 0.31, a)); }
      rueda(0.28, 0.4, l * 1.27, 0.66, 2.62, O, A);
      for (const z of [-1.3, 0.1, 1.5]) A.push(cl(0.1, 0.1, 0.4, 8, 'x', l * 1.27, 1.0, z));
      // cadena: lazo cerrado alrededor del tren
      const sh = new C.Shape(), po = [[-2.62, 1.08], [-2.9, 0.9], [-2.95, 0.66], [-2.72, 0.4], [-2.2, 0.03], [2.1, 0.03], [2.72, 0.42], [2.93, 0.66], [2.85, 0.9], [2.6, 0.97], [0.1, 1.12]];
      po.forEach((p, i) => i ? sh.lineTo(-p[0], p[1]) : sh.moveTo(-p[0], p[1])); sh.closePath();
      const hu = new C.Path(); po.map(p => { const cz = 0, cy = 0.6, dz = p[0] - cz, dy = p[1] - cy, d = Math.hypot(dz, dy); return [p[0] - dz / d * 0.07, p[1] - dy / d * 0.07]; }).forEach((p, i) => i ? hu.lineTo(-p[0], p[1]) : hu.moveTo(-p[0], p[1])); hu.closePath(); sh.holes.push(hu);
      const gc = new C.ExtrudeGeometry(sh, { depth: 0.44, bevelEnabled: false }); gc.translate(0, 0, -0.22); gc.rotateY(Math.PI / 2); Cd.push([gc, tm(l * 1.27, 0, 0)]);
    }
    // escotillas de conductor y ayudante, periscopios y ametralladora de proa
    for (const l of [-1, 1]) { V.push(cl(0.3, 0.32, 0.06, 14, 'y', l * 0.52, 1.56, -1.05)); O.push(bx(0.16, 0.07, 0.08, l * 0.52, 1.62, -1.25)); A.push(bx(0.1, 0.02, 0.04, l * 0.52, 1.6, -0.85)); }
    V.push([new C.SphereGeometry(0.14, 10, 8), tm(0.52, 1.2, -2.25)]); A.push(cl(0.018, 0.018, 0.5, 6, 'z', 0.52, 1.22, -2.55));
    // rejillas del motor, tubos de escape y ganchos
    for (let i = 0; i < 6; i++) O.push(bx(1.5, 0.02, 0.09, 0, 1.54, 1.15 + i * 0.17)); V.push(bx(1.7, 0.03, 1.2, 0, 1.525, 1.55));
    for (const l of [-1, 1]) { A.push(cl(0.06, 0.06, 0.7, 8, 'z', l * 0.7, 1.12, 2.85)); A.push(bx(0.1, 0.16, 0.06, l * 0.6, 0.75, -2.98)); A.push(bx(0.1, 0.16, 0.06, l * 0.6, 0.72, 2.8)); }
    A.push(cl(0.02, 0.02, 2.4, 5, 'z', -0.95, 1.36, 0.3));  // cable de remolque
    // eslabones de repuesto en el glacis
    for (let i = 0; i < 5; i++) O.push(bx(0.2, 0.05, 0.14, -0.5 + i * 0.22, 1.36, -1.98, 0.42));
    malla(V, verde, barcaza); malla(O, oscuro, barcaza); malla(A, acero, barcaza); malla(Gm, goma, barcaza); malla(Cd, cadena, barcaza);
    // matrícula y bandera
    const mt = new C.Mesh(new C.PlaneGeometry(0.62, 0.16), new C.MeshLambertMaterial({ map: texMatricula('ET 40 213') })); mt.position.set(-0.55, 0.92, -2.845); mt.rotation.set(-0.76, Math.PI, 0); mt.rotation.order = 'YXZ'; mt.rotation.set(0.78, Math.PI, 0); barcaza.add(mt);
    for (const l of [-1, 1]) { const b = new C.Mesh(new C.PlaneGeometry(0.34, 0.22), new C.MeshLambertMaterial({ map: tex().bandera })); b.position.set(l * 1.035, 1.2, -1.5); b.rotation.y = l * Math.PI / 2; barcaza.add(b); }
    // torre fundida: planta redondeada con el voladizo trasero, biselada
    const torre = new C.Group(); torre.position.set(0, 1.55, -0.35); g.add(torre);
    const Tv = [], To = [], Ta = [];
    { const sh = new C.Shape(), pl = [[-0.62, -1.02], [0.62, -1.02], [0.98, -0.45], [1.0, 0.45], [0.78, 1.0], [0.6, 1.85], [-0.6, 1.85], [-0.78, 1.0], [-1.0, 0.45], [-0.98, -0.45]];
      pl.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1])); sh.closePath();
      const gt = new C.ExtrudeGeometry(sh, { depth: 0.5, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 3 }); gt.rotateX(Math.PI / 2); gt.translate(0, 0.62, 0); Tv.push([gt, null]); }
    Tv.push(cl(0.36, 0.4, 0.2, 14, 'y', 0.42, 0.8, 0.25)); Tv.push(cl(0.3, 0.3, 0.05, 14, 'y', 0.42, 0.92, 0.25)); To.push(bx(0.08, 0.06, 0.05, 0.42, 0.9, -0.12)); To.push(bx(0.05, 0.06, 0.08, 0.76, 0.9, 0.25));
    Tv.push(cl(0.27, 0.27, 0.05, 12, 'y', -0.42, 0.75, 0.2)); Ta.push(bx(0.12, 0.03, 0.04, -0.42, 0.79, 0.42));
    Tv.push(bx(0.9, 0.3, 0.5, 0, 0.42, 2.02)); To.push(bx(0.94, 0.05, 0.05, 0, 0.3, 2.28)); To.push(bx(0.94, 0.05, 0.05, 0, 0.52, 2.28)); // cesta trasera
    for (let i = 0; i < 4; i++) To.push(bx(0.05, 0.14, 0.2, 1.06, 0.34, -0.2 + i * 0.24, 0, 0.12)); // eslabones en el costado
    To.push(bx(0.1, 0.34, 0.22, -1.08, 0.36, 0.35, 0, -0.1)); // bidón
    // ametralladora de 12,7 en su afuste, antena y ganchos de izado
    Ta.push(cl(0.03, 0.04, 0.34, 6, 'y', -0.2, 0.92, 0.95)); To.push(bx(0.09, 0.11, 0.5, -0.2, 1.12, 0.8)); To.push(cl(0.02, 0.02, 0.9, 6, 'z', -0.2, 1.14, 0.12)); To.push(bx(0.16, 0.14, 0.2, -0.36, 1.08, 0.85));
    To.push(cl(0.01, 0.014, 2.4, 4, 'y', -0.62, 1.9, 1.5)); To.push(cl(0.04, 0.05, 0.12, 6, 'y', -0.62, 0.72, 1.5));
    for (const [x, z] of [[-0.7, -0.6], [0.7, -0.6], [0, 1.6]]) Ta.push(bx(0.12, 0.05, 0.03, x, 0.75, z));
    malla(Tv, verde, torre); malla(To, oscuro, torre); malla(Ta, acero, torre);
    // mantelete y cañón con rebaje y boca reforzada
    const cunaG = new C.Group(); cunaG.position.set(0, 0.4, -1.15); torre.add(cunaG);
    const Cv = [], Ca = [];
    Cv.push([new C.CylinderGeometry(0.34, 0.34, 0.86, 14, 1, false, Math.PI * 0.5, Math.PI), tm(0, 0, 0.12, 0, 0, Math.PI / 2)]); Cv.push(bx(0.86, 0.5, 0.2, 0, 0, 0.2));
    Cv.push(cl(0.12, 0.16, 0.5, 12, 'z', 0, 0, -0.42));
    Ca.push(cl(0.062, 0.075, 2.5, 12, 'z', 0, 0, -1.7)); Ca.push(cl(0.082, 0.082, 0.16, 12, 'z', 0, 0, -2.88)); Ca.push(cl(0.09, 0.09, 0.3, 12, 'z', 0, 0, -0.85));
    Ca.push(cl(0.02, 0.02, 0.5, 6, 'z', 0.24, 0.02, -0.4));
    malla(Cv, verde, cunaG); malla(Ca, acero, cunaG);
    return { g, barcaza, torre, cuna: cunaG, boca: new C.Vector3(0, 0, -2.95) };
  }

  // jeep Willys con ametralladora en afuste: conductor al volante y sirviente de pie
  function jeep() {
    const g = new C.Group(), verde = matV(0x6a7046, 'pintura', 14), oscuro = matV(0x2e2f28, null, 20), goma = mat(0x1e1e1c), lona = matT(0x8f8862, 'lona'), acero = matV(0x55574c, null, 40), cristal = mat(0x9fb3bb, 'phong', { shininess: 90, transparent: true, opacity: 0.4 });
    const V = [], O = [], A = [], Gm = [], Ln = [];
    // bañera con el capó redondeado y la calandra de siete ranuras
    V.push([perfil([[-1.68, 0.62], [-1.68, 1.08], [-1.5, 1.16], [-0.62, 1.2], [-0.6, 0.78], [1.62, 0.78], [1.62, 0.5], [-1.5, 0.5]], 1.42, 0.03), null]);
    for (const l of [-1, 1]) {
      V.push(bx(0.06, 0.46, 2.2, l * 0.73, 1.0, 0.52)); V.push([perfil([[-1.62, 0.78], [-1.5, 0.9], [-0.75, 0.9], [-0.62, 0.66], [-0.62, 0.62], [-1.62, 0.62]], 0.3, 0.02), tm(l * 0.88, 0, 0)]); V.push(bx(0.26, 0.04, 0.5, l * 0.86, 0.66, -0.35));
      A.push([new C.SphereGeometry(0.085, 10, 8), tm(l * 0.47, 1.0, -1.7, 0, 0, 0, 1, 1, 0.5)]);
      rueda(0.4, 0.24, l * 0.8, 0.4, -1.12, Gm, V); rueda(0.4, 0.24, l * 0.8, 0.4, 1.05, Gm, V);
      O.push(bx(0.05, 0.5, 0.05, l * 0.72, 1.46, -0.57, -0.2)); V.push(bx(0.04, 0.26, 0.5, l * 0.74, 1.36, 0.3));
    }
    for (let i = 0; i < 7; i++) O.push(bx(0.05, 0.3, 0.03, -0.3 + i * 0.1, 0.96, -1.705));
    V.push(bx(1.46, 0.5, 0.06, 0, 1.0, 1.62)); A.push(bx(1.6, 0.1, 0.08, 0, 0.56, -1.78)); A.push(bx(1.5, 0.08, 0.06, 0, 0.56, 1.72));
    rueda(0.4, 0.24, 0, 1.02, 1.8, Gm, V); Gm[Gm.length - 1][1] = tm(0, 1.02, 1.8, Math.PI / 2, 0, 0); V[V.length - 1][1] = tm(0, 1.02, 1.8, Math.PI / 2, 0, 0);
    V.push(bx(0.2, 0.46, 0.34, 0.62, 1.0, 1.82)); O.push(bx(0.08, 0.05, 0.1, 0.62, 1.26, 1.82)); // bidón de reserva
    V.push(bx(1.5, 0.05, 0.05, 0, 1.71, -0.61)); O.push(bx(1.42, 0.03, 0.03, 0, 1.2, -0.52));
    Ln.push(bx(0.5, 0.1, 0.46, -0.36, 0.96, 0.05)); Ln.push(bx(0.5, 0.1, 0.46, 0.36, 0.96, 0.05)); Ln.push(bx(0.5, 0.44, 0.08, -0.36, 1.2, 0.3)); Ln.push(bx(0.5, 0.44, 0.08, 0.36, 1.2, 0.3)); Ln.push(bx(1.3, 0.1, 0.4, 0, 0.9, 1.3));
    O.push(bx(0.4, 0.2, 0.06, 0, 1.12, -0.58)); O.push(cl(0.018, 0.018, 0.5, 6, 'z', -0.36, 1.2, -0.42)); O.push(bx(0.03, 0.4, 0.03, 0.08, 0.98, -0.2));
    malla(V, verde, g); malla(O, oscuro, g); malla(A, acero, g); malla(Gm, goma, g); malla(Ln, lona, g);
    const par = new C.Mesh(new C.BoxGeometry(1.4, 0.48, 0.03), cristal); par.position.set(0, 1.46, -0.57); par.rotation.x = -0.2; g.add(par);
    const vol = new C.Mesh(new C.TorusGeometry(0.17, 0.018, 6, 16), oscuro); vol.position.set(-0.36, 1.32, -0.28); vol.rotation.x = -0.9; g.add(vol);
    const mt = new C.Mesh(new C.PlaneGeometry(0.5, 0.13), new C.MeshLambertMaterial({ map: texMatricula('ET 71 508') })); mt.position.set(0.3, 0.7, -1.83); mt.rotation.y = Math.PI; g.add(mt);
    tripulante(g, -0.36, 1.02, 0.1, true, 1);                       // conductor
    const torre = new C.Group(); torre.position.set(0, 0.74, 1.0); g.add(torre);
    const poste = new C.Mesh(new C.CylinderGeometry(0.035, 0.05, 1.05, 8), oscuro); poste.position.y = 0.52; torre.add(poste);
    tripulante(torre, 0, 0.04, 0.42, false, 3);                     // sirviente de la ametralladora
    const cunaG = new C.Group(); cunaG.position.set(0, 1.1, 0); torre.add(cunaG);
    const Co = [], Cv = [];
    Co.push(bx(0.09, 0.12, 0.5, 0, 0, -0.05)); Co.push(cl(0.022, 0.026, 0.95, 8, 'z', 0, 0, -0.72)); Co.push(cl(0.034, 0.034, 0.3, 8, 'z', 0, 0, -0.42)); Co.push(bx(0.03, 0.1, 0.03, 0.03, -0.02, 0.25)); Co.push(bx(0.03, 0.1, 0.03, -0.03, -0.02, 0.25));
    Cv.push(bx(0.2, 0.15, 0.24, -0.16, -0.04, -0.05));
    malla(Co, oscuro, cunaG); malla(Cv, verde, cunaG);
    return { g, torre, cuna: cunaG, boca: new C.Vector3(0, 0, -1.25), jeep: true };
  }

  // camión militar de la columna: cabina, capó y caja con toldo
  function camion() {
    const g = new C.Group(), verde = matV(0x676c48, 'pintura', 12), oscuro = matV(0x2e2f28, null, 16), goma = mat(0x1e1e1c), lona = matT(0x938c64, 'lona'), acero = matV(0x55574c, null, 40), madera = matT(0x8a7150, 'madera'), cristal = mat(0x8fa6b0, 'phong', { shininess: 90, transparent: true, opacity: 0.55 });
    const V = [], O = [], A = [], Gm = [], Ln = [], Md = [];
    V.push(bx(1.0, 0.22, 6.3, 0, 0.92, 0.05));                                            // bastidor
    V.push([perfil([[-3.2, 1.0], [-3.2, 1.72], [-3.0, 1.84], [-1.85, 1.9], [-1.85, 1.0]], 1.5, 0.04), null]); // capó
    V.push([perfil([[-1.85, 1.0], [-1.85, 1.9], [-1.7, 2.5], [-0.5, 2.5], [-0.5, 1.0]], 2.0, 0.04), null]);   // cabina
    for (let i = 0; i < 6; i++) O.push(bx(1.2, 0.04, 0.03, 0, 1.2 + i * 0.1, -3.22));
    A.push(bx(2.2, 0.16, 0.1, 0, 0.86, -3.3));
    for (const l of [-1, 1]) {
      A.push([new C.SphereGeometry(0.11, 10, 8), tm(l * 0.92, 1.5, -3.12, 0, 0, 0, 1, 1, 0.5)]);
      V.push([perfil([[-3.1, 1.0], [-2.95, 1.28], [-2.05, 1.28], [-1.9, 0.95], [-3.1, 0.95]], 0.36, 0.02), tm(l * 0.93, 0, 0)]);
      O.push(bx(0.34, 0.05, 0.9, l * 1.02, 0.78, -1.15));
      rueda(0.5, 0.3, l * 0.98, 0.5, -2.5, Gm, V); for (const z of [0.95, 2.25]) { rueda(0.5, 0.3, l * 0.9, 0.5, z, Gm, V); rueda(0.5, 0.3, l * 1.22, 0.5, z, Gm, V); }
      Md.push(bx(0.06, 0.62, 3.7, l * 1.13, 1.5, 1.35)); for (let i = 0; i < 4; i++) V.push(bx(0.05, 0.7, 0.07, l * 1.17, 1.5, -0.3 + i * 1.1));
    }
    Md.push(bx(2.3, 0.08, 3.7, 0, 1.18, 1.35)); Md.push(bx(2.3, 0.62, 0.06, 0, 1.5, 3.2)); Md.push(bx(2.3, 0.62, 0.06, 0, 1.5, -0.5));
    A.push(cl(0.3, 0.3, 0.5, 10, 'x', 0.8, 0.85, -0.1)); O.push(bx(0.5, 0.36, 0.3, -0.85, 0.86, -0.1));
    malla(V, verde, g); malla(O, oscuro, g); malla(A, acero, g); malla(Gm, goma, g); malla(Md, madera, g);
    const par = new C.Mesh(new C.PlaneGeometry(1.8, 0.5), cristal); par.position.set(0, 2.18, -1.81); par.rotation.set(0, Math.PI, 0); par.rotation.x = 0.24; g.add(par);
    for (const l of [-1, 1]) { const v = new C.Mesh(new C.PlaneGeometry(0.8, 0.46), cristal); v.position.set(l * 1.05, 2.18, -1.15); v.rotation.y = l * Math.PI / 2; g.add(v); }
    const t = new C.Mesh(new C.CylinderGeometry(1.15, 1.15, 3.7, 14, 6, false, 0, Math.PI), lona); t.rotation.set(Math.PI / 2, Math.PI / 2, 0); t.position.set(0, 1.8, 1.35); t.scale.z = 1.12; t.castShadow = true; g.add(t);
    const tr = new C.Mesh(new C.CircleGeometry(1.15, 14, 0, Math.PI), lona); tr.position.set(0, 1.8, -0.5); tr.rotation.y = Math.PI; tr.scale.y = 1.12; g.add(tr);
    return { g };
  }

  // bombardero Heinkel CASA 2.111: morro acristalado, ala elíptica, dos motores con hélices, escarapelas españolas
  function avion() {
    const g = new C.Group(), gris = mat(0x6f7a78, 'phong', { shininess: 25 }), panza = mat(0x9fb6c4), oscuro = mat(0x24272a), cristal = new C.MeshPhongMaterial({ color: lin(0x9fc0cc), shininess: 120, transparent: true, opacity: 0.55 }), marco = mat(0x4a5254);
    const som = o => { o.castShadow = true; return o; };
    // fuselaje: sección delantera, cuerpo y cola afilada
    const f1 = som(new C.Mesh(new C.CylinderGeometry(0.98, 0.98, 6.2, 16), gris)); f1.rotation.x = Math.PI / 2; f1.position.z = -3.2; g.add(f1);
    const f2 = som(new C.Mesh(new C.CylinderGeometry(0.98, 0.3, 8.4, 16), gris)); f2.rotation.x = -Math.PI / 2; f2.position.z = 4.1; g.add(f2);
    // morro acristalado con su armazón
    const morro = new C.Mesh(new C.SphereGeometry(0.98, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), cristal); morro.rotation.x = -Math.PI / 2; morro.scale.y = 1.9; morro.position.z = -6.3; g.add(morro);
    const arm = new C.Mesh(new C.SphereGeometry(0.99, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), new C.MeshBasicMaterial({ color: lin(0x3a4244), wireframe: true })); arm.rotation.x = -Math.PI / 2; arm.scale.y = 1.9; arm.position.z = -6.3; g.add(arm);
    const cab = new C.Mesh(new C.CylinderGeometry(0.99, 0.99, 2.2, 16, 1, true, -Math.PI / 2 - 0.9, 1.8), cristal); cab.rotation.x = Math.PI / 2; cab.position.z = -5.2; g.add(cab);
    // puesto dorsal y góndola ventral
    const dor = new C.Mesh(new C.SphereGeometry(0.5, 10, 8), cristal); dor.scale.set(1, 0.7, 2); dor.position.set(0, 0.95, -0.6); g.add(dor);
    const gon = som(new C.Mesh(new C.SphereGeometry(0.55, 10, 8), gris)); gon.scale.set(1, 0.8, 3.4); gon.position.set(0, -1.0, 0.4); g.add(gon);
    const bodega = new C.Mesh(new C.BoxGeometry(1.1, 0.1, 3.2), oscuro); bodega.position.set(0, -0.98, -2.6); g.add(bodega);
    // planos con forma elíptica
    const plano = (env, cuerda, grosor) => { const sh = new C.Shape(), n = 14; for (let k = 0; k <= n; k++) { const t = k / n, x = env * t, c = cuerda * Math.sqrt(1 - t * t * 0.92) * (1 - t * 0.25); k ? sh.lineTo(x, -c * 0.38) : sh.moveTo(x, -c * 0.38); } for (let k = n; k >= 0; k--) { const t = k / n, x = env * t, c = cuerda * Math.sqrt(1 - t * t * 0.92) * (1 - t * 0.25); sh.lineTo(x, c * 0.62); } const ge = new C.ExtrudeGeometry(sh, { depth: grosor, bevelEnabled: true, bevelThickness: grosor * 0.4, bevelSize: 0.12, bevelSegments: 2 }); ge.translate(0, 0, -grosor / 2); ge.rotateX(Math.PI / 2); return ge; };
    const gAla = plano(11.3, 4.6, 0.28), gEst = plano(4.2, 2.3, 0.14);
    for (const l of [-1, 1]) {
      const ala = som(new C.Mesh(gAla, gris)); ala.scale.x = l; ala.position.set(l * 0.6, -0.35, -2.2); ala.rotation.z = l * 0.07; g.add(ala);
      const est = som(new C.Mesh(gEst, gris)); est.scale.x = l; est.position.set(l * 0.15, 0.35, 7.2); g.add(est);
      // motor, capó, buje y hélice
      const mo = som(new C.Mesh(new C.CylinderGeometry(0.62, 0.5, 4.2, 12), gris)); mo.rotation.x = Math.PI / 2; mo.position.set(l * 3.3, -0.45, -3.6); g.add(mo);
      const rad = new C.Mesh(new C.BoxGeometry(0.7, 0.4, 1.4), oscuro); rad.position.set(l * 3.3, -1.05, -3.8); g.add(rad);
      const buje = new C.Mesh(new C.ConeGeometry(0.34, 0.9, 10), oscuro); buje.rotation.x = -Math.PI / 2; buje.position.set(l * 3.3, -0.45, -6.1); g.add(buje);
      const hel = new C.Group(); hel.position.set(l * 3.3, -0.45, -5.9); g.add(hel);
      for (let k = 0; k < 3; k++) { const pala = new C.Mesh(new C.BoxGeometry(0.2, 1.75, 0.05), oscuro); pala.position.y = 0.9; const br = new C.Group(); br.rotation.z = k * 2.094; br.add(pala); hel.add(br); }
      const disco = new C.Mesh(new C.CircleGeometry(1.8, 20), new C.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.16, side: C.DoubleSide, depthWrite: false })); hel.add(disco);
      (g.userData.helices = g.userData.helices || []).push(hel);
      // tren replegado: sin dibujar. Escarapelas en el extradós y en el costado
      const esc = (r, col, x, y, z, rx, ry) => { const c = new C.Mesh(new C.CircleGeometry(r, 20), new C.MeshBasicMaterial({ color: lin(col), side: C.DoubleSide })); c.position.set(x, y, z); c.rotation.set(rx, ry, 0); g.add(c); };
      esc(1.05, 0xc60b1e, l * 7.4, 0.66, -2.3, -Math.PI / 2, 0); esc(0.7, 0xffc400, l * 7.4, 0.67, -2.3, -Math.PI / 2, 0); esc(0.33, 0xc60b1e, l * 7.4, 0.68, -2.3, -Math.PI / 2, 0);
      esc(0.6, 0xc60b1e, l * 0.99, 0.05, 2.6, 0, l * Math.PI / 2); esc(0.4, 0xffc400, l * 1.0, 0.05, 2.6, 0, l * Math.PI / 2); esc(0.19, 0xc60b1e, l * 1.01, 0.05, 2.6, 0, l * Math.PI / 2);
    }
    // deriva redondeada con el timón blanco y el aspa negra
    const sd = new C.Shape(); sd.moveTo(-1.6, 0); sd.quadraticCurveTo(-0.9, 2.5, 0.3, 2.6); sd.quadraticCurveTo(1.3, 2.5, 1.2, 0); sd.lineTo(-1.6, 0);
    const der = som(new C.Mesh(new C.ExtrudeGeometry(sd, { depth: 0.14, bevelEnabled: false }), gris)); der.rotation.y = -Math.PI / 2; der.position.set(0.07, 0.4, 7.3); g.add(der);
    for (const l of [-1, 1]) { const tm = new C.Mesh(new C.PlaneGeometry(1.0, 1.9), new C.MeshBasicMaterial({ color: lin(0xeeeeea), side: C.DoubleSide })); tm.rotation.y = Math.PI / 2; tm.position.set(l * 0.085, 1.45, 8.0); g.add(tm);
      for (const a of [0.6, -0.6]) { const as = new C.Mesh(new C.PlaneGeometry(0.16, 1.5), new C.MeshBasicMaterial({ color: 0x111111, side: C.DoubleSide })); as.rotation.set(a, Math.PI / 2, 0, 'YXZ'); as.position.set(l * 0.09, 1.45, 8.0); g.add(as); } }
    return g;
  }
  // caza Hispano Aviación HA-1112-M1L «Buchón»: célula de Bf 109, morro profundo del Merlin, hélice de cuatro palas, cañones y cohetes bajo el ala
  function buchon() {
    const g = new C.Group(), azul = mat(0x5d7892, 'phong', { shininess: 30 }), panza = mat(0x9fb6c4), osc = mat(0x23262a), cristal = new C.MeshPhongMaterial({ color: lin(0xa9c8d4), shininess: 120, transparent: true, opacity: 0.55 });
    const som = o => { o.castShadow = true; return o; };
    const f1 = som(new C.Mesh(new C.CylinderGeometry(0.62, 0.52, 3.4, 14), azul)); f1.rotation.x = Math.PI / 2; f1.position.z = -1.9; g.add(f1);
    const f2 = som(new C.Mesh(new C.CylinderGeometry(0.62, 0.16, 5.4, 14), azul)); f2.rotation.x = -Math.PI / 2; f2.position.z = 2.5; g.add(f2);
    const barba = som(new C.Mesh(new C.SphereGeometry(0.5, 12, 8), azul)); barba.scale.set(0.95, 0.75, 3.1); barba.position.set(0, -0.42, -2.1); g.add(barba); // radiador y cárter del Merlin
    const esc = new C.Mesh(new C.CylinderGeometry(0.05, 0.05, 2.2, 6), osc); esc.rotation.x = Math.PI / 2; for (const l of [-1, 1]) { const e = esc.clone(); e.position.set(l * 0.6, 0.12, -2.2); g.add(e); }
    const buje = som(new C.Mesh(new C.ConeGeometry(0.42, 1.1, 12), osc)); buje.rotation.x = -Math.PI / 2; buje.position.z = -4.1; g.add(buje);
    const hel = new C.Group(); hel.position.z = -3.85; g.add(hel);
    for (let k = 0; k < 4; k++) { const pala = new C.Mesh(new C.BoxGeometry(0.2, 1.5, 0.05), osc); pala.position.y = 0.85; const br = new C.Group(); br.rotation.z = k * Math.PI / 2; br.add(pala); hel.add(br); }
    hel.add(new C.Mesh(new C.CircleGeometry(1.6, 20), new C.MeshBasicMaterial({ color: 0x222222, transparent: true, opacity: 0.15, side: C.DoubleSide, depthWrite: false })));
    g.userData.helices = [hel];
    const cab = new C.Mesh(new C.SphereGeometry(0.46, 12, 8), cristal); cab.scale.set(0.9, 0.85, 2.2); cab.position.set(0, 0.52, -0.35); g.add(cab);
    const marco = new C.Mesh(new C.BoxGeometry(0.86, 0.04, 0.05), osc); marco.position.set(0, 0.86, -0.75); g.add(marco);
    // ala baja trapezoidal con algo de diedro, cañones y cohetes
    const sh = new C.Shape(); sh.moveTo(0, -1.05); sh.lineTo(4.7, -0.55); sh.quadraticCurveTo(5.1, 0.1, 4.7, 0.5); sh.lineTo(0, 1.15); sh.lineTo(0, -1.05);
    const gAla = new C.ExtrudeGeometry(sh, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 }); gAla.translate(0, 0, -0.07); gAla.rotateX(Math.PI / 2);
    const she = new C.Shape(); she.moveTo(0, -0.5); she.lineTo(1.5, -0.3); she.quadraticCurveTo(1.7, 0.05, 1.5, 0.3); she.lineTo(0, 0.55); she.lineTo(0, -0.5);
    const gEst = new C.ExtrudeGeometry(she, { depth: 0.07, bevelEnabled: false }); gEst.rotateX(Math.PI / 2);
    for (const l of [-1, 1]) {
      const ala = som(new C.Mesh(gAla, azul)); ala.scale.x = l; ala.position.set(l * 0.35, -0.42, -0.9); ala.rotation.z = l * 0.11; g.add(ala);
      const est = som(new C.Mesh(gEst, azul)); est.scale.x = l; est.position.set(l * 0.1, 0.42, 4.45); g.add(est);
      const can = new C.Mesh(new C.CylinderGeometry(0.035, 0.035, 1.3, 6), osc); can.rotation.x = Math.PI / 2; can.position.set(l * 2.0, -0.2, -2.1); g.add(can);
      for (let k = 0; k < 4; k++) { const co = new C.Mesh(new C.CylinderGeometry(0.045, 0.045, 0.95, 6), mat(0x8a8f86)); co.rotation.x = Math.PI / 2; co.position.set(l * (2.6 + k * 0.42), -0.32 + (2.6 + k * 0.42) * 0.1, -0.9); co.name = 'cohete'; g.add(co); }
      const r = (rr, col, x, y, z, rx, ry) => { const c = new C.Mesh(new C.CircleGeometry(rr, 18), new C.MeshBasicMaterial({ color: lin(col), side: C.DoubleSide })); c.position.set(x, y, z); c.rotation.set(rx, ry, 0); g.add(c); };
      r(0.5, 0xc60b1e, l * 3.5, 0.06, -0.85, -Math.PI / 2, 0); r(0.33, 0xffc400, l * 3.5, 0.065, -0.85, -Math.PI / 2, 0); r(0.15, 0xc60b1e, l * 3.5, 0.07, -0.85, -Math.PI / 2, 0);
      r(0.36, 0xc60b1e, l * 0.6, 0.05, 1.5, 0, l * Math.PI / 2); r(0.24, 0xffc400, l * 0.61, 0.05, 1.5, 0, l * Math.PI / 2); r(0.11, 0xc60b1e, l * 0.62, 0.05, 1.5, 0, l * Math.PI / 2);
      const tm = new C.Mesh(new C.PlaneGeometry(0.7, 1.0), new C.MeshBasicMaterial({ color: lin(0xeeeeea), side: C.DoubleSide })); tm.rotation.y = Math.PI / 2; tm.position.set(l * 0.07, 1.0, 5.0); g.add(tm);
      for (const a of [0.6, -0.6]) { const as = new C.Mesh(new C.PlaneGeometry(0.1, 0.85), new C.MeshBasicMaterial({ color: 0x111111, side: C.DoubleSide })); as.rotation.set(a, Math.PI / 2, 0, 'YXZ'); as.position.set(l * 0.075, 1.0, 5.0); g.add(as); }
    }
    const sd = new C.Shape(); sd.moveTo(-0.9, 0); sd.quadraticCurveTo(-0.5, 1.4, 0.15, 1.45); sd.quadraticCurveTo(0.75, 1.4, 0.7, 0); sd.lineTo(-0.9, 0);
    const der = som(new C.Mesh(new C.ExtrudeGeometry(sd, { depth: 0.1, bevelEnabled: false }), azul)); der.rotation.y = -Math.PI / 2; der.position.set(0.05, 0.4, 4.7); g.add(der);
    // tren de aterrizaje (se oculta en vuelo)
    const tren = new C.Group(); g.add(tren); g.userData.tren = tren;
    for (const l of [-1, 1]) { const pata = new C.Mesh(new C.CylinderGeometry(0.05, 0.05, 1.25, 6), osc); pata.position.set(l * 1.0, -1.0, -1.1); pata.rotation.z = l * -0.12; tren.add(pata); const rueda = new C.Mesh(new C.CylinderGeometry(0.33, 0.33, 0.16, 12), osc); rueda.rotation.z = Math.PI / 2; rueda.position.set(l * 1.08, -1.6, -1.1); tren.add(rueda); }
    const rc = new C.Mesh(new C.CylinderGeometry(0.12, 0.12, 0.08, 8), osc); rc.rotation.z = Math.PI / 2; rc.position.set(0, -0.35, 4.6); tren.add(rc);
    return g;
  }
  // bomba de aviación con aletas (la punta mira a +z, para orientarla con lookAt)
  function bomba() {
    const g = new C.Group(), m = mat(0x3b4034, 'phong', { shininess: 30 }), a = mat(0xb8a23a);
    const c = new C.Mesh(new C.CylinderGeometry(0.26, 0.26, 1.3, 10), m); c.rotation.x = Math.PI / 2; g.add(c);
    const p = new C.Mesh(new C.SphereGeometry(0.26, 10, 8), m); p.scale.z = 1.7; p.position.z = 0.65; g.add(p);
    const cl = new C.Mesh(new C.ConeGeometry(0.26, 0.8, 10), m); cl.rotation.x = -Math.PI / 2; cl.position.z = -1.05; g.add(cl);
    for (let k = 0; k < 4; k++) { const al = new C.Mesh(new C.BoxGeometry(0.03, 0.62, 0.5), m); al.rotation.z = k * Math.PI / 4; al.position.z = -1.2; g.add(al); }
    const an = new C.Mesh(new C.CylinderGeometry(0.265, 0.265, 0.12, 10), a); an.rotation.x = Math.PI / 2; an.position.z = 0.35; g.add(an);
    return g;
  }

  // camino por las calles del plano (búsqueda en anchura sobre la rejilla), esquivando manzanas y casas: lo usa el jugador automático de pruebas
  function ruta(ax, az, bx, bz) {
    if (!MP) return [[bx, bz]]; const { c, x0, z0, nx, nz, alt } = MP, ci = (x) => Math.max(0, Math.min(nx - 1, Math.floor((x - x0) / c))), cj = (z) => Math.max(0, Math.min(nz - 1, Math.floor((z - z0) / c)));
    const blo = new Uint8Array(nx * nz); for (let k = 0; k < nx * nz; k++) if (alt[k] > 1.7) blo[k] = 1;
    for (const e of edificios) if (e.vida > 0 && !e.blanco) { const r = e.r * 0.85; for (let i = ci(e.x - r); i <= ci(e.x + r); i++) for (let j = cj(e.z - r); j <= cj(e.z + r); j++) blo[i * nz + j] = 1; }
    const cerca = (x, z) => { let i = ci(x), j = cj(z); if (!blo[i * nz + j]) return i * nz + j; for (let r = 1; r < 12; r++) for (let di = -r; di <= r; di++) for (let dj = -r; dj <= r; dj++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < nx && b < nz && !blo[a * nz + b]) return a * nz + b; } return i * nz + j; };
    const ini = cerca(ax, az), fin = cerca(bx, bz), prev = new Int32Array(nx * nz).fill(-1), cola = [fin]; prev[fin] = fin;
    for (let q = 0; q < cola.length && prev[ini] < 0; q++) { const k = cola[q], i = Math.floor(k / nz), j = k % nz; for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= nz) continue; const k2 = a * nz + b; if (blo[k2] || prev[k2] >= 0) continue; prev[k2] = k; cola.push(k2); } }
    if (prev[ini] < 0) return [[bx, bz]]; const out = []; for (let k = ini, n = 0; k !== fin && n < 4000; k = prev[k], n++) if (n % 2) out.push([x0 + (Math.floor(k / nz) + 0.5) * c, z0 + (k % nz + 0.5) * c]); out.push([bx, bz]); return out;
  }
  const altos = (x, z, r) => MP && MP.altos ? MP.altos.filter(q => Math.hypot(q.x - x, q.z - z) < r) : [];
  return { altos, ruta, build, height, piso, libreCerca, calle, aplasta, embiste, brecha, pathX, obstaculo, colisiona, coberturaCerca, soldado, avion, buchon, bomba, carro, jeep, camion, danar, blancosVivos, blancosDe, tex, rng, lin, mat, get refs() { return refs; } };
})();
