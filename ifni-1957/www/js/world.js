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
    let h = (fbm(x * 0.011 + 50, z * 0.011 + 50) - 0.5) * 2 * M.amp + (fbm(x * 0.05, z * 0.05) - 0.5) * M.amp * 0.22;
    const side = Math.abs(x);
    if (side > 110) h += (Math.min(side, 430) - 110) * (M.desierto ? 0.04 : 0.22); // las laderas dejan de subir lejos del valle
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
  function colisiona(p, r) {
    const l = grid.get(Math.floor(p.x / CELL) + ',' + Math.floor(p.z / CELL));
    if (!l) return;
    for (let n = 0; n < l.length; n++) {
      const c = l[n], dx = p.x - c.x, dz = p.z - c.z, m = c.r + r, d2 = dx * dx + dz * dz;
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
    TEX.revoco = TEX.suelo.clone(); TEX.revoco.needsUpdate = true; TEX.revoco.repeat.set(2, 1);
    TEX.hierba = canvasTex(64, 64, (g) => {
      for (let i = 0; i < 26; i++) {
        const x = 6 + Math.random() * 52, hgt = 22 + Math.random() * 38, inc = (Math.random() - 0.5) * 22, c = Math.random();
        g.strokeStyle = 'rgb(' + (150 + c * 70 | 0) + ',' + (130 + c * 55 | 0) + ',' + (70 + c * 30 | 0) + ')'; g.lineWidth = 1.2 + Math.random() * 1.4;
        g.beginPath(); g.moveTo(x, 64); g.quadraticCurveTo(x + inc * 0.3, 64 - hgt * 0.6, x + inc, 64 - hgt); g.stroke();
      }
    });
    TEX.hierba.generateMipmaps = false; TEX.hierba.minFilter = C.LinearFilter;
    TEX.madera = canvasTex(32, 256, (g, w, h) => {
      g.fillStyle = '#6b4526'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { g.strokeStyle = 'rgba(' + (40 + Math.random() * 40 | 0) + ',22,8,' + (0.2 + Math.random() * 0.3) + ')'; g.lineWidth = 0.5 + Math.random() * 1.5; const x = Math.random() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 4, h * 0.3, x - 4, h * 0.7, x + 2, h); g.stroke(); }
    });
    return TEX;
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
      const n = 0.72 + 0.5 * Math.abs(Math.sin(x * 4.1 + semilla) * Math.cos(y * 3.7 - semilla) + Math.sin(z * 5.3 + semilla * 2) * 0.5);
      p.setXYZ(i, x * n, y * n * 0.75, z * n);
    }
    g.computeVertexNormals(); return g;
  }
  function caja(w, h, d, material, x, y, z, ry, scn, bloquea) {
    const m = new C.Mesh(new C.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z); m.rotation.y = ry || 0; m.castShadow = true; m.receiveShadow = true;
    scn.add(m); if (bloquea) blockers.push(m); if (grupoEd) grupoEd.push(m);
    return m;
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
      for (let i = 1; i < e.p.length; i++) { e.p[i].visible = false; const k = blockers.indexOf(e.p[i]); if (k >= 0) blockers.splice(k, 1); }
      caidos.push({ x: e.x, y: base + 1, z: e.z, r: e.r, alto, blanco: !!e.blanco });
    }
    return caidos;
  }
  // blancos del campamento enemigo, grandes y visibles desde el aire: jaimas, depósitos y camiones
  function blancos(scn, f, face, R) {
    const lona = mat(0xd8cba6), lona2 = mat(0x8a7a5c), madera = mat(0x6b5236), bidon = mat(0x4b5a3a), osc = mat(0x23262a), verde = mat(0x5a5f3c);
    const cs = Math.cos(face), sn = Math.sin(face), P2 = (lx, lz) => [f.x + lx * cs + lz * sn, f.z - lx * sn + lz * cs];
    const pon = (x, z, r, vida) => { edificio(x, z, r, vida); edificios[edificios.length - 1].blanco = f; edificios[edificios.length - 1].alto = 3; addCircle(x, z, r * 0.7); };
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
  function bloqueInvisible(scn, w, h, d, x, y, z, ry) {
    const m = new C.Mesh(new C.BoxGeometry(w, h, d), mat(0x000000)); m.visible = false;
    m.position.set(x, y, z); m.rotation.y = ry; scn.add(m); m.updateMatrixWorld(); blockers.push(m);
  }

  // ---------- construcción del escenario ----------
  let refs = {};
  const piedras = [], sacosL = [];
  function build(m, scn) {
    M = m; seed = m.seed; edificios.length = 0; grupoEd = null; grid.clear(); blockers.length = 0; circulos.length = 0; piedras.length = 0; sacosL.length = 0;
    const T = tex(), R = rng(seed), noche = !!m.noche, des = !!m.desierto;
    const siroco = m.clima === 'siroco', tarde = m.clima === 'atardecer';
    const skyCol = noche ? 0x111a2c : siroco ? 0xd6b488 : tarde ? 0xf0b888 : des ? 0xe2d3b6 : 0xd3d6cc;
    scn.background = lin(skyCol);
    scn.fog = new C.Fog(lin(skyCol), noche ? 25 : siroco ? 14 : 70, noche ? 210 : siroco ? 150 : m.salto ? 400 : 520);

    // bóveda celeste
    const sg = new C.SphereGeometry(800, 32, 16), sc = [], top = new C.Color(noche ? 0x02040c : siroco ? 0xcaa878 : tarde ? 0x4f6596 : des ? 0x7fa3c2 : 0x5f8fbd), hor = new C.Color(skyCol), tc = new C.Color();
    for (let i = 0; i < sg.attributes.position.count; i++) { const y = sg.attributes.position.getY(i) / 800; tc.copy(hor).lerp(top, Math.min(1, Math.max(0, y * 2.4)) ** 0.8).convertSRGBToLinear(); sc.push(tc.r, tc.g, tc.b); }
    sg.setAttribute('color', new C.Float32BufferAttribute(sc, 3));
    scn.add(new C.Mesh(sg, new C.MeshBasicMaterial({ vertexColors: true, side: C.BackSide, fog: false, depthWrite: false })));
    const solDir = new C.Vector3(noche ? -0.4 : tarde ? 0.85 : 0.55, noche ? 0.55 : tarde ? 0.2 : 0.62, noche ? -0.7 : tarde ? -0.35 : 0.4).normalize();
    const astro = new C.Sprite(new C.SpriteMaterial({ map: noche ? T.humo : T.fogon, color: noche ? lin(0xdfe6ff) : lin(0xfff6e0), fog: false, depthWrite: false, transparent: true, blending: C.AdditiveBlending }));
    astro.scale.setScalar(noche ? 40 : 160); astro.position.copy(solDir).multiplyScalar(700); scn.add(astro);
    if (noche) {
      const sp = []; for (let i = 0; i < 900; i++) { const a = R() * Math.PI * 2, e = 0.1 + R() * 1.35; sp.push(Math.cos(a) * Math.cos(e) * 760, Math.sin(e) * 760, Math.sin(a) * Math.cos(e) * 760); }
      const g = new C.BufferGeometry(); g.setAttribute('position', new C.Float32BufferAttribute(sp, 3));
      scn.add(new C.Points(g, new C.PointsMaterial({ color: 0xdfe6ff, size: 1.4, sizeAttenuation: false, fog: false })));
    } else {
      for (let i = 0; i < 14; i++) {
        const nube = new C.Sprite(new C.SpriteMaterial({ map: T.humo, color: lin(0xffffff), opacity: 0.35 + R() * 0.3, fog: false, depthWrite: false, transparent: true }));
        const a = R() * 6.28, r = 250 + R() * 350; nube.position.set(Math.cos(a) * r, 150 + R() * 90, Math.sin(a) * r); nube.scale.set(120 + R() * 140, 30 + R() * 30, 1); scn.add(nube);
      }
    }
    // sierras lejanas en capas (perspectiva aérea)
    sierra(scn, 760, des ? 25 : 70, noche ? 0x1c2436 : des ? 0xc9b48f : 0x9c8f80, hor, 1.3);
    sierra(scn, 900, des ? 40 : 120, noche ? 0x161d2c : des ? 0xd4c4a4 : 0xb3ad9f, hor, 4.7);

    // luces
    const hemi = new C.HemisphereLight(lin(noche ? 0x6a7fae : 0xfff1dc), lin(noche ? 0x1a1820 : 0x7a5838), noche ? 0.75 : 1.05);
    scn.add(hemi);
    const sun = new C.DirectionalLight(lin(noche ? 0xb0c4ee : tarde ? 0xffa868 : siroco ? 0xffd9a8 : 0xffeccc), noche ? 0.55 : siroco ? 1.5 : tarde ? 2.0 : 2.4);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sh = sun.shadow.camera; sh.left = -50; sh.right = 50; sh.top = 50; sh.bottom = -50; sh.near = 1; sh.far = 300; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
    scn.add(sun); scn.add(sun.target);
    const flare = new C.PointLight(lin(0xfff1c8), 0, 300, 1.6); scn.add(flare);

    // terreno con color por vértice + textura de detalle
    const S = 640, N = 200, g = new C.PlaneGeometry(S, S, N, N); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3), cc = new C.Color(), tmp = new C.Color();
    const base = des ? new C.Color(0xd9b07a) : new C.Color(0xb88b5a);
    const roca = new C.Color(0x8a6450), roca2 = new C.Color(0x7d7368), matorral = new C.Color(0x7d7a4a), pista = new C.Color(0xd2b48a), arenaM = new C.Color(0xa69276), sombraC = new C.Color(0x8d6a45);
    const pinta = (x, z, y, col, i) => {
      const s = pendiente(x, z), n = fbm(x * 0.09, z * 0.09), n2 = fbm(x * 0.02 + 7, z * 0.02 - 3);
      cc.copy(base).lerp(sombraC, n2 * 0.5).multiplyScalar(0.88 + 0.24 * n);
      if (!des) {
        if (s > 0.3) cc.lerp(n > 0.5 ? roca : roca2, Math.min(1, (s - 0.3) * 2.4));
        if (fbm(x * 0.035 + 9, z * 0.035) > 0.58) cc.lerp(matorral, 0.4);
        const dp = Math.abs(x - pathX(z)); if (dp < 3.5) cc.lerp(pista, 0.6 * (1 - dp / 3.5));
      } else {
        cc.lerp(tmp.setHex(0xead1a2), Math.max(0, Math.min(1, y * 0.15))); // crestas de duna más claras
        if (s > 0.25) cc.lerp(tmp.setHex(0xb88d5e), Math.min(0.6, (s - 0.25) * 2));
      }
      if (m.mar && y < 0.4) cc.lerp(arenaM, 0.7);
      if (noche) cc.multiplyScalar(0.9);
      cc.convertSRGBToLinear();
      col[i * 3] = cc.r; col[i * 3 + 1] = cc.g; col[i * 3 + 2] = cc.b;
    };
    for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), z = pos.getZ(i), y = height(x, z); pos.setY(i, y); pinta(x, z, y, col, i); }
    g.setAttribute('color', new C.BufferAttribute(col, 3)); g.computeVertexNormals();
    const terr = new C.Mesh(g, new C.MeshLambertMaterial({ vertexColors: true, map: T.suelo })); terr.receiveShadow = true; scn.add(terr);
    { // terreno lejano: el mismo relieve y los mismos colores siguen mucho más allá de la zona de combate, para que desde el aire no se vea el borde
      const S2 = 2400, N2 = 120, g2 = new C.PlaneGeometry(S2, S2, N2, N2); g2.rotateX(-Math.PI / 2);
      const p2 = g2.attributes.position, c2 = new Float32Array(p2.count * 3), uv = g2.attributes.uv;
      for (let i = 0; i < p2.count; i++) {
        const x = p2.getX(i), z = p2.getZ(i), y = height(x, z);
        p2.setY(i, Math.abs(x) < 318 && Math.abs(z) < 318 ? y - 4 : y); pinta(x, z, y, c2, i);
        uv.setXY(i, uv.getX(i) * S2 / S, uv.getY(i) * S2 / S);
      }
      g2.setAttribute('color', new C.BufferAttribute(c2, 3)); g2.computeVertexNormals();
      const lejos = new C.Mesh(g2, new C.MeshLambertMaterial({ vertexColors: true, map: T.suelo })); lejos.receiveShadow = false; scn.add(lejos);
      // fondo por si queda alguna rendija entre las dos mallas
      const ll = new C.Mesh(new C.PlaneGeometry(2600, 2600), new C.MeshLambertMaterial({ color: lin(noche ? 0x3a3a3c : des ? 0xcdb58a : 0xa89474) }));
      ll.rotation.x = -Math.PI / 2; ll.position.y = -9; scn.add(ll);
      // rocas y matas dispersas fuera de la zona de combate
      const Rf = rng(seed + 91), rocasF = [], matasF = [];
      for (let i = 0; i < 520; i++) {
        const a = Rf() * 6.283, r = 330 + Rf() * 620, x = Math.cos(a) * r * (Rf() < 0.5 ? 1 : 0.8), z = Math.sin(a) * r; if (Math.abs(x) < 322 && Math.abs(z) < 322) continue;
        const y = height(x, z); if (m.mar && y < 0) continue; const s = 0.8 + Rf() * 2.6;
        if (Rf() < 0.55) rocasF.push(mtx(x, y + s * 0.2, z, Rf() * 0.4, Rf() * 6, Rf() * 0.4, s * 1.3, s * 0.8, s * 1.2));
        else matasF.push(mtx(x, y + s * 0.35, z, Rf(), Rf() * 6, Rf(), s * 1.2, s * 0.7, s * 1.2));
      }
      instancias(scn, geoRoca(5.1), mat(des ? 0xa8875e : 0x8a7260, null, { flatShading: true }), rocasF, false, false);
      instancias(scn, geoRoca(2.2, 1), mat(des ? 0x8a8552 : 0x5d6638, null, { flatShading: true }), matasF, false, false);
    }
    if (m.mar) { const w = new C.Mesh(new C.PlaneGeometry(2600, 1000), new C.MeshPhongMaterial({ color: lin(noche ? 0x16303e : 0x2c6378), shininess: 80, specular: lin(0x99aabb), transparent: true, opacity: 0.94 })); w.rotation.x = -Math.PI / 2; w.position.set(0, -1.1, 730); scn.add(w); }

    // zonas libres
    const libres = m.fases.map(f => [f.x, f.z, f.poblado ? 36 : m.caza && f.tipo === 'take' ? 66 : 16]).concat([[m.inicio[0], m.inicio[1], 10]]);
    if (m.fuerte) libres.push([m.fuerte[0], m.fuerte[1], 26]);
    const libre = (x, z, r) => libres.every(l => (x - l[0]) ** 2 + (z - l[1]) ** 2 > (l[2] - (r || 0)) ** 2) && Math.abs(x - pathX(z)) > 4.5;
    const punto = (r) => { for (let t = 0; t < 20; t++) { const x = (R() - 0.5) * 300, z = 268 - R() * 540; if (libre(x, z, r)) return [x, z]; } return null; };

    // rocas (3 formas, 2 tonos)
    const rocasGeo = [geoRoca(1.3), geoRoca(4.1), geoRoca(7.7)];
    const rocaMat = [mat(des ? 0xa8875e : 0x8e6e58, null, { flatShading: true }), mat(des ? 0x9a7f5d : 0x84796c, null, { flatShading: true })];
    const listas = [[], [], [], [], [], []];
    for (let i = 0; i < (des ? 130 : 420); i++) {
      const p = punto(); if (!p) continue; const [x, z] = p;
      const s = R() < 0.14 ? 1.3 + R() * 1.6 : 0.2 + R() * 0.75;
      listas[(i % 3) + 3 * (R() < 0.5 ? 0 : 1)].push(mtx(x, height(x, z) + s * 0.15, z, R() * 0.4, R() * 6, R() * 0.4, s * (0.9 + R() * 0.5), s * (0.7 + R() * 0.5), s * (0.9 + R() * 0.5)));
      if (s > 0.9) addCircle(x, z, s * 0.95);
    }
    listas.forEach((l, i) => instancias(scn, rocasGeo[i % 3], rocaMat[i < 3 ? 0 : 1], l, true, true));

    // hierba seca (esparto)
    const gH = new C.BufferGeometry();
    gH.setAttribute('position', new C.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0, 0, 0, -0.5, 0, 0, 0.5, 0, 1, 0.5, 0, 1, -0.5], 3));
    gH.setAttribute('uv', new C.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1], 2));
    gH.setAttribute('normal', new C.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
    gH.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    const hierba = [];
    for (let i = 0; i < (des ? 900 : 4200); i++) {
      const x = (R() - 0.5) * 300, z = 268 - R() * 540; if (pendiente(x, z) > 0.55) continue;
      const s = 0.4 + R() * 0.6; hierba.push(mtx(x, height(x, z) - 0.03, z, 0, R() * 6, 0, s * 1.2, s, s * 1.2));
    }
    const ih = instancias(scn, gH, new C.MeshLambertMaterial({ map: T.hierba, alphaTest: 0.5, side: C.DoubleSide, color: lin(des ? 0xe8d29a : 0xf0dca8) }), hierba, false, false); if (ih) ih.receiveShadow = false;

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
      instancias(scn, new C.SphereGeometry(1, 9, 6), mat(0x6f8149), pads, true, false);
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
        for (let q = 0; q < 4; q++) cr.push(mtx(x + (R() - 0.5) * 2.2 * s, y0 + (1.9 + R() * 0.8) * s, z + (R() - 0.5) * 2.2 * s, R(), R() * 6, R(), (1.1 + R() * 0.8) * s, (0.6 + R() * 0.4) * s, (1.1 + R() * 0.8) * s));
        addCircle(x, z, 0.35);
      }
      instancias(scn, new C.CylinderGeometry(0.12, 0.2, 1.7, 6), mat(0x584330), tr, true, true);
      instancias(scn, geoRoca(2.2, 1), mat(0x515c35, null, { flatShading: true }), cr, true, false);
    } else {
      const mt = [];
      for (let i = 0; i < 80; i++) { const p = punto(); if (!p) continue; const [x, z] = p, s = 0.5 + R() * 0.9; mt.push(mtx(x, height(x, z) + s * 0.3, z, R(), R() * 6, R(), s * 1.4, s * 0.7, s * 1.4)); }
      instancias(scn, geoRoca(3.3, 1), mat(0x7f7d4c, null, { flatShading: true }), mt, true, false);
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
        for (let q = 0; q < 11; q++) { const a = q / 11 * 6.28 + R() * 0.3, cae = 0.35 + R() * 0.55; hojas.push(mtxY(cx + Math.sin(a) * 1.25 * Math.cos(cae), y0 + alto + 0.25 - Math.sin(cae) * 1.1, cz + Math.cos(a) * 1.25 * Math.cos(cae), cae, a, 0, 0.42, 0.05, 2.7)); }
        addCircle(x, z, 0.4);
      }
      instancias(scn, new C.CylinderGeometry(0.2, 0.24, 1, 7), mat(0x6e5a41), troncos, true, true);
      const gHoja = new C.SphereGeometry(0.5, 5, 6);
      instancias(scn, gHoja, mat(noche ? 0x39472b : 0x5d7036), hojas, true, false);
    }

    // casas encaladas de Sidi Ifni (estilo colonial, carpintería azul)
    if (m.mar) {
      const encalado = new C.MeshLambertMaterial({ color: lin(0xf1ece0), map: T.revoco }), azul = mat(0x2d5a80);
      for (let i = 0; i < 16; i++) {
        const x = -70 + i * 9 + (R() - 0.5) * 3; if (Math.abs(x) < 7) continue;
        const z = 222 + R() * 14, w = 5 + R() * 4, h = 3 + R() * 3, dd = 5 + R() * 3, y = height(x, z);
        caja(w, h + 2, dd, encalado, x, y + h / 2 - 1, z, 0, scn, true);
        caja(w + 0.3, 0.4, dd + 0.3, encalado, x, y + h + 0.2, z, 0, scn, false);
        caja(1, 2, 0.12, azul, x - w * 0.2, y + 1, z - dd / 2 - 0.03, 0, scn, false);
        caja(0.8, 0.9, 0.12, azul, x + w * 0.25, y + h * 0.6, z - dd / 2 - 0.03, 0, scn, false);
        addCircle(x, z, Math.max(w, dd) * 0.55);
      }
    }

    // posiciones: parapetos de piedra seca, sacos terreros, cobertura de emboscadas
    m.fases.forEach((f, i) => {
      const prev = i === 0 ? { x: m.inicio[0], z: m.inicio[1] } : m.fases[i - 1];
      if (f.tipo === 'take' && m.caza) blancos(scn, f, Math.atan2(prev.x - f.x, prev.z - f.z), R);
      if (f.tipo === 'take') f._spots = (f.poblado ? poblado : ({ rocas, morabito, aldea, trinchera })[f.pos] || parapeto)(scn, f, Math.atan2(prev.x - f.x, prev.z - f.z), R);
      else if (f.tipo === 'hold') sacos(scn, f, R);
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
    instancias(scn, new C.DodecahedronGeometry(1, 0), mat(des ? 0xa68b67 : 0x8f7f6a, null, { flatShading: true }), piedras, true, false);
    instancias(scn, new C.SphereGeometry(1, 8, 5), mat(0xb39a6c), sacosL, true, false);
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
      caja(14, 4, 8, new C.MeshLambertMaterial({ color: lin(0xcfc6ad), map: T.revoco }), P.x + 26, height(P.x + 26, P.z0 + 6) + 1.5, P.z0 + 6, 0, scn, false);
    }
    refs = { sun, hemi, flare, terr, solDir, pistaY };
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
    caja(4.2, 3, 3.2, new C.MeshLambertMaterial({ color: lin(0x8a7660), map: tex().revoco }), cx, y + 0.9, cz, face, scn, true);
    caja(4.8, 0.22, 3.8, mat(0x4f3f2c), cx, y + 2.45, cz, face, scn, false);
    caja(1, 1.6, 0.1, mat(0x1d1710), cx + Math.sin(face) * 1.62, y + 0.8, cz + Math.cos(face) * 1.62, face, scn, false);
    edificio(cx, cz, 2.6, 2);
    addCircle(cx, cz, 2.2);
    for (let i = 0; i < 4; i++) { const a = face + (i - 1.5) * 0.6; spots.push({ x: f.x + Math.sin(a) * 5.5, z: f.z + Math.cos(a) * 5.5, yaw: a + Math.PI, muro: false }); }
    return spots;
  }
  // poblado fortificado de adobe: tapia exterior con brecha, torres, casas y una alcazaba al fondo
  function poblado(scn, f, face, R) {
    const spots = [], adobe = new C.MeshLambertMaterial({ color: lin(0xb48a5e), map: tex().revoco }), adobe2 = new C.MeshLambertMaterial({ color: lin(0xa67c52), map: tex().revoco }), oscuro = mat(0x1d1710), viga = mat(0x4f3f2c);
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
      caja(wd + 0.4, 0.25, dp + 0.4, viga, x, y + h + 0.05, z, face, scn, false);
      caja(0.9, 1.7, 0.1, oscuro, x + sn * (dp / 2 + 0.02), y + 0.85, z + cs * (dp / 2 + 0.02), face, scn, false);
      caja(0.5, 0.5, 0.1, oscuro, x + sn * (dp / 2 + 0.02) + cs * wd * 0.3, y + h * 0.65, z + cs * (dp / 2 + 0.02) - sn * wd * 0.3, face, scn, false);
      (f._casas = f._casas || []).push({ x, z, px: x + sn * (dp / 2 + 1.7), pz: z + cs * (dp / 2 + 1.7), alto: h });
      edificio(x, z, Math.max(wd, dp) * 0.6, 2);
      addCircle(x, z, Math.max(wd, dp) * 0.6);
      spots.push({ x: x + cs * (wd / 2 + 1), z: z - sn * (wd / 2 + 1), yaw: face + Math.PI, muro: false });
    });
    // alcazaba al fondo, con dos torres
    const ax = f.x - sn * 14, az = f.z - cs * 14, ay = height(ax, az);
    grupoEd = []; caja(13, 6.5, 8, adobe, ax, ay + 2.2, az, face, scn, true); caja(13.6, 0.5, 8.6, adobe2, ax, ay + 5.6, az, face, scn, false); caja(1.6, 2.6, 0.1, oscuro, ax + sn * 4.03, ay + 1.3, az + cs * 4.03, face, scn, false); edificio(ax, az, 6, 4);
    for (const s of [-1, 1]) { const tx = ax + cs * s * 6.5, tz = az - sn * s * 6.5; grupoEd = []; caja(3.6, 10, 3.6, adobe2, tx, ay + 4, tz, face, scn, true); caja(4.1, 0.5, 4.1, adobe, tx, ay + 9.2, tz, face, scn, false); edificio(tx, tz, 2.5, 2); addCircle(tx, tz, 2.5); }
    addCircle(ax, az, 6);
    for (let i = 0; i < 4; i++) { const a = face + (i - 1.5) * 0.5; spots.push({ x: f.x + Math.sin(a) * 7, z: f.z + Math.cos(a) * 7, yaw: a + Math.PI, muro: false }); }
    return spots;
  }
  // --- otras posiciones enemigas, para que cada asalto sea distinto ---
  // cresta de peñascos: los defensores tiran asomándose por los lados de las rocas
  function rocas(scn, f, face, R) {
    const spots = [], m1 = mat(0x857261, null, { flatShading: true }), m2 = mat(0x7a6f62, null, { flatShading: true });
    for (let k = 0; k < 9; k++) {
      const a = face - 1.25 + k * 0.31 + (R() - 0.5) * 0.1, rr = 9 + (R() - 0.5) * 4, x = f.x + Math.sin(a) * rr, z = f.z + Math.cos(a) * rr, s = 1.5 + R() * 1.1;
      const r = new C.Mesh(geoRoca(1.3 + k), k % 2 ? m1 : m2); r.position.set(x, height(x, z) + s * 0.35, z); r.rotation.set(R(), R() * 6, R()); r.scale.set(s * 1.3, s * 1.15, s); r.castShadow = r.receiveShadow = true; scn.add(r); r.updateMatrixWorld(); blockers.push(r); addCircle(x, z, s * 1.05);
      const lado = k % 2 ? 1 : -1; spots.push({ x: x - Math.sin(a) * 1.2 + Math.cos(a) * lado * (s + 0.7), z: z - Math.cos(a) * 1.2 - Math.sin(a) * lado * (s + 0.7), yaw: a + Math.PI, muro: false });
    }
    for (let i = 0; i < 3; i++) { const a = face + (i - 1) * 0.7; spots.push({ x: f.x + Math.sin(a) * 4, z: f.z + Math.cos(a) * 4, yaw: a + Math.PI, muro: false }); }
    return spots;
  }
  // morabito: santuario encalado con cúpula, rodeado de una cerca de piedra
  function morabito(scn, f, face, R) {
    const spots = [], cal = new C.MeshLambertMaterial({ color: lin(0xefe9da), map: tex().revoco }), y = height(f.x, f.z);
    grupoEd = [];
    caja(4.6, 4.2, 4.6, cal, f.x, y + 1.3, f.z, face, scn, true);
    const cup = new C.Mesh(new C.SphereGeometry(2.2, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), cal); cup.position.set(f.x, y + 3.4, f.z); cup.castShadow = true; scn.add(cup); grupoEd.push(cup);
    caja(1, 1.9, 0.1, mat(0x2f4f3a), f.x + Math.sin(face) * 2.33, y + 0.95, f.z + Math.cos(face) * 2.33, face, scn, false);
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
    const spots = [], ad = new C.MeshLambertMaterial({ color: lin(0xb48a5e), map: tex().revoco }), ad2 = new C.MeshLambertMaterial({ color: lin(0xa67c52), map: tex().revoco }), viga = mat(0x4f3f2c), osc = mat(0x1d1710);
    const cs = Math.cos(face), sn = Math.sin(face), P2 = (lx, lz) => [f.x + lx * cs + lz * sn, f.z - lx * sn + lz * cs];
    [[-9, 5, 5, 4.5], [8, 6, 5.5, 4], [-6, -6, 4.5, 5], [7, -5, 5, 5]].forEach(([lx, lz, wd, dp], i) => {
      const [x, z] = P2(lx, lz), y = height(x, z), h = 2.7 + R();
      grupoEd = [];
      caja(wd, h + 1.5, dp, i % 2 ? ad : ad2, x, y + h / 2 - 0.75, z, face, scn, true); caja(wd + 0.4, 0.22, dp + 0.4, viga, x, y + h + 0.05, z, face, scn, false);
      caja(0.9, 1.7, 0.1, osc, x + sn * (dp / 2 + 0.02), y + 0.85, z + cs * (dp / 2 + 0.02), face, scn, false);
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
    const cal = new C.MeshLambertMaterial({ color: lin(0xece5d3), map: tex().revoco }), zocalo = mat(0xa8957a), almenas = [];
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
      const h = team === 'L' ? (av ? Humanos.legionarioDe(av) : Humanos.legionario(k)) : Humanos.enemigo(k), B = h.B, g = h.g; g.rotation.order = 'YXZ';
      const arma = new C.Group(); g.add(arma);
      const madera = mat(0x6a4426), hierro = mat(0x2a2a2a, 'phong', { shininess: 40 }), Gm = geo();
      const pz = (m, x, y, z, sx, sy, sz) => { const o = new C.Mesh(Gm.caja, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; arma.add(o); };
      pz(madera, 0, 0, 0.02, 0.045, 0.06, 0.66); pz(madera, 0, -0.035, 0.4, 0.045, 0.1, 0.2); pz(madera, 0, -0.05, 0.52, 0.048, 0.125, 0.1);
      const cil = (m, r, l, y, z) => { const o = new C.Mesh(Gm.canon || (Gm.canon = new C.CylinderGeometry(1, 1, 1, 7).rotateX(Math.PI / 2)), m); o.position.set(0, y, z); o.scale.set(r, r, l); o.castShadow = true; arma.add(o); };
      cil(hierro, 0.012, 0.62, 0.03, -0.46); cil(hierro, 0.02, 0.2, 0.035, 0.1); pz(hierro, 0.035, 0.04, 0.12, 0.05, 0.012, 0.012); pz(hierro, 0, 0.05, -0.74, 0.006, 0.025, 0.012); pz(hierro, 0, -0.045, 0.12, 0.012, 0.05, 0.1);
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

  // carro ligero M-24 Chaffee: barcaza, torre giratoria y cañón de 75 mm
  function carro() {
    const g = new C.Group(), verde = mat(0x5b6040), oscuro = mat(0x2a2b26), goma = mat(0x1c1c1a), acero = mat(0x3a3d36, 'phong', { shininess: 30 });
    const caj = (w, h, d, m, x, y, z, p, rx) => { const o = new C.Mesh(new C.BoxGeometry(w, h, d), m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; o.castShadow = o.receiveShadow = true; p.add(o); return o; };
    const barcaza = new C.Group(); g.add(barcaza);
    caj(2.3, 0.75, 5.0, verde, 0, 1.15, 0.1, barcaza);
    caj(2.3, 0.6, 1.5, verde, 0, 0.98, -2.55, barcaza, -0.55);
    caj(2.2, 0.5, 1.0, verde, 0, 0.9, 2.75, barcaza, 0.5);
    caj(2.9, 0.08, 5.3, verde, 0, 1.36, 0.1, barcaza);
    for (const lado of [-1, 1]) {
      caj(0.48, 0.7, 5.5, oscuro, lado * 1.22, 0.55, 0.05, barcaza);
      for (let i = 0; i < 5; i++) { const r = new C.Mesh(new C.CylinderGeometry(0.34, 0.34, 0.5, 12), goma); r.rotation.z = Math.PI / 2; r.position.set(lado * 1.24, 0.36, -1.95 + i * 0.98); r.castShadow = true; barcaza.add(r); const t = new C.Mesh(new C.CylinderGeometry(0.15, 0.15, 0.53, 8), acero); t.rotation.z = Math.PI / 2; t.position.copy(r.position); barcaza.add(t); }
      for (const z of [-2.75, 2.75]) { const r = new C.Mesh(new C.CylinderGeometry(0.3, 0.3, 0.5, 10), acero); r.rotation.z = Math.PI / 2; r.position.set(lado * 1.24, 0.72, z); barcaza.add(r); }
      caj(0.14, 0.14, 0.14, mat(0xe9e2c8), lado * 0.8, 1.33, -2.75, barcaza);
    }
    caj(0.5, 0.35, 0.7, oscuro, -0.7, 1.55, 2.2, barcaza); caj(0.5, 0.35, 0.7, oscuro, 0.7, 1.55, 2.2, barcaza);
    const torre = new C.Group(); torre.position.set(0, 1.55, -0.35); g.add(torre);
    const cuerpo = new C.Mesh(new C.CylinderGeometry(0.98, 1.12, 0.72, 10), verde); cuerpo.position.y = 0.36; cuerpo.scale.z = 1.25; cuerpo.castShadow = true; torre.add(cuerpo);
    caj(1.5, 0.6, 0.9, verde, 0, 0.36, 1.45, torre);
    const cup = new C.Mesh(new C.CylinderGeometry(0.34, 0.38, 0.22, 10), verde); cup.position.set(0.42, 0.83, 0.3); torre.add(cup);
    const cunaG = new C.Group(); cunaG.position.set(0, 0.4, -1.15); torre.add(cunaG);
    caj(0.75, 0.6, 0.5, verde, 0, 0, 0, cunaG);
    const tubo = new C.Mesh(new C.CylinderGeometry(0.058, 0.07, 2.7, 10), acero); tubo.rotation.x = Math.PI / 2; tubo.position.z = -1.55; tubo.castShadow = true; cunaG.add(tubo);
    const coax = new C.Mesh(new C.CylinderGeometry(0.02, 0.02, 0.5, 6), oscuro); coax.rotation.x = Math.PI / 2; coax.position.set(0.24, 0.02, -0.4); cunaG.add(coax);
    const am = new C.Mesh(new C.CylinderGeometry(0.025, 0.025, 1.2, 6), oscuro); am.rotation.x = Math.PI / 2; am.position.set(-0.3, 1.05, 0.5); torre.add(am);
    const ant = new C.Mesh(new C.CylinderGeometry(0.008, 0.012, 2.4, 4), oscuro); ant.position.set(-0.6, 1.9, 1.5); torre.add(ant);
    return { g, barcaza, torre, cuna: cunaG, boca: new C.Vector3(0, 0, -2.95) };
  }

  // jeep Willys con ametralladora en afuste: conductor al volante y sirviente de pie
  function jeep() {
    const g = new C.Group(), verde = mat(0x5a5f3f), oscuro = mat(0x2a2b26), goma = mat(0x1c1c1a), lona = mat(0x7d7656), caqui = mat(0x8a8355), piel = mat(0xc99a74), gorro = mat(0x4d5a36), cristal = mat(0x9fb3bb, 'phong', { shininess: 90, transparent: true, opacity: 0.45 });
    const caj = (w, h, d, m, x, y, z, p, rx) => { const o = new C.Mesh(new C.BoxGeometry(w, h, d), m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; o.castShadow = o.receiveShadow = true; (p || g).add(o); return o; };
    caj(1.5, 0.22, 3.3, verde, 0, 0.62, 0);                       // bastidor
    caj(1.4, 0.42, 1.05, verde, 0, 0.94, -1.1);                    // capó
    caj(1.5, 0.5, 0.08, verde, 0, 0.98, -1.66); caj(0.9, 0.3, 0.04, oscuro, 0, 0.98, -1.71); // calandra
    for (const l of [-1, 1]) { caj(0.07, 0.5, 1.95, verde, l * 0.74, 0.98, 0.62); caj(0.36, 0.08, 0.8, verde, l * 0.86, 0.82, -1.15); const f = new C.Mesh(new C.SphereGeometry(0.09, 8, 6), mat(0xe9e2c8)); f.position.set(l * 0.5, 1.05, -1.7); g.add(f); }
    caj(1.5, 0.5, 0.07, verde, 0, 0.98, 1.62);                     // portón
    caj(1.36, 0.08, 0.45, lona, 0, 0.98, 0.05); caj(1.36, 0.42, 0.08, lona, 0, 1.2, 0.3); // asientos
    caj(1.42, 0.5, 0.04, cristal, 0, 1.45, -0.55, g, -0.2); caj(1.5, 0.05, 0.05, verde, 0, 1.7, -0.6); for (const l of [-1, 1]) caj(0.05, 0.55, 0.05, verde, l * 0.73, 1.45, -0.56, g, -0.2);
    for (const l of [-1, 1]) for (const z of [-1.1, 1.05]) { const r = new C.Mesh(new C.CylinderGeometry(0.4, 0.4, 0.26, 12), goma); r.rotation.z = Math.PI / 2; r.position.set(l * 0.78, 0.4, z); r.castShadow = true; g.add(r); const t = new C.Mesh(new C.CylinderGeometry(0.17, 0.17, 0.28, 8), verde); t.rotation.z = Math.PI / 2; t.position.copy(r.position); g.add(t); }
    { const r = new C.Mesh(new C.CylinderGeometry(0.4, 0.4, 0.24, 12), goma); r.rotation.x = Math.PI / 2; r.position.set(0, 1.0, 1.8); g.add(r); }
    const vol = new C.Mesh(new C.TorusGeometry(0.17, 0.02, 5, 12), oscuro); vol.position.set(-0.36, 1.32, -0.28); vol.rotation.x = -0.9; g.add(vol);
    const figura = (p, x, y, z, alto) => { const f = new C.Group(); caj(0.46, alto, 0.28, caqui, 0, alto / 2, 0, f); for (const l of [-1, 1]) caj(0.13, 0.5, 0.42, caqui, l * 0.3, alto - 0.18, -0.2, f, -0.5); const c = new C.Mesh(new C.SphereGeometry(0.13, 8, 6), piel); c.position.y = alto + 0.15; c.castShadow = true; f.add(c); caj(0.24, 0.1, 0.28, gorro, 0, alto + 0.28, 0, f); f.position.set(x, y, z); p.add(f); return f; };
    figura(g, -0.36, 1.02, 0.1, 0.6);                               // conductor
    const torre = new C.Group(); torre.position.set(0, 0.74, 1.0); g.add(torre);
    const poste = new C.Mesh(new C.CylinderGeometry(0.035, 0.05, 1.05, 6), oscuro); poste.position.y = 0.52; torre.add(poste);
    figura(torre, 0, 0, 0.42, 1.25);                                // sirviente de la ametralladora
    const cunaG = new C.Group(); cunaG.position.set(0, 1.1, 0); torre.add(cunaG);
    caj(0.1, 0.13, 0.5, oscuro, 0, 0, -0.05, cunaG); caj(0.2, 0.14, 0.24, verde, -0.16, -0.04, -0.05, cunaG);
    const tubo = new C.Mesh(new C.CylinderGeometry(0.022, 0.026, 0.95, 8), oscuro); tubo.rotation.x = Math.PI / 2; tubo.position.z = -0.72; cunaG.add(tubo);
    return { g, torre, cuna: cunaG, boca: new C.Vector3(0, 0, -1.25), jeep: true };
  }

  // camión militar de la columna: cabina, capó y caja con toldo
  function camion() {
    const g = new C.Group(), verde = mat(0x565b3e), lona = mat(0x7d7656), goma = mat(0x1c1c1a), cristal = mat(0x9fb3bb, 'phong', { shininess: 90 });
    const cj = (w, h, d, m, x, y, z) => { const o = new C.Mesh(new C.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
    cj(2.1, 0.25, 6.2, verde, 0, 0.95, 0); cj(1.9, 0.75, 1.5, verde, 0, 1.45, -2.4); cj(2.0, 1.3, 1.3, verde, 0, 1.7, -1.05); cj(1.8, 0.5, 0.05, cristal, 0, 2.0, -1.72);
    cj(2.2, 0.7, 3.5, verde, 0, 1.4, 1.35); const t = new C.Mesh(new C.CylinderGeometry(1.1, 1.1, 3.5, 10, 1, false, 0, Math.PI), lona); t.rotation.set(Math.PI / 2, Math.PI / 2, 0); t.position.set(0, 1.75, 1.35); t.scale.z = 1.25; t.castShadow = true; g.add(t);
    for (const x of [-1, 1]) for (const z of [-2.3, 0.9, 2.2]) { const r = new C.Mesh(new C.CylinderGeometry(0.48, 0.48, 0.32, 12), goma); r.rotation.z = Math.PI / 2; r.position.set(x * 1.0, 0.48, z); r.castShadow = true; g.add(r); }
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

  return { build, height, pathX, obstaculo, colisiona, coberturaCerca, soldado, avion, buchon, bomba, carro, jeep, camion, danar, blancosVivos, blancosDe, tex, rng, lin, mat, get refs() { return refs; } };
})();
