// Modelos humanos esculpidos (tools/gen_humanos.py): carga, colores por material y montaje con esqueleto.
const Humanos = (() => {
  const C = THREE, lin = h => new C.Color(h).convertSRGBToLinear();
  let man = null, bin = null, listo = false, promesa = null;
  const geos = {};
  // materiales del generador: 0 piel 1 camisa 2 pantalón 3 cuero 4 bota 5 polaina 6 pelo 7 labio 8 ojo 9 iris 10 metal
  // 11 tela del gorrillo 12 borla 13 casco 14 turbante 15 chilaba 16 pupila
  const BASE = [0xc8956c, 0x7f8256, 0x6c6e48, 0x4e351f, 0x1e1914, 0xa59c78, 0x1c1612, 0xa86a5c, 0xe8e2d6, 0x4a2e1a, 0xb8962e, 0x3c4a33, 0xb3261e, 0x535a3e, 0xe8e0cc, 0x8d7b62, 0x0a0806, 0xd8ccb0, 0x6b6a52, 0xa32020];
  const PIEL = [0xe0b08a, 0xc8956c, 0xa87650, 0x7a5232];
  const PELO = [0x1c1612, 0x4a3324, 0x8a6a3a, 0x9c9a94];
  const UNIFORME = { caqui: [0x8a8058, 0x766e4c, 0x5a3f25], verde: [0x4f5c3c, 0x434f33, 0x3a2a1a], gala: [0x4f5c3c, 0x434f33, 0xf2f0e8] };

  function cargar() {
    if (promesa) return promesa;
    // el binario va tal cual en la app; en la versión web publicada va en base64 como texto
    const binario = () => fetch('modelos/humanos.bin').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); })
      .catch(() => fetch('modelos/humanos.b64.txt').then(r => r.text()).then(t => { const s = atob(t.trim()), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }));
    promesa = Promise.all([fetch('modelos/humanos.json').then(r => r.json()), binario()])
      .then(([m, b]) => { man = m; bin = b; listo = true; return true; })
      .catch(() => { listo = false; return false; });
    return promesa;
  }
  function base(nombre) {
    if (geos[nombre]) return geos[nombre];
    const e = man.mallas[nombre], g = new C.BufferGeometry();
    g.setAttribute('position', new C.BufferAttribute(new Float32Array(bin, e.pos, e.v * 3), 3));
    g.setAttribute('normal', new C.BufferAttribute(new Int8Array(bin, e.nor, e.v * 3), 3, true));
    g.setAttribute('skinIndex', new C.BufferAttribute(new Uint8Array(bin, e.jnt, e.v * 4), 4));
    // pesos a coma flotante y normalizados: con 8 bits la suma no da 1 y los vértices se desplazan
    const w8 = new Uint8Array(bin, e.wgt, e.v * 4), w = new Float32Array(e.v * 4);
    for (let i = 0; i < e.v; i++) { const s = w8[i * 4] + w8[i * 4 + 1] + w8[i * 4 + 2] + w8[i * 4 + 3] || 1; for (let k = 0; k < 4; k++) w[i * 4 + k] = w8[i * 4 + k] / s; }
    g.setAttribute('skinWeight', new C.BufferAttribute(w, 4));
    g.setIndex(new C.BufferAttribute(e.idx32 ? new Uint32Array(bin, e.idx, e.i) : new Uint16Array(bin, e.idx, e.i), 1));
    g.userData.mat = new Uint8Array(bin, e.mat, e.v);
    g.userData.mez = new Uint8Array(bin, e.mez, e.v);
    g.computeBoundingSphere();
    return geos[nombre] = g;
  }
  // paleta: objeto {indice de material: color hex}; el resto toma el color base
  // ---------- caras: cada soldado tiene la suya ----------
  // Los rasgos salen de una semilla: se deforma la cabeza base (mandíbula, mentón, nariz, pómulos, cejas, labios) y se pinta la piel
  // (sombra de barba, color en mejillas y nariz, ojeras, frente curtida). No añade datos al juego: se calcula al crear el soldado.
  const HC = [0, 1.67, 0], ES_CABEZA = /^(cabeza_|moro_(turbante|gorro|capucha))/;
  const az = (s, n) => { const x = Math.sin(s * 127.1 + n * 311.7) * 43758.5453; return x - Math.floor(x); }, sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const bola = (x, y, z, cx, cy, cz, r) => { const d = Math.hypot(x - cx, y - cy, z - cz) / r; return d >= 1 ? 0 : (1 - d * d) * (1 - d * d); };
  function rasgos(sem, moro) { const k = moro ? 0.65 : 1, u = n => (az(sem, n) * 2 - 1) * k; // con tocado ceñido a la cara, menos margen
    return { mand: u(1) * 0.15 - 0.03, menton: u(2), nariz: u(3), narizA: u(4), pom: u(5), ceja: u(6), labio: u(7), cara: u(8) * 0.07, largo: u(12) * 0.09, tono: 1 + (az(sem, 13) - 0.5) * 0.2, edad: az(sem, 9), sombra: az(sem, 10), rojo: az(sem, 11) }; }
  function deforma(pos, R) { const p = new Float32Array(pos);
    for (let i = 0; i < p.length; i += 3) { let x = p[i] - HC[0], y = p[i + 1] - HC[1], z = p[i + 2] - HC[2]; if (y > 0.07 || y < -0.16 || z > 0.03) continue; // solo la cara: ni cráneo, ni nuca, ni cuello
      const fr = sm(0.03, -0.02, z) * sm(0.07, 0.04, y) * sm(-0.16, -0.125, y);
      const baja = sm(-0.02, -0.085, y); x *= 1 + (R.mand * baja + R.cara) * fr; if (y < 0) y *= 1 + R.largo * fr;                              // mandíbula ancha o afilada, cara ancha o estrecha
      const men = bola(x, y, z, 0, -0.098, -0.078, 0.05); y -= R.menton * 0.016 * men; z -= R.menton * 0.011 * men; // mentón largo y saliente, o corto
      const nar = bola(x, y, z, 0, -0.018, -0.108, 0.034); z -= R.nariz * 0.013 * nar; y -= R.nariz * 0.007 * nar; x *= 1 + R.narizA * 0.4 * nar; // nariz larga o chata, fina o ancha
      for (const l of [-1, 1]) { x += l * R.pom * 0.008 * bola(x, y, z, l * 0.05, -0.008, -0.062, 0.035); z -= R.ceja * 0.006 * bola(x, y, z, l * 0.034, 0.032, -0.09, 0.028); } // pómulos y arco de las cejas
      const lab = bola(x, y, z, 0, -0.052, -0.096, 0.026); z -= R.labio * 0.005 * lab;
      p[i] = x + HC[0]; p[i + 1] = y + HC[1]; p[i + 2] = z + HC[2]; }
    return p; }
  // devuelve [oscurecer, tinte rojo, tinte azulado de barba] para un punto de piel de la cara
  function pinta(x, y, z, R, afeitado) { x -= HC[0]; y -= HC[1]; z -= HC[2]; if (z > 0.035 || y < -0.15) return null;
    const fr = sm(0.035, -0.03, z), ax = Math.abs(x);
    const barba = afeitado ? sm(-0.022, -0.05, y - 0.5 * Math.max(0, ax - 0.03)) * sm(-0.145, -0.118, y) * fr * (1 - bola(x, y, z, 0, -0.052, -0.098, 0.02)) * (0.35 + 0.65 * R.sombra) : 0;
    const mej = bola(ax, y, z, 0.042, -0.022, -0.072, 0.034) * fr, nar = bola(x, y, z, 0, -0.026, -0.112, 0.02), oj = bola(ax, y, z, 0.032, -0.008, -0.088, 0.016), fre = sm(0.035, 0.06, y) * fr;
    const surco = R.edad > 0.55 ? bola(ax, y, z, 0.026, -0.038, -0.094, 0.012) * (R.edad - 0.55) * 1.6 : 0; // surco junto a la boca en los veteranos
    return [oj * 0.3 + surco * 0.4 + fre * 0.08 * R.edad, (mej * 0.8 + nar) * (0.35 + 0.65 * R.rojo), barba]; }
  function geometria(nombre, paleta) {
    const b = base(nombre), g = new C.BufferGeometry(), cab = ES_CABEZA.test(nombre) && paleta && paleta.sem != null, R = cab ? rasgos(paleta.sem, /^moro_/.test(nombre)) : null;
    for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(k, b.attributes[k]);
    if (cab) g.setAttribute('position', new C.BufferAttribute(deforma(b.attributes.position.array, R), 3)); // las normales de la base valen: el cambio es de milímetros
    g.setIndex(b.index); g.boundingSphere = b.boundingSphere;
    const m = b.userData.mat, mz = b.userData.mez, p = b.attributes.position.array, col = new Float32Array(m.length * 3), cache = {};
    const piel = lin(paleta && paleta[0] != null ? paleta[0] : BASE[0]), afe = /_(ninguna|bigote)(_|$)/.test(nombre); if (paleta && paleta.sem != null) piel.multiplyScalar(1 + (az(paleta.sem, 13) - 0.5) * 0.2);
    for (let i = 0; i < m.length; i++) {
      const id = m[i]; const c = cache[id] || (cache[id] = lin(paleta && paleta[id] != null ? paleta[id] : BASE[id] != null ? BASE[id] : 0xff00ff));
      // variación suave para que piel y tela no parezcan plástico
      const n = 0.97 + 0.06 * (Math.sin(p[i * 3] * 41.7 + p[i * 3 + 1] * 27.3) * Math.sin(p[i * 3 + 2] * 33.1 + p[i * 3 + 1] * 19.9) * 0.5 + 0.5);
      const k = id === 8 || id === 9 || id === 16 ? 1 : n, t = mz[i] / 255, s = piel;
      col[i * 3] = (s.r + (c.r - s.r) * t) * k; col[i * 3 + 1] = (s.g + (c.g - s.g) * t) * k; col[i * 3 + 2] = (s.b + (c.b - s.b) * t) * k;
      if (cab && (id === 0 || t < 0.6)) { const q = pinta(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], R, afe); if (q) { const w = id === 0 ? 1 : 1 - t / 0.6, o = 1 - q[0] * w, ro = q[1] * w, ba = q[2] * w * 0.85;
        col[i * 3] = col[i * 3] * o * (1 + 0.16 * ro) * (1 - 0.42 * ba); col[i * 3 + 1] = col[i * 3 + 1] * o * (1 - 0.14 * ro) * (1 - 0.36 * ba); col[i * 3 + 2] = col[i * 3 + 2] * o * (1 - 0.16 * ro) * (1 - 0.26 * ba); } }
    }
    g.setAttribute('color', new C.BufferAttribute(col, 3));
    // cuánto de tela tiene cada vértice (el resto es piel, pelo, cuero o metal): la trama y el polvo solo se pintan ahí
    const tela = new Float32Array(m.length); for (let i = 0; i < m.length; i++) tela[i] = (TELA[m[i]] ? mz[i] / 255 : 0) * (paleta && paleta.camo && (m[i] === 1 || m[i] === 2 || m[i] === 5 || m[i] === 13) ? 2 : 1);
    g.setAttribute('tela', new C.BufferAttribute(tela, 1));
    // qué prenda es (1 camisa, 2 pantalón): costuras, botones y bolsillos se dibujan en el sombreador sobre la pose de reposo
    const prenda = new Float32Array(m.length); if (/^cuerpo_/.test(nombre)) for (let i = 0; i < m.length; i++) prenda[i] = mz[i] > 127 && (m[i] === 1 || m[i] === 2) ? m[i] : 0;
    g.setAttribute('prenda', new C.BufferAttribute(prenda, 1));
    return g;
  }
  const TELA = { 1: 1, 2: 1, 5: 1, 11: 1, 14: 1, 15: 1, 17: 1, 18: 1, 19: 1 };
  let matPiel = null;
  // material con detalle sin texturas: trama y desgaste de la tela, polvo del camino en botas y bajos, y luz de contorno
  function material() {
    if (matPiel) return matPiel;
    matPiel = new C.MeshStandardMaterial({ vertexColors: true, skinning: true, roughness: 0.82, metalness: 0 });
    matPiel.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float tela;\nattribute float prenda;\nvarying float vTela;\nvarying float vPrenda;\nvarying vec3 vPosO;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTela = tela;\nvPrenda = prenda;\nvPosO = position;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying float vTela; varying float vPrenda; varying vec3 vPosO; float gHb;
float raya(float d, float w) { return 1.0 - smoothstep(w, w * 2.2, abs(d)); }
float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float n3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
{ float g1 = n3(vPosO * 14.0), g2 = n3(vPosO * 55.0 + 3.1);
  float desg = 0.84 + 0.2 * g1 + 0.1 * g2;                       // tela lavada y desigual
  float trama = 0.95 + 0.05 * sin(vPosO.y * 900.0) * sin((vPosO.x + vPosO.z) * 900.0);
  float camo = step(1.5, vTela), tl = min(vTela, 1.0);
  gHb = (n3(vPosO * vec3(11.0, 30.0, 11.0)) * 0.8 + g2 * 0.2) * tl + n3(vPosO * 120.0) * 0.1 * (1.0 - tl); // arrugas de la tela, poro de la piel
  diffuseColor.rgb *= mix(0.96 + 0.07 * g1, desg * trama, tl) * (0.86 + 0.26 * gHb); // el fondo de las arrugas, más oscuro
  { vec3 q = vPosO * 8.5; float c1 = n3(q + 2.0) + 0.18 * (g2 - 0.5), c2 = n3(q * 2.2 + 9.0), c3 = n3(q * 1.5 + 21.0); // camuflaje árido de manchas, con el borde nítido pero sin dientes de sierra
    float osc = smoothstep(0.53, 0.56, c1), cla = smoothstep(0.60, 0.63, c2) * (1.0 - osc), ver = smoothstep(0.62, 0.65, c3) * (1.0 - osc) * (1.0 - cla);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.50, 0.46, 0.38), camo * osc);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.24, 1.21, 1.10), camo * cla);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.72, 0.80, 0.55), camo * ver); }
  { vec3 q = vPosO; float ax = abs(q.x), del = step(q.z, -0.03), det = step(0.03, q.z), cos = 0.0, luz = 0.0; // costuras (oscuro) y desgaste (claro)
    float cam = smoothstep(0.6, 0.9, vPrenda) * (1.0 - smoothstep(1.1, 1.4, vPrenda)), pan = smoothstep(1.6, 1.9, vPrenda);
    float tor = step(ax, 0.2);
    cos += cam * del * tor * raya(ax - 0.014, 0.0012) * step(1.07, q.y) * step(q.y, 1.40);                              // tapeta de botones
    cos += cam * del * step(length(vec2(q.x, mod(q.y - 1.10, 0.075) - 0.0375)), 0.0048) * step(1.07, q.y) * step(q.y, 1.38) * 1.4; // botones
    { vec2 b = vec2(ax - 0.055, q.y - 1.315); float caja = max(abs(b.x) - 0.031, abs(b.y) - 0.038);                     // bolsillos de pecho con tapa
      cos += cam * del * (raya(caja, 0.0012) + step(caja, 0.0) * raya(b.y - 0.016 + 0.25 * abs(b.x), 0.0011) + step(length(b - vec2(0.0, 0.006)), 0.004) * 1.4); }
    cos += cam * det * tor * raya(q.y - 1.40 + 0.12 * ax, 0.0012);                                                      // canesú de la espalda
    cos += cam * step(0.2, ax) * raya(q.z + 0.005, 0.001) * 0.7;                                                        // costura de la manga
    cos += pan * raya(q.z - 0.012, 0.0011) * step(0.085, ax) * 0.8;                                                     // costura lateral del pantalón
    cos += pan * del * raya(q.x, 0.0011) * step(0.86, q.y);                                                             // bragueta
    cos += pan * del * raya((q.y - 0.985) + 1.7 * (ax - 0.075), 0.0016) * step(0.075, ax) * step(ax, 0.125);            // bolsillos al bies
    luz += pan * del * exp(-dot(vec2(ax - 0.1, q.y - 0.52), vec2(ax - 0.1, q.y - 0.52)) / 0.0035) * (0.5 + 0.5 * g1);   // rodillas gastadas
    luz += cam * step(0.2, ax) * exp(-pow((q.y - 1.19) / 0.035, 2.0)) * 0.5 * g1;                                       // codos
    diffuseColor.rgb *= (1.0 - 0.36 * min(cos, 1.4)) * (1.0 + 0.2 * luz); gHb += 0.5 * min(cos, 1.0); }
  float polvo = smoothstep(0.62, 0.02, vPosO.y) * (0.45 + 0.55 * g1); // polvo de la pista de rodillas para abajo
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.42, 0.26), polvo * 0.5); }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.56, 0.93, min(vTela, 1.0));') // la piel, el cuero y el metal brillan algo; la tela, nada
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1); // relieve de las arrugas
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(gHb) * r1 + dFdy(gHb) * r2) * 0.007); }`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>
{ float borde = pow(1.0 - saturate(dot(normalize(vViewPosition), normalize(vNormal))), 3.0); gl_FragColor.rgb += borde * 0.13 * vec3(1.0, 0.92, 0.78); }`);
    };
    return matPiel;
  }
  function esqueleto() {
    const huesos = man.huesos.map(h => { const b = new C.Bone(); b.name = h.n; return b; });
    man.huesos.forEach((h, i) => {
      if (h.padre < 0) huesos[i].position.set(h.p[0], h.p[1], h.p[2]);
      else { const q = man.huesos[h.padre].p; huesos[i].position.set(h.p[0] - q[0], h.p[1] - q[1], h.p[2] - q[2]); huesos[h.padre].add(huesos[i]); }
    });
    return huesos;
  }
  // monta un humano con varias piezas que comparten esqueleto
  function crear(piezas, paleta) {
    const g = new C.Group(), huesos = esqueleto();
    g.add(huesos[0]); g.updateMatrixWorld(true);
    const sk = new C.Skeleton(huesos), mallas = [];
    for (const p of piezas) {
      const m = new C.SkinnedMesh(geometria(p, paleta), material());
      m.castShadow = true; m.receiveShadow = true; g.add(m); m.updateMatrixWorld(true); m.bind(sk); mallas.push(m);
    }
    const B = {}; huesos.forEach(b => B[b.name] = b);
    if (piezas.some(p => /^(cabeza_|turbante_|moro_(turbante|gorro|capucha))/.test(p))) ponerOjos(B.cabeza, paleta && paleta.iris);
    return { g, B, mallas, sk };
  }
  let geoOjo = null, matOjo = null, geoIris = null, geoPupila = null, matPupila = null; const matIris = {};
  function ponerOjos(cabeza, iris) {
    if (!geoOjo) {
      geoOjo = new C.SphereGeometry(0.0112, 20, 14); matOjo = new C.MeshStandardMaterial({ color: lin(0xcfc6b8), roughness: 0.3 });
      geoIris = new C.CircleGeometry(0.0066, 20); geoPupila = new C.CircleGeometry(0.003, 16); matPupila = new C.MeshStandardMaterial({ color: 0x050403, roughness: 0.2 });
    }
    const mi = matIris[iris || 0x4a2e1a] || (matIris[iris || 0x4a2e1a] = new C.MeshStandardMaterial({ color: lin(iris || 0x4a2e1a), roughness: 0.3 }));
    for (const e of man.ojos) {
      const o = local('cabeza', e), g = new C.Group(); g.position.copy(o); cabeza.add(g);
      g.add(new C.Mesh(geoOjo, matOjo));
      const i = new C.Mesh(geoIris, mi); i.position.z = -0.0106; i.rotation.y = Math.PI; g.add(i);
      const p = new C.Mesh(geoPupila, matPupila); p.position.z = -0.011; p.rotation.y = Math.PI; g.add(p);
    }
  }
  // posición de reposo de un hueso o junta, relativa a su hueso
  function junta(nombre) { return man.juntas[nombre]; }
  function local(hueso, p) { const h = man.huesos.find(x => x.n === hueso).p; return new C.Vector3(p[0] - h[0], p[1] - h[1], p[2] - h[2]); }

  // soldados del combate: nivel medio de detalle; el bajo queda para calidad «rápida» o si el fichero no lo trae
  let detalle = 'media';
  function nivel(p) { const q = p.replace(/_baja$/, '_' + detalle); return man.mallas[q] ? q : p; }
  const BARBAS = ['ninguna', 'bigote', 'corta', 'gastador'];
  // 2027: uniforme árido actual, botas claras y casco para todos
  function legionarioHoy(k) {
    const paleta = { 0: PIEL[k % 3], 6: PELO[(k * 7) % 3], 1: [0x8f8a66, 0x89845f, 0x948e6c][k % 3], 2: [0x86815c, 0x8c8762][k % 2], 3: 0x5c5640, 4: 0x8a7450, 5: 0x86815c, 13: 0x7b775a, 10: 0x2a2a2a, camo: true, sem: k + 0.37 };
    return crear(['cuerpo_cachas_baja', 'cabeza_' + BARBAS[(k * 5 + 1) % 4] + '_baja', 'casco_baja'].map(nivel), paleta);
  }
  // 2027: combatientes irregulares con ropa de faena mezclada
  function combatienteHoy(k) {
    const r = (n, q) => (k * q + 5) % n;
    const paleta = { 0: PIEL_MORO[r(5, 3)], 6: [0x1a120c, 0x2a1c12][k % 2], 1: [0x4a4f3a, 0x2e3030, 0x6b6450, 0x3c4654, 0x5a4a3a][r(5, 7)], 2: [0x3a3d30, 0x55503c, 0x2a2c2e, 0x4a4a44][r(4, 3)], 3: 0x2a2620, 4: 0x1c1a18, 5: [0x3a3d30, 0x55503c][k % 2], 13: 0x3e4234, sem: k * 1.7 + 0.11 };
    const piezas = [k % 4 === 3 ? 'cuerpo_muycachas_baja' : 'cuerpo_cachas_baja', 'cabeza_' + ['corta', 'gastador', 'bigote', 'ninguna'][r(4, 5)] + '_baja'];
    if (k % 3 === 0) piezas.push('casco_baja');
    return crear(piezas.map(nivel), paleta);
  }
  function legionario(k) {
    const paleta = { 0: PIEL[k % 3], 6: PELO[(k * 7) % 3], sem: k + 0.63 };
    const piezas = [k % 3 === 2 ? 'cuerpo_muycachas_baja' : 'cuerpo_cachas_baja', 'cabeza_' + BARBAS[(k * 5 + 1) % 4] + '_baja', k % 3 === 2 ? 'casco_baja' : 'gorrillo_baja'];
    return crear(piezas.map(nivel), paleta);
  }
  // legionario de combate con el aspecto de un avatar concreto (el compañero que trae el jugador)
  function legionarioDe(av) {
    av = av || {}; const barba = BARBAS.includes(av.barba) ? av.barba : 'corta';
    const piezas = [av.fisico === 'muycachas' ? 'cuerpo_muycachas_baja' : 'cuerpo_cachas_baja', 'cabeza_' + barba + '_baja'];
    if (av.tocado === 'casco') piezas.push('casco_baja'); else if (av.tocado !== 'sin') piezas.push('gorrillo_baja');
    return crear(piezas.map(nivel), paletaAvatar(av));
  }
  // combatientes marroquíes: atuendo, tocado, barba y colores variados en cada uno
  const PIEL_MORO = [0x9c6c4a, 0x875a3a, 0xa87754, 0x7a4e30, 0xb08060];
  const TUNICAS = [0x8d7b62, 0x6e6352, 0xbcae90, 0x5a5046, 0x9c8a6c, 0x7a6a50, 0xd6cbb0, 0x4a4238];
  const TURBANTES = [0xece4d0, 0xd2c6a8, 0x6b5c45, 0x3d4a5a, 0xf2efe6, 0x8a7a5a];
  const ZARAGUELLES = [0xd8ccb0, 0x5a5048, 0x8a7a60, 0xc8bc9a];
  const CHALECOS = [0x3a2e24, 0x5a3a28, 0x2e3440, 0x4a3a2a];
  const FAJAS = [0xa32020, 0x2a4a7a, 0xe0d8c0, 0x6a2a50, 0x7a5a20];
  const TOCADOS = ['turbante', 'turbante', 'gorro', 'capucha'], BARBAS_MORO = ['corta', 'gastador', 'bigote'];
  function enemigo(k) {
    const r = (n, s) => (k * s + 7) % n;
    const paleta = { 0: PIEL_MORO[r(5, 3)], 15: TUNICAS[r(8, 5)], 14: TURBANTES[r(6, 7)], 6: [0x1a120c, 0x2a1c12, 0x6a6a66][r(3, 11) === 2 && k % 4 === 0 ? 2 : r(2, 1)],
      4: 0x6a5236, 17: ZARAGUELLES[r(4, 3)], 18: CHALECOS[r(4, 5)], 19: FAJAS[r(5, 2)], 3: 0x4b3a24, sem: k * 1.3 + 0.29 };
    const cuerpo = k % 2 ? 'moro_faja' : 'moro_chilaba', tocado = TOCADOS[r(4, 3)], barba = BARBAS_MORO[r(3, 5)];
    if (!man.mallas[cuerpo]) return crear(['cuerpo_moro_baja', 'turbante_corta_baja'], paleta);
    return crear([cuerpo, 'moro_' + tocado + '_' + barba], paleta);
  }
  // paleta del avatar del jugador
  function paletaAvatar(av) {
    const u = UNIFORME[av.camisa] || UNIFORME.caqui;
    return { 0: PIEL[av.piel] || PIEL[1], 6: PELO[av.pelo] || PELO[0], 1: u[0], 2: u[1], 3: u[2], 12: av.tocado === 'gala' ? 0xe8b923 : 0xb3261e, sem: av.cara != null ? av.cara * 3.1 + 0.5 : ((av.piel || 0) * 7 + (av.pelo || 0) * 3 + 0.5) };
  }
  return { set detalle(v) { detalle = v; }, cargar, crear, legionario, legionarioDe, legionarioHoy, combatienteHoy, enemigo, geometria, paletaAvatar, junta, local, PIEL, PELO, get listo() { return listo; }, get man() { return man; } };
})();
