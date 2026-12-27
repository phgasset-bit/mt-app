// Motor de juego: jugador en primera persona, escuadra legionaria que avanza por saltos, IA enemiga, fases, HUD y mandos.
(() => {
  const $ = id => document.getElementById(id);
  const V3 = THREE.Vector3;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const H = (x, z) => World.height(x, z);
  const lin = World.lin;

  Humanos.cargar();
  // ---------- ajustes ----------
  const AJ = { sens: 1, vol: 0.9, auto: true, zurdo: false, dif: 1, calidad: 'alta', calAuto: true, invVuelo: false, giro: 'siempre', giroSens: 1, volante: true, gesto: true, tercera: false };
  try { Object.assign(AJ, JSON.parse(localStorage.getItem('ifni_aj') || '{}')); } catch (e) {}
  if (AJ.giroV !== 2) { AJ.giroV = 2; AJ.giro = 'siempre'; AJ.movVisto = false; } // el giro del teléfono mueve la vista siempre, no solo con la mira
  let ayuda = null; const caidas = {}; // ayuda: etapa que se juega en Recluta tras caer dos veces
  const guardarAJ = () => { try { localStorage.setItem('ifni_aj', JSON.stringify(Object.assign({}, AJ, ayuda ? { dif: ayuda.dif } : {}))); } catch (e) {} };

  // ---------- render ----------
  const canvas = $('c'), app = $('app');
  const tactil = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !tactil, powerPreference: 'high-performance' });
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  function aplicaCalidad() { Sierra.OPC.baja = AJ.calidad !== 'alta'; Humanos.detalle = AJ.calidad === 'alta' ? 'media' : 'baja'; renderer.setPixelRatio(Math.min(devicePixelRatio || 1, AJ.calidad === 'alta' ? (tactil ? 1.5 : 1.75) : 1)); renderer.shadowMap.enabled = AJ.calidad === 'alta'; try { scene.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true); }); } catch (e) {} }
  aplicaCalidad();
  const cam = new THREE.PerspectiveCamera(72, 1, 0.05, 2400); cam.rotation.order = 'YXZ';
  let scene = new THREE.Scene();
  function redim() {
    const w = app.clientWidth || innerWidth, h = app.clientHeight || innerHeight;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
    $('gira').hidden = !(h > w && tactil);
  }
  addEventListener('resize', redim);
  // ---------- movimiento del teléfono: giroscopio para apuntar, inclinación para conducir y asomarse, gesto de estocada ----------
  const MOV = { gy: 0, gp: 0, inc: 0, giro: false, grav: false, t: 0, emp: 0 };
  function angPant() { const o = screen.orientation; return (o && typeof o.angle === 'number' ? o.angle : +window.orientation || 0) * Math.PI / 180; }
  function alMover(e) {
    const ahora = performance.now(), dt = Math.min(0.05, MOV.t ? (ahora - MOV.t) / 1000 : 0.016); MOV.t = ahora;
    const th = angPant(), sn = Math.sin(th), cs = Math.cos(th), r = e.rotationRate, g = e.accelerationIncludingGravity, a = e.acceleration;
    if (r && r.alpha != null && r.beta != null) { // giro en torno a la vertical y a la horizontal de la pantalla, esté como esté girado el teléfono
      MOV.giro = true; const k = dt * Math.PI / 180, wy = r.alpha * sn + r.beta * cs, wp = r.alpha * cs - r.beta * sn;
      if (Math.abs(wy) > 0.5) MOV.gy += wy * k; if (Math.abs(wp) > 0.5) MOV.gp += wp * k;
    }
    if (g && g.x != null && g.y != null) { // cuánto se ladea, como un volante
      MOV.grav = true; const der = g.x * cs - g.y * sn, arr = g.x * sn + g.y * cs;
      MOV.inc += (Math.atan2(-der, Math.hypot(arr, g.z || 0) || 1) - MOV.inc) * 0.25;
    }
    if (a && a.z != null && Math.abs(a.z) > 13 && ahora - MOV.emp > 900) { // empujón seco hacia delante: estocada
      MOV.emp = ahora; if (AJ.gesto && jugando && !pausado && G && !$('bCuch').hidden) acuchillar();
    }
  }
  addEventListener('devicemotion', alMover);
  addEventListener('pointerdown', function pideMov() { // iOS exige pedir permiso tras un toque
    removeEventListener('pointerdown', pideMov);
    try { if (typeof DeviceMotionEvent !== 'undefined' && DeviceMotionEvent.requestPermission) DeviceMotionEvent.requestPermission().catch(() => {}); } catch (e) {}
  });
  function volante(zona) { if (!AJ.volante || !MOV.grav) return 0; const a = MOV.inc, z = zona || 0.07; return clamp((Math.abs(a) - z) / 0.36, 0, 1) * Math.sign(a); }
  function aplicaGiro() {
    if (!MOV.gy && !MOV.gp) return;
    const usa = !P.muerto && (AJ.giro === 'siempre' || G.m.centinela || (AJ.giro === 'mira' && (P.mira || G.caza || G.vuelo || G.nido)));
    if (usa) { const f = AJ.giroSens * (P.mira ? clamp(cam.fov / 72, 0.35, 1) : 1); P.yaw += MOV.gy * f; P.pitch = clamp(P.pitch + MOV.gp * f, -1.25, 1.25); G.giroUso = (G.giroUso || 0) + Math.abs(MOV.gy) + Math.abs(MOV.gp); }
    MOV.gy = MOV.gp = 0;
  }
  function marcaImpacto(baja) { const el = $('imp'); el.className = baja ? 'baja' : ''; void el.offsetWidth; el.classList.add('ver'); Snd.acierto(baja); }
  if (!tactil) app.classList.add('raton');

  // ---------- arma en primera persona, brazos remangados y tatuaje ----------
  const vm = new THREE.Group(); cam.add(vm);
  const T = World.tex();
  // madera encerada con su veta en relieve y acero pavonado con el desgaste del uso
  const mMadera = new THREE.MeshPhongMaterial({ map: T.madera, bumpMap: T.madera, bumpScale: 0.0012, color: lin(0xd8b892), shininess: 34, specular: lin(0x3a2a1c), fog: false });
  const mMetal = new THREE.MeshPhongMaterial({ color: lin(0x2c2d31), map: T.pintura, bumpMap: T.pintura, bumpScale: 0.0006, shininess: 85, specular: lin(0x8a8a8a), fog: false });
  const mNegro = new THREE.MeshPhongMaterial({ color: lin(0x3a3c40), shininess: 35, specular: lin(0x9a9a9a), fog: false }), mNegro2 = new THREE.MeshPhongMaterial({ color: lin(0x55585a), shininess: 45, specular: lin(0xaaaaaa), fog: false });
  const mMetal2 = new THREE.MeshPhongMaterial({ color: lin(0x4a4c50), map: T.pintura, bumpMap: T.pintura, bumpScale: 0.0006, shininess: 60, specular: lin(0x6a6a6a), fog: false });
  const mAcero = new THREE.MeshPhongMaterial({ color: lin(0xaab0b4), shininess: 120, specular: lin(0xffffff), fog: false });
  const mPiel = new THREE.MeshLambertMaterial({ color: lin(0xc8996f), fog: false });
  const mManga = new THREE.MeshLambertMaterial({ color: lin(0x7a7350), fog: false });
  const UP = new V3(0, 1, 0);
  function tubo(r1, r2, a, b, material, padre) {
    const d = b.clone().sub(a), m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, d.length(), 12), material);
    m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(UP, d.normalize()); padre.add(m); return m;
  }
  function pieza(geo, material, x, y, z, padre, rx) { const m = new THREE.Mesh(geo, material); m.position.set(x, y, z); if (rx) m.rotation.x = rx; padre.add(m); return m; }
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const Cy = (r, l, s) => { const g = new THREE.CylinderGeometry(r, r, l, s || 10); g.rotateX(Math.PI / 2); return g; };
  // pieza de madera con perfil lateral (z hacia el tirador, y hacia arriba) y canto redondeado
  function perfil(pts, grosor) {
    const sh = new THREE.Shape(); pts.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1]));
    const ge = new THREE.ExtrudeGeometry(sh, { depth: grosor - 0.016, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.008, bevelSegments: 3, curveSegments: 4 });
    ge.translate(0, 0, -(grosor - 0.016) / 2); ge.rotateY(-Math.PI / 2); return ge;
  }
  // mano en primera persona: palma, cuatro dedos que abrazan el arma y pulgar
  function manoFP(pos, lado, color) {
    const m = new THREE.MeshStandardMaterial({ color: lin(color), roughness: 0.7, fog: false }), h = new THREE.Group(); h.position.copy(pos);
    const palma = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), m); h.add(palma);
    const dedo = (x, y, z, rx, rz, l, r) => { const d = new THREE.Mesh(new THREE.CylinderGeometry(r || 0.0095, (r || 0.0095) * 0.85, l, 6), m); d.position.set(x, y, z); d.rotation.set(rx, 0, rz); h.add(d); const p = new THREE.Mesh(new THREE.SphereGeometry((r || 0.0095) * 0.9, 6, 5), m); p.position.set(x - Math.sin(rz) * l / 2, y + Math.cos(rz) * Math.cos(rx) * l / 2, z + Math.sin(rx) * l / 2); h.add(p); };
    if (lado === 'I') { // sostiene el guardamanos por debajo: dedos subiendo por la derecha, pulgar por la izquierda
      palma.scale.set(0.04, 0.02, 0.052); palma.position.set(0.005, -0.012, 0);
      for (let i = 0; i < 4; i++) dedo(0.04, 0.012, -0.036 + i * 0.022, 0, -0.25, 0.055);
      dedo(-0.034, 0.012, -0.012, -0.5, 0.3, 0.05, 0.011);
    } else { // empuña la garganta de la culata: dedos por delante, pulgar cruzado por arriba
      palma.scale.set(0.03, 0.045, 0.036); palma.position.set(0.012, -0.005, 0.02);
      for (let i = 0; i < 3; i++) dedo(-0.022, -0.03 + i * 0.02, -0.012, 0, Math.PI / 2 - 0.15, 0.06);
      dedo(-0.02, 0.022, -0.045, 1.1, Math.PI / 2 - 0.3, 0.05); dedo(-0.012, 0.04, 0.0, 0, Math.PI / 2 + 0.25, 0.055, 0.011);
    }
    brazos.add(h); return h;
  }
  function modeloArma(id) {
    const g = new THREE.Group(); let muzz = -0.9, izq = -0.34, miraY = 0.085;
    if (id === 'mauser') {
      g.add(new THREE.Mesh(perfil([[-0.56, -0.03], [-0.56, 0.022], [-0.05, 0.028], [0.06, 0.022], [0.15, 0.002], [0.24, -0.002], [0.5, 0.012], [0.505, -0.125], [0.47, -0.128], [0.24, -0.062], [0.17, -0.07], [0.1, -0.05], [0.02, -0.04]], 0.05), mMadera));
      pieza(B(0.058, 0.13, 0.012), mMetal, 0, -0.057, 0.508, g);
      pieza(B(0.012, 0.012, 0.11), mMetal2, 0, -0.058, 0.07, g); pieza(B(0.008, 0.03, 0.008), mMetal, 0, -0.07, 0.085, g);
      pieza(Cy(0.012, 0.52, 8), mMetal, 0, 0.032, -0.63, g);
      pieza(Cy(0.016, 0.2, 12), mMetal2, 0, 0.036, 0.02, g);
      pieza(Cy(0.006, 0.07, 6), mMetal, 0.04, 0.04, 0.09, g).rotation.set(0, Math.PI / 2, 0);
      pieza(new THREE.SphereGeometry(0.012, 8, 6), mMetal, 0.075, 0.035, 0.09, g);
      [-0.4, -0.18].forEach(z => pieza(Cy(0.034, 0.018, 10), mMetal2, 0, 0.005, z, g));
      pieza(B(0.006, 0.026, 0.012), mMetal, 0, 0.055, -0.86, g);
      pieza(B(0.03, 0.016, 0.03), mMetal, 0, 0.058, -0.1, g);
      // machete-bayoneta calado bajo la boca
      pieza(B(0.02, 0.022, 0.09), mMetal2, 0, 0.008, -0.86, g); pieza(B(0.005, 0.03, 0.27), mAcero, 0, 0.006, -1.03, g); pieza(B(0.03, 0.012, 0.012), mMetal, 0, 0.006, -0.895, g);
    } else if (id === 'astra' || id === 'star') {
      pieza(B(0.03, 0.036, id === 'star' ? 0.2 : 0.17), mMetal2, 0, 0.012, -0.06, g);
      pieza(Cy(0.011, id === 'star' ? 0.05 : 0.09, 8), mMetal, 0, 0.014, id === 'star' ? -0.18 : -0.19, g);
      pieza(B(0.03, 0.022, 0.12), mMetal, 0, -0.016, -0.03, g);
      g.add(new THREE.Mesh(perfil([[-0.005, -0.02], [0.05, -0.02], [0.075, -0.125], [0.03, -0.13]], 0.034), mMadera));
      pieza(B(0.006, 0.012, 0.006), mMetal, 0, 0.036, -0.14, g); pieza(B(0.012, 0.01, 0.006), mMetal, 0, 0.035, 0.03, g);
      pieza(B(0.006, 0.03, 0.05), mMetal, 0, -0.045, -0.035, g);
      muzz = -0.24; izq = 0.06;
    } else if (id === 'z45' || id === 'naranjero') {
      const nar = id === 'naranjero';
      pieza(Cy(0.022, 0.36, 12), mMetal, 0, 0.012, -0.13, g);
      pieza(Cy(0.028, 0.2, 10), mMetal2, 0, 0.012, -0.38, g);
      for (let i = 0; i < 4; i++) pieza(B(0.058, 0.012, 0.02), mMetal, 0, 0.012, -0.32 - i * 0.04, g);
      if (nar) pieza(B(0.2, 0.035, 0.05), mMetal, -0.12, 0.0, -0.12, g);
      else pieza(B(0.032, 0.2, 0.05), mMetal, 0, -0.11, -0.16, g);
      pieza(B(0.052, 0.07, nar ? 0.42 : 0.18), mMadera, 0, -0.035, nar ? 0.18 : 0.08, g);
      pieza(B(0.056, 0.11, 0.24), mMadera, 0, -0.06, nar ? 0.42 : 0.3, g);
      pieza(B(0.006, 0.025, 0.012), mMetal, 0, 0.045, -0.47, g);
      muzz = -0.5; izq = nar ? -0.3 : -0.3;
    } else if (id === 'g36' || id === 'mg4') { // fusil de asalto actual; la ametralladora ligera lleva caja de cinta y bípode
      if (id === 'mg4') { pieza(B(0.11, 0.1, 0.12), mNegro2, -0.03, -0.1, -0.05, g); pieza(Cy(0.006, 0.22, 6), mMetal, -0.03, -0.06, -0.5, g, 0.5); pieza(Cy(0.006, 0.22, 6), mMetal, 0.03, -0.06, -0.5, g, 0.5); pieza(Cy(0.014, 0.16, 8), mMetal, 0, 0.012, -0.76, g); }
      { // fusil moderno genérico: cajón y guardamanos de polímero con perfil, carril, cargador curvo traslúcido y culata de esqueleto
        const pol = new THREE.MeshPhongMaterial({ color: lin(0x26282b), map: T.pintura, bumpMap: T.pintura, bumpScale: 0.0009, shininess: 16, specular: lin(0x555555), fog: false }), pol2 = new THREE.MeshPhongMaterial({ color: lin(0x34373a), map: T.pintura, shininess: 24, specular: lin(0x666666), fog: false });
        const carg = new THREE.MeshPhongMaterial({ color: lin(0x3a3f3c), transparent: true, opacity: 0.82, shininess: 70, specular: lin(0xbbbbbb), fog: false }), hueco = new THREE.MeshBasicMaterial({ color: 0x050505, fog: false }), laton = new THREE.MeshPhongMaterial({ color: lin(0xb08a3c), shininess: 90, fog: false });
        g.add(new THREE.Mesh(perfil([[-0.5, -0.03], [-0.5, 0.036], [-0.21, 0.04], [-0.19, 0.053], [0.27, 0.053], [0.3, 0.032], [0.3, -0.04], [0.25, -0.046], [0.05, -0.046], [-0.06, -0.04], [-0.2, -0.034]], 0.052), pol));
        g.add(new THREE.Mesh(perfil([[0.3, 0.036], [0.55, 0.03], [0.588, 0.02], [0.588, -0.1], [0.556, -0.106], [0.5, -0.028], [0.3, -0.03]], 0.04), pol2)); pieza(B(0.042, 0.03, 0.12), hueco, 0, -0.012, 0.46, g); pieza(B(0.046, 0.125, 0.014), mNegro2, 0, -0.04, 0.594, g); // culata con su hueco y cantonera
        g.add(new THREE.Mesh(perfil([[0.16, -0.04], [0.216, -0.04], [0.252, -0.15], [0.196, -0.156]], 0.036), pol2)); // pistolete
        pieza(B(0.008, 0.006, 0.1), pol, 0, -0.082, 0.11, g); pieza(B(0.008, 0.04, 0.006), pol, 0, -0.064, 0.062, g); pieza(B(0.005, 0.028, 0.008), mMetal, 0, -0.06, 0.125, g, 0.3); // guardamonte y gatillo
        if (id === 'g36') { g.add(new THREE.Mesh(perfil([[-0.05, -0.042], [0.036, -0.042], [0.03, -0.13], [0.004, -0.216], [-0.066, -0.2], [-0.056, -0.12]], 0.03), carg)); for (let i = 0; i < 4; i++) pieza(Cy(0.004, 0.024, 6), laton, 0, -0.07 - i * 0.03, -0.012 - i * 0.004, g).rotation.x = 0.2; }
        pieza(B(0.03, 0.012, 0.46), pol2, 0, 0.059, 0.03, g); for (let i = 0; i < 15; i++) pieza(B(0.034, 0.008, 0.012), pol, 0, 0.068, -0.18 + i * 0.03, g); // carril superior
        for (const l of [-1, 1]) { for (let i = 0; i < 5; i++) pieza(B(0.004, 0.014, 0.03), hueco, l * 0.0262, 0.008, -0.25 - i * 0.048, g); pieza(B(0.004, 0.012, 0.22), pol2, l * 0.027, -0.018, -0.35, g); } // ventilación y carriles laterales
        pieza(B(0.004, 0.022, 0.06), hueco, 0.0262, 0.02, 0.06, g); pieza(B(0.006, 0.012, 0.03), laton, 0.027, 0.02, 0.06, g); pieza(B(0.012, 0.012, 0.03), mMetal, -0.03, 0.03, -0.1, g); pieza(Cy(0.007, 0.012, 8), mMetal, -0.028, -0.02, 0.16, g).rotation.y = Math.PI / 2; // ventana de expulsión, palanca de montar y selector
        pieza(Cy(0.0105, 0.22, 10), mMetal, 0, 0.012, -0.6, g); pieza(B(0.03, 0.04, 0.03), mMetal2, 0, 0.022, -0.53, g); pieza(Cy(0.015, 0.06, 10), mMetal, 0, 0.012, -0.7, g); for (let i = 0; i < 3; i++) pieza(B(0.032, 0.004, 0.008), hueco, 0, 0.012, -0.685 - i * 0.014, g); // cañón, toma de gases y apagallamas
        pieza(B(0.03, 0.022, 0.07), pol2, 0, 0.078, 0.02, g); // montaje del visor
      }
      { const tubo = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.016, 20, 1, true), new THREE.MeshPhongMaterial({ color: lin(0x3a3c40), shininess: 35, side: THREE.DoubleSide, fog: false })); tubo.rotation.x = Math.PI / 2; tubo.position.set(0, 0.112, 0.02); g.add(tubo); { const pr = new THREE.Mesh(new THREE.SphereGeometry(0.0016, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2a1a, fog: false })); pr.position.set(0, 0.112, 0.02); g.add(pr); } pieza(B(0.012, 0.022, 0.05), mNegro2, 0, 0.082, 0.02, g); miraY = 0.112; } // visor: un aro hueco por el que se mira pieza(B(0.052, 0.02, 0.1), mNegro2, 0, 0.02, 0.12, g);
      muzz = -0.72; izq = -0.34;
    } else if (id === 'c90') { // lanzacohetes de hombro: tubo, cabeza de guerra asomando y alza de marco
      const oliva = new THREE.MeshPhongMaterial({ color: lin(0x4b5231), map: T.pintura, bumpMap: T.pintura, bumpScale: 0.0008, shininess: 22, specular: lin(0x3a3a30), fog: false }), cabeza = new THREE.MeshPhongMaterial({ color: lin(0x7c7a2c), map: T.pintura, shininess: 30, specular: lin(0x55552a), fog: false });
      const con = (r1, r2, l, mat, z) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r2, l, 16).rotateX(Math.PI / 2), mat); m.position.set(0, 0, z); g.add(m); return m; };
      con(0.042, 0.042, 0.78, oliva, 0.1); con(0.05, 0.05, 0.05, mNegro, -0.29); con(0.05, 0.05, 0.04, mNegro, 0.2); con(0.07, 0.045, 0.12, mNegro, 0.55); // tubo, abrazaderas y tobera trasera
      con(0.03, 0.03, 0.12, mNegro, -0.35); con(0.055, 0.03, 0.07, cabeza, -0.445); con(0.055, 0.055, 0.2, cabeza, -0.58); con(0.03, 0.055, 0.09, cabeza, -0.725); con(0.014, 0.03, 0.09, oliva, -0.815); con(0.02, 0.014, 0.03, mMetal, -0.875); // cohete cargado
      pieza(B(0.03, 0.11, 0.045), mNegro2, 0, -0.095, -0.02, g, -0.15); pieza(B(0.03, 0.09, 0.04), mNegro2, 0, -0.085, 0.2, g, -0.1); pieza(B(0.012, 0.05, 0.05), mMetal, 0, -0.07, 0.04, g);
      for (const l of [-1, 1]) pieza(B(0.006, 0.085, 0.006), mMetal, l * 0.016, 0.085, -0.22, g); pieza(B(0.038, 0.006, 0.006), mMetal, 0, 0.128, -0.22, g); pieza(B(0.05, 0.022, 0.03), mMetal, 0, 0.05, -0.22, g); // punto de mira de marco
      g.children.forEach(o => { o.position.z -= 0.3; });
      muzz = -1.2; izq = -0.45; miraY = 0.1;
    } else if (id === 'fao') {
      pieza(Cy(0.018, 0.7, 10), mMetal, 0, 0.03, -0.6, g);
      pieza(Cy(0.03, 0.3, 12), mMetal2, 0, 0.03, -0.1, g);
      pieza(B(0.04, 0.16, 0.06), mMetal, 0, 0.13, -0.08, g).rotation.x = 0.3;
      pieza(B(0.056, 0.13, 0.32), mMadera, 0, -0.04, 0.3, g);
      pieza(B(0.03, 0.08, 0.04), mMadera, 0, -0.07, 0.06, g);
      pieza(Cy(0.008, 0.3, 6), mMetal, -0.02, -0.0, -0.55, g); pieza(Cy(0.008, 0.3, 6), mMetal, 0.02, -0.0, -0.55, g);
      pieza(B(0.05, 0.045, 0.2), mMadera, 0, 0.0, -0.33, g);
      muzz = -0.96; izq = -0.33;
    } else {
      pieza(Cy(0.024, 0.4, 12), mMetal2, 0, 0.03, -0.12, g);
      pieza(Cy(0.012, 0.6, 8), mMetal, 0, 0.022, -0.5, g);
      pieza(Cy(0.014, 0.42, 8), mMetal, 0, 0.06, -0.38, g);
      pieza(B(0.05, 0.06, 0.22), mMadera, 0, 0.0, -0.4, g);
      pieza(B(0.03, 0.17, 0.05), mMetal, 0, -0.1, -0.12, g).rotation.x = -0.15;
      pieza(B(0.05, 0.1, 0.3), mMadera, 0, 0.0, 0.25, g);
      pieza(B(0.03, 0.08, 0.04), mMetal, 0, -0.06, 0.05, g);
      pieza(Cy(0.02, 0.05, 10), mMetal, 0, 0.022, -0.82, g);
      muzz = -0.86; izq = -0.4;
    }
    return { g, muzz, izq, miraY };
  }
  // ametralladora ALFA mod. 44 sobre trípode, con la cinta entrando por la izquierda
  const mLaton = new THREE.MeshPhongMaterial({ color: lin(0xb8913a), shininess: 60, specular: lin(0x886633), fog: false });
  const mOliva = new THREE.MeshLambertMaterial({ color: lin(0x4b4f38), fog: false });
  function modeloMG() {
    const g = new THREE.Group();
    pieza(B(0.09, 0.11, 0.42), mMetal, 0, 0, 0.05, g);
    pieza(B(0.1, 0.03, 0.22), mMetal2, 0, 0.07, 0.04, g);
    pieza(Cy(0.026, 0.62, 10), mMetal, 0, 0.01, -0.45, g);
    for (let i = 0; i < 11; i++) pieza(Cy(0.042, 0.012, 12), mMetal2, 0, 0.01, -0.2 - i * 0.045, g);
    pieza(Cy(0.034, 0.1, 10), mMetal, 0, 0.01, -0.8, g);
    pieza(B(0.006, 0.04, 0.012), mMetal, 0, 0.06, -0.62, g);
    pieza(B(0.035, 0.12, 0.05), mMadera, 0, -0.1, 0.17, g, 0.25);
    pieza(B(0.05, 0.09, 0.26), mMadera, 0, -0.03, 0.39, g);
    for (let i = 0; i < 9; i++) { const c = pieza(B(0.07, 0.013, 0.013), mLaton, -0.08 - i * 0.028, -0.01 - i * i * 0.0035, -0.02, g); c.rotation.z = -i * 0.07; }
    pieza(B(0.12, 0.16, 0.26), mOliva, -0.33, -0.25, -0.05, g);
    tubo(0.016, 0.016, new V3(0, -0.06, -0.12), new V3(-0.3, -0.75, -0.45), mMetal, g);
    tubo(0.016, 0.016, new V3(0, -0.06, -0.12), new V3(0.3, -0.75, -0.45), mMetal, g);
    tubo(0.016, 0.016, new V3(0, -0.06, -0.05), new V3(0, -0.8, 0.35), mMetal, g);
    g.visible = false; return { g, muzz: -0.86 };
  }
  const mg = modeloMG(); vm.add(mg.g);
  function paracaidas(color) {
    const g = new THREE.Group(), a0 = Math.PI * 0.42, R = 3.6, rim = R * Math.sin(a0), yTop = 6.2;
    const cup = new THREE.Mesh(new THREE.SphereGeometry(R, 18, 7, 0, Math.PI * 2, 0, a0), new THREE.MeshLambertMaterial({ color: lin(color), emissive: lin(color).multiplyScalar(0.45), side: THREE.DoubleSide }));
    cup.scale.y = 0.55; cup.position.y = yTop - R * 0.55; cup.castShadow = true; g.add(cup);
    const yRim = cup.position.y + R * 0.55 * Math.cos(a0), pts = [];
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; pts.push(new V3(0, 1.75, 0), new V3(Math.cos(a) * rim, yRim, Math.sin(a) * rim)); }
    g.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0x3a3a32 })));
    return g;
  }
  const brazos = new THREE.Group(); vm.add(brazos);
  let texTat = null, vmHoy = false, matCamu = null;
  function mangaHoy(codo, mano) { // manga larga de camuflaje árido con puño, por encima del antebrazo
    if (!matCamu) { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#a3966f'; x.fillRect(0, 0, 64, 64); for (let i = 0; i < 260; i++) { x.fillStyle = ['#7d7650', '#5f6340', '#b9ad88', '#8c8058'][i % 4]; x.fillRect(Math.floor(Math.random() * 16) * 4, Math.floor(Math.random() * 16) * 4, 4 + 4 * (i % 3), 4 + 4 * (i % 2)); } const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 2); t.magFilter = THREE.NearestFilter; matCamu = new THREE.MeshLambertMaterial({ map: t, fog: false }); }
    const fin = codo.clone().lerp(mano, 0.9), lejos = codo.clone().add(codo.clone().sub(mano).multiplyScalar(0.5));
    tubo(0.068, 0.043, lejos, fin, matCamu, brazos); tubo(0.045, 0.04, fin, codo.clone().lerp(mano, 0.97), new THREE.MeshLambertMaterial({ color: lin(0x2b2d2a), fog: false }), brazos);
  }
  // antebrazo esculpido colocado de la muñeca (en el arma) hacia el codo (fuera de pantalla)
  let matAnte = null;
  function antebrazoEsculpido(lado, mano, codo, pulgar, paleta) {
    const J = Humanos.man.juntas, W = new V3(...J['muneca' + lado]), E = new V3(...J['codo' + lado]);
    const as = E.clone().sub(W).normalize(), bs = new V3(0, 0, -1).addScaledVector(as, -as.z * -1).projectOnPlane(as).normalize();
    const at = codo.clone().sub(mano).normalize(), bt = pulgar.clone().projectOnPlane(at).normalize();
    const Ms = new THREE.Matrix4().makeBasis(as, bs, new V3().crossVectors(as, bs)), Mt = new THREE.Matrix4().makeBasis(at, bt, new V3().crossVectors(at, bt));
    const R = Mt.multiply(Ms.transpose());
    const m = new THREE.Matrix4().makeTranslation(mano.x, mano.y, mano.z).multiply(R).multiply(new THREE.Matrix4().makeTranslation(-W.x, -W.y, -W.z));
    matAnte = matAnte || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, fog: false });
    const malla = new THREE.Mesh(Humanos.geometria('antebrazo' + lado, paleta), matAnte);
    malla.matrixAutoUpdate = false; malla.matrix.copy(m); malla.frustumCulled = false; brazos.add(malla);
    return { m, W, E };
  }
  function construyeBrazos(izqZ, tat) {
    while (brazos.children.length) brazos.remove(brazos.children[0]);
    if (Humanos.listo) {
      const paleta = Humanos.paletaAvatar(Progreso.P.avatar);
      const hI = new V3(-0.01, -0.07, izqZ), cI = new V3(-0.16, -0.42, 0.14), hD = new V3(0.025, -0.1, 0.17), cD = new V3(0.16, -0.42, 0.42);
      const iz = vmHoy ? null : antebrazoEsculpido('I', hI, cI, new V3(0.3, 0.6, -1), paleta);
      if (!vmHoy) antebrazoEsculpido('D', hD, cD, new V3(-0.4, 1, -0.4), paleta);
      manoFP(new V3(hI.x, hI.y + 0.035, hI.z - 0.02), 'I', vmHoy ? 0x2b2d2a : paleta[0]); manoFP(new V3(hD.x - 0.012, hD.y + 0.04, hD.z - 0.03), 'D', vmHoy ? 0x2b2d2a : paleta[0]);
      if (vmHoy) { mangaHoy(cI, hI); mangaHoy(cD, hD); return; }
      if (tat && tat !== 'ninguno') {
        const c = document.createElement('canvas'); c.width = 128; c.height = 128;
        Progreso.dibujaTatuaje(tat, c.getContext('2d'), 64, 64, 1.45);
        if (texTat) texTat.dispose(); texTat = new THREE.CanvasTexture(c); texTat.encoding = THREE.sRGBEncoding;
        const p = iz.W.clone().lerp(iz.E, 0.45).applyMatrix4(iz.m), eje = cI.clone().sub(hI).normalize();
        const z = new V3(-0.22, 0.22, 0.42).sub(p).normalize(), y = eje.clone().addScaledVector(z, -eje.dot(z)).normalize(), x = new V3().crossVectors(y, z);
        const dec = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.06), new THREE.MeshLambertMaterial({ map: texTat, transparent: true, fog: false, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
        dec.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z)); dec.position.copy(p).addScaledVector(z, 0.04); brazos.add(dec);
      }
      return;
    }
    const hI = new V3(-0.005, -0.05, izqZ), cI = new V3(-0.2, -0.32, 0.1), hD = new V3(0.02, -0.07, 0.15), cD = new V3(0.13, -0.31, 0.12);
    tubo(0.046, 0.036, cI, hI, mPiel, brazos); tubo(0.062, 0.058, cI.clone().add(new V3(-0.06, -0.1, 0.12)), cI, mManga, brazos);
    tubo(0.048, 0.037, cD, hD, mPiel, brazos);
    tubo(0.064, 0.06, cD.clone().add(new V3(0.05, -0.1, 0.14)), cD, mManga, brazos);
    pieza(new THREE.SphereGeometry(0.036, 10, 8), mPiel, hI.x, hI.y - 0.01, hI.z, brazos).scale.set(1.1, 0.8, 1.4);
    pieza(new THREE.SphereGeometry(0.036, 10, 8), mPiel, hD.x, hD.y - 0.01, hD.z, brazos).scale.set(1.1, 0.8, 1.4);
    if (!tat || tat === 'ninguno') return;
    // calcomanía del tatuaje sobre la cara visible del antebrazo derecho
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    Progreso.dibujaTatuaje(tat, c.getContext('2d'), 64, 64, 1.45);
    if (texTat) texTat.dispose(); texTat = new THREE.CanvasTexture(c); texTat.encoding = THREE.sRGBEncoding;
    const brazo = hI.clone().sub(cI), p = cI.clone().addScaledVector(brazo, 0.74);
    const camLocal = new V3(-0.22, 0.22, 0.42), z = camLocal.clone().sub(p).normalize();
    const eje = brazo.clone().normalize(), y = eje.clone().addScaledVector(z, -eje.dot(z)).normalize(), x = new V3().crossVectors(y, z);
    const dec = new THREE.Mesh(new THREE.PlaneGeometry(0.075, 0.075), new THREE.MeshLambertMaterial({ map: texTat, transparent: true, fog: false, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
    dec.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    dec.position.copy(p).addScaledVector(z, 0.05); brazos.add(dec);
  }
  const fogonazo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.fogon, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  fogonazo.scale.set(0.35, 0.35, 0.35); fogonazo.visible = false; vm.add(fogonazo);
  const luzDisparo = new THREE.PointLight(0xffc870, 0, 18, 2); cam.add(luzDisparo); luzDisparo.position.set(0, 0, -1);

  // ---------- estado ----------
  let G = null, pausado = true, jugando = false, misionIdx = 0, ARMAS = [], modelos = [];
  const P = { pos: new V3(), yaw: 0, pitch: 0, vida: 100, curas: 2, agach: false, mira: false, arma: 0, granadas: 3, avion: 0, muerto: false, esJugador: true, team: 'L', mov: 0, bob: 0, retroceso: 0 };
  const mov = { x: 0, y: 0 }, teclas = {};
  let disparando = false;
  const NOMBRES = ['Rivas', 'Castro', 'Ortega', 'Mendizábal', 'Ferrer', 'Quesada', 'Barrios', 'Lozano', 'Aranda'];

  function equiparArmas() {
    modelos.forEach(m => vm.remove(m.g));
    const hoy = !!(G && G.m.moderno), E = Progreso.P.equipo, ids = hoy ? ['g36', 'mg4', 'c90'] : [E.p].concat(E.s && E.s !== E.p ? [E.s] : []);
    ARMAS = ids.map(id => { const a = Object.assign({ id }, hoy ? (id === 'c90' ? { nom: 'Lanzacohetes RPG contracarro', tipo: 'mauser', carg: 1, res: G.m.carrosApoyo ? 12 : 7, cad: 0.9, dmg: 0, disp: 0.012, dispM: 0.004, rec: 3.2, auto: false, retro: 0.02, cohete: true } : id === 'mg4' ? { nom: 'Ametralladora ligera 5,56', tipo: 'fao', carg: 100, res: 400, cad: 0.075, dmg: 62, disp: 0.045, dispM: 0.016, rec: 3.6, auto: true, retro: 0.011 } : { nom: 'Fusil de asalto 5,56', tipo: 'z45', carg: 30, res: 300, cad: 0.095, dmg: 68, disp: 0.026, dispM: 0.007, rec: 1.9, auto: true, retro: 0.012 }) : Progreso.armaStats(id)); a.res = Math.round(a.res * (AJ.dif >= 1.5 ? 0.6 : 1)); a.res0 = a.res; a.mun = a.carg; return a; });
    vmHoy = hoy; modelos = ids.map(id => { const m = modeloArma(id); m.g.visible = false; vm.add(m.g); return m; });
    construyeBrazos(modelos[0].izq, E.tat);
  }

  // ---------- partículas y trazadoras ----------
  const efectos = [], trazas = [];
  const geoTraza = new THREE.BoxGeometry(0.025, 0.025, 2.2), matTraza = new THREE.MeshBasicMaterial({ color: lin(0xffd27a), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false });
  function trazadora(de, a) {
    const d = a.clone().sub(de), L = d.length(); if (L < 4) return;
    const m = new THREE.Mesh(geoTraza, matTraza); m.position.copy(de); m.lookAt(a); scene.add(m);
    trazas.push({ m, dir: d.divideScalar(L), L, t: 0 });
  }
  function particula(pos, color, tam, vida, crece, vy, aditivo) {
    if (Sierra.estado) return Sierra.particula(pos, color, tam, vida, crece, vy, aditivo); // en el valle de montaña las partículas van por GPU
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: aditivo ? T.fogon : T.bocanada, color: lin(color), transparent: true, depthWrite: false, blending: aditivo ? THREE.AdditiveBlending : THREE.NormalBlending }));
    sp.position.copy(pos); sp.scale.setScalar(tam); sp.material.rotation = Math.random() * 6; scene.add(sp);
    efectos.push({ sp, t: 0, vida, tam, crece, vy: vy || 0, adit: !!aditivo });
  }
  function chispas(p) { for (let i = 0; i < 5; i++) particula(p.clone().add(new V3(rnd(-.15, .15), rnd(-.1, .2), rnd(-.15, .15))), 0xffe9a8, rnd(0.08, 0.2), rnd(0.12, 0.25), 1.5, rnd(0.5, 2), true); }
  const geoVaina = new THREE.CylinderGeometry(0.006, 0.0065, 0.05, 6), matVaina = new THREE.MeshPhongMaterial({ color: lin(0xc9a24a), shininess: 90, specular: lin(0xfff0c0) }), vainas = [];
  function vaina() {
    cam.updateMatrixWorld(); const m = new THREE.Mesh(geoVaina, matVaina), e = cam.matrixWorld.elements;
    const dx = new V3(e[0], e[1], e[2]), up = new V3(e[4], e[5], e[6]), fw = new V3(-e[8], -e[9], -e[10]);
    m.position.setFromMatrixPosition(cam.matrixWorld).addScaledVector(dx, P.mira ? 0.06 : 0.24).addScaledVector(up, P.mira ? -0.06 : -0.17).addScaledVector(fw, 0.42); m.rotation.set(rnd(0, 3), rnd(0, 3), rnd(0, 3)); scene.add(m);
    vainas.push({ m, v: dx.multiplyScalar(rnd(1.8, 2.8)).addScaledVector(up, rnd(1.6, 2.6)).addScaledVector(fw, rnd(-0.4, 0.4)), t: 0, w: rnd(8, 16), suelo: false });
    if (vainas.length > 40) scene.remove(vainas.shift().m);
  }
  function actualizaVainas(dt) {
    for (let i = vainas.length - 1; i >= 0; i--) {
      const c = vainas[i]; c.t += dt; if (c.t > 6) { scene.remove(c.m); vainas.splice(i, 1); continue; }
      if (c.suelo) continue;
      c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.w * dt; c.m.rotation.z += c.w * 0.6 * dt;
      const h = H(c.m.position.x, c.m.position.z) + 0.012;
      if (c.m.position.y <= h) { c.m.position.y = h; if (c.v.y < -1.2 && !c.bote) { c.bote = true; c.v.y *= -0.3; c.v.x *= 0.4; c.v.z *= 0.4; } else { c.suelo = true; c.m.rotation.set(Math.PI / 2, 0, rnd(0, 6)); } }
    }
  }
  // impacto de bala: en el suelo levanta tierra y deja la marca; en piedra o muro saltan esquirlas
  const marcasBala = [];
  function impactoBala(p) {
    const h = H(p.x, p.z);
    if (p.y - h < 0.35) {
      polvo(p, 2, 0.4); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(geoGota, World.mat(0x8a7456)); m.scale.setScalar(rnd(0.8, 2)); m.position.copy(p); scene.add(m); gotas.push({ m, v: new V3(rnd(-1.5, 1.5), rnd(2, 4.5), rnd(-1.5, 1.5)), seco: true }); }
      const d = new THREE.Mesh(geoMancha, new THREE.MeshBasicMaterial({ map: texMancha, color: lin(0x3a2c1e), transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      d.position.set(p.x, h + 0.03, p.z); d.scale.setScalar(rnd(0.22, 0.4)); d.rotation.y = rnd(0, 6); scene.add(d); marcasBala.push(d); if (marcasBala.length > 36) { const v = marcasBala.shift(); scene.remove(v); v.material.dispose(); }
    } else { particula(p, 0xd8ccb8, 0.3, rnd(0.35, 0.6), 2.2, 0.5); chispas(p); for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(geoGota, World.mat(0x9a8c7a)); m.scale.setScalar(rnd(0.7, 1.6)); m.position.copy(p); scene.add(m); gotas.push({ m, v: new V3(rnd(-2.2, 2.2), rnd(0.5, 3), rnd(-2.2, 2.2)), seco: true }); } }
  }
  function polvo(p, n, tam) { for (let i = 0; i < (n || 2); i++) particula(p.clone().add(new V3(rnd(-.2, .2), rnd(0, .3), rnd(-.2, .2))), 0xc9a982, tam || 0.55, rnd(0.6, 1.1), 1.8, 0.45); }
  // sangre: bruma roja, gotas que caen y dejan mancha, y charco bajo los caídos
  const texMancha = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = Math.random() * (i < 8 ? 9 : 22), s = i < 8 ? 9 + Math.random() * 8 : 1.5 + Math.random() * 4.5; const gr = x.createRadialGradient(32 + Math.cos(a) * r, 32 + Math.sin(a) * r, 0, 32 + Math.cos(a) * r, 32 + Math.sin(a) * r, s); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.7, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); }
    return new THREE.CanvasTexture(c);
  })();
  const geoMancha = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), geoGota = new THREE.SphereGeometry(0.022, 5, 4), matGota = new THREE.MeshBasicMaterial({ color: lin(0x5c0808) });
  const gotas = [], manchas = [], charcos = [];
  function mancha(x, z, tam, crece) {
    const m = new THREE.Mesh(geoMancha, new THREE.MeshBasicMaterial({ map: texMancha, color: lin(0x4f0707), transparent: true, opacity: 0.88, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    const y = H(x, z); m.position.set(x, y + 0.03, z); m.rotation.y = Math.random() * 6.28;
    m.rotation.x = (H(x, z + 0.6) - H(x, z - 0.6)) / 1.2; m.rotation.z = -(H(x + 0.6, z) - H(x - 0.6, z)) / 1.2;
    m.scale.setScalar(crece ? 0.15 : tam); m.renderOrder = 2; scene.add(m); manchas.push(m);
    if (crece) charcos.push({ m, tam, t: 0 });
    if (manchas.length > 70) { const v = manchas.shift(); scene.remove(v); v.material.dispose(); }
  }
  function sangre(p, dir, fuerte) {
    particula(p, 0x7a0d0d, fuerte ? 0.55 : 0.4, 0.38, 1.6, -0.5);
    const n = fuerte ? 9 : 5;
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(geoGota, matGota); m.position.copy(p); m.scale.setScalar(rnd(0.6, 1.6)); scene.add(m);
      const v = new V3(rnd(-1.6, 1.6), rnd(0.5, 3), rnd(-1.6, 1.6)); if (dir) v.addScaledVector(dir, rnd(1.5, 4.5));
      gotas.push({ m, v });
    }
  }
  function actualizaSangre(dt) {
    for (let i = fuegos.length - 1; i >= 0; i--) { const f = fuegos[i]; f.t -= dt; f.n -= dt; if (f.t <= 0) { fuegos.splice(i, 1); continue; }
      if (f.lejos) { if (f.n <= 0) { f.n = 0.7; particula(f.p.clone().add(new V3(rnd(-2, 2), 2, rnd(-2, 2))), 0x26221f, rnd(7, 11), rnd(9, 13), 2.6, rnd(3, 4.5)); } continue; }
      if (f.n <= 0) { f.n = 0.12; const q = f.p.clone().add(new V3(rnd(-3, 3), rnd(0.2, 1), rnd(-3, 3))); particula(q, 0xff8a28, rnd(1.5, 3), rnd(0.4, 0.8), 1.2, 2.2, true); if (Math.random() < 0.5) particula(q.clone().add(new V3(0, 2, 0)), 0x2a2622, rnd(2.5, 4.5), rnd(2, 3.5), 2, 2.6); } }
    for (let i = gotas.length - 1; i >= 0; i--) {
      const g = gotas[i]; g.v.y -= 9.8 * dt; g.m.position.addScaledVector(g.v, dt);
      if (g.m.position.y <= H(g.m.position.x, g.m.position.z) + 0.02) { scene.remove(g.m); gotas.splice(i, 1); if (!g.seco && Math.random() < 0.7) mancha(g.m.position.x, g.m.position.z, rnd(0.12, 0.38)); }
    }
    for (let i = charcos.length - 1; i >= 0; i--) { const c = charcos[i]; c.t += dt; const k = Math.min(1, c.t / 5); c.m.scale.setScalar(0.15 + (c.tam - 0.15) * (1 - (1 - k) * (1 - k))); if (k >= 1) charcos.splice(i, 1); }
  }
  const fuegos = [];
  const ascuas = [], matAscua = new THREE.MeshBasicMaterial({ color: lin(0xffb040), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  function lanzaAscuas(p, n, fuerza) { // chispas y metralla incandescente que salen despedidas y caen
    if (AJ.calidad === 'baja') n = Math.ceil(n / 2);
    for (let i = 0; i < n && ascuas.length < 160; i++) { const m = new THREE.Mesh(geoTraza, matAscua); m.scale.set(rnd(0.7, 1.4), rnd(0.7, 1.4), rnd(0.08, 0.26)); m.position.copy(p); scene.add(m); const a = rnd(0, 6.28), e = rnd(0.15, 1.45), v = fuerza * rnd(0.5, 1.2); ascuas.push({ m, v: new V3(Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v, Math.sin(a) * Math.cos(e) * v), t: rnd(0.7, 1.6) }); }
  }
  function bolaDeFuego(p, r) { // núcleo blanco, llamas amarillas y naranjas que se abren, y el rojo oscuro que queda
    particula(p.clone().add(new V3(0, r * 0.25, 0)), 0xfffbe0, r * 1.6, 0.22, 1.4, 0, true);
    for (let i = 0; i < 7; i++) particula(p.clone().add(new V3(rnd(-r, r) * 0.45, rnd(0.1, 0.7) * r, rnd(-r, r) * 0.45)), i % 2 ? 0xffd060 : 0xff8a20, r * rnd(0.6, 1.1), rnd(0.3, 0.6), 1.7, r * 0.5, true);
    for (let i = 0; i < 5; i++) particula(p.clone().add(new V3(rnd(-r, r) * 0.6, rnd(0.3, 1.1) * r, rnd(-r, r) * 0.6)), 0xc8401a, r * rnd(0.5, 0.9), rnd(0.6, 1.1), 1.5, r * 0.7, true);
    for (let i = 0; i < 6; i++) particula(p.clone().add(new V3(rnd(-r, r) * 0.5, rnd(0.4, 1.3) * r, rnd(-r, r) * 0.5)), 0x1c1815, r * rnd(0.6, 1.1), rnd(1.4, 2.8), 2.2, r * 0.55);
  }
  function explosionGrande(p) {
    if (Sierra.estado) { Sierra.explota(p, 7); G.temblor = Math.max(G.temblor, clamp(1.3 - p.distanceTo(cam.position) / 260, 0, 1)); }
    bolaDeFuego(p, 7); lanzaAscuas(p.clone().add(new V3(0, 1, 0)), 46, 26);
    fuegos.push({ p: p.clone(), t: 9, n: 0 });
    particula(p.clone().add(new V3(0, 2, 0)), 0xfff0b0, 16, 0.35, 1.6, 0, true);
    for (let i = 0; i < 6; i++) particula(p.clone().add(new V3(rnd(-4, 4), rnd(1, 5), rnd(-4, 4))), 0xff9a30, rnd(5, 9), rnd(0.35, 0.7), 1.5, 3, true);
    for (let i = 0; i < 16; i++) particula(p.clone().add(new V3(rnd(-5, 5), rnd(0, 3), rnd(-5, 5))), i % 3 ? 0x8f7a5c : 0x2e2822, rnd(4, 8), rnd(2.5, 5), 2.4, rnd(1, 3.5));
    for (let i = 0; i < 9; i++) particula(p.clone().add(new V3(rnd(-2, 2), 3 + i * 2.6, rnd(-2, 2))), 0x3a332c, rnd(5, 8), rnd(4, 7), 1.8, rnd(2.5, 4.5));
    for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(geoGota, World.mat(0x6b5a44)); m.scale.setScalar(rnd(4, 11)); m.position.copy(p).add(new V3(0, 0.5, 0)); scene.add(m); gotas.push({ m, v: new V3(rnd(-11, 11), rnd(8, 20), rnd(-11, 11)), seco: true }); }
    const c = new THREE.Mesh(geoMancha, new THREE.MeshBasicMaterial({ map: texMancha, color: lin(0x241d17), transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    c.position.set(p.x, H(p.x, p.z) + 0.04, p.z); c.scale.setScalar(13); c.rotation.y = Math.random() * 6; scene.add(c);
  }
  function explosionFx(p) {
    if (Sierra.estado) { Sierra.explota(p, 3); G.temblor = Math.max(G.temblor, clamp(0.8 - p.distanceTo(cam.position) / 200, 0, 0.8)); }
    bolaDeFuego(p, 2.6); lanzaAscuas(p.clone().add(new V3(0, 0.6, 0)), 16, 15);
    particula(p.clone().add(new V3(0, 1, 0)), 0xffd890, 6, 0.28, 2, 0, true);
    for (let i = 0; i < 12; i++) particula(p.clone().add(new V3(rnd(-2, 2), rnd(0, 2), rnd(-2, 2))), i < 4 ? 0x3a3128 : 0x9a8668, rnd(2, 4), rnd(1.8, 3.4), 2.2, rnd(0.5, 2.2));
  }
  function actualizaEfectos(dt) {
    if (trozos.length) actualizaTrozos(dt);
    for (let i = efectos.length - 1; i >= 0; i--) {
      const e = efectos[i]; e.t += dt; const k = e.t / e.vida;
      if (k >= 1) { scene.remove(e.sp); e.sp.material.dispose(); efectos.splice(i, 1); continue; }
      e.sp.scale.setScalar(e.tam * (1 + e.crece * k)); e.sp.material.opacity = (1 - k) * (e.adit ? 1 : 0.8); e.sp.position.y += e.vy * dt;
    }
    for (let i = vuelos.length - 1; i >= 0; i--) { const v = vuelos[i]; v.t -= dt; v.g.position.addScaledVector(v.d, 140 * dt); if (v.t < 3) v.g.position.y += 30 * dt; if (v.t <= 0) { scene.remove(v.g); vuelos.splice(i, 1); } }
    for (let i = ascuas.length - 1; i >= 0; i--) { const a = ascuas[i]; a.t -= dt; a.v.y -= 16 * dt; a.m.position.addScaledVector(a.v, dt); _v.copy(a.m.position).add(a.v); a.m.lookAt(_v); if (a.t <= 0 || a.m.position.y < H(a.m.position.x, a.m.position.z)) { scene.remove(a.m); ascuas.splice(i, 1); } }
    for (let i = trazas.length - 1; i >= 0; i--) {
      const t = trazas[i]; t.t += dt * 320; t.m.position.addScaledVector(t.dir, dt * 320);
      if (t.t >= t.L) { scene.remove(t.m); trazas.splice(i, 1); }
    }
  }

  // ---------- gritos ----------
  let gritoT = 0;
  function cartel(txt) { const el = $('grito'); el.textContent = txt; el.classList.remove('ver'); void el.offsetWidth; el.classList.add('ver'); }
  let avisoT = 0;
  function aviso(txt, s) { const el = $('aviso'); el.textContent = txt; el.style.opacity = 1; avisoT = s || 3; }
  function voz(clave, txt, g, pan, t0) { Snd.voz(clave, g, pan, t0); if (txt) cartel(txt); }
  function gritoViva() {
    if (!G || G.vivaCD > 0) return;
    const esp = G.vivaN++ % 2 === 0;
    voz(esp ? 'viva_espana' : 'viva_legion', esp ? '¡VIVA ESPAÑA!' : '¡VIVA LA LEGIÓN!');
    setTimeout(() => { if (G) { Snd.voz('coro_viva', 1); cartel('¡VIVA!'); } }, 1150);
    G.viva = 15; G.vivaCD = 22;
    aviso('Moral alta: la escuadra se lanza adelante y el enemigo se agacha', 3);
  }
  function gritoAliado(s) {
    const vivos = G.sold.filter(x => x.team === 'L' && !x.muerto); if (!vivos.length) return;
    s = s || vivos[Math.floor(Math.random() * vivos.length)];
    const op = [['viva_legion_b', '¡VIVA LA LEGIÓN!'], ['a_mi_b', '¡A MÍ LA LEGIÓN!'], ['viva_espana_b', '¡VIVA ESPAÑA!'], ['fuego', null], ['cubridme', null], ['coro_legion', '¡VIVA LA LEGIÓN!']];
    const o = op[Math.floor(Math.random() * op.length)];
    voz(o[0], o[1], 0.75, panDe(s.pos));
  }

  // ---------- soldados ----------
  function crearSoldado(team, x, z, k, extra) {
    if (G.m.mapa && !(extra && extra.elev)) { const q = World.libreCerca(x, z); if (q) { x = q[0]; z = q[1]; } }
    const m = World.soldado(team, k, extra && extra.av);
    const s = Object.assign({ team, ...m, pos: new V3(x, H(x, z), z), yaw: 0, vida: team === 'L' ? 100 : G.m.moderno ? 85 : 60, muerto: false, agach: false, estado: 'idle', t: rnd(0, 2), tirT: rnd(1, 3), visT: rnd(0, 0.8), obj: null, alerta: false, anim: Math.random() * 6, mueve: false, dest: null, cad: rnd(2.6, 4.2), muertoT: 0, rafaga: 0, apunta: 0, ciclo: Math.random() * 4, polvoT: 0 }, extra || {});
    if (G.m.moderno && !s.civil) { s.tipoArma = 'fao'; if (team === 'L' && k % 2 === 0) s.mg = true; }
    scene.add(m.g); G.sold.push(s); return s;
  }
  function panDe(p) { const rel = Math.atan2(-(p.x - P.pos.x), -(p.z - P.pos.z)) - P.yaw; return clamp(-Math.sin(rel), -1, 1); }
  function dist2D(a, b) { return Math.hypot(a.x - b.x, a.z - b.z); }
  const _o = new V3(), _d = new V3();
  function ojo(s, out) { return out.set(s.pos.x, s.pos.y + (s.agach ? 1.05 : 1.6), s.pos.z); }
  function puedeVer(a, b) {
    ojo(a, _o); _d.set(b.pos.x, b.pos.y + (b.agach ? 1.0 : 1.4), b.pos.z).sub(_o);
    const L = _d.length(); if (L > 190) return false; _d.divideScalar(L);
    return World.obstaculo(_o, _d, L) >= L - 0.7;
  }
  function boca(s) { return new V3(s.pos.x - Math.sin(s.yaw) * 0.85, s.pos.y + (s.agach ? 1.0 : 1.42), s.pos.z - Math.cos(s.yaw) * 0.85); }

  function herir(s, dmg, desde, porJugador, cabeza, tipo, autor) {
    if (s.muerto || s.aire) return;
    if (s.esJugador) {
      if (G.vuelo) return;
      G.ultGolpe = { tipo: tipo || 'bala', agach: !!P.agach, t: G.t };
      if (G.caza) { dmg *= 0.45; G.temblor = Math.max(G.temblor, 0.55); if (!(G.cazaAv > G.t) && P.vida - dmg > 0) { G.cazaAv = G.t + 2.5; aviso('¡Impacto en el avión! Aguanta al ' + Math.ceil(P.vida - dmg) + ' %' + (P.vida - dmg < 45 ? ' · sube y aléjate' : ''), 2); } if (P.vida - dmg <= 0 && !G.caza.suelo && !G.caza.aterrizando && !G.caza.caido) { $('dano').style.opacity = 0.9; Snd.impacto(); return derriboCaza('¡Te han dado! Motor en llamas: saltas en paracaídas'); } }
      if (G.carro) dmg *= G.carro.jeep ? 0.75 : 0.3;
      P.vida -= dmg; G.minVida = Math.min(G.minVida, P.vida); Snd.impacto(); $('dano').style.opacity = clamp(dmg / 40, 0.35, 0.9);
      const rel = Math.atan2(-(desde.x - P.pos.x), -(desde.z - P.pos.z)) - P.yaw;
      const d = $('dir'); d.style.transform = 'rotate(' + (-rel) + 'rad)'; d.style.opacity = 1; G.dirT = 1.2;
      if (P.vida <= 0) { P.vida = 0; P.muerto = true; G.finT = 2.5; aviso('Has caído', 4); }
      return;
    }
    if (s.herido > 0) return;
    s.vida -= dmg;
    if (s.vida <= 0 && s.team === 'L' && !s.heridoYa && !s.elev && dmg < 500 && Math.random() < 0.6) { // cae herido: se le puede salvar
      s.heridoYa = true; s.herido = 45; s.venda = 0; s.vida = 1; s.obj = null;
      voz(Math.random() < 0.5 ? 'herido' : 'sanitario', null, 0.9, panDe(s.pos)); aviso('¡' + s.nombre + ' está herido! Llega hasta él para vendarlo', 3.5); return;
    }
    if (s.vida <= 0) {
      if (s.jefe) { // sin su jefe, la partida se desbanda
        let n = 0; for (const e of G.sold) if (e.team === 'E' && !e.muerto && e !== s && e.fase === G.faseI) { e.estado = 'huye'; e.dest = { x: e.pos.x + rnd(-30, 30), z: e.pos.z + (e.pos.z < P.pos.z ? -150 : 150) }; e.fase = -1; n++; }
        G.jefeCaido = true; cartel('¡HA CAÍDO SU JEFE!'); aviso(n ? 'Sin jefe, los demás huyen' : 'El jefe de la partida ha caído', 3);
      }
      s.muerto = true; s.muertoT = 0; s.estado = 'muerto'; s.caida = Math.floor(Math.random() * 3); s.caidaLado = Math.random() < 0.5 ? 1 : -1; if (s.brillo) s.brillo.visible = false;
      if (s.team === 'E' && !porJugador && autor && autor.team === 'L') autor.bajasM = (autor.bajasM || 0) + 1;
      if (s.humano) { s.armL.rotation.set(rnd(-0.6, 1.2), 0, rnd(-1.4, -0.3)); s.armR.rotation.set(rnd(-0.6, 1.2), 0, rnd(0.3, 1.4)); s.codoL.rotation.set(rnd(0, 1), 0, 0); s.codoR.rotation.set(rnd(0, 1), 0, 0); } if (s.humano) { s.arma.position.set(0.35, 1.05, -0.25); s.arma.rotation.set(0, 0.9, 1.4); } if (!s.elev) setTimeout(() => G && s.g.parent && mancha(s.pos.x - Math.sin(s.yaw) * 0.5, s.pos.z - Math.cos(s.yaw) * 0.5, rnd(0.9, 1.5), true), 700);
      if (s.team === 'E') {
        G.bajas++; if (porJugador) { G.bajasJ++; if (cabeza) G.cabezas++;
          G.rachaN = G.t - (G.rachaT || -99) < 5 ? (G.rachaN || 0) + 1 : 1; G.rachaT = G.t;
          if (G.rachaN === 3) { cartel('¡RACHA!'); G.viva = Math.max(G.viva, 7); aviso('Tres seguidos: la escuadra se crece', 2.5); } }
        if (!s.elev && (pocaMunicion() || Math.random() < 0.65)) soltarBotin(s.pos);
        if (Math.random() < 0.25 && gritoT <= 0) { gritoAliado(); gritoT = 4; }
      } else if (s.civil) { G.civiles = (G.civiles || 0) + 1; aviso(porJugador ? '¡Has matado a un civil! Mira antes de disparar' : 'Ha muerto un civil', 3.5); }
      else { voz(Math.random() < 0.5 ? 'herido' : 'sanitario', null, 0.8, panDe(s.pos)); aviso('Ha caído el legionario ' + s.nombre, 2.5); }
    } else { s.golpe = 0.4; if (s.team === 'E' && s.estado !== 'carga') { s.estado = 'cubierto'; s.agach = true; s.t = rnd(1.5, 3); s.alerta = true; } }
  }

  const _hit = new V3();
  function trazar(o, dir, maxD, equipo, holg) {
    const dObs = World.obstaculo(o, dir, maxD);
    let mejor = null, mt = dObs, cabeza = false;
    for (const s of G.sold) {
      if (s.muerto || s.team === equipo) continue;
      const esf = s.agach ? [[1.27, 0.15, true], [0.95, 0.26], [0.65, 0.24], [0.3, 0.2]] : [[1.69, 0.15, true], [1.28, 0.26], [0.9, 0.24], [0.45, 0.2]];
      for (const e of esf) {
        const cx = s.pos.x - o.x, cy = s.pos.y + e[0] - o.y, cz = s.pos.z - o.z;
        const t = cx * dir.x + cy * dir.y + cz * dir.z; if (t < 0 || t > mt) continue;
        const px = cx - dir.x * t, py = cy - dir.y * t, pz = cz - dir.z * t;
        const rr = e[1] * (holg || 1); if (px * px + py * py + pz * pz < rr * rr) { mt = t; mejor = s; cabeza = !!e[2]; }
      }
    }
    return { s: mejor, t: mt, cabeza, obs: dObs };
  }
  function dirCamara(out, spread) { return out.set(rnd(-spread, spread), rnd(-spread, spread), -1).normalize().applyQuaternion(cam.quaternion); }

  function dispararJugador() {
    if (G.puestoJ) return tiroPuesto(G.puestoJ);
    const a = ARMAS[P.arma];
    if (G.recT > 0 || G.cool > 0 || P.muerto) return;
    if (a.mun <= 0) {
      G.cool = 0.3; if (a.res > 0) { Snd.clic(); recargar(); return; }
      const otra = ARMAS.findIndex(x => x.mun + x.res > 0);
      if (otra >= 0) { P.arma = otra; G.cool = 0.6; P.mira = false; G.cambioT = 0.4; construyeBrazos(modelos[P.arma].izq, Progreso.P.equipo.tat); aviso('Sin munición: sacas ' + ARMAS[otra].nom, 2.5); return; }
      if (disparando || G.pedido > 0 || enemigoAMano(9)) acuchillar(); else Snd.clic();
      return;
    }
    a.mun--; G.cool = a.cad; G.tiros++;
    if (a.cohete) { // cohete contracarro: sale con rebufo y estalla donde apuntas
      cam.updateMatrixWorld(); dirCamara(_d, P.mira ? a.dispM : a.disp); cam.getWorldPosition(_o);
      const r = trazar(_o, _d, 320, 'L'); let tI = r.t; for (const c of tanquesVivos()) { _v.set(c.pos.x - _o.x, c.pos.y + 1.4 - _o.y, c.pos.z - _o.z); const k = _v.dot(_d); if (k > 4 && k < tI && _v.addScaledVector(_d, -k).length() < 3) tI = k; }
      const fin = _o.clone().addScaledVector(_d, tI), b = _o.clone().addScaledVector(_d, 1.2), m = new THREE.Mesh(geoTraza, matTraza); m.scale.set(4, 4, 2.2); m.position.copy(b); m.lookAt(fin); scene.add(m);
      G.proy.push({ tipo: 'obus', m, v: _d.clone().multiplyScalar(150), t: Math.max(0.05, (tI - 1.2) / 150), fin, jug: true, r: 8.5, l: 4, solo: true, estela: true });
      Snd.disparo('canon', 0, 0); Snd.silbido(0); G.temblor = Math.max(G.temblor, 0.7); P.retroceso += a.retro;
      for (let i = 0; i < 7; i++) particula(_o.clone().addScaledVector(_d, -0.8 - i * 0.5).add(new V3(rnd(-0.3, 0.3), rnd(-0.2, 0.3), rnd(-0.3, 0.3))), 0xcfc6b4, rnd(1.2, 2.4), rnd(1, 2), 2.4, 0.4); // rebufo
      particula(b, 0xffe2a0, 2.2, 0.12, 1.5, 0, true); modelos[P.arma].g.children.forEach(o => { if (o.position.z < -0.62 && o.position.x === 0 && o.position.y === 0) o.visible = false; }); G.coheteVisto = false;
      for (const s of G.sold) if (s.team === 'E' && !s.muerto && dist2D(s.pos, P.pos) < 160) s.alerta = true;
      if (a.mun <= 0 && a.res > 0) recargar();
      return;
    }
    Snd.disparo(a.tipo); if (a.id === 'mauser') Snd.cerrojo();
    fogonazo.visible = true; fogonazo.material.rotation = Math.random() * 6; luzDisparo.intensity = 2.2; G.flashT = 0.05;
    P.retroceso += a.retro;
    const sp = (P.mira ? a.dispM : a.disp) * (P.corriendo ? 3.2 : P.mov > 0.2 ? 1.8 : 1) * (P.agach ? 0.7 : 1);
    cam.updateMatrixWorld(); dirCamara(_d, sp); cam.getWorldPosition(_o);
    const r = trazar(_o, _d, 320, 'L', P.mira ? 1.7 : 1.25);
    { const dr = tiroADron(_o, _d, r.t); if (dr) { G.aciertos++; dr.hp -= a.dmg; chispas(dr.pos); if (dr.hp <= 0) derribarDron(dr, true); else marcaImpacto(false); } }
    _hit.copy(_o).addScaledVector(_d, r.t);
    if (r.s) { G.aciertos++; sangre(_hit, _d, r.cabeza); herir(r.s, a.dmg * (r.cabeza ? 2.5 : 1) * rnd(0.85, 1.1), P.pos, true, r.cabeza); marcaImpacto(r.s.muerto); }
    else if (r.t < 319) impactoBala(_hit);
    for (const e of G.sold) { // fuego de supresión: la bala que pasa rozando le hace esconderse y le estropea la puntería
      if (e.team !== 'E' || e.muerto || e === r.s || e.estado === 'carga' || e.estado === 'huye' || e.elev) continue;
      _v.set(e.pos.x - _o.x, e.pos.y + 1.2 - _o.y, e.pos.z - _o.z); const k = _v.dot(_d); if (k < 2 || k > r.t + 3) continue;
      if (_v.addScaledVector(_d, -k).lengthSq() < 3.2) { e.alerta = true; e.suprimido = G.t + 2.2; e.apunta = Math.max(e.apunta || 0, rnd(0.7, 1.3)); if (e.estado === 'asomado' || e.estado === 'para') { e.estado = 'cubierto'; e.agach = true; e.t = rnd(1.0, 2.2); G.suprimidos = (G.suprimidos || 0) + 1; } }
    }
    // humo de la boca y vaina (el Mauser la saca al accionar el cerrojo)
    { const b = new V3(); fogonazo.getWorldPosition(b); particula(b, 0xb8b4ac, 0.12, rnd(0.5, 0.8), 3.5, 0.35); }
    if (a.id === 'mauser') setTimeout(() => G && !P.muerto && vaina(), 420); else vaina();
    for (const s of G.sold) if (s.team === 'E' && !s.muerto && dist2D(s.pos, P.pos) < 130) s.alerta = true;
    if (a.mun === 0 && a.res > 0) setTimeout(() => G && !G.recT && ARMAS[P.arma] === a && a.mun === 0 && recargar(), 350);
  }
  function recargar() {
    if (G.nido) return recargaNido();
    const a = ARMAS[P.arma];
    if (G.recT > 0 || a.mun >= a.carg || a.res <= 0) return;
    G.recT = a.rec; Snd.recarga(); P.mira = false;
    if (Math.random() < 0.4) voz('recargando', null, 0.9);
  }
  function terminaRecarga() { const a = ARMAS[P.arma], n = Math.min(a.carg - a.mun, a.res); a.mun += n; a.res -= n; }
  function armaRpg() { // botón directo al lanzacohetes; otra pulsación vuelve al arma anterior
    if (!G || G.carro || G.nido || P.muerto || G.recT > 0) return; const k = ARMAS.findIndex(a => a.cohete); if (k < 0) return;
    if (P.arma === k) P.arma = G.armaAnt || 0; else { G.armaAnt = P.arma; P.arma = k; aviso('Lanzacohetes RPG: apunta al blindado y FUEGO. Un impacto de lleno lo destruye', 3); }
    G.cool = 0.5; P.mira = false; G.cambioT = 0.4; construyeBrazos(modelos[P.arma].izq, Progreso.P.equipo.tat);
  }
  function cambiarArma() {
    if (G.nido) { aviso('Estás a la ametralladora', 2); return; }
    if (ARMAS.length < 2) { aviso('Compra una segunda arma en la armería', 2); return; }
    if (G.recT > 0) return;
    P.arma = (P.arma + 1) % ARMAS.length; G.cool = 0.5; P.mira = false; G.cambioT = 0.4; construyeBrazos(modelos[P.arma].izq, Progreso.P.equipo.tat);
  }
  function lanzarGranada() {
    if (P.muerto) return;
    if (P.granadas <= 0) { aviso('No te quedan granadas: recoge las que dejan los caídos', 2.5); return; }
    P.granadas--; voz('granada', null, 1);
    cam.getWorldPosition(_o); dirCamara(_d, 0);
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), World.mat(0x3d4a2c));
    m.position.copy(_o).addScaledVector(_d, 0.5); scene.add(m);
    G.proy.push({ tipo: 'granada', m, v: _d.clone().multiplyScalar(17).add(new V3(0, 4.5, 0)), t: 3.2, jug: true });
  }
  // trozos de edificio que caen y se quedan en el suelo como escombro
  const trozos = [], geoTrozo = new THREE.BoxGeometry(1, 1, 1);
  function cae(m, cx, cz, retraso) {
    const g = m.geometry.parameters || { width: m.scale.x, height: m.scale.y, depth: m.scale.z }, w = g.width, h = g.height, d = g.depth, mn = Math.min(w, h, d);
    m.rotation.order = 'YXZ'; const dx = m.position.x - cx, dz = m.position.z - cz, dd = Math.hypot(dx, dz) || 1, sg = Math.random() < 0.5 ? -1 : 1;
    const rx = mn === d ? sg * Math.PI / 2 : 0, rz = mn === w && mn !== d ? sg * Math.PI / 2 : 0;
    trozos.push({ m, v: new V3(dx / dd * rnd(1, 3.2), rnd(0, 2.5), dz / dd * rnd(1, 3.2)), y0: m.position.y, x0: m.rotation.x, z0: m.rotation.z, rx: rx + rnd(-0.22, 0.22), rz: rz + rnd(-0.22, 0.22), mn, t: retraso || 0 });
    if (m.material && m.material.color) { m.material = m.material.clone(); m.material.color.multiplyScalar(0.72); }
  }
  function actualizaTrozos(dt) {
    for (let i = trozos.length - 1; i >= 0; i--) { const q = trozos[i], m = q.m;
      if (q.t > 0) { q.t -= dt; continue; }
      q.v.y -= 16 * dt; m.position.addScaledVector(q.v, dt);
      const ys = H(m.position.x, m.position.z) + q.mn / 2 + 0.05, k = clamp((q.y0 - m.position.y) / Math.max(0.6, q.y0 - ys), 0, 1);
      m.rotation.x = q.x0 + (q.rx - q.x0) * k; m.rotation.z = q.z0 + (q.rz - q.z0) * k;
      if (m.position.y <= ys) { m.position.y = ys; m.rotation.x = q.rx; m.rotation.z = q.rz; m.updateMatrixWorld(); trozos.splice(i, 1); if (dist2D(m.position, P.pos) < 90) { particula(new V3(m.position.x, ys + 0.4, m.position.z), 0xb39a78, rnd(2.5, 4.5), rnd(1.6, 3), 2.2, 0.5); if (Math.random() < 0.35) Snd.explosion(dist2D(m.position, P.pos) * 2.2 + 30, panDe(m.position)); } }
    }
  }
  const escombro = [];
  function sinSuelo(s, dt) { // nadie se queda en el aire: fuera del piso alto, del balcón o de la azotea se cae a la calle
    if (!s.elev) return;
    const h = H(s.pos.x, s.pos.z);
    if (s.muerto && s.balcon && !s.cayo) { s.cayo = true; s.pos.x -= Math.sin(s.yaw) * 1.3; s.pos.z -= Math.cos(s.yaw) * 1.3; { const q = World.libreCerca(s.pos.x, s.pos.z); if (q) { s.pos.x = q[0]; s.pos.z = q[1]; } } s.g.position.x = s.pos.x; s.g.position.z = s.pos.z; } // el que cae muerto en un balcón no cabe tumbado en la losa: se va a la calle
    const apoyo = s.cayo ? false : s.tejado ? Math.hypot(s.pos.x - s.tejado[0], s.pos.z - s.tejado[1]) < 2.4 : World.piso(s.pos.x, s.pos.z, h + s.elev + 0.3, h) > h + 1;
    if (apoyo) return;
    s.cayo = true; s.vCae = (s.vCae || 0) + 18 * dt; s.elev = Math.max(0, s.elev - s.vCae * dt);
    if (!s.elev) { s.vCae = 0; s.cayo = false; s.tejado = null; polvo(s.pos, 2, 0.4); if (!s.muerto) herir(s, 45, s.pos); }
  }
  function derrumbes(caidos) { // edificios y blancos que se vienen abajo
    for (const c of caidos) {
      if (G && G.sold) for (const s of G.sold) if (s.elev && Math.hypot(s.pos.x - c.x, s.pos.z - c.z) < (c.r || 4) + 2) s.cayo = true;
      if (c.piezas) c.piezas.forEach((m, i) => cae(m, c.x, c.z, Math.min(0.9, i * 0.035) + rnd(0, 0.15)));
      if (c.masa) { // la manzana alcanzada suelta cascotes grandes que se quedan en la calle
        const ax = P.pos.x - c.x, az = P.pos.z - c.z, ad = Math.hypot(ax, az) || 1;
        for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(geoTrozo, World.mat([0xd9cdb4, 0xc9b48f, 0x9a8f7c, 0xe2d6bd][i % 4])); m.scale.set(rnd(1.1, 2.7), rnd(0.3, 1.1), rnd(1, 2.3)); m.position.set(c.x + rnd(-2.6, 2.6), c.y + rnd(0.5, 8), c.z + rnd(-2.6, 2.6)); m.rotation.y = rnd(0, 6.28); m.castShadow = true; scene.add(m); cae(m, c.x - ax / ad * 3, c.z - az / ad * 3, rnd(0, 0.5)); escombro.push(m); }
        while (escombro.length > 150) scene.remove(escombro.shift());
      }
      const q = new V3(c.x, c.y, c.z);
      for (let i = 0; i < 12; i++) particula(q.clone().add(new V3(rnd(-c.r, c.r), rnd(0, c.alto * 0.7), rnd(-c.r, c.r))), i % 3 ? 0xb39a78 : 0x5a4c3c, rnd(3, 6.5), rnd(2.5, 5), 2.2, rnd(0.6, 2.4));
      for (let i = 0; i < 16; i++) { const m = new THREE.Mesh(geoGota, World.mat(0x8f7350)); m.scale.set(rnd(8, 22), rnd(6, 14), rnd(8, 22)); m.position.copy(q).add(new V3(rnd(-c.r, c.r) * 0.6, rnd(0.5, c.alto * 0.6), rnd(-c.r, c.r) * 0.6)); scene.add(m); gotas.push({ m, v: new V3(rnd(-7, 7), rnd(3, 12), rnd(-7, 7)), seco: true }); }
      if (c.blanco) { explosionFx(q); fuegos.push({ p: q.clone(), t: 12, n: 0 }); G.bajas += 2; G.bajasJ += 2; }
      G.temblor = Math.max(G.temblor, 0.6); Snd.explosion(dist2D(q, P.pos) * 0.5, panDe(q)); aviso(c.blanco ? '¡Blanco destruido!' : '¡Edificio derribado!', 2);
      if (G_casas) for (const k of G_casas) if (!k.hecho && Math.hypot(k.x - c.x, k.z - c.z) < 1.5) registrarCasa(k, true);
      if (!c.blanco) for (const s of G.sold) if (!s.muerto && (s.team === 'E' || s.civil) && Math.hypot(s.pos.x - c.x, s.pos.z - c.z) < c.r + 0.3) { s.elev = 0; herir(s, 999, q, true); }
    }
  }
  function explotar(p, radio, letal, jug, soloE) { // soloE: fuego de apoyo propio, ajustado para no alcanzar a los nuestros
    explosionFx(p); if (radio >= 12) explosionGrande(p);
    if (jug) for (const T of camionesVivos()) if (T.pos.distanceTo(p) < Math.max(9, radio * 0.85)) destruirCamion(T);
    if (radio >= 10) derrumbes(World.danar(p, radio >= 12 ? 2 : 1, radio));
    const d = dist2D(p, P.pos); Snd.explosion(d, panDe(p)); if (d < 16 && !soloE) { const e = $('tierra'); e.style.transition = 'none'; e.style.opacity = clamp(1.3 - d / 16, 0.3, 1); void e.offsetWidth; e.style.transition = 'opacity 2.6s ease-in'; e.style.opacity = 0; } G.temblor = Math.max(G.temblor, clamp(1.2 - d / 40, 0, 1));
    for (const s of G.sold) {
      if (s.muerto || (soloE && s.team !== 'E')) continue; const ds = s.pos.distanceTo(p);
      if (ds < radio) herir(s, ds < letal ? 999 : 80 * (1 - ds / radio), p, jug);
      else if (s.team === 'E' && ds < radio * 3 && s.estado !== 'carga' && s.estado !== 'huye') { s.alerta = true; s.estado = 'cubierto'; s.agach = true; s.t = rnd(2, 4); }
    }
    if (d < radio && !soloE) herir(P, Math.round((d < letal ? 85 : 55) * (1 - d / radio) + 10), p, false, false, 'explosion');
  }
  // botín: cananas que dejan los caídos; se recogen pasando por encima
  const geoBotin = new THREE.BoxGeometry(0.34, 0.14, 0.2), matBotin = World.mat(0x6b4a2a), matBotin2 = World.mat(0xb8913a);
  function soltarBotin(pos) {
    const g = new THREE.Group(), x = pos.x + rnd(-0.9, 0.9), z = pos.z + rnd(-0.9, 0.9);
    const c = new THREE.Mesh(geoBotin, matBotin); c.castShadow = true; g.add(c); for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.1, 5), matBotin2); b.position.set(-0.12 + i * 0.08, 0.1, 0); g.add(b); }
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.fogon, color: lin(0xffd060), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.setScalar(0.9); sp.position.y = 0.25; g.add(sp);
    g.position.set(x, H(x, z) + 0.1, z); g.rotation.y = Math.random() * 6; scene.add(g);
    (G.botin = G.botin || []).push({ g, sp, t: 180 }); if (G.botin.length > 14) scene.remove(G.botin.shift().g);
  }
  const resIni = a => a.res0 || (Progreso.ARMAS[a.id] || a).res || a.carg * 4;
  const sinMunicion = () => ARMAS.every(a => a.mun + a.res <= 0);
  const pocaMunicion = () => !G.caza && !G.carro && !G.nido && ARMAS.every(a => a.res <= a.carg);
  function darMunicion(k) { ARMAS.forEach(a => { a.res += Math.max(a.carg, Math.round(resIni(a) * k)); }); if (ARMAS[P.arma].mun <= 0 && !G.recT) recargar(); G.avisoMun = 0; }
  function actualizaBotin(dt) {
    const aPie = !G.carro && !G.nido && !G.vuelo && !G.caza && !P.muerto && !(G.salto && G.salto.fase !== 'suelo');
    if (aPie) { // avisos y reparto de munición de la escuadra
      const a = ARMAS[P.arma]; if (G.sumT > 0) G.sumT -= dt;
      if (a.res <= 0 && a.mun <= a.carg * 0.4) {
        let c = null, md = 45; for (const s of G.sold) if (s.team === 'L' && !s.muerto && !s.civil && !(s.herido > 0)) { const d = dist2D(s.pos, P.pos); if (d < md) { md = d; c = s; } }
        if (c && !(G.sumT > 0)) { G.sumT = 45; darMunicion(0.4); Snd.recarga(); aviso('«¡Toma, legionario!» ' + (c.nombre || 'Un compañero') + ' te pasa munición', 3); }
        else if (sinMunicion() && G.avisoMun !== 2) { G.avisoMun = 2; aviso('Sin munición: FUEGO carga a la bayoneta · recoge las cananas marcadas en amarillo', 5); }
        else if (!G.avisoMun) { G.avisoMun = 1; aviso(c ? 'Munición baja: aguanta, un compañero te pasará más' : 'Munición baja: acércate a tu escuadra o recoge las cananas de los caídos', 4); }
      } else if (a.res > 0) G.avisoMun = 0;
    }
    if (!G.botin) return;
    for (let i = G.botin.length - 1; i >= 0; i--) {
      const b = G.botin[i]; b.t -= dt; b.sp.material.opacity = 0.4 + Math.sin(G.t * 5 + i) * 0.2;
      const coge = aPie && Math.hypot(b.g.position.x - P.pos.x, b.g.position.z - P.pos.z) < 2.4;
      if (coge) {
        let txt = '+ munición'; darMunicion(pocaMunicion() ? 0.5 : 0.25);
        const r = Math.random(); if (r < 0.14) { P.granadas++; txt += ' y una granada'; } else if (r < 0.24) { P.curas++; txt += ' y una venda'; }
        aviso(txt, 1.8); Snd.clic();
      }
      if (coge || b.t <= 0) { scene.remove(b.g); G.botin.splice(i, 1); }
    }
  }
  // arma blanca: golpe al enemigo que esté a un paso y delante
  function enemigoAMano(alcance) {
    const alc = alcance || ((Progreso.P.extras || {}).cuchillo ? 3.4 : 3); let mejor = null, md = alc;
    for (const s of G.sold) {
      if (s.team !== 'E' || s.muerto) continue; const d = dist2D(s.pos, P.pos); if (d > md || Math.abs(s.pos.y - P.pos.y) > 1.6) continue;
      let a = Math.atan2(-(s.pos.x - P.pos.x), -(s.pos.z - P.pos.z)) - P.yaw; while (a > Math.PI) a -= 6.283; while (a < -Math.PI) a += 6.283;
      if (Math.abs(a) < (alcance ? 0.7 : 1.0)) { md = d; mejor = s; }
    }
    return mejor;
  }
  function acuchillar() {
    if (P.muerto || G.carro || G.nido || G.vuelo || (G.salto && G.salto.fase !== 'suelo') || G.cuchT > 0) return;
    G.cuchT = (Progreso.P.extras || {}).cuchillo ? 0.55 : 0.9; G.estocada = 0.28; Snd.silbido(0);
    const s = enemigoAMano();
    if (!s) { // sin munición: carga a la bayoneta contra el que esté a pocos pasos
      const o = sinMunicion() && enemigoAMano(9); if (!o) return;
      _o.set(P.pos.x, P.pos.y + 1.2, P.pos.z); _d.set(o.pos.x - P.pos.x, o.pos.y - P.pos.y, o.pos.z - P.pos.z); const d = _d.length(); _d.normalize();
      if (World.obstaculo(_o, _d, d) < d - 0.5) return;
      G.embiste = { s: o, t: 1.1 }; G.cuchT = 1.2; aviso('¡A la bayoneta!', 1.2); if (Math.random() < 0.6) voz('a_mi', null, 1); return;
    }
    if (s.estado === 'carga' && !s.atq && !(s.aturdido > 0) && Math.random() < 0.3 * Math.min(1.4, AJ.dif)) { // en guardia: desvía la hoja y responde enseguida
      Snd.acero(0); chispas(new V3((s.pos.x + P.pos.x) / 2, P.pos.y + 1.3, (s.pos.z + P.pos.z) / 2)); G.temblor = Math.max(G.temblor, 0.2);
      G.cuchT = 0.7; s.golpeT = Math.min(s.golpeT || 0, 0.25); G.tiros++; aviso('¡Te ha parado el golpe! Espera a que arme el suyo', 1.6); return;
    }
    if (s.atq && s.atq.f === 'prep') { G.contras = (G.contras || 0) + 1; aviso('¡Contragolpe!', 1.1); }
    golpeBlanca(s);
  }
  function golpeBlanca(s) {
    const p = new V3(s.pos.x, s.pos.y + (s.agach ? 0.9 : 1.3), s.pos.z);
    sangre(p, _d.set(-Math.sin(P.yaw), 0.2, -Math.cos(P.yaw)), true); Snd.impacto(); G.temblor = Math.max(G.temblor, 0.25);
    herir(s, 999, P.pos, true, false, 'blanca'); G.aciertos++; G.tiros++; G.lento = 0.09; G.blancas = (G.blancas || 0) + 1;
    if (Math.random() < 0.5) voz('a_mi', '¡A MÍ LA LEGIÓN!', 0.9);
  }
  function curar() {
    if (P.muerto) return;
    if (P.curas <= 0) { aviso('No te quedan vendas: recoge las que dejan los caídos', 2.5); return; }
    if (P.vida >= 100) { aviso('No estás herido', 1.5); return; }
    P.curas--; G.curasUsadas = (G.curasUsadas || 0) + 1; P.vida = Math.min(100, P.vida + 50); $('dano').style.opacity = 0; aviso('Te vendas la herida: salud ' + Math.ceil(P.vida), 2.5);
  }
  // ---------- Ceuta 2027: ametralladoras pesadas fijas en los puestos de la valla ----------
  function crearPuestos(f) {
    const ac = new THREE.MeshPhongMaterial({ color: lin(0x2a2c2e), shininess: 40 }), caja = new THREE.MeshLambertMaterial({ color: lin(0x4f5638) });
    G.puestos = [-16, 0, 16].map((dx, i) => {
      const x = f.x + dx, z = f.z - 5.6, y = H(x, z), g = new THREE.Group(), cab = new THREE.Group(); g.position.set(x, y, z);
      for (let k = 0; k < 3; k++) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.25, 6), ac); const a = k * 2.094; p.position.set(Math.sin(a) * 0.32, 0.55, Math.cos(a) * 0.32); p.rotation.set(Math.cos(a) * 0.5, 0, -Math.sin(a) * 0.5); g.add(p); }
      cab.position.y = 1.18; g.add(cab);
      const cu = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.17, 0.62), ac); cab.add(cu);
      const ca = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.15, 8), ac); ca.rotation.x = Math.PI / 2; ca.position.z = -0.85; cab.add(ca);
      const man = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.5, 8), ac); man.rotation.x = Math.PI / 2; man.position.z = -0.6; cab.add(man);
      const mun = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.22, 0.2), caja); mun.position.set(-0.24, -0.02, 0.05); cab.add(mun);
      for (const l of [-1, 1]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 6), ac); e.position.set(l * 0.07, 0, 0.4); cab.add(e); }
      const mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.marca, color: 0xf2b90f, depthTest: false, transparent: true, sizeAttenuation: false, fog: false })); mk.scale.set(0.022, 0.022, 1); mk.renderOrder = 9; mk.position.y = 2.3; g.add(mk);
      scene.add(g);
      if (i !== 1) { const k = G.sold.length, s = crearSoldado('L', x, z + 1.1, k, { hueco: k % 8, cad: 1.6, nombre: NOMBRES[k % NOMBRES.length], muralla: true }); s.mg = true; s.tipoArma = 'fao'; }
      return { g, cab, mk, x, z, y, t: rnd(0, 1), n: 0 };
    });
    setTimeout(() => G && aviso('Hay tres ametralladoras pesadas en los sacos (marca amarilla): ponte en una y FUEGO, no gasta munición', 6), 6000);
  }
  function tiroPuesto(pu) {
    if (G.cool > 0 || P.muerto) return;
    G.cool = 0.07; G.tiros++; pu.n++; Snd.disparo('mg', 0, 0); P.retroceso += 0.004; G.temblor = Math.max(G.temblor, 0.1);
    fogonazo.visible = true; fogonazo.material.rotation = Math.random() * 6; luzDisparo.intensity = 2.4; G.flashT = 0.04;
    cam.updateMatrixWorld(); dirCamara(_d, P.mira ? 0.006 : 0.016); cam.getWorldPosition(_o);
    const r = trazar(_o, _d, 340, 'L', 1.9); _hit.copy(_o).addScaledVector(_d, r.t);
    { const dr = tiroADron(_o, _d, r.t); if (dr) { G.aciertos++; dr.hp -= 60; chispas(dr.pos); if (dr.hp <= 0) derribarDron(dr, true); } }
    if (pu.n % 2 === 0) trazadora(new V3(pu.x - Math.sin(P.yaw) * 1.5, pu.y + 1.2, pu.z - Math.cos(P.yaw) * 1.5), _hit.clone());
    if (r.s) { G.aciertos++; sangre(_hit, _d, true); herir(r.s, 140, P.pos, true, r.cabeza); marcaImpacto(r.s.muerto); } else if (r.t < 339) impactoBala(_hit);
    for (const e of G.sold) { if (e.team !== 'E' || e.muerto || e === r.s) continue; _v.set(e.pos.x - _o.x, e.pos.y + 1.1 - _o.y, e.pos.z - _o.z); const k = _v.dot(_d); if (k < 2 || k > r.t + 4) continue; if (_v.addScaledVector(_d, -k).length() < 1.1 && Math.random() < 0.5) { herir(e, 90, P.pos, true); } } // la bala gruesa atraviesa y alcanza al de al lado
  }
  function actualizaPuestos(dt) {
    let mio = null; if (!P.muerto) for (const pu of G.puestos) if (Math.hypot(P.pos.x - pu.x, P.pos.z - (pu.z + 0.9)) < 1.7) mio = pu;
    if (mio !== G.puestoJ) { G.puestoJ = mio; if (mio) { aviso('Ametralladora pesada: FUEGO sin soltar', 2.5); P.corre = false; } }
    const enem = enemigosVivos();
    for (const pu of G.puestos) {
      pu.mk.visible = pu !== mio;
      if (pu === mio) { pu.cab.rotation.set(clamp(P.pitch, -0.3, 0.5), P.yaw, 0, 'YXZ'); continue; }
      if (pu === G.puestos[1]) continue; // la del centro es la del jugador: sin sirviente
      pu.t -= dt; if (pu.t > 0) continue;
      if (!pu.obj || pu.obj.muerto || pu.raf <= 0) { pu.obj = null; let md = 120; for (const e of enem) { const d = Math.hypot(e.pos.x - pu.x, e.pos.z - pu.z); if (d < md && e.pos.z < pu.z - 4) { md = d; pu.obj = e; } } pu.raf = 9; if (!pu.obj) { pu.t = 0.6; continue; } pu.t = rnd(0.5, 1.2); continue; }
      pu.raf--; pu.t = 0.09; const e = pu.obj, b = new V3(pu.x, pu.y + 1.2, pu.z - 1.2), fin = new V3(e.pos.x + rnd(-0.9, 0.9), e.pos.y + rnd(0.4, 1.5), e.pos.z + rnd(-0.9, 0.9));
      pu.cab.rotation.y = Math.atan2(-(e.pos.x - pu.x), -(e.pos.z - pu.z));
      if (pu.raf % 2) trazadora(b, fin); if (pu.raf % 3 === 0) Snd.disparo('mg', dist2D(b, P.pos) + 5, panDe(b)); particula(b, 0xffffff, 0.5, 0.05, 0.5, 0, true);
      if (Math.random() < 0.035) { sangre(fin, null, false); herir(e, 140, b, false); }
    }
  }
  // ---------- Ceuta 2027: combate aéreo ----------
  function modeloReactor(col) { // caza bimotor de ala en delta con planos canard, morro hacia -z
    const g = new THREE.Group(), M = new THREE.MeshPhongMaterial({ color: lin(col), shininess: 38, specular: lin(0x30343a) }), M2 = new THREE.MeshPhongMaterial({ color: lin(col).multiplyScalar(0.8), shininess: 25 }), osc = new THREE.MeshPhongMaterial({ color: lin(0x1c1e21), shininess: 50 }), blanco = new THREE.MeshLambertMaterial({ color: lin(0xdadcd8) });
    const som = o => { o.castShadow = true; g.add(o); return o; };
    const placa = (pts, grosor, mat) => { const sh = new THREE.Shape(); pts.forEach((q, k) => k ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1])); return new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: grosor, bevelEnabled: true, bevelThickness: grosor * 0.4, bevelSize: grosor * 0.9, bevelSegments: 1 }), mat); };
    // fuselaje torneado: morro afilado, lomo y cola
    const perfil = [[0.001, -8.2], [0.1, -7.9], [0.3, -6.9], [0.5, -5.6], [0.68, -4.1], [0.8, -2.2], [0.86, 0.4], [0.86, 3.2], [0.78, 4.6], [0.66, 5.3]].map(q => new THREE.Vector2(q[0], q[1]));
    const fus = som(new THREE.Mesh(new THREE.LatheGeometry(perfil, 18).rotateX(Math.PI / 2), M)); fus.scale.set(1.18, 0.82, 1);
    const radomo = som(new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.35, 14).rotateX(-Math.PI / 2), M2)); radomo.scale.set(1.18, 0.82, 1); radomo.position.z = -7.55;
    const lomo = som(new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), M)); lomo.scale.set(0.75, 0.6, 6.5); lomo.position.set(0, 0.52, 0.2);
    // cabina de burbuja con su marco
    const cab = new THREE.Mesh(new THREE.SphereGeometry(0.52, 14, 10), new THREE.MeshPhongMaterial({ color: lin(0x6f9fb6), shininess: 160, specular: lin(0xffffff), transparent: true, opacity: 0.62 })); cab.scale.set(0.82, 0.8, 2.5); cab.position.set(0, 0.5, -4.1); g.add(cab);
    const marco = som(new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.035, 6, 14, Math.PI), osc)); marco.position.set(0, 0.5, -3.55);
    // toma de aire ventral, de boca rectangular
    const toma = som(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.62, 4.4), M)); toma.position.set(0, -0.72, -0.9);
    const boca = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.46, 0.08), osc); boca.position.set(0, -0.72, -3.12); g.add(boca);
    const labio = som(new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.7), M2)); labio.position.set(0, -0.4, -3.4);
    // alas en delta con grosor, elevones y raíles de punta
    for (const l of [-1, 1]) {
      const ala = som(placa([[0.75, -2.3], [5.5, 2.9], [5.5, 3.75], [0.75, 4.5]], 0.1, M)); ala.geometry.rotateX(Math.PI / 2); ala.scale.x = l; ala.position.y = -0.12; ala.rotation.z = l * -0.03;
      const elevon = som(placa([[1.0, 4.52], [5.3, 3.8], [5.3, 4.25], [1.0, 5.05]], 0.05, M2)); elevon.geometry.rotateX(Math.PI / 2); elevon.scale.x = l; elevon.position.y = -0.16;
      const canard = som(placa([[0.55, -5.0], [2.35, -3.95], [2.35, -3.55], [0.55, -3.65]], 0.06, M)); canard.geometry.rotateX(Math.PI / 2); canard.scale.x = l; canard.position.y = 0.2; canard.rotation.z = l * -0.2;
      const rail = som(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 2.6, 8).rotateX(Math.PI / 2), M2)); rail.position.set(l * 5.55, -0.2, 3.1);
      for (let k = 0; k < 4; k++) { const mi = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.3, 6).rotateX(Math.PI / 2), blanco); mi.name = 'cohete'; mi.position.set(l * (1.7 + k * 0.95), -0.4, 0.6 + k * 0.65); g.add(mi); const al = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.02, 0.3), osc); al.position.z = 0.95; mi.add(al); const al2 = al.clone(); al2.rotation.z = Math.PI / 2; mi.add(al2); }
      // toberas con el brillo de la poscombustión
      const tob = som(new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.34, 1.0, 14, 1, true).rotateX(Math.PI / 2), osc)); tob.material.side = THREE.DoubleSide; tob.position.set(l * 0.45, 0, 5.6);
      const llama = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.5, 10).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff8a30, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); llama.position.set(l * 0.45, 0, 6.6); g.add(llama);
      const nucleo = new THREE.Mesh(new THREE.CircleGeometry(0.3, 10), new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false })); nucleo.position.set(l * 0.45, 0, 5.75); g.add(nucleo);
    }
    // deriva única, alta y en flecha
    const der = som(placa([[1.3, 0.55], [4.5, 3.7], [5.45, 3.7], [5.2, 0.55]], 0.09, M)); der.geometry.rotateY(-Math.PI / 2); der.position.x = 0.045;
    const punta = som(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 1.2), M2)); punta.position.set(0, 3.72, 4.95);
    return g;
  }
  function modeloF16(col) { // caza monomotor: ala media recortada con extensiones de raíz, toma ventral, una deriva y estabilizadores
    const g = new THREE.Group(), M = new THREE.MeshPhongMaterial({ color: lin(col), shininess: 34, specular: lin(0x2c3036) }), M2 = new THREE.MeshPhongMaterial({ color: lin(col).multiplyScalar(0.72), shininess: 22 }), osc = new THREE.MeshPhongMaterial({ color: lin(0x1c1e21), shininess: 50, side: THREE.DoubleSide }), blanco = new THREE.MeshLambertMaterial({ color: lin(0xdadcd8) });
    const som = o => { o.castShadow = true; g.add(o); return o; };
    const placa = (pts, grosor, mat) => { const sh = new THREE.Shape(); pts.forEach((q, k) => k ? sh.lineTo(q[0], q[1]) : sh.moveTo(q[0], q[1])); return new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: grosor, bevelEnabled: true, bevelThickness: grosor * 0.4, bevelSize: grosor * 0.9, bevelSegments: 1 }), mat); };
    const perfil = [[0.001, -7.6], [0.09, -7.3], [0.3, -6.2], [0.52, -4.9], [0.7, -3.2], [0.78, -1.0], [0.78, 2.6], [0.7, 4.2], [0.6, 5.2]].map(q => new THREE.Vector2(q[0], q[1]));
    const fus = som(new THREE.Mesh(new THREE.LatheGeometry(perfil, 18).rotateX(Math.PI / 2), M)); fus.scale.set(1.0, 0.9, 1);
    const radomo = som(new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.3, 14).rotateX(-Math.PI / 2), M2)); radomo.scale.set(1, 0.9, 1); radomo.position.z = -6.85;
    // cabina de burbuja de una pieza, muy alta y adelantada
    const cab = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), new THREE.MeshPhongMaterial({ color: lin(0xb89a4a), shininess: 170, specular: lin(0xffffff), transparent: true, opacity: 0.6 })); cab.scale.set(0.78, 0.92, 2.7); cab.position.set(0, 0.55, -3.6); g.add(cab);
    const lomo = som(new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), M)); lomo.scale.set(0.7, 0.55, 5.6); lomo.position.set(0, 0.5, 0.6);
    // toma de aire ovalada bajo la cabina
    const toma = som(new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.56, 4.6, 14).rotateX(Math.PI / 2), M)); toma.scale.set(1.25, 0.62, 1); toma.position.set(0, -0.72, -0.6);
    const boca = new THREE.Mesh(new THREE.CircleGeometry(0.46, 14), osc); boca.scale.set(1.25, 0.62, 1); boca.position.set(0, -0.72, -2.92); boca.rotation.y = Math.PI; g.add(boca);
    for (const l of [-1, 1]) {
      const raiz = som(placa([[0.55, -4.3], [1.0, -1.4], [0.55, -0.6]], 0.07, M)); raiz.geometry.rotateX(Math.PI / 2); raiz.scale.x = l; raiz.position.y = 0.06; // extensión de la raíz del ala
      const ala = som(placa([[0.7, -1.6], [4.7, 1.25], [4.7, 2.5], [0.7, 2.9]], 0.09, M)); ala.geometry.rotateX(Math.PI / 2); ala.scale.x = l; ala.position.y = 0.06;
      const estab = som(placa([[0.6, 3.5], [2.7, 4.75], [2.7, 5.5], [0.6, 5.35]], 0.06, M)); estab.geometry.rotateX(Math.PI / 2); estab.scale.x = l; estab.position.y = -0.02; estab.rotation.z = l * 0.17;
      const aleta = som(placa([[3.6, -0.75], [4.9, -1.25], [5.3, -1.25], [5.0, -0.75]], 0.05, M2)); aleta.geometry.rotateY(-Math.PI / 2); aleta.position.x = l * 0.42; aleta.rotation.z = l * 0.26; // aletas ventrales
      const rail = som(new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 2.5, 8).rotateX(Math.PI / 2), blanco)); rail.position.set(l * 4.8, 0.02, 1.7);
      const dep = som(new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), M2)); dep.scale.set(1, 1, 6.2); dep.position.set(l * 2.2, -0.55, 0.9); // depósito subalar
    }
    const der = som(placa([[1.7, 0.6], [4.2, 3.5], [5.1, 3.5], [5.35, 0.6]], 0.08, M)); der.geometry.rotateY(-Math.PI / 2); der.position.x = 0.04;
    const base = som(new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.3, 3.4), M)); base.position.set(0, 0.72, 3.6);
    const tob = som(new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.44, 1.1, 16, 1, true).rotateX(Math.PI / 2), osc)); tob.position.z = 5.7;
    const llama = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.7, 10).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff8a30, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); llama.position.z = 6.9; g.add(llama);
    const nucleo = new THREE.Mesh(new THREE.CircleGeometry(0.4, 12), new THREE.MeshBasicMaterial({ color: 0xfff0c0, fog: false })); nucleo.position.z = 5.9; g.add(nucleo);
    return g;
  }
  function crearCazasE(f) {
    G.cazasE = [];
    for (let i = 0; i < f.n; i++) {
      const m = modeloF16(0x6f7a82), ras = !i && G.m.pista, a = ras ? Math.PI : rnd(0, 6.28), pos = ras ? new V3(G.m.pista.x + 22, 55, G.m.pista.z1 - 120) : new V3(Math.sin(a) * 330, 150 + i * 25, -60 + Math.cos(a) * 330); scene.add(m); // el primero entra en pasada rasante sobre la pista
      const mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.marca, color: 0xff4030, depthTest: false, transparent: true, sizeAttenuation: false, fog: false })); mk.scale.set(0.03, 0.03, 1); mk.renderOrder = 9; mk.position.y = 4; m.add(mk);
      G.cazasE.push({ m, pos, yaw: a + Math.PI, roll: 0, hp: 60, t: 6 + i * 6, modo: 'ronda', fT: 0, humo: 0 });
    }
    cartel('¡CAZAS ENEMIGOS!'); aviso('F-16 enemigos marcados en rojo. CAÑÓN de cerca, o MISIL cuando la cruz esté sobre uno', 6);
  }
  function cazasVivos() { return G.cazasE ? G.cazasE.filter(j => j.hp > 0) : []; }
  function blancoMisil() { // el caza enemigo más cercano a la cruz, dentro del cono del buscador
    cam.updateMatrixWorld(); cam.getWorldPosition(_o); _f.set(0, 0, -1).applyQuaternion(cam.quaternion); let mejor = null, ma = 0.24;
    for (const j of cazasVivos()) { _v.copy(j.pos).sub(_o); const d = _v.length(); if (d > 750) continue; const a = Math.acos(clamp(_v.dot(_f) / d, -1, 1)); if (a < ma) { ma = a; mejor = j; } }
    return mejor;
  }
  function blancoTierra() { // misil aire-tierra del caza moderno: el blanco de la fase más cercano a la cruz, dentro de un cono amplio
    if (!G.m.moderno || !G.fase || G.fase.tipo !== 'take') return null;
    cam.updateMatrixWorld(); cam.getWorldPosition(_o); _f.set(0, 0, -1).applyQuaternion(cam.quaternion); let mejor = null, ma = 0.6;
    for (const e of World.blancosDe(G.fase)) { if (G.proy.some(q => q.bl === e)) continue; _v.set(e.x - _o.x, H(e.x, e.z) + 2 - _o.y, e.z - _o.z); const d = _v.length(); if (d > 1300 || d < 60) continue; const a = Math.acos(clamp(_v.dot(_f) / d, -1, 1)); if (a < ma) { ma = a; mejor = e; } }
    return mejor;
  }
  function derribarCazaE(j, jug) {
    j.hp = 0; j.cae = 5; j.m.children.forEach(o => { if (o.isSprite) o.visible = false; }); explosionFx(j.pos); Snd.explosion(j.pos.distanceTo(P.pos) * 0.4, panDe(j.pos));
    if (jug) { G.derribos = (G.derribos || 0) + 1; marcaImpacto(true); cartel('¡DERRIBADO!'); }
  }
  function tiroACazaE(o, dir, tMax, dmg) {
    for (const j of cazasVivos()) { _v.copy(j.pos).sub(o); const k = _v.dot(dir); if (k < 5 || k > tMax) continue; if (_v.addScaledVector(dir, -k).length() < 5 + k * 0.012) { j.hp -= dmg; G.aciertos++; chispas(j.pos); if (j.hp <= 0) derribarCazaE(j, true); else marcaImpacto(false); return true; } }
    return false;
  }
  function actualizaCazasE(dt) {
    const C = G.caza;
    for (const j of G.cazasE) {
      if (j.hp <= 0) { if (j.cae > 0) { j.cae -= dt; j.pos.y -= 30 * dt; j.pos.x -= Math.sin(j.yaw) * 50 * dt; j.pos.z -= Math.cos(j.yaw) * 50 * dt; j.roll += dt * 2.5; j.m.position.copy(j.pos); j.m.rotation.set(-0.6, j.yaw, j.roll, 'YXZ'); if (Math.random() < dt * 25) particula(j.pos.clone(), 0x24211f, rnd(2, 4), rnd(1.5, 2.5), 3, 0.4); if (j.cae <= 0 || j.pos.y < H(j.pos.x, j.pos.z) + 2) { j.cae = 0; explosionGrande(j.pos.clone()); scene.remove(j.m); } } continue; }
      j.t -= dt; const enAire = C && !C.suelo && !C.caido && !P.muerto;
      if (j.modo === 'ronda' && j.t <= 0 && enAire) { j.modo = 'ataca'; j.t = 16; }
      if (j.modo === 'ataca' && (j.t <= 0 || !enAire)) { j.modo = 'ronda'; j.t = rnd(12, 20) / Math.min(1.3, AJ.dif); }
      let tx, ty, tz;
      if (j.modo === 'ataca') { tx = C.pos.x; ty = C.pos.y + 4; tz = C.pos.z; } else { const a = G.t * 0.11 + G.cazasE.indexOf(j) * 2.1; tx = Math.sin(a) * 300; tz = -60 + Math.cos(a) * 300; ty = (G.m.sierra ? 215 : 140) + G.cazasE.indexOf(j) * 25; }
      const dx = tx - j.pos.x, dz = tz - j.pos.z, hd = Math.hypot(dx, dz);
      let dy = Math.atan2(-dx, -dz) - j.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283;
      const g = clamp(dy, -dt * 0.55, dt * 0.55); j.yaw += g; j.roll += (clamp(dy * 1.5, -1, 1) - j.roll) * Math.min(1, dt * 2);
      { const vj = G.m.sierra ? 84 : 66; j.pos.x -= Math.sin(j.yaw) * vj * dt; j.pos.z -= Math.cos(j.yaw) * vj * dt; } j.pos.y += clamp(ty - j.pos.y, -22 * dt, 22 * dt); j.pos.y = Math.max(j.pos.y, H(j.pos.x, j.pos.z) + 30);
      j.m.position.copy(j.pos); j.m.rotation.set(0, j.yaw, j.roll, 'YXZ');
      if (j.hp < 35 && Math.random() < dt * 14) particula(j.pos.clone(), 0x3a3632, rnd(1.5, 3), rnd(1.2, 2), 2.4, 0.4);
      // pasada de tiro: de cola o de frente, cerca y bien enfilado
      j.fT -= dt;
      if (j.modo === 'ataca' && enAire && hd < 260 && Math.abs(dy) < 0.16 && j.fT <= 0) {
        j.fT = 0.22; const b = j.pos.clone(), fin = C.pos.clone().add(new V3(rnd(-6, 6), rnd(-4, 4), rnd(-6, 6))); trazadora(b, fin); Snd.disparo('mg', hd, panDe(j.pos));
        if (Math.random() < (Math.abs(C.roll) > 0.45 ? 0.07 : 0.26)) { herir(P, 7, j.pos, false, false, 'caza'); G.temblor = Math.max(G.temblor, 0.5); if (!G.avisoCola) { G.avisoCola = true; aviso('¡Te tiran! Vira fuerte para sacudírtelo', 3); } }
      }
      if (j.modo === 'ataca' && hd < 60) { j.modo = 'ronda'; j.t = rnd(10, 16); }
    }
  }
  // ---------- Ceuta 2027: carros de combate enemigos ----------
  function crearCarrosE(f, mas) {
    if (!mas || !G.tanques) G.tanques = [];
    for (let i = 0; i < f.n; i++) {
      const c = World.carro(0xb39a68), x = f.cerca ? f.x - 50 * Math.sin(f.cara || 0) : clamp(f.x + (i - (f.n - 1) / 2) * 30 + rnd(-6, 6) + (mas ? rnd(-40, 40) : 0), -140, 140), z = f.cerca ? f.z - 50 * Math.cos(f.cara || 0) : mas ? f.z - rnd(170, 200) : f.z + rnd(-22, 22); scene.add(c.g);
      const mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.marca, color: 0xff4030, depthTest: false, transparent: true, sizeAttenuation: false, fog: false })); mk.scale.set(0.026, 0.026, 1); mk.renderOrder = 9; mk.position.y = 4.2; c.g.add(mk);
      G.tanques.push(Object.assign(c, { pos: new V3(x, H(x, z), z), yaw: Math.PI, vel: 0, hp: mas ? 2 : 3, muerto: false, team: 'E', t: (mas ? rnd(14, 20) : G.m.ceuta ? rnd(1.6, 3.2) : rnd(5, 9)) + i * 1.5, mk, polvoT: 0, para: f.cerca ? 70 : mas ? rnd(75, 100) : rnd(95, 135), lento: !!mas }));
      c.g.position.copy(c.pos); c.g.rotation.y = Math.PI;
    }
    if (f.cerca) { cartel('¡BLINDADO EN LA AVENIDA!'); aviso('Blindado al fondo de la calle: no te quedes en medio. Pulsa el botón naranja RPG y dispárale desde una esquina o desde una casa', 6); return; }
    if (mas) { cartel('¡BLINDADO ENEMIGO!'); aviso('Blindado marcado en rojo: pulsa el botón naranja RPG y dale de lleno, o pide MORTERO o AÉREO', 6); return; }
    cartel('¡CARROS ENEMIGOS!'); aviso('Carros enemigos marcados en rojo: CAÑÓN contra ellos, dos impactos directos por carro. No te quedes parado', 6);
  }
  // ---------- subir y bajar del carro de apoyo ----------
  let carroCerca = null;
  function uiCarro() { const on = !!G.carro; $('bFuego').textContent = on ? 'CAÑÓN' : 'FUEGO'; $('fuego2').textContent = on ? 'AMETR.' : 'FUEGO'; ['bAgach', 'bCorre', 'bArma', 'bGran', 'bRec', 'bRpg'].forEach(id => $(id).style.visibility = on ? 'hidden' : ''); $('sGran').hidden = on; }
  function subirCarro() {
    if (!G || P.muerto || !G.m.carrosApoyo || G.m.carro) return;
    if (G.carro) { // pie a tierra: el carro vuelve a apoyar por su cuenta
      const c = G.carro; G.carro = null; c.pos.set(P.pos.x, H(P.pos.x, P.pos.z), P.pos.z); c.g.visible = true; c.apoyo = true; c.t = rnd(4, 7); c.vel = 0; G.carros.push(c);
      P.pos.x += Math.cos(c.yaw) * 3.6; P.pos.z -= Math.sin(c.yaw) * 3.6; World.colisiona(P.pos, 0.4); P.mira = false; disparando = false; G.mgCarro = false; uiCarro(); Snd.motor(-1); aviso('Pie a tierra. El carro sigue apoyándote', 2.5); return;
    }
    const c = carroCerca; if (!c) return;
    G.carros.splice(G.carros.indexOf(c), 1); P.pos.x = c.pos.x; P.pos.z = c.pos.z; P.agach = false; P.mira = false; disparando = false;
    G.carro = Object.assign(c, { vel: 0, rec: 0, obuses: c.obuses == null ? 30 : c.obuses, mgT: 0, n: 0, polvoT: 0, cab: 0, bal: 0, retro: 0 }); uiCarro(); Snd.cerrojo();
    aviso('Mandas el carro: joystick para conducir, CAÑÓN y AMETR. Dos cañonazos derriban una casa y cada uno abre brecha en una manzana: si dentro hay civiles, cuentan en tu contra. BAJAR para seguir a pie', 7);
  }
  function actualizaBotonCarro() {
    const bc = $('bCarro'); carroCerca = null; let ver = false;
    if (G.m.carrosApoyo && !G.m.carro && !P.muerto && !G.vuelo && G.carros) {
      if (G.carro) { ver = true; if (bc.dataset.m !== 'b') { bc.dataset.m = 'b'; bc.innerHTML = 'BAJAR DEL<br>CARRO'; } }
      else { let md = 6.5; for (const c of G.carros) { const d = dist2D(c.pos, P.pos); if (!c.muerto && d < md) { md = d; carroCerca = c; } } if (carroCerca) { ver = true; if (bc.dataset.m !== 's') { bc.dataset.m = 's'; bc.innerHTML = 'SUBIR AL<br>CARRO'; } } }
    }
    if (bc.hidden === ver) bc.hidden = !ver;
  }
  function tanquesVivos() { return G.tanques ? G.tanques.filter(c => !c.muerto) : []; }
  function danoTanque(c, n, jug) {
    if (c.muerto) return; c.hp -= n; chispas(new V3(c.pos.x, c.pos.y + 1.8, c.pos.z));
    if (c.hp > 0) { if (jug) { marcaImpacto(false); aviso('¡Impacto! Otro más', 1.5); } return; }
    c.muerto = true; c.g.remove(c.mk); explosionGrande(new V3(c.pos.x, c.pos.y + 1.5, c.pos.z)); G.temblor = Math.max(G.temblor, 0.7);
    c.torre.rotation.z = rnd(-0.18, 0.18); c.torre.position.y += 0.12; c.cuna.rotation.x = 0.2; c.g.traverse(o => { if (o.material && o.material.color) { o.material = o.material.clone(); o.material.color.multiplyScalar(0.22); } });
    c.humoT = 0; if (jug) { G.tanquesJ = (G.tanquesJ || 0) + 1; marcaImpacto(true); cartel('¡CARRO DESTRUIDO!'); }
  }
  function actualizaTanques(dt) {
    for (const c of G.tanques) {
      if (c.muerto) { c.humoT -= dt; if (c.humoT <= 0 && dist2D(c.pos, P.pos) < 260) { c.humoT = 0.35; particula(new V3(c.pos.x + rnd(-0.5, 0.5), c.pos.y + 2.2, c.pos.z + rnd(-0.5, 0.5)), 0x2a2622, rnd(1.6, 2.6), rnd(2.5, 4), 3, 0.3); } continue; }
      // objetivo: el jugador o el carro propio más cercano
      if (c.aTi == null || (c.aTiT -= dt) <= 0) { c.aTi = Math.random() < 0.55; c.aTiT = rnd(12, 20); } // la mitad del tiempo van a por ti aunque tengan un carro de apoyo más cerca
      let obj = P, md = dist2D(c.pos, P.pos) * (c.aTi && G.m.carro ? 0.5 : 1); for (const a of G.carros || []) { const d = dist2D(c.pos, a.pos) * 1.25; if (d < md) { md = d; obj = a; } }
      const dx = obj.pos.x - c.pos.x, dz = obj.pos.z - c.pos.z, d = Math.hypot(dx, dz);
      let dy = Math.atan2(-dx, -dz) - c.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283;
      let v = d > c.para ? (Math.abs(dy) < 0.6 ? 4.5 : 1.2) : 0;
      if (!v && !c.lento && G.m.carro) { // a distancia de tiro no se quedan clavados: cambian de posición en diagonal entre disparo y disparo
        c.manT = (c.manT == null ? rnd(1, 4) : c.manT) - dt; if (c.manT <= 0) { c.manT = rnd(7, 11); c.mov = rnd(3.5, 5.5); c.lado = Math.random() < 0.5 ? -1 : 1; }
        if (c.mov > 0) { c.mov -= dt; dy = Math.atan2(-dx, -dz) + c.lado * (d < c.para * 0.75 ? 1.75 : 1.15) - c.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283; v = Math.abs(dy) < 0.7 ? 4.2 : 1.6; } }
      if (v) c.yaw += clamp(dy, -dt * 0.6, dt * 0.6);
      c.vel += (v - c.vel) * Math.min(1, dt * 1.2); c.pos.x -= Math.sin(c.yaw) * c.vel * dt; c.pos.z -= Math.cos(c.yaw) * c.vel * dt; World.colisiona(c.pos, 2.1);
      const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), hA = H(c.pos.x - sy * 2.2, c.pos.z - cy * 2.2), hB = H(c.pos.x + sy * 2.2, c.pos.z + cy * 2.2);
      c.pos.y = (hA + hB) / 2; c.g.position.copy(c.pos); c.g.rotation.set(Math.atan2(hA - hB, 4.4), c.yaw, 0, 'YXZ');
      if (c.vel > 1) { c.polvoT -= dt; if (c.polvoT <= 0) { c.polvoT = 0.16; particula(new V3(c.pos.x + sy * 2.6, c.pos.y + 0.3, c.pos.z + cy * 2.6), 0xc9a982, 1.3, rnd(1, 1.8), 2.4, 0.5); } }
      let dt2 = Math.atan2(-dx, -dz) - c.yaw - c.torre.rotation.y; while (dt2 > Math.PI) dt2 -= 6.283; while (dt2 < -Math.PI) dt2 += 6.283;
      c.torre.rotation.y += clamp(dt2, -dt * 0.9, dt * 0.9);
      c.t -= dt;
      if (c.t <= 0 && Math.abs(dt2) < 0.07 && d < 260 && !P.muerto) {
        c.t = (G.m.carro && !c.lento ? rnd(5.5, 8) : rnd(9, 13)) / Math.min(1.3, AJ.dif) * (c.lento ? 1.6 : 1);
        c.g.updateMatrixWorld(true); const b = c.boca.clone().applyMatrix4(c.cuna.matrixWorld);
        const disp = obj === P ? (Math.abs(G.carro ? G.carro.vel : 0) > 2.5 ? 13 : 6.5) + d * 0.02 : 7, fin = new V3(obj.pos.x + rnd(-disp, disp), 0, obj.pos.z + rnd(-disp, disp)); fin.y = H(fin.x, fin.z) + 0.3;
        const dir = fin.clone().sub(b), L = dir.length(); dir.divideScalar(L);
        Snd.explosion(dist2D(c.pos, P.pos) * 0.6, panDe(c.pos)); particula(b, 0xffe2a0, 5.5, 0.2, 1.5, 0, true); for (let i = 0; i < 4; i++) particula(b.clone().addScaledVector(dir, rnd(0.5, 3)), 0xb9ab95, rnd(1.5, 3), rnd(1.2, 2), 2, 0.6);
        const m = new THREE.Mesh(geoTraza, matTraza); m.scale.set(4, 4, 3); m.position.copy(b); m.lookAt(fin); scene.add(m);
        G.proy.push({ tipo: 'obusE', m, v: dir.multiplyScalar(240), t: L / 240, fin, de: c.pos.clone() });
      }
    }
  }
  // ---------- Ceuta 2027: drones de ataque que hay que derribar a tiros ----------
  function modeloDron() {
    const g = new THREE.Group(), gris = new THREE.MeshLambertMaterial({ color: lin(0x55595c), side: THREE.DoubleSide });
    const ala = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -1.3, -1.25, 0, 0.9, 1.25, 0, 0.9], 3)), gris); ala.geometry.computeVertexNormals(); g.add(ala);
    const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 2.6, 8), gris); fus.rotation.x = Math.PI / 2; fus.position.z = -0.25; g.add(fus);
    const mor = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.5, 8), gris); mor.rotation.x = -Math.PI / 2; mor.position.z = -1.8; g.add(mor);
    for (const l of [-1, 1]) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.42, 0.4), gris); d.position.set(l * 1.2, 0.12, 0.75); g.add(d); }
    const mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.marca, color: 0xff4030, depthTest: false, transparent: true, sizeAttenuation: false, fog: false })); mk.scale.set(0.022, 0.022, 1); mk.renderOrder = 9; mk.position.y = 1.6; g.add(mk);
    return g;
  }
  function lanzarDrones(f, n) {
    G.drones = G.drones || [];
    for (let i = 0; i < n; i++) { const a = Math.PI + rnd(-0.9, 0.9), d = rnd(190, 240), m = modeloDron(), pos = new V3(f.x + Math.sin(a) * d, H(f.x, f.z) + rnd(38, 55), f.z + Math.cos(a) * d); m.position.copy(pos); scene.add(m); G.drones.push({ m, pos, hp: 40, t: -i * 2.5, fin: new V3(f.x + rnd(-9, 9), 0, f.z + rnd(-9, 9)) }); }
    setTimeout(() => { if (G) { cartel('¡DRONES!'); aviso('Drones de ataque por el frente: derríbalos a tiros antes de que caigan sobre el puesto', 4); } }, 2500);
  }
  function derribarDron(d, jug) { d.hp = 0; scene.remove(d.m); explosionFx(d.pos); Snd.explosion(dist2D(d.pos, P.pos), panDe(d.pos)); if (jug) { G.dronesJ = (G.dronesJ || 0) + 1; marcaImpacto(true); aviso('Dron derribado', 1.5); } }
  function tiroADron(o, dir, tMax) { // ¿pasa la bala del jugador a menos de 1,7 m de algún dron?
    if (!G.drones) return false;
    for (const d of G.drones) { if (d.hp <= 0) continue; _v.copy(d.pos).sub(o); const k = _v.dot(dir); if (k < 3 || k > tMax) continue; if (_v.addScaledVector(dir, -k).length() < 1.7 + k * 0.006) return d; }
    return false;
  }
  function actualizaDrones(dt) {
    for (let i = G.drones.length - 1; i >= 0; i--) { const d = G.drones[i];
      if (d.hp <= 0) { G.drones.splice(i, 1); continue; }
      d.t += dt; if (d.t < 0) continue;
      if (d.t > 50) { derribarDron(d, false); continue; } // ninguno vuela para siempre
      d.fin.y = H(d.fin.x, d.fin.z); _v.copy(d.fin).sub(d.pos); const hd = Math.hypot(_v.x, _v.z), lejos = hd > 55;
      if (lejos) _v.y = 0; // crucero a su altura y picado final
      const L = _v.length(); if (L < 2.5 || d.pos.y < H(d.pos.x, d.pos.z) + 0.6) { derribarDron(d, false); explotar(d.pos, 6.5, 2.2, false); continue; }
      const vel = lejos ? 17 : 24; d.pos.addScaledVector(_v, vel * dt / L); d.m.position.copy(d.pos); d.m.rotation.set(lejos ? 0 : -Math.atan2(-_v.y, hd), Math.atan2(-_v.x, -_v.z), 0, 'YXZ');
      if (hd < 110 && Math.random() < dt * 0.045 * G.sold.filter(s => s.mg && !s.muerto).length) derribarDron(d, false); // las ametralladoras de la escuadra también les tiran
    }
  }
  // ---------- IFNI 2027: fuego de apoyo a petición ----------
  function blancoApoyo(minD) { // el grupo enemigo más nutrido que no esté pegado a los nuestros
    for (const c of tanquesVivos()) if (dist2D(c.pos, P.pos) >= minD) { const d = dist2D(c.pos, P.pos), k = d > c.para + 8 ? Math.min(13, d - c.para) : 0; return { pos: new V3(c.pos.x + (P.pos.x - c.pos.x) / d * k, c.pos.y, c.pos.z + (P.pos.z - c.pos.z) / d * k) }; } // un blindado tiene prioridad: se tira adonde va a estar
    let mejor = null, mn = 0;
    for (const e of G.sold) { if (e.team !== 'E' || e.muerto || dist2D(e.pos, P.pos) < minD) continue;
      let n = 0; for (const o of G.sold) if (o.team === 'E' && !o.muerto && dist2D(o.pos, e.pos) < 15) n++;
      if (n > mn) { mn = n; mejor = e; } }
    return mejor;
  }
  const vuelos = [];
  function sobrevuelo(q) { // el caza que suelta las bombas pasa de verdad por encima
    const a = Math.atan2(q.x - P.pos.x, q.z - P.pos.z) + Math.PI / 2, g = modeloReactor(0x8a9299), d = new V3(Math.sin(a), 0, Math.cos(a)); g.scale.setScalar(1.6);
    g.position.set(q.x - d.x * 420, H(q.x, q.z) + 55, q.z - d.z * 420); g.rotation.set(0, a + Math.PI, 0.5, 'YXZ'); scene.add(g); vuelos.push({ g, d, t: 6.5 });
  }
  function apoyoAereo() {
    if (P.avion <= 0) return aviso('No queda apoyo aéreo: llega otro cada tres oleadas', 2.5);
    const c = blancoApoyo(20); if (!c) return aviso('La aviación no tiene blanco ahora: espera a que asomen a más de 20 m', 2.5);
    P.avion--; Snd.avion(); cartel('¡APOYO AÉREO!'); sobrevuelo(c.pos); aviso('Pasada concedida: bombas sobre el grupo más numeroso', 3);
    const a = Math.atan2(c.pos.x - P.pos.x, c.pos.z - P.pos.z) + Math.PI / 2;
    for (let i = -2; i <= 2; i++) { const fin = new V3(c.pos.x + Math.sin(a) * i * 11, 0, c.pos.z + Math.cos(a) * i * 11); fin.y = H(fin.x, fin.z); G.proy.push({ tipo: 'mortero', t: 3 + (i + 2) * 0.22, fin, r: 13, l: 7, jug: true }); }
  }
  function apoyoMortero() {
    if (!G || !G.m.moderno || P.muerto) return;
    if (!(G.mort > 0)) return aviso('Los morteros no tienen más granadas: llegan cada dos oleadas', 2.5);
    const c = blancoApoyo(10); if (!c) return aviso('Los morteros no tienen blanco ahora: espera a que asomen', 2.5);
    G.mort--; cartel('¡MORTEROS!'); aviso('Morteros en camino', 2); Snd.silbido(0);
    for (let i = 0; i < 5; i++) { const fin = new V3(c.pos.x + rnd(-7, 7), 0, c.pos.z + rnd(-7, 7)); fin.y = H(fin.x, fin.z); G.proy.push({ tipo: 'mortero', t: 2 + i * 0.45, fin, r: 8.5, l: 4, jug: true }); }
  }
  function pedirAvion() {
    if (G && G.m.moderno) return apoyoAereo();
    if (P.avion <= 0 || !G.fase || G.fase.tipo === 'reach') { aviso(P.avion <= 0 ? 'No queda apoyo aéreo' : 'Sin objetivo para la aviación', 2); return; }
    if (G.vuelo || (G.salto && G.salto.fase !== 'suelo')) return;
    P.avion--;
    // el jugador pilota la pasada del Heinkel: entra por detrás de la sección, rumbo a la posición
    const f = G.fase, av = World.avion(), dx = f.x - P.pos.x, dz = f.z - P.pos.z, d = Math.hypot(dx, dz) || 1;
    const pos = new V3(P.pos.x - dx / d * 330, 0, P.pos.z - dz / d * 330); pos.y = Math.max(H(f.x, f.z), H(P.pos.x, P.pos.z)) + 75;
    av.position.copy(pos); scene.add(av);
    const mira = new THREE.Mesh(new THREE.RingGeometry(8, 10.5, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff3020, transparent: true, opacity: 0.9, depthTest: false, fog: false })); mira.renderOrder = 9; scene.add(mira); { const haz = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 46, 6), mira.material); haz.position.y = 23; haz.renderOrder = 9; mira.add(haz); }
    G.vuelo = { m: av, pos, rumbo: Math.atan2(-dx, -dz), rumbo0: Math.atan2(-dx, -dz), yaw0: P.yaw, pitch0: P.pitch, bombas: 4, t: 0, mgT: 0, n: 0, mira, alabeo: 0, finT: 0 };
    P.yaw = G.vuelo.rumbo; P.pitch = 0; P.mira = false; disparando = false; G.pedido = 0;
    $('bFuego').textContent = 'BOMBA'; $('fuego2').textContent = 'AMETR.';
    Snd.avion(); voz('aviacion', '¡AVIACIÓN!', 1);
    aviso('Pilotas el Heinkel: la cruz del centro marca dónde caerá la bomba. Gira arrastrando y pulsa BOMBA', 6);
  }
  const _imp = new V3();
  function impactoBomba(V, out) { // dónde caería una bomba soltada ahora
    const h = V.pos.y - H(V.pos.x, V.pos.z), t = (-2 + Math.sqrt(4 + 2 * 9.8 * Math.max(1, h))) / 9.8;
    out.set(V.pos.x - Math.sin(V.rumbo) * 56 * t, 0, V.pos.z - Math.cos(V.rumbo) * 56 * t); out.y = H(out.x, out.z) + 0.4; return out;
  }
  function finVuelo() {
    const V = G.vuelo; if (!V) return; G.vuelo = null;
    scene.remove(V.mira); G.avion = { m: V.m, libre: new V3(-Math.sin(V.rumbo) * 62, 4, -Math.cos(V.rumbo) * 62), t: 8 };
    P.yaw = V.yaw0; P.pitch = V.pitch0; disparando = false; G.mgCarro = false; G.pedido = 0;
    $('bFuego').textContent = G.carro ? (G.carro.jeep ? 'AMETR.' : 'CAÑÓN') : 'FUEGO'; $('fuego2').textContent = G.carro ? 'AMETR.' : 'FUEGO';
    aviso('El Heinkel se retira. ¡Adelante!', 2.5);
  }
  function actualizaVuelo(dt) {
    const V = G.vuelo; const mirando = (V.sigue && G.proy.includes(V.sigue)) || V.impT > 0; if (!mirando) V.t += dt;
    let dy = P.yaw - V.rumbo; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283;
    const giro = clamp(dy, -0.55 * dt, 0.55 * dt); V.rumbo += giro; P.yaw = V.rumbo + clamp(dy - giro, -0.5, 0.5);
    V.alabeo += (clamp(dy * 1.6, -0.6, 0.6) - V.alabeo) * Math.min(1, dt * 3);
    V.pos.x -= Math.sin(V.rumbo) * 62 * dt; V.pos.z -= Math.cos(V.rumbo) * 62 * dt;
    const suelo = H(V.pos.x, V.pos.z); V.pos.y += (Math.max(V.pos.y, suelo + 55) - V.pos.y) * Math.min(1, dt * 2);
    V.m.position.copy(V.pos); V.m.rotation.set(0, V.rumbo, V.alabeo, 'YXZ'); (V.m.userData.helices || []).forEach(h => h.rotation.z += dt * 38);
    V.son = (V.son || 7.5) - dt; if (V.son <= 0) { V.son = 7.5; Snd.avion(); }
    impactoBomba(V, _imp); V.mira.position.copy(_imp); V.mira.material.opacity = 0.6 + Math.sin(G.t * 10) * 0.3;
    if (G.pedido > 0) {
      G.pedido = 0;
      if (V.bombas > 0) {
        V.bombas--; G.tiros++;
        const b = World.bomba(); b.scale.setScalar(2.6); b.position.copy(V.pos).add(new V3(0, -1.6, 0)); scene.add(b);
        G.proy.push({ tipo: 'bomba', m: b, v: new V3(-Math.sin(V.rumbo) * 56, -3, -Math.cos(V.rumbo) * 56), t: 12, jug: true, estela: 0 });
        Snd.clic(); Snd.caida(3.6); aviso('¡Bomba fuera!', 1.5); V.sigue = G.proy[G.proy.length - 1]; V.finT = 0;
      }
    }
    V.mgT -= dt;
    if ((G.mgCarro || teclas.Space) && V.mgT <= 0) { // ametralladora de morro: barre el suelo por delante del círculo
      V.mgT = 0.075; V.n++;
      const p = new V3(_imp.x - Math.sin(V.rumbo) * 30 + rnd(-4, 4), 0, _imp.z - Math.cos(V.rumbo) * 30 + rnd(-4, 4)); p.y = H(p.x, p.z) + 0.2;
      Snd.disparo('mg', 0, 0); polvo(p, 1, 0.7); if (V.n % 2 === 0) trazadora(V.pos.clone().add(new V3(0, -0.8, 0)), p);
      for (const s of G.sold) if (s.team === 'E' && !s.muerto && s.pos.distanceTo(p) < 2.6) { sangre(new V3(s.pos.x, s.pos.y + 1, s.pos.z), null, true); herir(s, 90, P.pos, true); }
    }
    for (const s of G.sold) if (s.team === 'E' && !s.muerto && dist2D(s.pos, V.pos) < 160) s.alerta = true;
    if (V.finT > 0) { V.finT -= dt; if (V.finT <= 0) return finVuelo(); }
    if (!mirando && !V.vista && (V.t > 20 || Math.hypot(V.pos.x, V.pos.z) > 760)) { if (V.bombas > 0 && (V.pasadas || 0) < 3) { V.pasadas = (V.pasadas || 0) + 1; V.vista = true; } else finVuelo(); }
  }

  // ---------- IA común ----------
  function apuntarHacia(s, p, dt, vel) {
    const obj = Math.atan2(-(p.x - s.pos.x), -(p.z - s.pos.z));
    let d = obj - s.yaw; while (d > Math.PI) d -= 6.283; while (d < -Math.PI) d += 6.283;
    s.yaw += clamp(d, -vel * dt, vel * dt);
  }
  function moverHacia(s, dest, vel, dt) {
    const dx = dest.x - s.pos.x, dz = dest.z - s.pos.z, d = Math.hypot(dx, dz);
    if (d < 0.6) { s.mueve = false; return true; }
    const px = s.pos.x, pz = s.pos.z;
    s.pos.x += dx / d * vel * dt; s.pos.z += dz / d * vel * dt; World.colisiona(s.pos, 0.35);
    if (Math.hypot(s.pos.x - px, s.pos.z - pz) < vel * dt * 0.3) { s.pos.x += -dz / d * vel * dt * (s.rodeo || 1); s.pos.z += dx / d * vel * dt * (s.rodeo || 1); World.colisiona(s.pos, 0.35); }
    s.mueve = true; s.velAnim = vel;
    apuntarHacia(s, dest, dt, 6);
    return false;
  }
  function elegirObjetivo(s) {
    if (s.team === 'E') {
      const cands = [];
      if (!P.muerto && dist2D(s.pos, P.pos) < 170) cands.push(P);
      for (const a of G.sold) if (a.team === 'L' && !a.muerto && !(a.herido > 0) && dist2D(s.pos, a.pos) < 160) cands.push(a);
      cands.sort((a, b) => (dist2D(s.pos, a.pos) - (a === P ? 20 : 0)) - (dist2D(s.pos, b.pos) - (b === P ? 20 : 0)));
      for (let i = 0; i < Math.min(3, cands.length); i++) if (puedeVer(s, cands[i])) return cands[i];
      return null;
    }
    const cand = G.sold.filter(e => e.team === 'E' && !e.muerto && dist2D(s.pos, e.pos) < 150 && (e.alerta || dist2D(s.pos, e.pos) < 60)).sort((a, b) => dist2D(s.pos, a.pos) - dist2D(s.pos, b.pos));
    for (let i = 0; i < Math.min(3, cand.length); i++) if (puedeVer(s, cand[i])) return cand[i];
    return null;
  }
  function disparaIA(s, dt) {
    s.tirT -= dt; if (s.apunta > 0) { s.apunta -= dt; return; }
    if (s.tirT > 0 || !s.obj || s.obj.muerto) return;
    const fao = s.tipoArma === 'fao';
    if (fao) { if (s.rafaga <= 0) s.rafaga = s.nidoMG || s.mg ? 8 : 4; s.rafaga--; s.tirT = s.rafaga > 0 ? 0.12 : s.nidoMG ? rnd(2.2, 3.2) : rnd(1.8, 2.8); }
    else s.tirT = s.cad * rnd(0.8, 1.25);
    const t = s.obj, d = dist2D(s.pos, t.pos), mz = boca(s), dj = dist2D(s.pos, P.pos);
    s.ultimoTiro = G.t;
    particula(mz, 0xffffff, 0.55, 0.07, 0.5, 0, true);
    if (s.team === 'E') Snd.disparo('enemigo', dj, panDe(s.pos)); else Snd.disparo(fao ? 'z45' : 'enemigo', Math.max(dj, 8), panDe(s.pos));
    let p;
    if (s.team === 'E') { p = (0.3 * Math.exp(-d / 55) + 0.03) * AJ.dif * (G.difX || 1); if (G.viva > 0) p *= 0.6; if (t.agach) p *= 0.55; if (t === P && P.mov > 0.3) p *= P.corriendo ? 0.4 : 0.75; if (t === P && G.carro && G.carro.jeep) p *= clamp(1.25 - Math.abs(G.carro.vel) / 20, 0.5, 1.25); if (t === P && G.salto && G.salto.fase !== 'suelo') p = G.salto.fase === 'campana' ? p * 0.3 : 0; if (t === P && G.nido) p *= P.agach ? 0.12 : 0.7; if (t === P && G.fase && G.fase.tipo === 'hold' && P.agach && Math.abs(P.pos.z - (G.fase.z - 3.7)) < 1.6 && Math.abs(P.pos.x - G.fase.x) < 13) p *= 0.6; if (s.tirador) p = Math.min(0.3, p * 3.2); if (t === P && G.caza) p = (0.3 * Math.exp(-s.pos.distanceTo(G.caza.pos) / 70) + 0.015) * AJ.dif * (s.aa ? 1.2 : 0.6); }
    else { p = (0.26 * Math.exp(-d / 60) + 0.05) * (G.viva > 0 ? 1.7 : 1) * (1 + 0.12 * (s.rangoEsc || 0)); if (t.agach) p *= 0.6; if (fao) p *= s.mg ? 1.1 : G.m.moderno ? 0.8 : 0.55; }
    if (t === P && aCubierto()) p *= 0.3; // pegado a la cobertura y sin asomarse
    if (t === P && Math.abs(G.asomo || 0) > 0.5) p *= 0.7; // asomado por el costado se ofrece menos blanco
    const acierta = Math.random() < p;
    const dest = new V3(t.pos.x, t.pos.y + (t.agach ? 1 : 1.35), t.pos.z);
    if (!acierta) dest.add(new V3(rnd(-1.8, 1.8), rnd(-0.6, 1.2), rnd(-1.8, 1.8)));
    if (fao || Math.random() < 0.45 || (t === P && G.caza)) trazadora(mz, dest);
    if (t === P && G.caza && s.pos.distanceTo(G.caza.pos) < 320 && Math.random() < 0.6) particula(G.caza.pos.clone().add(new V3(rnd(-12, 12), rnd(-6, 6), rnd(-12, 12))), 0x1c1c1c, rnd(2, 3.5), rnd(0.9, 1.6), 1.6, 0.4); // nubecillas del fuego antiaéreo
    if (acierta) { herir(t, t === P ? Math.round(rnd(16, 28) * AJ.dif) : (s.team === 'L' ? rnd(45, 90) : rnd(30, 60)), s.pos, false, false, G.caza ? 'antiaereo' : s.tirador ? 'tirador' : s.nidoMG ? 'ametralladora' : 'bala', s); if (t !== P) sangre(dest, _d.copy(dest).sub(mz).normalize()); }
    else if (t === P) {
      if (Math.random() < 0.5) { Snd.silbido(panDe(s.pos)); if (!G.carro && !G.caza) G.temblor = Math.max(G.temblor, 0.12); }
      if (Math.random() < 0.6) { const q = new V3(P.pos.x + rnd(-2.5, 2.5), 0, P.pos.z + rnd(-2.5, 2.5)); q.y = H(q.x, q.z) + 0.02; if (G.caza || G.carro) polvo(q, 1); else impactoBala(q); }
    } else polvo(new V3(dest.x, H(dest.x, dest.z) + 0.1, dest.z), 1, 0.35);
    if (t.team === 'E') t.alerta = true;
  }

  const _S = new V3(), _T = new V3(), _D = new V3(), _E = new V3(), _pl = new V3(), _u = new V3(), _v = new V3(), _a1 = new V3(), _qp = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
  function ikBrazo(brazo, obj, polo) {
    const ante = brazo.children[0], mano = ante.children[0], L1 = ante.position.length(), L2 = mano.position.length();
    brazo.parent.getWorldQuaternion(_qp); brazo.getWorldPosition(_S);
    _D.copy(obj).sub(_S); const d = _D.length() || 1, dm = Math.min(d, L1 + L2 - 0.004); _D.divideScalar(d);
    const ca = clamp((L1 * L1 + dm * dm - L2 * L2) / (2 * L1 * dm), -1, 1), sa = Math.sqrt(1 - ca * ca);
    _pl.copy(polo).addScaledVector(_D, -polo.dot(_D)).normalize();
    _u.copy(_D).multiplyScalar(ca).addScaledVector(_pl, sa);
    _E.copy(_S).addScaledVector(_u, L1);
    _qp.invert();
    brazo.quaternion.setFromUnitVectors(_a1.copy(ante.position).normalize(), _v.copy(_u).applyQuaternion(_qp));
    _v.copy(_S).addScaledVector(_D, dm).sub(_E).normalize();
    _q2.copy(brazo.quaternion).invert().multiply(_qp);
    ante.quaternion.setFromUnitVectors(_a1.copy(mano.position).normalize(), _v.applyQuaternion(_q2));
  }
  const _gD = new V3(), _gI = new V3(), _polo = new V3();
  function manosAlFusil(s) {
    s.g.updateMatrixWorld(true);
    _gD.set(0.02, -0.075, 0.3).applyMatrix4(s.arma.matrixWorld); _gI.set(-0.015, -0.055, 0.02).applyMatrix4(s.arma.matrixWorld);
    const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw);
    ikBrazo(s.armR, _gD, _polo.set(cy * 0.55, -1, -sy * 0.55));
    ikBrazo(s.armL, _gI, _polo.set(-cy * 0.35, -1, sy * 0.35));
  }
  // postura articulada: correr, rodilla en tierra, apuntar
  function pose(s, dt) {
    const k = Math.min(1, dt * 10), L = (o, ax, v) => { o.rotation[ax] += (v - o.rotation[ax]) * k; };
    let bajada = 0;
    if (s.mueve) {
      s.anim += dt * (s.velAnim || 3) * 2.3; const a = Math.sin(s.anim);
      L(s.legL, 'x', a * 0.85); L(s.legR, 'x', -a * 0.85);
      L(s.rodL, 'x', -Math.max(0, Math.cos(s.anim)) * 1.2 - 0.1); L(s.rodR, 'x', -Math.max(0, -Math.cos(s.anim)) * 1.2 - 0.1);
      L(s.torso, 'x', s.agach ? -0.45 : -0.18);
      bajada = s.agach ? 0.2 : Math.abs(Math.cos(s.anim)) * 0.04;
    } else if (s.agach) {
      L(s.legL, 'x', 1.45); L(s.rodL, 'x', -1.45); L(s.legR, 'x', 0.15); L(s.rodR, 'x', -1.6); L(s.torso, 'x', -0.08);
      bajada = 0.42;
    } else { L(s.legL, 'x', 0); L(s.legR, 'x', 0); L(s.rodL, 'x', 0); L(s.rodR, 'x', 0); L(s.torso, 'x', 0); }
    if (s.civil) { s.armL.rotation.set(2.75, 0, 0.3); s.armR.rotation.set(2.75, 0, -0.3); s.codoL.rotation.set(0.35, 0, 0); s.codoR.rotation.set(0.35, 0, 0); return bajada; }
    if (s.golpe > 0) { s.golpe -= dt; s.torso.rotation.x = 0.5 * Math.min(1, s.golpe / 0.3); }
    const apunta = s.obj && !s.mueve && !(s.golpe > 0);
    if (s.humano && (s.atq || s.aturdido > 0 || s.estoc > 0)) {
      // arma blanca: fusil en alto para descargar el golpe, estocada a fondo, o descompuesto tras fallar
      const prep = s.atq && s.atq.f === 'prep', gol = (s.atq && s.atq.f === 'golpe') || s.estoc > 0, k2 = Math.min(1, dt * (gol ? 26 : 12)), P3 = s.arma.position;
      const tx = prep ? 0.22 : gol ? 0.08 : 0.05, ty = prep ? 1.72 : gol ? 1.28 : 0.86, tz = prep ? 0.02 : gol ? -0.86 : -0.32, rx = prep ? -1.15 : gol ? 0.12 : 0.9, tor = prep ? 0.32 : gol ? -0.62 : -0.75;
      P3.x += (tx - P3.x) * k2; P3.y += (ty - P3.y) * k2; P3.z += (tz - P3.z) * k2;
      s.arma.rotation.x += (rx - s.arma.rotation.x) * k2; s.arma.rotation.y += (0 - s.arma.rotation.y) * k2; s.arma.rotation.z += (0 - s.arma.rotation.z) * k2;
      s.torso.rotation.x += (tor - s.torso.rotation.x) * k2;
      if (gol) { s.legL.rotation.x += (-0.75 - s.legL.rotation.x) * k2; s.legR.rotation.x += (0.5 - s.legR.rotation.x) * k2; s.rodL.rotation.x += (-0.5 - s.rodL.rotation.x) * k2; bajada = 0.12; }
      if (!s.lejos) manosAlFusil(s);
      return bajada;
    }
    if (s.humano) {
      // el fusil se encara o se lleva terciado, y las manos lo siguen
      const P3 = s.arma.position, ty = (apunta ? 1.435 : s.mueve ? 1.14 : 1.1) - (s.agach && !s.mueve ? 0.0 : 0) + (s.mueve ? Math.sin(s.anim * 2) * 0.015 : 0);
      P3.x += ((apunta ? 0.165 : 0.04) - P3.x) * k; P3.y += (ty - P3.y) * k; P3.z += ((apunta ? -0.43 : -0.2) - P3.z) * k;
      L(s.arma, 'x', apunta ? 0 : 0.6); L(s.arma, 'y', apunta ? 0 : 0.75); L(s.arma, 'z', 0);
      L(s.cabeza, 'x', apunta ? 0.1 : 0); L(s.cabeza, 'z', apunta ? -0.22 : 0);
      if (!s.lejos) manosAlFusil(s);
      return bajada;
    }
    L(s.armR, 'x', apunta ? 1.25 : 0.55); L(s.codoR, 'x', apunta ? 0.55 : 0.9);
    L(s.armL, 'x', apunta ? 1.45 : 0.9); L(s.armL, 'z', apunta ? 0.5 : 0.35); L(s.armR, 'z', apunta ? -0.1 : -0.2); L(s.codoL, 'x', apunta ? 0.3 : 0.8);
    L(s.cabeza, 'x', apunta ? 0.12 : 0);
    s.arma.position.set(0.06, (apunta ? 1.47 : 1.2) - bajada * 0.9, apunta ? -0.3 : -0.22);
    L(s.arma, 'x', apunta ? 0 : 0.7); L(s.arma, 'z', apunta ? 0 : 0.35);
    return bajada;
  }

  function actualizaSoldado(s, dt) {
    if (s.herido > 0) { // tendido, esperando al que lo vende
      s.herido -= dt; s.g.rotation.x += (1.45 - s.g.rotation.x) * Math.min(1, dt * 5); s.g.position.set(s.pos.x, s.pos.y + 0.14, s.pos.z);
      const aPie = !G.carro && !G.nido && !G.vuelo && !P.muerto;
      if (aPie && dist2D(s.pos, P.pos) < 2.4) { s.venda += dt; if (s.venda > 1.6) { s.herido = 0; s.vida = 60; s.g.rotation.x = 0; G.rescates = (G.rescates || 0) + 1; aviso('Has salvado a ' + s.nombre, 2.5); voz('viva_legion_b', '¡VIVA LA LEGIÓN!', 0.9, panDe(s.pos)); } }
      else s.venda = Math.max(0, s.venda - dt);
      if (s.herido <= 0 && s.vida < 60) { s.herido = 0; s.g.rotation.x = 0; herir(s, 999, s.pos); }
      return;
    }
    if (s.aire) {
      const A = s.aire; s.pos.x += A.vx * dt; s.pos.z += A.vz * dt; s.pos.y += A.vy * dt;
      const h = H(s.pos.x, s.pos.z);
      if (s.pos.y <= h) { s.pos.y = h; s.g.remove(A.campana); s.aire = null; polvo(s.pos, 3, 0.6); }
      s.legL.rotation.x = 0.25; s.legR.rotation.x = 0.1; s.rodL.rotation.x = -0.3; s.rodR.rotation.x = -0.2; s.armL.rotation.x = 2.6; s.armR.rotation.x = 2.6; s.armL.rotation.z = 0.3; s.armR.rotation.z = -0.3;
      s.g.position.copy(s.pos); s.g.rotation.y = s.yaw; return;
    }
    if (s.muerto) { if (s.elev) { sinSuelo(s, dt); s.pos.y = H(s.pos.x, s.pos.z) + s.elev; s.g.position.y = s.pos.y + 0.12; } if (s.muertoT < 1) { s.muertoT += dt * 1.7; const k = Math.min(1, s.muertoT), e = k * k * (1 + 0.12 * Math.sin(k * 9.4) * (1 - k)); if (s.caida === 2) { s.g.rotation.z = s.caidaLado * e * 1.5; s.g.rotation.x = e * 0.2; } else s.g.rotation.x = (s.caida ? -1 : 1) * e * 1.5; s.legL.rotation.x = e * 0.7 * (s.caida === 1 ? -0.3 : 1); s.rodL.rotation.x = -e * 1.1; s.rodR.rotation.x = -e * 0.4; s.cabeza.rotation.x = e * 0.4; s.g.position.y = s.pos.y + (s.caida === 2 ? 0.2 : 0.12) * k; } else if ((s.muertoT += dt) > 30 && s.g.parent) scene.remove(s.g); return; }
    s.visT -= dt;
    if (s.visT <= 0 && s.civil) s.visT = 9;
    if (s.visT <= 0) { s.visT = rnd(0.45, 0.85); s.obj = elegirObjetivo(s); if (s.obj && s.team === 'E' && !s.alerta) { s.alerta = true; s.apunta = rnd(0.6, 1.2); } }
    s.mueve = false;
    if (s.manso) { s.obj = null; s.alerta = false; } else
    if (s.civil) { if (!s.llego) { s.agach = false; if (moverHacia(s, s.dest, 3.4, dt)) s.llego = true; } else s.agach = true; }
    else if (s.team === 'E') { iaEnemigo(s, dt); if (s.contracarro) contracarro(s, dt); } else iaAliado(s, dt);
    if (!(s.pos.x === s.pos.x && s.pos.z === s.pos.z)) { s.muerto = true; s.vida = 0; s.muertoT = 99; s.g.visible = false; try { window.IfniFallos && IfniFallos.apunta && IfniFallos.apunta('soldado sin posición: ' + s.estado); } catch (e) {} } // red de seguridad: uno roto no puede bloquear la partida
    if (s.tirador) { // el sol en la mira delata al tirador cuando se asoma
      if (!s.brillo) { s.brillo = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.fogon, color: 0xfff4d0, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, sizeAttenuation: false, fog: false })); s.brillo.scale.set(0.024, 0.024, 1); s.brillo.position.y = 1.55; s.brillo.renderOrder = 8; s.g.add(s.brillo); }
      s.brillo.visible = s.estado === 'asomado' && Math.sin(G.t * 8 + s.anim) > 0.1;
    }
    sinSuelo(s, dt); s.pos.y = H(s.pos.x, s.pos.z) + (s.elev || 0);
    s.lejos = dist2D(s.pos, P.pos) > 110;
    const baj = pose(s, dt);
    if (!s.lejos && s.torso && s.cabeza) { const r = Math.sin(G.t * (s.mueve ? 3.4 : 1.7) + s.anim); s.torso.scale.set(1 + 0.012 * r, 1, 1 + 0.03 * r); // respiración: el pecho se mueve, más deprisa tras correr
      if (!s.obj && !s.mueve) s.cabeza.rotation.y = 0.35 * Math.sin(G.t * 0.45 + s.anim * 3) * Math.max(0, Math.sin(G.t * 0.13 + s.anim)); else s.cabeza.rotation.y *= 0.8; } // sin enemigo a la vista, vigila a los lados
    s.g.position.set(s.pos.x, s.pos.y - baj, s.pos.z); s.g.rotation.y = s.yaw;
    if (s.mueve && dist2D(s.pos, P.pos) < 45) { s.polvoT -= dt; if (s.polvoT <= 0) { s.polvoT = 0.32; particula(new V3(s.pos.x, s.pos.y + 0.1, s.pos.z), 0xc9a982, 0.35, 0.7, 1.5, 0.3); } }
  }

  function contracarro(s, dt) { // lanzagranadas contra el carro: cohete lento que se puede esquivar moviéndose
    if (!G.carro || G.carro.jeep || P.muerto || s.estado === 'huye') return;
    s.atT = (s.atT == null ? rnd(4, 7) : s.atT) - dt;
    const d = dist2D(s.pos, P.pos); if (s.atT > 0 || d > 95 || d < 8 || !puedeVer(s, P)) return;
    s.atT = rnd(7, 11) / AJ.dif; s.ultimoTiro = G.t; apuntarHacia(s, P.pos, 1, 99);
    const b = boca(s), fin = new V3(P.pos.x, P.pos.y + 1.2, P.pos.z), dir = fin.clone().sub(b), L = dir.length(); dir.divideScalar(L || 1);
    const m = new THREE.Mesh(geoTraza, matTraza); m.scale.set(3, 3, 1.5); m.position.copy(b); m.lookAt(fin); scene.add(m);
    G.proy.push({ tipo: 'cohete', m, v: dir.multiplyScalar(55), t: L / 55, fin, de: s.pos.clone() });
    Snd.silbido(panDe(s.pos)); particula(b, 0xffe2a0, 1.6, 0.12, 1.5, 0, true);
    if (!G.atAviso) { G.atAviso = true; cartel('¡CONTRACARRO!'); aviso('¡Contracarro! Muévete y bátelo antes de que vuelva a tirar', 3.5); }
  }
  function granadaEnemiga(s) {
    const b = new V3(s.pos.x, s.pos.y + 1.6, s.pos.z), d = dist2D(s.pos, P.pos), tv = 1.15 + d / 26;
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), World.mat(0x2e2a22)); m.position.copy(b); scene.add(m);
    const fx = P.pos.x + rnd(-1.4, 1.4), fz = P.pos.z + rnd(-1.4, 1.4), fy = H(fx, fz);
    G.proy.push({ tipo: 'granada', m, v: new V3((fx - b.x) / tv, (fy - b.y) / tv + 4.9 * tv, (fz - b.z) / tv), t: tv + 1.7, enem: true });
    s.estoc = 0.3; cartel('¡GRANADA!'); voz('granada', null, 1, panDe(s.pos)); aviso('¡Granada! Sal de ahí corriendo', 2.2);
  }
  function iaEnemigo(s, dt) {
    s.t -= dt;
    // granada tuya cerca: quien puede sale corriendo en dirección contraria
    if (s.huyeG) { s.huyeG.t -= dt; s.agach = false; moverHacia(s, s.huyeG, 5.6, dt); if (s.huyeG.t <= 0) s.huyeG = null; return; }
    if (!s.manso && !s.elev && !s.casa && !s.nidoMG && !s.muro && (s.granT = (s.granT || 0) - dt) <= 0) { s.granT = 0.25;
      for (const q of G.proy) if (q.tipo === 'granada' && q.jug && q.t < 2.2) { const dx = s.pos.x - q.m.position.x, dz = s.pos.z - q.m.position.z, d = Math.hypot(dx, dz);
        if (d < 6.5 && Math.random() < (s.jefe ? 0.9 : 0.7)) { const k = 9 / (d || 1); s.huyeG = { x: s.pos.x + dx * k + rnd(-2, 2), z: s.pos.z + dz * k + rnd(-2, 2), t: 1.7 }; s.alerta = true; if (!G.granAv) { G.granAv = true; aviso('Ven la granada y salen de su cubierta: es el momento de tirarles', 4); } return; } } }
    // uno de cada cinco, en campo abierto, no espera en la posición: da un rodeo y aparece por un costado
    if (s.alerta && s.flanco == null) { s.flanco = !s.manso && !G.m.mapa && !s.elev && !s.casa && !s.muro && !s.jefe && !s.nidoMG && !s.tirador && !s.aa && !G.caza && !G.carro && s.estado !== 'carga' && s.estado !== 'huye' && Math.random() < 0.3 ? 1 : 0;
      if (s.flanco) { const dx = P.pos.x - s.pos.x, dz = P.pos.z - s.pos.z, d = Math.hypot(dx, dz) || 1, l = (Math.random() < 0.5 ? -1 : 1) * rnd(22, 32); if (d > 35 && d < 140) { s.dest = { x: P.pos.x - dz / d * l + dx / d * 6, z: P.pos.z + dx / d * l + dz / d * 6 }; s.estado = 'avanza'; s.vel = 4.4; s.t = rnd(8, 12);
          if (!G.flancoAv) { G.flancoAv = true; setTimeout(() => G && aviso('Ojo a los costados: alguno intenta rodearos', 3.5), 6000); } } } }
    if (G.m.moderno && !s.tirador && !s.jefe && s.estado !== 'carga' && s.estado !== 'huye') {
      // herido y vivo: no se queda quieto, sale corriendo de lado a otro sitio
      if (s.vidaA != null && s.vida < s.vidaA && !s.elev && !s.muro && !s.casa) { const dx = P.pos.x - s.pos.x, dz = P.pos.z - s.pos.z, d = Math.hypot(dx, dz) || 1, l = (Math.random() < 0.5 ? -1 : 1) * rnd(3, 5.5); s.dest = { x: s.pos.x - dz / d * l - dx / d * rnd(0, 2), z: s.pos.z + dx / d * l - dz / d * rnd(0, 2) }; s.estado = 'avanza'; s.vel = 5.4; s.t = 1.3; s.esq = 1; }
      s.vidaA = s.vida;
      // asomado en descubierto: pasos laterales entre ráfaga y ráfaga
      if (s.estado === 'asomado' && s.alerta && !s.elev && !s.muro && !s.casa) { s.latT = (s.latT == null ? rnd(0.8, 2) : s.latT) - dt; if (s.latT <= 0) { s.latT = rnd(1.6, 3); s.latD = (Math.random() < 0.5 ? -1 : 1); s.latK = rnd(0.5, 0.9); } if (s.latK > 0) { s.latK -= dt; const dx = P.pos.x - s.pos.x, dz = P.pos.z - s.pos.z, d = Math.hypot(dx, dz) || 1; s.pos.x += -dz / d * s.latD * 2.4 * dt; s.pos.z += dx / d * s.latD * 2.4 * dt; World.colisiona(s.pos, 0.35); s.mueve = true; s.velAnim = 2.4; } }
      // dentro de una casa: cuando entras, se te echan encima a cuchillo
      if (s.casa && !G.carro && !P.muerto && s.alerta && Math.abs(P.pos.y - s.pos.y) < 1.4 && dist2D(s.pos, P.pos) < 6.5 && Math.random() < dt * 1.6) {
        s.estado = 'carga'; s.vel = rnd(4.2, 5); s.golpeT = 0.25; s.presa = P; s.t = 1.2; s.agach = false; s.cuchillo = true;
        if (!G.avisoCuchillo || G.t - G.avisoCuchillo > 25) { G.avisoCuchillo = G.t; cartel('¡A CUCHILLO!'); aviso('¡Se te echa encima a cuchillo! Apártate cuando levante el brazo y clávale la BAYONETA, o tírale a bocajarro', 3.5); }
      }
    }
    if (s.cuchillo && s.estado === 'carga' && (Math.abs(P.pos.y - s.pos.y) > 1.6 || P.muerto)) { s.estado = 'asomado'; s.t = rnd(1, 2); s.atq = null; } // no te sigue fuera de su planta
    if (s.alerta && s.estado === 'asomado' && !s.elev && !s.tirador && !G.carro && !G.nido && !G.caza && !G.vuelo && !P.muerto && G.t > (G.granET || 14) && G.quietoT > 5) {
      const d = dist2D(s.pos, P.pos);
      if (d > 11 && d < 32 && puedeVer(s, P)) { G.granET = G.t + rnd(16, 26) / AJ.dif; G.quietoT = 0; granadaEnemiga(s); }
    }
    { // asalto a pie a pocos pasos: algunos defensores dejan el parapeto y se echan encima al arma blanca
      const f = G.fase;
      if (f && f.tipo === 'take' && s.fase === G.faseI && s.alerta && !s.elev && !s.tirador && !s.contracarro && !s.jefe && !G.carro && !G.nido && !G.caza && !G.vuelo && !P.muerto
        && (s.estado === 'cubierto' || s.estado === 'asomado' || s.estado === 'para') && (f._cargaN || 0) < (AJ.dif > 1 ? 3 : 2) && dist2D(s.pos, P.pos) < 13 && Math.random() < dt * 0.45) {
        f._cargaN = (f._cargaN || 0) + 1; s.estado = 'carga'; s.vel = rnd(4.4, 5.2); s.golpeT = 0.3; s.presa = null; s.t = 0; s.agach = false; s.muro = false;
        if (f._cargaN === 1) { cartel('¡AL ARMA BLANCA!'); aviso('¡Salen del parapeto a por vosotros! Tira o BAYONETA al que llegue', 3.2); }
      }
    }
    switch (s.estado) {
      case 'idle': s.agach = false; if (s.alerta) { s.estado = 'cubierto'; s.t = rnd(0.3, 1.2); } else if (s.t <= 0) { s.yaw = s.spotYaw + rnd(-0.6, 0.6); s.t = rnd(2, 5); } break;
      case 'cubierto': s.agach = true;
        if (s.t <= 0 && s.alerta && G.fase && G.fase.tipo === 'take' && s.fase === G.faseI && G.fase._spots && Math.random() < (G.m.moderno ? 0.34 : s.vida < 60 ? 0.3 : 0.1)) {
          // se repliega a otro parapeto para no tirar siempre desde el mismo sitio
          const sp = G.fase._spots[Math.floor(Math.random() * G.fase._spots.length)];
          if (Math.hypot(sp.x - P.pos.x, sp.z - P.pos.z) > 16 && Math.hypot(sp.x - s.pos.x, sp.z - s.pos.z) > 4) { s.dest = { x: sp.x + rnd(-1, 1), z: sp.z + rnd(-1, 1) }; s.estado = 'avanza'; s.vel = 3.8; s.t = rnd(5, 8); s.spotYaw = sp.yaw; break; }
        }
        if (s.t <= 0 && s.alerta) { s.estado = 'asomado'; s.t = rnd(1.6, 3.4) * (0.7 + 0.3 * AJ.dif); s.apunta = rnd(0.35, 0.8) / AJ.dif; } break;
      case 'asomado':
        s.agach = s.muro ? false : s.agach;
        if (s.obj) { apuntarHacia(s, s.obj.pos, dt, 4); disparaIA(s, dt); }
        if (s.t <= 0) { s.estado = 'cubierto'; s.t = rnd(1.2, 3.2) / AJ.dif; }
        break;
      case 'avanza':
        s.agach = false;
        if (moverHacia(s, s.dest, s.vel || 3.2, dt)) { s.estado = 'asomado'; s.muro = false; s.agach = true; s.t = rnd(2, 4); }
        else if (s.t <= 0) { s.estado = 'para'; s.t = rnd(2, 3.5); s.apunta = rnd(0.4, 0.8); }
        break;
      case 'para': s.agach = true; if (s.obj) { apuntarHacia(s, s.obj.pos, dt, 4); disparaIA(s, dt); } if (s.t <= 0) { s.estado = 'avanza'; s.t = rnd(3, 6); } break;
      case 'carga': { // corre hacia el legionario más cercano y lo ataca cuerpo a cuerpo
        s.agach = false; s.t -= dt;
        if (s.cuchillo) s.presa = P; else if (!s.presa || s.presa.muerto || s.t <= 0) { s.t = 1.2; let md = dist2D(s.pos, P.pos); s.presa = P; for (const a of G.sold) if (a.team === 'L' && !a.muerto && !(a.herido > 0)) { const d = dist2D(s.pos, a.pos); if (d < md - 4) { md = d; s.presa = a; } } }
        const d = dist2D(s.pos, s.presa.pos), A = s.atq;
        if (s.aturdido > 0) { s.aturdido -= dt; break; }   // ha fallado el golpe o se lo han parado: queda descubierto
        if (A) { // levanta el arma (se ve venir) y descarga el golpe: quien se aparta a tiempo lo esquiva
          A.t -= dt; apuntarHacia(s, s.presa.pos, dt, A.f === 'prep' ? 6 : 1.5);
          if (A.f === 'prep' && A.t <= 0) {
            A.f = 'golpe'; A.t = 0.24; if (dist2D(s.pos, P.pos) < 30) Snd.silbido(panDe(s.pos));
            if (d < 2.7) { herir(s.presa, s.presa === P ? Math.round(20 * AJ.dif) : 45, s.pos, false, false, 'carga'); if (s.presa === P) { G.temblor = Math.max(G.temblor, 0.5); G.golpeado = 0.35; } }
            else { s.aturdido = 1.0; s.atq = null; if (s.presa === P) { G.esquivas = (G.esquivas || 0) + 1; aviso('¡Esquivado! Ahora: BAYONETA', 1.3); } }
          } else if (A.f === 'golpe' && A.t <= 0) { s.atq = null; s.golpeT = rnd(0.55, 0.95) / Math.sqrt(AJ.dif); }
        }
        else if (d > 2.1) moverHacia(s, s.presa.pos, s.vel || 4.6, dt);
        else { apuntarHacia(s, s.presa.pos, dt, 8); s.golpeT -= dt; if (s.golpeT <= 0) { s.atq = { f: 'prep', t: 0.62 / Math.sqrt(AJ.dif) }; if (s.presa === P && !G.avisoBlanca) { G.avisoBlanca = true; aviso('Cuando levante el arma, apártate o clávale la BAYONETA', 3); } } }
        break;
      }
      case 'huye': s.agach = false; if (moverHacia(s, s.dest, 4.5, dt)) { s.muerto = true; scene.remove(s.g); } break;
    }
  }

  // ---------- IA de la escuadra: avance por saltos de cobertura ----------
  const huecos = [[-3, 3], [3, 3.5], [-6, 6], [6, 6.5], [-1.5, 8.5], [9, 9], [-9, 9.5], [1.5, 11], [-5, -4], [5, -4.5], [-9, -1], [9, -1.5], [-12, 3], [12, 3.5], [-3, 13], [4, 14]];
  function puntoCobertura(x, z, ex, ez) {
    const c = World.coberturaCerca(x, z, 6);
    if (!c) return { x, z };
    const dx = c.x - ex, dz = c.z - ez, d = Math.hypot(dx, dz) || 1;
    return { x: c.x + dx / d * (c.r + 0.55), z: c.z + dz / d * (c.r + 0.55) };
  }
  function enemigosVivos() { return G.sold.filter(e => e.team === 'E' && !e.muerto && e.fase === G.faseI); }
  function iaAliado(s, dt) {
    if (s.muralla) { tiroteoCubierto(s, dt, { x: s.pos.x, z: s.pos.z - 60 }); return; }
    if (s.estT > 0) s.estT -= dt; if (s.estoc > 0) s.estoc -= dt;
    { // con un enemigo encima no hay sitio para apuntar: estocada de bayoneta
      let c = null, md = 2.7; for (const e of G.sold) if (e.team === 'E' && !e.muerto && !e.elev) { const d = dist2D(e.pos, s.pos); if (d < md) { md = d; c = e; } }
      if (c) {
        apuntarHacia(s, c.pos, dt, 9); s.agach = false;
        if (!(s.estT > 0)) {
          s.estT = rnd(0.9, 1.3); s.estoc = 0.36; const cerca = dist2D(s.pos, P.pos) < 40;
          if (c.aturdido > 0 || Math.random() < 0.55) { sangre(new V3(c.pos.x, c.pos.y + 1.25, c.pos.z), _d.set(-Math.sin(s.yaw), 0.2, -Math.cos(s.yaw)), true); if (cerca) Snd.impacto(); herir(c, 999, s.pos, false, false, 'blanca', s); }
          else { if (cerca) { Snd.acero(panDe(s.pos)); chispas(new V3((c.pos.x + s.pos.x) / 2, s.pos.y + 1.3, (c.pos.z + s.pos.z) / 2)); } c.aturdido = 0.35; }
        }
        return;
      }
    }
    const f = G.fase, enem = f ? enemigosVivos() : [];
    let modo = 'formacion';
    if (f && f.tipo === 'take' && enem.length) modo = 'asalto';
    else if (f && f.tipo === 'ambush' && G.disparada && enem.length) modo = 'asalto';
    else if (f && f.tipo === 'hold' && Math.hypot(P.pos.x - f.x, P.pos.z - f.z) < 60) modo = 'defensa';
    if (G.orden === 'cubrir' && modo !== 'defensa') { s.modo = 'cubrir'; s.cp = null; tiroteoCubierto(s, dt, f ? { x: f.x, z: f.z } : { x: s.pos.x, z: s.pos.z - 50 }); return; }
    if (modo !== s.modo) { s.modo = modo; s.cp = null; s.salto = 'cubre'; s.t = rnd(0.2, 2) + (s.hueco % 2) * 2.5; }

    if (modo === 'formacion') {
      const hx = huecos[s.hueco % huecos.length], sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
      const dx = P.pos.x + hx[0] * cy + hx[1] * sy, dz = P.pos.z - hx[0] * sy + hx[1] * cy, d = Math.hypot(dx - s.pos.x, dz - s.pos.z);
      if (d > (s.obj ? 9 : 2.5)) { moverHacia(s, { x: dx, z: dz }, 4.6 * (d > 20 ? 1.3 : 1), dt); s.agach = false; } else s.agach = !!s.obj;
      if (s.obj) { if (!s.mueve) apuntarHacia(s, s.obj.pos, dt, 5); disparaIA(s, dt); }
      else if (!s.mueve) s.yaw += (P.yaw - s.yaw) * Math.min(1, dt * 2);
      return;
    }
    if (modo === 'defensa') {
      if (!s.cp) s.cp = { x: f.x + ((s.hueco % 7) - 3) * 3.1 + (s.hueco >= 7 ? 1.5 : 0), z: f.z - 3.6 };
      if (!s.enSitio) { if (moverHacia(s, s.cp, 4.6, dt)) s.enSitio = true; else { s.agach = false; return; } }
      tiroteoCubierto(s, dt, { x: f.x, z: f.z - 60 });
      return;
    }
    s.enSitio = false;
    let ox = f.x, oz = f.z;
    if (f.tipo === 'ambush') { ox = enem.reduce((a, e) => a + e.pos.x, 0) / enem.length; oz = enem.reduce((a, e) => a + e.pos.z, 0) / enem.length; }
    const final = G.asalto || G.orden === 'asalto' || enem.length <= 2 || (G.viva > 0 && enem.length <= 4);
    if (s.salto === 'cubre') {
      tiroteoCubierto(s, dt, { x: ox, z: oz });
      s.t -= dt * (G.viva > 0 ? 1.8 : 1);
      if (s.t <= 0) {
        const d = Math.hypot(s.pos.x - ox, s.pos.z - oz), dJ = Math.hypot(P.pos.x - ox, P.pos.z - oz);
        const d2 = final ? 0 : Math.max(f.tipo === 'ambush' ? 12 : 15, d - rnd(10, 15));
        if (!final && d2 < dJ - 32) { s.t = rnd(2, 3); return; } // no se adelanta demasiado al jugador
        const ax = (s.pos.x - ox) / (d || 1), az = (s.pos.z - oz) / (d || 1), px = -az, pz = ax, lat = ((s.hueco % 7) - 3) * (final ? 1.8 : 4.5);
        const x = ox + ax * d2 + px * lat, z = oz + az * d2 + pz * lat;
        s.cp = final ? { x, z } : puntoCobertura(x, z, ox, oz);
        s.salto = 'salta'; s.rodeo = Math.random() < 0.5 ? 1 : -1; s.t = 0;
        if (Math.random() < 0.3 && gritoT <= 0) { voz(final ? 'a_mi_b' : Math.random() < 0.5 ? 'cubridme' : 'fuego', final ? '¡A MÍ LA LEGIÓN!' : null, 0.75, panDe(s.pos)); gritoT = 3; }
      }
    } else {
      s.agach = false; s.t -= dt;
      if (moverHacia(s, s.cp, final ? 4.9 : 4.4, dt) || s.t < -9) { s.salto = 'cubre'; s.t = final ? rnd(1, 2) : rnd(4.5, 8); s.ciclo = 0; }
    }
  }
  // agachado tras la cobertura, se asoma a disparar y vuelve a cubrirse
  function tiroteoCubierto(s, dt, mira) {
    s.ciclo += dt;
    s.agach = (s.ciclo % 4.6) > 2.6;
    if (s.obj && !s.agach) { apuntarHacia(s, s.obj.pos, dt, 5); disparaIA(s, dt); }
    else apuntarHacia(s, mira, dt, 3);
  }

  // ---------- misiones y fases ----------
  // casa a casa: cada casa del aduar hay que registrarla; dentro puede haber insurgentes, civiles o nadie
  let G_casas = null;
  function enAlto(f) { // Tánger: tiradores en balcones y azoteas de las manzanas, y una partida que entra por las bocacalles
    if (!G.m.mapa || f.x == null || !World.altos) return;
    const L = World.altos(f.x, f.z, 44).filter(q => Math.hypot(q.x - P.pos.x, q.z - P.pos.z) > 16).sort(() => Math.random() - 0.5), usados = [];
    let nb = 0, na = 0;
    for (const q of L) { if (q.bal ? nb >= 5 : na >= 4) continue; if (usados.some(u => Math.hypot(u.x - q.x, u.z - q.z) < 7)) continue; usados.push(q);
      const s = crearSoldado('E', q.x, q.z, 20 + G.sold.length, { fase: G.faseI, estado: 'asomado', alerta: false, muro: !q.bal, t: rnd(2, 5), apunta: rnd(0.8, 1.25), spotYaw: q.yaw, elev: q.y - H(q.x, q.z) });
      s.tejado = [q.x, q.z]; s.balcon = !!q.bal; s.pos.y = q.y; s.yaw = q.yaw + Math.PI; if (q.bal) nb++; else na++; }
    const cs = Math.cos(f.cara || 0), sn = Math.sin(f.cara || 0); let nc = 0; // bocacalles: puntos de calle a los lados del objetivo, fuera del eje
    for (const [lx, lz] of [[-25, 0], [25, 0], [-22, -18], [22, 16], [-30, 8], [30, -8]]) { if (nc >= 2) break; const x = f.x + lx * cs + lz * sn, z = f.z - lx * sn + lz * cs; if (World.libreCerca(x, z) || Math.hypot(x - P.pos.x, z - P.pos.z) < 22) continue;
      for (let k = 0; k < 3; k++) { const s = crearSoldado('E', x + rnd(-1.2, 1.2), z + rnd(-1.2, 1.2), 30 + k + G.sold.length, { fase: G.faseI, estado: 'avanza', alerta: true, t: rnd(1, 3), apunta: rnd(0.7, 1.1) }); s.dest = { x: f.x + rnd(-4, 4), z: f.z + rnd(-4, 4) }; } nc++; }
    if (nb + na) setTimeout(() => G && G.fase === f && aviso('Ojo a los balcones y a las azoteas: hay tiradores arriba', 3.5), 5200);
  }
  function prepararCasas(f) {
    G_casas = null; const urb = G.m.fases.some(o => o.pos === 'barrio' && o._casas && o._casas.length), fc = f._casas || []; if (!fc.length && !urb) return;
    const n = fc.filter(c => !c.opc).length || fc.length, tipos = ['ins', 'civ']; while (tipos.length < n) tipos.push(Math.random() < 0.45 ? 'ins' : Math.random() < 0.6 ? 'civ' : 'vacia');
    tipos.sort(() => Math.random() - 0.5);
    if (f.pos === 'barrio') { // tiradores en las azoteas bajas y, desde el segundo tramo, un blindado al fondo de la avenida
      let nz = 0; for (const c of f._casas) if (c.azotea && nz < 4 && Math.random() < 0.8) { const q = c.azotea, s = crearSoldado('E', q[0], q[1], nz + 11 + G.sold.length, { fase: G.faseI, estado: 'asomado', alerta: false, muro: true, t: rnd(2, 5), apunta: rnd(0.8, 1.2), spotYaw: 0 }); s.elev = c.yAzo - H(q[0], q[1]); s.tejado = [q[0], q[1]]; s.pos.y = c.yAzo; nz++; }
      if (G.faseI > 0) crearCarrosE({ x: f.x, z: f.z, n: 1, cerca: true, cara: f.cara }, true);
      G.refT = 14; G.refN = 0;
    }
    let ti = 0; const marca = c => { const mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.marca, color: 0xffffff, depthTest: false, transparent: true, sizeAttenuation: false, fog: false })); mk.scale.set(0.026, 0.026, 1); mk.renderOrder = 9; mk.position.set(c.px, H(c.px, c.pz) + 3.4, c.pz); scene.add(mk); return mk; };
    const azar = () => { const r = Math.random(); return r < 0.4 ? 'ins' : r < 0.55 ? 'civ' : 'vacia'; };
    // en la ciudad todas las puertas de todos los tramos se pueden abrir siempre; solo cuentan para el objetivo las marcadas del tramo en curso
    const todas = urb ? G.m.fases.filter(o => o.pos === 'barrio' && o._casas).reduce((a, o) => a.concat(o._casas.map(c => [c, o === f])), []) : fc.map(c => [c, true]);
    G.casasE = G.casasE || new Map();
    G_casas = todas.map(([c, mia]) => {
      let e = G.casasE.get(c); const cuenta = mia && !c.opc;
      if (!e) { e = Object.assign({}, c, { tipo: cuenta ? tipos[ti++] : azar(), hecho: false, mk: null }); G.casasE.set(c, e); }
      e.cuenta = cuenta && !e.hecho; if (e.cuenta && !e.mk) e.mk = marca(c);
      return e;
    });
  }
  function registrarCasa(c, derribada) {
    c.hecho = true; c.cuenta = false; if (c.mk) scene.remove(c.mk); if (c.eje && !derribada) { c.abre = 0.01; Snd.cerrojo(); }
    const ax = c.px - c.x, az = c.pz - c.z, d = Math.hypot(ax, az) || 1, ux = ax / d, uz = az / d;
    if (derribada) {
      if (c.tipo === 'civ') { G.civiles = (G.civiles || 0) + 2; aviso('Había civiles en la casa derribada', 4); }
      else if (c.tipo === 'ins') { G.bajas += 2; aviso('Los insurgentes de la casa han caído con ella', 3); }
      return;
    }
    if (c.tipo === 'ins') {
      for (let k = 0; k < 2; k++) { const q = c.dentro ? c.dentro[k] : [c.px + uz * (k ? 1.2 : -1.2), c.pz - ux * (k ? 1.2 : -1.2)]; const s = crearSoldado('E', q[0], q[1], k + G.sold.length, { fase: G.faseI, estado: 'asomado', alerta: true, muro: false, t: rnd(3, 5), apunta: rnd(0.7, 1.1), spotYaw: 0 }); s.yaw = Math.atan2(-(P.pos.x - s.pos.x), -(P.pos.z - s.pos.z)); s.casa = !!c.dentro; }
      if (c.arriba) for (let k = 0; k < 2; k++) { const q = c.arriba[k], s = crearSoldado('E', q[0], q[1], k + 7 + G.sold.length, { fase: G.faseI, estado: 'asomado', alerta: true, muro: false, t: rnd(3, 5), apunta: rnd(0.7, 1.1), spotYaw: 0 }); s.elev = c.yArr - H(q[0], q[1]); s.pos.y = c.yArr; s.arribaDe = c; s.casa = true; }
      voz('enemigo', null, 1); if (c.dentro) { cartel('¡DENTRO HAY SOLDADOS!'); aviso(c.arriba ? 'Están dentro, abajo y en el piso de arriba: entra y sube por la escalera del fondo. Arriba hay balcón a la calle' : 'Están dentro: entra por la puerta y toma la casa, o tira una granada', 4); } else { cartel('¡INSURGENTES!'); aviso('¡Salen armados de la casa!', 2.5); }
    } else if (c.tipo === 'civ') {
      for (let k = 0; k < 2; k++) { const q = c.civ ? c.civ[k] : [c.px + uz * (k ? 0.9 : -0.9), c.pz - ux * (k ? 0.9 : -0.9)]; const s = crearSoldado('C', q[0], q[1], k * 3 + 2 + G.sold.length, { civil: true, vida: 40, dest: { x: c.px + ux * rnd(4, 7) + uz * (k ? 3 : -3), z: c.pz + uz * rnd(4, 7) - ux * (k ? 3 : -3) } }); s.arma.visible = false; s.yaw = Math.atan2(-ux, -uz) + Math.PI; }
      aviso('Civiles: salen con las manos en alto. ¡No dispares!', 3.5);
    } else aviso(c.eje ? 'Casa vacía: despejada' : 'Casa vacía', 1.8);
  }
  let casaCerca = null;
  function abrirPuerta() { if (casaCerca && !casaCerca.hecho && !P.muerto) registrarCasa(casaCerca); }
  function actualizaCasas() {
    casaCerca = null; const bp = $('bPuerta');
    if (!G_casas) { if (!bp.hidden) bp.hidden = true; return 0; } let pend = 0; const alc = G.carro ? 8 : 3.4;
    for (const c of G_casas) {
      if (c.abre && c.abre < 1.9) { c.abre = Math.min(1.9, c.abre + 0.07); if (c.y0 == null) c.y0 = c.eje.rotation.y; c.eje.rotation.y = c.y0 + c.abre; }
      const alto = c.arriba && P.pos.y > c.yArr - 0.6;
      if (alto) { const ex = P.pos.x - c.pc[0], ez = P.pos.z - c.pc[1], k = ex * c.nx + ez * c.nz; if (k > 1.05 && k < 1.9 && Math.abs(ex * c.nz - ez * c.nx) < 6) { P.pos.x -= c.nx * (k - 1.05); P.pos.z -= c.nz * (k - 1.05); } } // antepecho del balcón
      if (c.hecho) continue;
      const d = Math.hypot(c.px - P.pos.x, c.pz - P.pos.z);
      if (c.eje && !G.carro) { // puerta cerrada: no se pasa; la abre el jugador con el botón o empujándola un momento
        if (d < 3.4 && !alto && !P.muerto && !G.vuelo && (!casaCerca || d < casaCerca._d)) { casaCerca = c; c._d = d; }
        const ex = P.pos.x - c.pc[0], ez = P.pos.z - c.pc[1], k = ex * c.nx + ez * c.nz;
        if (!alto && Math.abs(ex * c.nz - ez * c.nx) < 0.9 && k < 0.95 && k > -1) { if (k < 0.75) { P.pos.x += c.nx * (0.75 - k); P.pos.z += c.nz * (0.75 - k); } c.emp = (c.emp || 0) + 1; if (c.emp > 22 && !P.muerto) { registrarCasa(c); continue; } } else if (c.emp) c.emp = 0;
        if (c.cuenta) pend++;
      } else if (!P.muerto && !G.vuelo && d < alc) registrarCasa(c); else if (c.cuenta) pend++;
    }
    if (bp.hidden === !!casaCerca) bp.hidden = !casaCerca;
    return pend;
  }
  function legionario(k, extra) { // el k-ésimo legionario de tu escuadra, con su empleo
    const E = Progreso.escuadra(), m = E[k % E.length], r = m.r || 0;
    return Object.assign({ hueco: k, cad: rnd(2.2, 3.4) * (1 - 0.08 * r), nombre: m.n, idEsc: k < E.length ? k : undefined, rangoEsc: r, vida: 100 + 15 * r }, extra || {});
  }
  const mmss = s => Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0');
  function limpiarEscena() { trozos.length = 0; escombro.length = 0; ascuas.length = 0; vuelos.length = 0; vainas.length = 0; marcasBala.length = 0; fuegos.length = 0; gotas.length = 0; manchas.length = 0; charcos.length = 0; scene.traverse(o => { if (o.geometry && o.geometry.dispose && o.parent === scene && !o.isInstancedMesh) o.geometry.dispose(); }); efectos.length = 0; trazas.length = 0; }
  function construir(m) {
    limpiarEscena(); scene = new THREE.Scene(); World.build(m, scene); scene.add(cam); cam.near = m.sierra ? 0.4 : 0.05; cam.far = m.sierra ? 9000 : 2400; cam.updateProjectionMatrix();
    const mk = new THREE.Sprite(new THREE.SpriteMaterial({ map: T.marca, depthTest: false, transparent: true, sizeAttenuation: false, fog: false }));
    mk.scale.set(0.035, 0.035, 1); mk.renderOrder = 10; scene.add(mk);
    return mk;
  }
  function empezar(i) {
    Snd.musica(false); Snd.ambiente(MISIONES[i].mar || MISIONES[i].puerto ? 'mar' : null);
    if (ayuda && ayuda.id !== MISIONES[i].id) { AJ.dif = ayuda.dif; ayuda = null; }
    misionIdx = i; const m = MISIONES[i], v = Progreso.ventajas();
    m.fases.forEach(f => { delete f._spots; delete f._casas; if (f.de) { f.x = f.de[0]; f.z = f.de[1]; } }); G_casas = null;
    const marca = construir(m), nAli = m.aliados + v.esc;
    G = { m, sold: [], proy: [], faseI: -1, fase: null, marca, bajas: 0, bajasJ: 0, cabezas: 0, tiros: 0, aciertos: 0, minVida: 100, recT: 0, cool: 0, viva: 0, vivaCD: 0, vivaN: 0, temblor: 0, flashT: 0, dirT: 0, finT: 0, cambioT: 0, t: 0, gritoBat: rnd(10, 16), flareT: 4, avion: null, asalto: false, fin: false, aliadosIni: nAli, revivido: false, pedido: 0, armados: [], caravN: 0, caravEsc: 0, curasUsadas: 0, mortero: null, ultGolpe: null, ola: 0 };
    equiparArmas();
    Object.assign(P, { yaw: 0, pitch: -0.02, vida: 100, curas: 2 + v.cura, agach: false, mira: false, arma: 0, granadas: 3 + v.gran + ((Progreso.P.extras || {}).bolsa ? 2 : 0), avion: (m.avion || 0) + (m.avion ? v.avion : 0), muerto: false, retroceso: 0 });
    P.pos.set(m.inicio[0], 0, m.inicio[1]); P.pos.y = H(P.pos.x, P.pos.z);
    G.nido = null; G.salto = null; mg.g.visible = false; G.carro = null; G.caza = null; G.rescate = null; G.restos = null; $('mira').style.transform = '';
    if (m.caza) { // caza Buchón en cabecera de pista, motor al ralentí
      const av = m.sierra ? Sierra.caza(0x8a9299) : m.moderno ? modeloReactor(0x8a9299) : World.buchon(); scene.add(av);
      G.caza = { m: av, pos: new V3(m.pista.x, World.refs.pistaY + 1.93, m.pista.z0 - 6), yaw: 0, pitch: 0, roll: 0, v: 0, suelo: true, gasT: 6, mun: 420, cohetes: 8, cT: 0, n: 0, lastYaw: 0, lastPitch: 0, aterrizando: false, avisoT: 0 };
      P.yaw = 0; P.pitch = 0;
    }
    if (G_camp && G_camp.lleva) { const L = G_camp.lleva; P.vida = Math.max(75, L.vida); P.curas = Math.max(P.curas, L.curas); P.granadas = Math.max(P.granadas, L.granadas); }
    Snd.narrar(null);
    { const n = Object.keys(Progreso.P.hechas || {}).length; // las dos primeras misiones salen con menos botones; el resto se presenta al aparecer
      hudVisible(m.instruccion || window.IFNI_PRUEBAS || m.extra || n >= 2 ? null : BOT_HUD.filter(id => !(n < 1 ? ['bViva', 'bVista', 'bOrden'] : ['bVista']).includes(id) || (id === 'bVista' && AJ.tercera)));
      if (!m.instruccion && !m.extra && n === 1) setTimeout(() => G && aviso('Botones nuevos: ORDEN manda a la escuadra y ¡VIVA! la lanza adelante', 6), 9000);
      if (!m.instruccion && !m.extra && n === 2) setTimeout(() => G && aviso('Botón nuevo: VISTA cambia entre primera y tercera persona', 6), 9000); }
    G.orden = 'auto'; $('bOrden').innerHTML = 'ORDEN<br>AUTO'; $('bOrden').style.visibility = m.nido || m.caza || m.jeep ? 'hidden' : '';
    G.diaria = G_diaria && G_diaria.idx === i ? G_diaria : null; G_diaria = null;
    if (m.moderno) { P.avion = 2; G.mort = 3; P.curas += 2; P.granadas += 2; G.difX = m.frontera ? 0.14 : m.carrosApoyo ? 0.07 : 0.4; }
    { const aj = (Progreso.P.ajuste || {})[m.id]; if (aj && AJ.dif < 1.5 && !m.instruccion) G.difX = (G.difX || 1) * aj; } // dificultad que se ajusta sola: la puntería enemiga de esta misión baja si caes y sube si la pasas sobrado
    if (m.carrosApoyo && !m.carro) G.carros = [-1, 1].map(lado => { const a = World.carro(0x4f5638); scene.add(a.g); return Object.assign(a, { pos: new V3(m.inicio[0] + lado * 4, 0, m.inicio[1] + 10 + (lado > 0 ? 9 : 0)), yaw: 0, lado, t: rnd(4, 7), polvoT: 0, vel: 0, apoyo: true }); });
    if (G.diaria) { const tm = id => G.diaria.mod.id === id || (G.diaria.mod2 && G.diaria.mod2.id === id); if (tm('sinCuras')) P.curas = 0; if (tm('sinGranadas')) P.granadas = 0; G.difX = (G.difX || 1) * (tm('duro') ? 1.35 : 1); }
    if (m.carro) {
      const c = m.jeep ? World.jeep() : World.carro(m.moderno ? 0x4f5638 : 0); scene.add(c.g);
      G.carro = Object.assign(c, { yaw: 0, vel: 0, rec: 0, obuses: 48, mgT: 0, n: 0, polvoT: 0, cab: 0, bal: 0, retro: 0 });
      if (m.jeep) G.carros = [1].map(lado => { const a = World.jeep(); scene.add(a.g); return Object.assign(a, { pos: new V3(m.inicio[0] + 4, 0, m.inicio[1] + 12), yaw: 0, lado, t: 0, raf: 0, polvoT: 0, vel: 0 }); }); else
      // el resto de la sección: dos carros más que avanzan a los flancos y baten la posición
      G.carros = [-1, 1].map(lado => { const a = World.carro(m.moderno ? 0x4f5638 : 0); scene.add(a.g); return Object.assign(a, { pos: new V3(m.inicio[0] + lado * 16, 0, m.inicio[1] + 4), yaw: 0, lado, t: rnd(4, 7), polvoT: 0, vel: 0 }); });
    }
    G.camiones = null;
    if (m.convoy) { G.convoy = 100; G.camiones = [0, 1, 2].map(i => { const c = World.camion(); const z = m.inicio[1] + 12 + i * 12; c.pos = new V3(World.pathX(z), 0, z); scene.add(c.g); return c; }); }
    $('bFuego').textContent = m.jeep ? 'AMETR.' : m.carro || m.caza ? 'CAÑÓN' : 'FUEGO'; $('fuego2').textContent = m.caza ? (m.moderno ? 'MISIL' : 'COHETE') : m.carro ? 'AMETR.' : 'FUEGO';
    P.corre = P.corriendo = false; P.aliento = 1;
    creaYo(); uiVista();
    ['bAgach', 'bCorre', 'bArma', 'bGran', 'bRec'].forEach(id => $(id).style.visibility = m.carro || m.caza ? 'hidden' : ''); if (m.nido) ['bCorre', 'bArma'].forEach(id => $(id).style.visibility = 'hidden');
    $('bRpg').hidden = !m.moderno || !!(m.carro || m.caza || m.nido); $('bRpg').style.visibility = '';
    $('sGran').hidden = !!(m.carro || m.caza); $('sEsc').hidden = !!(m.caza || m.jeep); ['bCura', 'bMira', 'bViva'].forEach(id => $(id).style.visibility = m.caza ? 'hidden' : ''); if (m.jeep) $('bMira').style.visibility = 'hidden';
    if (m.salto) {
      // el Junkers entra sobre la zona de salto; el jugador va en la puerta y la sección salta con él
      const av = World.avion(); av.position.set(m.inicio[0], H(m.inicio[0], m.inicio[1]) + m.salto.alt, m.inicio[1] + 60); scene.add(av);
      G.salto = { fase: 'puerta', t: 0, avion: av, vel: new V3(), nAli, campana: null };
      P.yaw = -Math.PI / 2; P.pitch = -0.25; Snd.avion();
    } else if (m.nido) {
      for (let k = 0; k < Math.min(nAli, 6); k++) {
        const x = m.inicio[0] + (k % 2 ? 1 : -1) * (4 + Math.floor(k / 2) * 3.6);
        crearSoldado('L', x, m.inicio[1], k, legionario(k, { muralla: true, elev: 4.4 }));
      }
    } else if (m.caza) { /* el piloto vuela solo */ } else for (let k = 0; k < (G.diaria && (G.diaria.mod.id === 'pocos' || (G.diaria.mod2 && G.diaria.mod2.id === 'pocos')) ? Math.ceil(nAli / 2) : nAli); k++) {
      const cmp = k === 0 ? Progreso.P.companero : null; // el legionario de un amigo, con su aspecto, en el primer puesto de la escuadra
      const h = huecos[k % huecos.length], s = crearSoldado('L', P.pos.x + h[0], P.pos.z + h[1], k, cmp ? { hueco: k, cad: 1.9, nombre: cmp.n, av: cmp.av, amigo: true } : legionario(k));
      if (k === 1 || (cmp && cmp.a && cmp.a !== 'mauser' && !/astra|star/.test(cmp.a))) s.tipoArma = 'fao';
      if (cmp) { s.vida = 140; setTimeout(() => G && G.m === m && aviso('Te acompaña el legionario ' + cmp.n, 3.5), 7000); }
    }
    jugando = true; pausado = false;
    ['menu', 'parte', 'fin', 'revivir', 'portada'].forEach(id => $(id).hidden = true);
    $('parche').hidden = !(Progreso.P.heridas.ojo && Progreso.P.mostrarHeridas);
    $('hud').hidden = $('mandos').hidden = false;
    siguienteFase();
    if (m.id === 'perimetro' && !Progreso.P.hechas.perimetro) {
      const pasos = tactil ? ['Arrastra en la mitad izquierda para moverte y en la derecha para apuntar', 'FUEGO dispara. MIRA apunta con precisión', 'AGACHAR tras los sacos te cubre. RECARGA cuando haya calma', 'Las flechas rojas señalan a los enemigos que te han visto', 'El botón ¡VIVA! sube la moral de la escuadra']
        : ['W A S D para moverte, ratón para apuntar', 'Clic izquierdo dispara, clic derecho apunta', 'C te agacha tras los sacos, R recarga, G lanza una granada', 'Las flechas rojas señalan a los enemigos que te han visto', 'V grita ¡VIVA! y sube la moral de la escuadra'];
      pasos.forEach((t, i) => setTimeout(() => { if (G && G.m === m && jugando && !P.muerto) aviso(t, 5); }, 4500 + i * 8000));
    }
    if (ayuda) setTimeout(() => G && G.m === m && aviso('Esta etapa va en dificultad Recluta. ¡Ánimo!', 4), 1500);
    if (m.salto) { aviso('Luz roja: prepárate en la puerta del Junkers', 4); return; }
    if (m.avion && !m.salto) setTimeout(() => { if (G && G.m === m && jugando && P.avion > 0) aviso('Tienes una pasada de aviación: pulsa ✈ AVIÓN (arriba a la derecha) y pilotas tú el Heinkel', 6); }, 9000);
    if (m.caza) { $('bFuego').textContent = 'GAS'; aviso('Pulsa GAS para lanzar el motor: el avión despega solo al coger velocidad', 7); return; }
    if (m.jeep) aviso('Conduces el jeep con el joystick: AMETR. dispara adonde mires. No te pares bajo el fuego', 6); else if (m.carro) aviso('Mandas una sección de tres M-24: joystick para conducir, CAÑÓN y AMETR. para disparar', 5);
    Snd.corneta(m.noche ? 'diana' : 'ataque');
    setTimeout(() => G && G.m === m && voz('luchar', '¡LEGIONARIOS, A LUCHAR!', 1), 2600);
    setTimeout(() => G && G.m === m && (Snd.voz('coro_viva', 0.9), cartel('¡VIVA!')), 6200);
  }
  function siguienteFase() {
    G.faseI++;
    const f = G.fase = G.m.fases[G.faseI];
    if (!f) return victoria();
    if (G.faseI > 0 && !G.caza && !G.carro && !G.rescate) { let dado = false; ARMAS.forEach(a => { const m = Math.round(resIni(a) * 0.6); if (a.res < m) { a.res = m; dado = true; } }); if (dado) { G.avisoMun = 0; setTimeout(() => G && aviso('Reparto de munición', 2.5), 2500); } }
    G.faseT = 0; G.disparada = false; G.asalto = false; G.avisoEnemigo = false; G.desborde = 0; G.morteroT = rnd(16, 24); G.contraHecho = false;
    G.carav = null; G.mortero = null;
    if (G.caza && G.m.moderno && f.tipo === 'take') { G.caza.cohetes = Math.max(G.caza.cohetes, 12); G.caza.mun = Math.max(G.caza.mun, 300); G.caza.sinT = null; setTimeout(() => G && G.fase === f && aviso('Misiles aire-tierra: lleva la cruz hacia un blanco marcado y pulsa MISIL, se guía solo', 6), 3000); }
    if (G.anillo) { scene.remove(G.anillo); G.anillo = null; }
    if (f.tipo === 'carros') crearCarrosE(f);
    if (f.tipo === 'cazas') crearCazasE(f);
    if (G.m.ceuta && G.faseI === 0 && (f.tipo === 'carros' || f.tipo === 'cazas')) { // arranque con acción: fuego enemigo cayendo cerca desde el primer segundo
      const car = f.tipo === 'carros'; setTimeout(() => G && G.fase === f && cartel(car ? '¡CARROS AL FRENTE!' : '¡NOS BOMBARDEAN LA PISTA!'), 700);
      for (let k = 0; k < (car ? 5 : 4); k++) setTimeout(() => { if (!G || G.fase !== f || P.muerto) return; const x = P.pos.x + (k % 2 ? 1 : -1) * rnd(car ? 9 : 16, car ? 26 : 34), z = P.pos.z - rnd(car ? 14 : 25, car ? 45 : 110); explotar(new V3(x, H(x, z), z), 5, 0, false); G.temblor = Math.max(G.temblor, 0.5); }, 1100 + k * (car ? 900 : 1300) + rnd(0, 300));
    }
    if (f.tipo === 'caravana') { // convoy enemigo en marcha: hay que batirlo desde el aire antes de que escape
      if (G.columna) { scene.remove(G.columna); G.columna = null; }
      const dx = f.a[0] - f.de[0], dz = f.a[1] - f.de[1], L = Math.hypot(dx, dz);
      G.carav = { u: 0, L, vel: f.vel || 4.6, dx: dx / L, dz: dz / L, yaw: Math.atan2(-dx, -dz), dest: 0, esc: 0, t: [] };
      for (let i = 0; i < f.n; i++) { const c = World.camion(); c.pos = new V3(f.de[0], 0, f.de[1]); scene.add(c.g); G.carav.t.push({ c, pos: c.pos, hp: 4, vivo: true, mg: i % 2 === 0, mgT: rnd(1, 3), raf: 0 }); }
      G.caravN += f.n;
      aviso(f.nom, 5); Snd.corneta('ataque');
    } else if (f.tipo === 'take') {
      const spots = f._spots.slice().sort(() => Math.random() - 0.5);
      for (let k = 0; k < f.n; k++) {
        const sp = spots[k % spots.length], off = k >= spots.length ? 2.5 : 0;
        const s = crearSoldado('E', sp.x + rnd(-off, off), sp.z + rnd(-off, off), k, { fase: G.faseI, spotYaw: sp.yaw, muro: sp.muro && off === 0, estado: 'idle' });
        s.yaw = sp.yaw; if (k % 5 === 3) s.tipoArma = 'fao';
        if (G.caza && k < 3) { s.aa = true; s.tipoArma = 'fao'; } // tiradores antiaéreos
        if (k === 0 && !G.caza && !G.m.fases.slice(G.faseI + 1).some(x => x.tipo === 'take')) { s.jefe = true; s.vida = 240; s.tipoArma = 'fao'; s.g.scale.setScalar(1.12); }
        else if (k === 1 && f.n >= 12 && !G.caza && !G.carro) { s.nidoMG = true; s.tipoArma = 'fao'; s.vida = 130; } // ametralladora enemiga
        if (G.carro && !G.carro.jeep && (k % 7 === 2 || k % 7 === 5)) { s.contracarro = true; s.tipoArma = 'mauser'; }
      }
      if (f.n >= 9 && !G.caza && !G.carro) { // mortero con sus dos sirvientes, detrás de la posición: si caen, se acaban los morterazos
        const ax = f.x - G.m.inicio[0], az = f.z - G.m.inicio[1], d = Math.hypot(ax, az) || 1, mx = clamp(f.x + ax / d * 24, -140, 140), mz = clamp(f.z + az / d * 24, -245, 255), cara = Math.atan2(ax / d, az / d);
        const tubo = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 1.15, 8), World.mat(0x2c2e28)); tubo.position.set(mx, H(mx, mz) + 0.5, mz); tubo.rotation.set(-0.75 * Math.cos(cara), 0, 0.75 * Math.sin(cara)); tubo.castShadow = true; scene.add(tubo);
        G.mortero = { tubo, pos: tubo.position.clone(), callado: false, crew: [-1, 1].map((l, k) => { const s = crearSoldado('E', mx + l * 1.4, mz + rnd(-0.5, 0.5), k + G.sold.length, { fase: G.faseI, spotYaw: cara, estado: 'idle', morterista: true }); s.yaw = cara; return s; }) };
      }
      if (G.columna) { scene.remove(G.columna); G.columna = null; }
      if (G.caza) { const c = new THREE.Mesh(new THREE.CylinderGeometry(5, 2.5, 120, 10, 1, true), new THREE.MeshBasicMaterial({ color: 0xff7a1a, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, fog: false })); const ax = f.x - G.m.inicio[0], az = f.z - G.m.inicio[1], d = Math.hypot(ax, az) || 1; c.position.set(f.x + ax / d * 34, H(f.x, f.z) + 60, f.z + az / d * 34); scene.add(c); G.columna = c; }
      enAlto(f); prepararCasas(f); if (G_casas && f._casas && f._casas.length) setTimeout(() => G && G.fase === f && aviso(G.m.moderno ? 'Acércate a una puerta y pulsa ABRIR PUERTA, o empújala andando contra ella. Las casas marcadas hay que tomarlas todas: dentro puede haber soldados o civiles. A los civiles, ni tocarlos' : 'Registra las casas una a una: puede haber insurgentes o civiles', 5), 3500);
      aviso(f.nom, 3);
      if (G.faseI > 0 && !G.caza) { Snd.corneta('ataque'); setTimeout(() => G && voz('adelante', '¡ADELANTE, LEGIONARIOS!'), 1700); }
    } else if (f.tipo === 'tiradores') { // tiradores escogidos a mucha distancia: hay que buscarlos con la mira
      G_casas = null;
      for (let k = 0; k < f.n; k++) {
        const x = clamp(P.pos.x + (k - (f.n - 1) / 2) * rnd(26, 38) + rnd(-8, 8), -140, 140), z = clamp(P.pos.z - rnd(95, 135), -250, 255);
        const s = crearSoldado('E', x, z, k + G.sold.length, { fase: G.faseI, estado: 'cubierto', alerta: true, muro: false, tirador: true, t: rnd(0.5, 3), cad: 3.4, spotYaw: 0 }); s.yaw = Math.PI;
      }
      voz('enemigo', null, 1); aviso(f.nom + ': cúbrete y búscalos con la MIRA', 4.5);
    } else if (f.tipo === 'carga') { // se echan encima a la carrera: combate a quemarropa
      G_casas = null;
      for (let k = 0; k < f.n; k++) {
        const a = P.yaw + rnd(-1.9, 1.9), d = rnd(40, 58), x = clamp(P.pos.x - Math.sin(a) * d, -145, 145), z = clamp(P.pos.z - Math.cos(a) * d, -250, 255);
        crearSoldado('E', x, z, k + G.sold.length, { fase: G.faseI, estado: 'carga', alerta: true, vel: rnd(4.2, 5.2), golpeT: 0.4, t: 0 });
      }
      voz('emboscada', '¡A LA BAYONETA!', 1); aviso('¡Se os echan encima! Fuego a discreción; al que llegue, apártate de su golpe y BAYONETA', 4.5);
    } else if (f.tipo === 'hold') {
      G_casas = null; G.holdT = f.t; G.oleada = 3; G.ola = 0;
      const ax = f.x - 1.6, az = f.z - 3.7, r = new THREE.Mesh(new THREE.RingGeometry(0.7, 1.0, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
      r.position.set(ax, H(ax, az) + 0.07, az); r.renderOrder = 7; scene.add(r); G.anillo = r;
      if (f.centinela) { G.anillo.visible = false; if (f.frontera) { crearPuestos(f); if (AJ.calidad !== 'baja') for (const [hx, hz] of [[-95, 150], [40, 190], [120, 140]]) { const q = new V3(f.x + hx, 0, f.z - hz); q.y = H(q.x, q.z); fuegos.push({ p: q, t: 1e6, n: 0, lejos: true }); } } aviso(f.frontera ? 'Vienen por la valla, en un frente ancho: gírate con el teléfono o con el pulgar. Las flechas rojas dicen por dónde' : 'Te atacan por todas partes: gírate con el teléfono o con el pulgar. Las flechas rojas dicen por dónde', 5); }
      else { if (G.m.moderno && f.infinito) { crearPuestos(f); if (AJ.calidad !== 'baja') for (const [hx, hz] of [[-95, 150], [40, 190], [120, 140]]) { const q = new V3(f.x + hx, 0, f.z - hz); q.y = H(q.x, q.z); fuegos.push({ p: q, t: 1e6, n: 0, lejos: true }); } }
        aviso(f.nom + ': ponte tras los sacos, en la marca amarilla, y agáchate', 4); }
    }
    else if (f.tipo === 'nido') {
      G.nido = { calor: 0, mun: 100, cintas: 9, rec: 0, bloqueo: false, n: 0 }; G.holdT = f.t; G.oleada = 4; G.muro = 100; P.yaw = 0; P.pitch = -0.08;
      aviso('Ametralladora en la muralla: que nadie llegue al pie del muro', 4);
    }
    else aviso(f.nom, 3);
  }
  function faseCumplida(txt) {
    const f = G.fase; G.fase = null; if (G.columna) { scene.remove(G.columna); G.columna = null; } if (G.anillo) { scene.remove(G.anillo); G.anillo = null; }
    if (f.tipo !== 'reach') {
      voz(f.tipo === 'take' ? 'tomada' : 'viva_legion', f.tipo === 'take' ? '¡POSICIÓN TOMADA!' : '¡VIVA LA LEGIÓN!');
      setTimeout(() => { if (!G) return; const e = Math.random() < 0.5; Snd.voz(e ? 'coro_espana' : 'coro_legion', 1); cartel(e ? '¡VIVA ESPAÑA!' : '¡VIVA LA LEGIÓN!'); }, 1500);
    }
    if (txt) aviso(txt, 3);
    setTimeout(() => { if (G && !G.fin) siguienteFase(); }, 3800);
  }
  function morterazo() { // mortero enemigo: silba, avisa y cae donde estabas
    const fin = new V3(P.pos.x + rnd(-6, 6), 0, P.pos.z + rnd(-6, 6)); fin.y = H(fin.x, fin.z);
    G.proy.push({ tipo: 'mortero', t: 2.8, fin }); Snd.silbido(0); setTimeout(() => Snd.silbido(0), 900);
    if (G.mortero) for (let i = 0; i < 4; i++) particula(G.mortero.pos.clone().add(new V3(0, 0.6 + i * 0.3, 0)), 0xd8d0c0, rnd(0.8, 1.4), rnd(1, 2), 2, 0.5);
    aviso(G.mortero ? '¡Mortero! ¡Muévete! Sus sirvientes están marcados' : '¡Mortero! ¡Muévete!', 2.4);
  }
  function oleadaSinFin(f, dt, dObj) { // «Última posición»: oleadas cada vez más grandes hasta que caigas
    const viv = enemigosVivos().length, tope = f.olas || 0; G.oleada -= dt; G.olaDur = (G.olaDur || 0) + dt; // rezagados: cuando quedan pocos y ya no entra nadie, cargan contra el puesto en vez de quedarse parados lejos; si aun así no llegan, no bloquean la partida
    if (!(G.olaPend > 0) && viv > 0 && viv <= 5 && G.olaDur > 18) { G.rezT = (G.rezT || 0) + dt;
      for (const e of enemigosVivos()) if (e.estado !== 'carga' && !e.elev && !e.manso) { e.estado = 'carga'; e.alerta = true; e.vel = rnd(4.2, 5.2); e.golpeT = 0.4; e.t = 0; e.atq = null; e.marca = true; } } else G.rezT = 0;
    const limpio = (viv === 0 || G.rezT > 45) && !(G.drones && G.drones.length) && !(G.olaPend > 0) && !tanquesVivos().length;
    if (G.olaPend > 0) { // la oleada entra en chorro: siempre hay un montón encima, sin pasar del tope que aguanta el teléfono
      G.spawnT -= dt; const cap = AJ.calidad === 'baja' ? 16 : 26;
      if (G.spawnT <= 0 && viv < cap) { G.spawnT = 0.8; const o = G.ola;
        for (let k = 0; k < 5 && G.olaPend > 0 && viv + k < cap; k++) { G.olaPend--; const n = G.olaN++, a = G.olaBase + ((n % 7) - 3) * 0.27 + rnd(-0.12, 0.12), d = rnd(75, 110), carga = o >= 2 && n % 5 === 4, dd = rnd(26, 52);
          const s = crearSoldado('E', clamp(f.x + Math.sin(a) * d, -142, 142), clamp(f.z + Math.cos(a) * d, -245, 250), n + G.sold.length, carga ? { fase: G.faseI, estado: 'carga', alerta: true, vel: rnd(4.2, 5.2), golpeT: 0.4, t: 0 } : { fase: G.faseI, estado: 'avanza', alerta: true, dest: { x: f.x + Math.sin(a + rnd(-0.2, 0.2)) * dd, z: f.z + Math.cos(a + rnd(-0.2, 0.2)) * dd }, vel: rnd(2.8, 4), t: rnd(2, 5) }); s.yaw = a; } }
    } // un rezagado perdido no bloquea la partida
    if (tope && G.ola >= tope) { // misión con final: rechazada la última oleada, has ganado
      if (limpio && !G.fin && !P.muerto) { G.ganada = true; cartel('¡PUESTO DEFENDIDO!'); victoria(); }
      G.obj2 = viv ? 'Última oleada · quedan ' + (viv + (G.olaPend || 0)) : 'Puesto defendido'; return;
    }
    if (f.centinela && !limpio && G.oleada < 9) G.oleada = Math.max(G.oleada, 9); // respiro: la siguiente no sale hasta 9 s después de caer el último
    if (G.oleada <= 0 && (f.centinela ? limpio : viv <= 2 || G.oleada < -25)) {
      const o = ++G.ola; G.oleada = 5; G.olaDur = 0;
      if (f.centinela) { // vienen de todas partes, por sectores que van cambiando
        const fr = !!f.frontera;
        if (fr) { G.olaPend = Math.min(70, 20 + o * 6); G.olaBase = Math.PI + rnd(-0.4, 0.4); G.olaN = 0; G.spawnT = 0; }
        else { const base = rnd(0, 6.28), sect = Math.min(4, 1 + Math.floor(o / 2));
          for (let k = 0; k < Math.min(8, 3 + Math.round(o * 0.6)); k++) {
            const a = base + (k % sect) * 6.28 / sect + rnd(-0.35, 0.35), d = rnd(70, 100), dd = rnd(17, 30);
            const s = crearSoldado('E', clamp(f.x + Math.sin(a) * d, -142, 142), clamp(f.z + Math.cos(a) * d, -245, 250), k + G.sold.length, { fase: G.faseI, estado: 'avanza', alerta: true, dest: { x: f.x + Math.sin(a + rnd(-0.3, 0.3)) * dd, z: f.z + Math.cos(a + rnd(-0.3, 0.3)) * dd }, vel: rnd(2.8, 4), t: rnd(2, 5) });
            s.yaw = a;
          } }
      } else for (let k = 0; k < (G.m.moderno ? Math.min(AJ.calidad === 'baja' ? 14 : 22, 5 + o * 2) : Math.min(14, 2 + o)); k++) {
        const x = f.x + rnd(-60, 60), z = f.z - rnd(85, 125);
        const s = crearSoldado('E', x, z, k + G.sold.length, { fase: G.faseI, estado: 'avanza', alerta: true, dest: { x: f.x + rnd(-25, 25), z: f.z - rnd(16, 32) }, vel: rnd(2.6, 3.8), t: rnd(2, 5) });
        s.yaw = 0; if (o >= 4 && Math.random() < 0.2) s.tipoArma = 'fao';
      }
      if (o % 3 === 0 && !f.frontera) for (let k = 0; k < (f.centinela ? 2 : 2 + Math.floor(o / 3)); k++) { const a = f.centinela && !f.frontera ? rnd(0, 6.28) : rnd(-1.2, 1.2), d = rnd(45, 60); crearSoldado('E', clamp(f.x - Math.sin(a) * d, -145, 145), clamp(f.z - Math.cos(a) * d, -250, 255), k + G.sold.length, { fase: G.faseI, estado: 'carga', alerta: true, vel: rnd(4.2, 5.2), golpeT: 0.4, t: 0 }); }
      if (o % 4 === 0 && !f.centinela) for (let k = 0; k < 2; k++) { const s = crearSoldado('E', clamp(f.x + (k ? 40 : -40) + rnd(-15, 15), -140, 140), f.z - rnd(105, 130) * (f.centinela && k ? -1 : 1), k + G.sold.length, { fase: G.faseI, estado: 'cubierto', alerta: true, muro: false, tirador: true, t: rnd(0.5, 3), cad: 3.4, spotYaw: 0 }); s.yaw = Math.PI; }
      if (f.centinela && o > 1) {
        if (o % 2 === 0) G.mort = Math.min(4, (G.mort || 0) + 1);
        if (o % 3 === 0) P.avion = Math.min(3, P.avion + 1);
        { let viv = G.sold.filter(s => s.team === 'L' && !s.muerto).length, n = 0;
          while (viv + n < (f.frontera ? 14 : 10) && n < (f.frontera ? 5 : 3)) { const k = G.sold.length; crearSoldado('L', f.x + rnd(-5, 5), f.z + rnd(-5, 5), k, { hueco: k % 8, cad: rnd(2, 3), nombre: NOMBRES[k % NOMBRES.length] }); n++; }
          if (n) setTimeout(() => G && aviso(n > 1 ? 'Llegan ' + n + ' legionarios de refuerzo' : 'Llega un legionario de refuerzo', 3), 3000); }
      }
      if (f.centinela && o > 1) { darMunicion(0.5); P.vida = Math.min(100, P.vida + 25); }
      if (G.m.moderno && !f.centinela) { // «Última posición 2027»: la presión sube con drones y carros, y entre oleadas llegan apoyos y refuerzos
        if (o > 1) { if (o % 2 === 0) G.mort = Math.min(4, (G.mort || 0) + 1); if (o % 3 === 0) P.avion = Math.min(3, P.avion + 1); P.vida = Math.min(100, P.vida + 15);
          let viv = G.sold.filter(s => s.team === 'L' && !s.muerto).length, n = 0;
          while (viv + n < 9 && n < 3) { const k = G.sold.length; crearSoldado('L', f.x + rnd(-6, 6), f.z + rnd(2, 8), k, { hueco: k % 8, cad: rnd(2, 3), nombre: NOMBRES[k % NOMBRES.length] }); n++; }
          if (n) setTimeout(() => G && aviso(n > 1 ? 'Llegan ' + n + ' legionarios de refuerzo' : 'Llega un legionario de refuerzo', 3), 3000); }
        if (o >= 3 && o % 3 === 0) lanzarDrones(f, Math.min(4, 1 + Math.floor(o / 3)));
        if (o >= 5 && o % 5 === 0) { crearCarrosE({ x: f.x, z: f.z, n: o >= 10 ? 2 : 1 }, true); setTimeout(() => { if (G) { cartel('¡CARROS!'); aviso('Carro enemigo al frente: botón RPG y apunta al carro', 4.5); } }, 2000); }
      }
      if (f.frontera && o >= 2 && o % 2 === 0) lanzarDrones(f, Math.min(4, 1 + o / 2));
      if (f.frontera && o >= 3 && o % 2 === 1) crearCarrosE({ x: f.x, z: f.z, n: o >= 7 ? 2 : 1 }, true);
      if (o > 1 && (o - 1) % 3 === 0) { darMunicion(0.5); P.curas++; P.granadas++; setTimeout(() => G && aviso('Llegan munición, una venda y una granada', 3), 1500); }
      cartel(tope ? (o === tope ? 'ÚLTIMA OLEADA' : 'OLEADA ' + o + ' DE ' + tope) : 'OLEADA ' + o); Snd.corneta('ataque'); if (o > 1) voz('enemigo', null, 0.9);
    }
    if (G.ola >= 5 && !f.centinela && !P.muerto) { G.morteroT -= dt; if (G.morteroT <= 0) { G.morteroT = rnd(14, 22) / AJ.dif; morterazo(); } }
    if (f.frontera) { const nd = G.drones ? G.drones.length : 0, q = viv + (G.olaPend || 0); G.obj2 = 'Oleada ' + G.ola + ' de ' + tope + (q ? ' · enemigos: ' + q : nd ? ' · drones en el aire: ' + nd : G.ola ? ' · rechazada: la siguiente en ' + Math.max(1, Math.ceil(G.oleada)) + ' s' : ' · ya vienen'); return; }
    G.obj2 = 'Oleada ' + G.ola + (tope ? ' de ' + tope : '') + ' · récord ' + (Progreso.P[G.m.rec || 'ultima'] || 0) + (dObj < 22 ? '' : ' · vuelve a los sacos');
  }
  // ---------- instrucción: una cosa cada vez, y los botones salen cuando toca ----------
  const BOT_HUD = ['bViva', 'bArma', 'bOrden', 'bVista', 'bCura', 'bAvion', 'bMort', 'bGran', 'bRec', 'bAgach', 'bCorre', 'bMira', 'bFuego'];
  function hudVisible(lista) { for (const id of BOT_HUD) $(id).classList.toggle('novato', !!lista && !lista.includes(id)); }
  function dianas(n, z, lado) { const L = []; for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 3 + (lado || 0), s = crearSoldado('E', x, z, i + G.sold.length, { fase: G.faseI, estado: 'idle' }); s.manso = true; s.yaw = 0; L.push(s); } return L; }
  const PASOS = [
    { b: [], t: 'Mueve el joystick de la izquierda y camina hasta la columna de luz', ini: I => { I.x = P.pos.x; I.z = P.pos.z; }, ok: I => Math.hypot(P.pos.x - G.fase.x, P.pos.z - G.fase.z) < 6 },
    { b: [], t: 'Arrastra el dedo por la derecha de la pantalla para mirar alrededor', ini: I => { I.y = P.yaw; I.g = 0; }, paso: (I, dt) => { I.g += Math.abs(P.yaw - I.y); I.y = P.yaw; }, ok: I => I.g > 1.6 },
    { b: ['bFuego'], t: 'Tres figurantes delante hacen de blanco: pon la cruz encima y pulsa FUEGO', ini: I => { I.d = dianas(3, G.fase.z - 22); }, ok: I => I.d.every(s => s.muerto) },
    { b: ['bFuego', 'bRec'], t: 'Pulsa RECARGA: nunca entres en combate con el cargador a medias', ini: I => { const a = ARMAS[P.arma]; a.mun = Math.min(a.mun, 1); I.c = a.mun; I.a = a; }, ok: I => I.a.mun > I.c && !(G.recT > 0) },
    { b: ['bFuego', 'bRec', 'bMira'], t: 'Pulsa MIRA para apuntar fino y tumba el blanco lejano', ini: I => { I.d = dianas(1, G.fase.z - 60); }, ok: I => I.d[0].muerto },
    { b: ['bFuego', 'bRec', 'bMira', 'bAgach'], t: 'Pulsa AGACHAR: agachado te ven menos y tiras mejor. Tras unos sacos, además, estás a cubierto', ok: () => P.agach },
    { b: ['bFuego', 'bRec', 'bMira', 'bAgach', 'bCorre'], t: 'Pulsa CORRER y da una carrera: para cruzar al descubierto', ini: I => { I.x = P.pos.x; I.z = P.pos.z; }, ok: I => P.corre && Math.hypot(P.pos.x - I.x, P.pos.z - I.z) > 9 },
    { b: ['bFuego', 'bRec', 'bMira', 'bAgach', 'bCorre', 'bGran'], t: 'Un grupo junto: apunta hacia ellos y pulsa GRANADA', ini: I => { P.granadas = Math.max(P.granadas, 4); I.d = dianas(3, P.pos.z - 20, P.pos.x); I.d.forEach((s, i) => { s.pos.x = P.pos.x + (i - 1) * 1.3; }); I.g = P.granadas; }, ok: I => P.granadas < I.g && (I.d.some(s => s.muerto) || (I.t2 = (I.t2 || 0) + 1) > 400), fin: I => I.d.forEach(s => { if (!s.muerto) herir(s, 999, P.pos); }) },
    { b: ['bFuego', 'bRec', 'bMira', 'bAgach', 'bCorre', 'bGran', 'bCura'], t: 'Estás herido: pulsa CURA para vendarte', ini: I => { P.vida = 45; P.curas = Math.max(P.curas, 2); I.c = P.curas; }, ok: I => P.curas < I.c },
    { b: ['bFuego', 'bRec', 'bMira', 'bAgach', 'bCorre', 'bGran', 'bCura', 'bArma'], t: 'Pulsa ARMA para cambiar de arma', ini: I => { I.a = P.arma; }, ok: I => P.arma !== I.a || ARMAS.length < 2 },
    { b: ['bFuego', 'bRec', 'bMira', 'bAgach', 'bCorre', 'bGran', 'bCura', 'bArma', 'bOrden'], t: 'Llega tu escuadra. Pulsa ORDEN: CUBRIR para que te cubran, ASALTO para que carguen', ini: I => { for (let i = 0; i < 4; i++) crearSoldado('L', P.pos.x + (i - 1.5) * 2.2, P.pos.z + 5, i, { hueco: i, cad: 2.4, nombre: NOMBRES[i % NOMBRES.length] }); I.o = G.orden; }, ok: I => G.orden !== I.o },
    { b: ['bFuego', 'bRec', 'bMira', 'bAgach', 'bCorre', 'bGran', 'bCura', 'bArma', 'bOrden', 'bViva'], t: 'Y pulsa ¡VIVA!: el grito levanta a la escuadra y os lanza adelante', ini: I => { I.v = G.vivaN; }, ok: I => G.vivaN > I.v }
  ];
  function instruccion(dt) {
    const I = G.instr || (G.instr = { i: -1, esp: 0.6 });
    if (I.esp > 0) { I.esp -= dt; if (I.esp > 0) return; I.i++; const q = PASOS[I.i];
      if (!q) { Progreso.P.instruido = true; Progreso.guardar(); hudVisible(null); G.obj2 = 'Instrucción terminada'; return faseCumplida('Instrucción terminada'); }
      I.d = null; I.t2 = 0; hudVisible(q.b); if (q.ini) q.ini(I); aviso(q.t, 6); Snd.corneta && I.i === 0 && Snd.corneta('diana'); }
    const q = PASOS[I.i]; if (!q) return; P.vida = Math.max(P.vida, 40); const A = ARMAS[P.arma]; if (A.res < A.carg) A.res = A.carg * 3;
    G.obj2 = 'Paso ' + (I.i + 1) + ' de ' + PASOS.length; if (avisoT < 0.6) aviso(q.t, 4);
    if (q.paso) q.paso(I, dt);
    if (q.ok(I)) { if (q.fin) q.fin(I); cartel('¡BIEN!'); I.esp = 1.4; }
  }
  function actualizaFase(dt) {
    const f = G.fase; if (!f) return;
    G.faseT += dt;
    let dObj = Math.hypot(P.pos.x - f.x, P.pos.z - f.z);
    if (f.tipo === 'instr') return instruccion(dt);
    if (f.tipo === 'cazas') { const n = cazasVivos().length; G.obj2 = 'Cazas enemigos: ' + n + ' · misiles: ' + G.caza.cohetes; if (!n) faseCumplida('Cielo despejado'); return; }
    if (f.tipo === 'carros') { const n = tanquesVivos().length; G.obj2 = 'Carros enemigos: ' + n + ' · proyectiles: ' + G.carro.obuses; if (!n) faseCumplida('Carros enemigos destruidos'); return; }
    if (G.m.desembarco && G.faseI === 0 && P.pos.z > 165 && !P.muerto) { G.playaT = (G.playaT == null ? 5 : G.playaT) - dt; // la playa está batida: quedarse quieto en la orilla se paga
      if (G.playaT <= 0) { G.playaT = rnd(5, 8); const fin = new V3(P.pos.x + rnd(-16, 16), 0, P.pos.z + rnd(-12, 14)); fin.y = H(fin.x, fin.z); G.proy.push({ tipo: 'mortero', t: 2.6, fin }); Snd.silbido(0);
        if (!G.playaAv) { G.playaAv = true; aviso('¡Fuego de mortero sobre la playa! No te pares en la orilla: de obstáculo en obstáculo', 5); } } }
    if (f.tipo === 'take') {
      const n = enemigosVivos();
      if (!G.avisoEnemigo && n.some(e => e.alerta)) { G.avisoEnemigo = true; voz('enemigo', null, 0.9, 0); }
      if (!G.asalto && dObj < 38 && n.length) { G.asalto = true; voz('asalto', '¡AL ASALTO!'); setTimeout(() => G && voz('a_mi_b', null, 0.8, -0.4), 1300); }
      const Mo = G.mortero, morteroVivo = Mo ? Mo.crew.some(s => !s.muerto) : f.n >= 9 && !G.caza;
      if (Mo && !morteroVivo && !Mo.callado) { Mo.callado = true; cartel('¡MORTERO CALLADO!'); aviso('Sin sus sirvientes, el mortero ya no tira', 3); }
      if (morteroVivo && n.length >= 4 && n.some(e => e.alerta) && dObj > 22) { G.morteroT -= dt; if (G.morteroT <= 0) { G.morteroT = rnd(15, 26) / AJ.dif; morterazo(); } }
      const aliCerca = G.sold.some(s => s.team === 'L' && !s.muerto && Math.hypot(s.pos.x - f.x, s.pos.z - f.z) < 16);
      if (n.length && n.length <= 2 && (dObj < 20 || aliCerca)) { G.desborde += dt; if (G.desborde > 8) { for (const s of n) { s.estado = 'huye'; s.dest = { x: s.pos.x + rnd(-30, 30), z: s.pos.z - 150 }; s.fase = -1; } aviso('Los últimos defensores huyen', 2.5); } } else G.desborde = 0;
      if (f.pos === 'barrio' && n.length) { // mientras dura el asalto llegan refuerzos por la travesía y por el fondo de la avenida
        G.refT -= dt; if (G.refT <= 0 && n.length < (AJ.calidad === 'baja' ? 16 : 24) && G.refN < 30) { G.refT = rnd(7, 11); const lado = Math.random() < 0.5 ? -1 : 1, fondo = Math.random() < 0.35;
          for (let k = 0; k < 5; k++, G.refN++) { const sn = Math.sin(f.cara || 0), cs = Math.cos(f.cara || 0), la = fondo ? rnd(-4, 4) : lado * rnd(15, 19), al = fondo ? -47 - k * 1.5 : rnd(-3, 3); const s = crearSoldado('E', f.x + la * cs + al * sn, f.z - la * sn + al * cs, k + G.sold.length, { fase: G.faseI, estado: 'avanza', alerta: true, dest: { x: P.pos.x + rnd(-3, 3), z: P.pos.z + rnd(-3, 3) }, vel: rnd(3.2, 4.2), t: rnd(2, 5) }); if (k === 0) s.tipoArma = 'fao'; }
          if (G.refN % 10 === 5) aviso(fondo ? 'Refuerzos enemigos por el fondo de la avenida' : 'Refuerzos enemigos por la travesía de la ' + (lado < 0 ? 'izquierda' : 'derecha'), 2.5); } }
      const pendCasas = G.caza ? 0 : actualizaCasas();
      if (G.m.mapa && !n.length && !pendCasas) { const sg = G.m.fases[G.faseI + 1]; // en la ciudad se puede rodear por los callejones: con la posición limpia, haberla rebasado vale como ocuparla
        if (sg && Math.hypot(P.pos.x - sg.x, P.pos.z - sg.z) < Math.hypot(f.x - sg.x, f.z - sg.z) - 4) dObj = 0; }
      if (G.m.mapa && !G.caza && !G.carro && (n.length || pendCasas)) { const sg = G.m.fases[G.faseI + 1]; // te has colado por un callejón hasta la barricada siguiente: se abre ya, y los que dejas atrás vienen a por ti
        if (sg && sg.tipo === 'take' && Math.hypot(P.pos.x - sg.x, P.pos.z - sg.z) < 32) {
          n.sort((a, b) => dist2D(a.pos, P.pos) - dist2D(b.pos, P.pos)); for (const e of n.splice(12)) { e.estado = 'huye'; e.dest = { x: e.pos.x + rnd(-30, 30), z: e.pos.z + 150 }; e.fase = -1; } // solo te siguen los doce más cercanos
          for (const e of n) { e.fase = G.faseI + 1; if (!e.elev && !e.casa && !e.morterista) { e.estado = 'avanza'; e.alerta = true; e.muro = false; e.dest = { x: P.pos.x + rnd(-4, 4), z: P.pos.z + rnd(-4, 4) }; e.vel = rnd(3, 3.9); e.t = rnd(2, 4); } }
          if (n.length) setTimeout(() => G && aviso('Has rebasado la posición: los que dejas atrás vienen a por ti', 4), 2600);
          return faseCumplida('Posición rebasada'); } }
      const blancosQ = G.caza ? World.blancosVivos(f) : 0;
      G.obj2 = G.caza ? 'Blancos por destruir: ' + blancosQ + ' · tiradores: ' + n.length : (n.length ? 'Enemigos en la posición: ' + n.length : pendCasas ? (G.carro ? 'Arrima el carro a las casas marcadas' : 'Registra las casas: ve a la puerta y pulsa ABRIR') : dObj < 16 ? 'Ocupa la posición' : 'Posición limpia: ve al punto marcado, a ' + Math.round(dObj) + ' m') + (pendCasas ? ' · casas por registrar: ' + pendCasas : '');
      if (G.caza && !blancosQ) { for (const s of n) { s.estado = 'huye'; s.dest = { x: s.pos.x + rnd(-30, 30), z: s.pos.z - 150 }; s.fase = -1; } return faseCumplida('Posición batida'); }
      if (!n.length && !pendCasas && dObj < 16 && f.contra && !G.contraHecho) { // la posición cae, pero el enemigo vuelve a por ella
        G.contraHecho = true;
        const ax = f.x - G.m.inicio[0], az = f.z - G.m.inicio[1], d = Math.hypot(ax, az) || 1, ux = ax / d, uz = az / d;
        for (let k = 0; k < f.contra; k++) {
          const lat = f.pos === 'barrio' ? rnd(-4, 4) : rnd(-45, 45), lej = f.pos === 'barrio' ? rnd(40, 48) : rnd(75, 105), x = clamp(f.x + ux * lej - uz * lat, -145, 145), z = clamp(f.z + uz * lej + ux * lat, -250, 255);
          const s = crearSoldado('E', x, z, k + G.sold.length, { fase: G.faseI, estado: 'avanza', alerta: true, dest: { x: f.x + rnd(-11, 11), z: f.z + rnd(-11, 11) }, vel: rnd(3, 3.9), t: rnd(3, 6) }); if (k === 0) s.tipoArma = 'fao';
        }
        voz('enemigo', '¡CONTRAATAQUE!', 1); aviso('¡Contraataque! Aguanta la posición tras los parapetos', 3.5); Snd.corneta('diana');
      } else
      if (!G.caza && !n.length && !pendCasas && f.pos === 'barrio' && tanquesVivos().length) G.obj2 = 'Destruye el blindado de la avenida'; else
      if (!G.caza && !n.length && !pendCasas && dObj < 16) faseCumplida('Posición asegurada');
    } else if (f.tipo === 'hold' && f.infinito) { oleadaSinFin(f, dt, dObj);
    } else if (f.tipo === 'hold') {
      const dentro = dObj < 22;
      if (dentro) G.holdT -= dt;
      G.oleada -= dt;
      if (G.oleada <= 0 && G.holdT > 8) {
        G.oleada = f.cada;
        for (let k = 0; k < f.n; k++) {
          const x = f.x + rnd(-60, 60), z = f.z - rnd(85, 125);
          const s = crearSoldado('E', x, z, k + G.sold.length, { fase: G.faseI, estado: 'avanza', alerta: true, dest: { x: f.x + rnd(-25, 25), z: f.z - rnd(18, 34) }, vel: rnd(2.6, 3.6), t: rnd(2, 5) });
          s.yaw = 0; if (Math.random() < 0.15) s.tipoArma = 'fao';
        }
        if (G.faseT < 5) voz('enemigo', null, 0.9);
      }
      const mm = Math.max(0, Math.ceil(G.holdT));
      G.obj2 = (dentro ? 'Resiste: ' : 'Vuelve a la posición · ') + Math.floor(mm / 60) + ':' + String(mm % 60).padStart(2, '0');
      if (G.holdT <= 0) { for (const s of enemigosVivos()) { s.estado = 'huye'; s.dest = { x: s.pos.x + rnd(-20, 20), z: s.pos.z - 160 }; s.fase = -1; } faseCumplida('El enemigo se retira'); }
    } else if (f.tipo === 'ambush') {
      if (!G.disparada && (dObj < 45 || P.pos.z < f.z + 20)) {
        G.disparada = true;
        f._spots.forEach((sp, k) => { const s = crearSoldado('E', sp.x, sp.z, k + 3, { fase: G.faseI, estado: 'cubierto', alerta: true, muro: true, t: rnd(0.2, 1.5), spotYaw: sp.yaw }); s.yaw = sp.yaw; if (k % 4 === 2) s.tipoArma = 'fao'; });
        if (G.m.jeep) { const lado = G.faseI % 2 ? 1 : -1, x = clamp(f.x + lado * 34, -140, 140), z = f.z - 6, c = World.camion(); c.pos = new V3(x, H(x, z), z); c.g.position.copy(c.pos); c.g.rotation.y = -lado * Math.PI / 2; scene.add(c.g); G.armados.push({ c, pos: c.pos, hp: 8, vivo: true, mg: true, mgT: rnd(1, 2), raf: 0, armado: true, fase: G.faseI }); }
        voz('emboscada', '¡EMBOSCADA!'); aviso(G.m.jeep ? '¡Emboscada! Destruye el camión armado y bate los flancos sin pararte' : '¡Cuerpo a tierra! Busca cobertura', 3);
      }
      const n = G.disparada ? enemigosVivos().length : -1, armado = G.armados.some(T => T.vivo && T.fase === G.faseI);
      G.obj2 = n < 0 ? 'Avanza con cuidado' : 'Enemigos: ' + n + (armado ? ' · camión armado' : '');
      if (G.disparada && n === 0 && !armado) faseCumplida('Emboscada rechazada');
      else if (G.disparada && G.m.jeep && P.pos.z < f.z - 60 && !armado) faseCumplida('Emboscada cruzada a toda velocidad');
      else if (G.disparada && G.m.jeep && P.pos.z < f.z - 60 && armado && !G.avisoArmado) { G.avisoArmado = true; aviso('El camión armado sigue tirando: vuelve y destrúyelo para abrir la pista', 4); }
    } else if (f.tipo === 'nido') {
      G.holdT -= dt; G.oleada -= dt;
      if (G.oleada <= 0 && G.holdT > 12 && enemigosVivos().length > 8 + Math.round(AJ.dif * 2)) G.oleada = 2.5; // aún hay muchos delante: espera
      else if (G.oleada <= 0 && G.holdT > 12) {
        G.oleada = f.cada * rnd(0.8, 1.2);
        const n = Math.max(2, f.n + Math.floor(G.faseT / 45) - (AJ.dif < 1 ? 1 : 0)), cx = rnd(-75, 75);
        for (let k = 0; k < n; k++) {
          const x = clamp(cx + rnd(-16, 16), -140, 140), z = f.z - rnd(130, 185);
          const s = crearSoldado('E', x, z, k + G.sold.length, { fase: G.faseI, estado: 'avanza', alerta: true, dest: { x: f.x + rnd(-13, 13), z: f.z - 4.5 - rnd(0, 5) }, vel: rnd(2.8, 3.9), t: rnd(3, 6) });
          s.yaw = 0; if (Math.random() < 0.12) s.tipoArma = 'fao';
        }
        if (Math.random() < 0.5) voz('enemigo', null, 0.9);
        aviso('¡Oleada por ' + (cx < -25 ? 'la izquierda' : cx > 25 ? 'la derecha' : 'el frente') + '!', 2);
      }
      for (const s of enemigosVivos()) {
        if (Math.abs(s.pos.z - (f.z - 2)) < 9 && Math.abs(s.pos.x - f.x) < 19) {
          s.enMuro = (s.enMuro || 0) + dt;
          if (s.enMuro > 4) { s.muerto = true; s.estado = 'muerto'; scene.remove(s.g); G.muro = Math.max(0, G.muro - 20); G.temblor = 0.4; aviso('¡Están escalando la muralla! Muralla al ' + G.muro + ' %', 2.5); voz('cubridme', null, 0.9); }
        }
      }
      if (G.muro <= 0 && !P.muerto) { P.muerto = true; P.vida = 0; G.finT = 2.5; aviso('El enemigo ha entrado en el fuerte', 4); }
      const mm = Math.max(0, Math.ceil(G.holdT));
      G.obj2 = 'Resiste ' + Math.floor(mm / 60) + ':' + String(mm % 60).padStart(2, '0') + ' · muralla ' + G.muro + ' %';
      if (G.holdT <= 0) { for (const s of enemigosVivos()) { s.estado = 'huye'; s.dest = { x: s.pos.x + rnd(-20, 20), z: s.pos.z - 160 }; s.fase = -1; } faseCumplida('¡Llega la VI Bandera y se rompe el cerco!'); }
    } else if (f.tipo === 'tiradores' || f.tipo === 'carga') {
      const n = enemigosVivos().length;
      G.obj2 = f.tipo === 'tiradores' ? 'Tiradores: ' + n + ' · usa la MIRA' : 'Enemigos a la carga: ' + n;
      if (!n) faseCumplida(f.tipo === 'tiradores' ? 'Cresta limpia' : 'Carga rechazada');
    } else if (f.tipo === 'rescate') { /* lo lleva actualizaRescate */
    } else if (f.tipo === 'caravana') { actualizaCaravana(dt, f);
    } else if (f.tipo === 'aterriza') { G.obj2 = 'Baja de 45 m y enfila la pista por su cabecera';
    } else if (f.tipo === 'reach') { G.obj2 = 'Sin enemigos a la vista'; if (dObj < 12) faseCumplida(G.camiones ? 'El convoy ha llegado' : G.m.jeep ? 'Pista abierta: punto de reunión alcanzado' : 'Has alcanzado la columna'); }
  }
  function camionesVivos() { return (G.carav ? G.carav.t.filter(T => T.vivo && !T.fuera) : []).concat((G.armados || []).filter(T => T.vivo)); }
  function impactoCamion(b, hit) { // ¿la ráfaga de b a hit pasa por un camión?
    for (const T of camionesVivos()) {
      const vx = hit.x - b.x, vy = hit.y - b.y, vz = hit.z - b.z, wx = T.pos.x - b.x, wy = T.pos.y + 1.3 - b.y, wz = T.pos.z - b.z, k = clamp((wx * vx + wy * vy + wz * vz) / (vx * vx + vy * vy + vz * vz || 1), 0, 1);
      if (Math.hypot(wx - vx * k, wy - vy * k, wz - vz * k) < 3.4) { T.hp--; G.aciertos++; particula(new V3(T.pos.x + rnd(-1, 1), T.pos.y + 1.8, T.pos.z + rnd(-2, 2)), 0xffd070, 0.9, 0.12, 1.5, 0, true); polvo(new V3(T.pos.x, T.pos.y + 1.5, T.pos.z), 1, 0.9); if (T.hp <= 0) destruirCamion(T); return true; }
    }
    return false;
  }
  function actualizaArmados(dt) { // camión con ametralladora en la emboscada: tira al jugador
    for (const T of G.armados) {
      if (!T.vivo || P.muerto) continue; const d = dist2D(T.pos, P.pos); T.mgT -= dt;
      if (d < 150 && T.mgT <= 0) {
        if (T.raf <= 0) T.raf = 7; T.raf--; T.mgT = T.raf > 0 ? 0.12 : rnd(1.6, 2.8);
        const b = new V3(T.pos.x, T.pos.y + 2.5, T.pos.z), a = new V3(P.pos.x + rnd(-3, 3), P.pos.y + rnd(0.3, 2), P.pos.z + rnd(-3, 3));
        trazadora(b, a); particula(b, 0xffffff, 0.9, 0.07, 0.5, 0, true); T.ultimoTiro = G.t; if (T.raf % 3 === 0) Snd.disparo('enemigo', d * 0.5, panDe(T.pos));
        const vel = G.carro ? Math.abs(G.carro.vel) : 0;
        if (Math.random() < 0.035 * AJ.dif * (d < 70 ? 1.6 : 1) * clamp(1.25 - vel / 20, 0.5, 1.25)) herir(P, 12, T.pos, false, false, 'camion');
      }
    }
  }
  function destruirCamion(T) {
    if (!T.vivo) return; T.vivo = false; G.bajas += 2; G.bajasJ += 2; const K = T.armado ? null : G.carav; if (K) K.dest++;
    const p = new V3(T.pos.x, T.pos.y + 1.2, T.pos.z); explosionFx(p); explosionGrande(p.clone()); fuegos.push({ p: p.clone(), t: 40, n: 0 });
    Snd.explosion(dist2D(p, P.pos) * 0.4, panDe(p)); G.temblor = Math.max(G.temblor, 0.5);
    const negro = World.mat(0x1b1815); T.c.g.traverse(o => { if (o.isMesh) o.material = negro; }); T.c.g.rotation.z = rnd(-0.3, 0.3); T.c.g.position.y -= 0.25;
    aviso(K ? '¡Camión destruido! ' + K.dest + ' de ' + K.t.length : '¡Camión armado destruido!', 2.5);
  }
  function actualizaCaravana(dt, f) {
    const K = G.carav, C = G.caza; let vivos = 0, guia = null; K.u += K.vel * dt;
    K.t.forEach((T, i) => {
      if (!T.vivo || T.fuera) return;
      const s = K.u - i * 19; if (s > K.L) { T.fuera = true; T.c.g.visible = false; K.esc++; G.caravEsc++; return; }
      vivos++; if (!guia) guia = T;
      const x = f.de[0] + K.dx * s, z = f.de[1] + K.dz * s, h1 = H(x + K.dx * 2.4, z + K.dz * 2.4), h2 = H(x - K.dx * 2.4, z - K.dz * 2.4);
      T.pos.set(x, (h1 + h2) / 2, z); T.c.g.position.copy(T.pos); T.c.g.rotation.set(Math.atan2(h1 - h2, 4.8), K.yaw, 0, 'YXZ');
      if (Math.random() < dt * 7) polvo(new V3(x - K.dx * 3.5, T.pos.y + 0.3, z - K.dz * 3.5), 1, 1.3);
      if (T.mg && C && !P.muerto && !C.suelo) { // ametralladora montada: ráfagas de trazadoras contra el avión
        const d = T.pos.distanceTo(C.pos); T.mgT -= dt;
        if (d < 430 && T.mgT <= 0) {
          if (T.raf <= 0) T.raf = 9; T.raf--; T.mgT = T.raf > 0 ? 0.11 : rnd(2.4, 4.2);
          const b = new V3(x, T.pos.y + 2.5, z), a = C.pos.clone().add(new V3(rnd(-9, 9), rnd(-6, 6), rnd(-9, 9)));
          trazadora(b, b.clone().add(a.sub(b).multiplyScalar(1.25))); particula(b, 0xffffff, 0.9, 0.07, 0.5, 0, true); T.ultimoTiro = G.t;
          if (T.raf % 3 === 0) Snd.disparo('enemigo', d * 0.35, panDe(T.pos));
          if (d < 280 && Math.random() < 0.03 * AJ.dif * (d < 120 ? 1.8 : 1)) herir(P, 14, T.pos, false, false, 'antiaereo');
        }
      } else if (T.mg && !C && !P.muerto) { // en tierra (jeep): ráfagas contra el jugador
        const d = dist2D(T.pos, P.pos); T.mgT -= dt;
        if (d < 150 && T.mgT <= 0) {
          if (T.raf <= 0) T.raf = 7; T.raf--; T.mgT = T.raf > 0 ? 0.12 : rnd(2, 3.2);
          const b = new V3(x, T.pos.y + 2.5, z); trazadora(b, new V3(P.pos.x + rnd(-3, 3), P.pos.y + rnd(0.3, 2), P.pos.z + rnd(-3, 3))); T.ultimoTiro = G.t;
          if (Math.random() < 0.03 * AJ.dif * (d < 60 ? 1.5 : 1) * clamp(1.25 - (G.carro ? Math.abs(G.carro.vel) : 0) / 20, 0.5, 1.25)) herir(P, 12, T.pos, false, false, 'camion');
        }
      }
    });
    if (guia) { f.x = guia.pos.x; f.z = guia.pos.z; }
    G.obj2 = 'Camiones en marcha: ' + vivos + ' · destruidos: ' + K.dest + (K.esc ? ' · escapados: ' + K.esc : '');
    if (!vivos) { const n = K.t.length; G.carav = null; faseCumplida(K.dest >= n ? 'Convoy aniquilado: ni un camión ha escapado' : K.dest ? 'Convoy batido: ' + K.dest + ' de ' + n + ' camiones destruidos' : 'El convoy ha escapado'); }
  }
  function actualizaConvoy(dt) {
    const enem = G.fase ? enemigosVivos().filter(e => e.alerta && !e.tirador && G.camiones.some(c => dist2D(c.pos, e.pos) < 90)) : [];
    G.camiones.forEach((c, i) => {
      // siguen la pista detrás del jugador y se paran bajo el fuego
      const zObj = P.pos.z + 13 + i * 12;
      if (!enem.length && c.pos.z > zObj) c.pos.z -= Math.min(6 * dt, c.pos.z - zObj);
      c.pos.x = World.pathX(c.pos.z); const h1 = H(c.pos.x, c.pos.z - 2.4), h2 = H(c.pos.x, c.pos.z + 2.4);
      c.pos.y = (h1 + h2) / 2; c.g.position.copy(c.pos); c.g.rotation.set(Math.atan2(h1 - h2, 4.8), Math.atan2(-(World.pathX(c.pos.z - 3) - c.pos.x), 3), 0, 'YXZ');
      if (G.convoy < 55 && Math.random() < dt * (G.convoy < 25 ? 6 : 2.5) && i === (G.convoy < 25 ? Math.floor(Math.random() * 3) : 0)) particula(new V3(c.pos.x, c.pos.y + 2.2, c.pos.z - 2), 0x2a2622, 1.4, rnd(2, 3.5), 2.5, 1.6);
    });
    if (enem.length && !P.muerto) {
      G.convoy = Math.max(0, G.convoy - dt * (0.25 + enem.length * 0.05) * AJ.dif);
      if (Math.random() < dt * 0.8) { const c = G.camiones[Math.floor(Math.random() * 3)]; polvo(new V3(c.pos.x + rnd(-1, 1), c.pos.y + rnd(0.5, 2), c.pos.z + rnd(-2.5, 2.5)), 1, 0.4); }
      if (G.convoy <= 0) { P.muerto = true; P.vida = 0; G.finT = 2.5; aviso('El convoy ha sido destruido', 4); explotar(G.camiones[0].pos.clone(), 6, 0, false); }
    }
  }
  // objetivos de mérito: tres por misión, con premio en pesetas y estrellas
  function meritos(m) {
    const par = m.par || (m.fases.length * 110 + 60);
    const C = { nadie: () => ['Sin perder un solo hombre', r => r.vivos >= r.aliadosIni], cabezas: n => [n + ' tiros a la cabeza', r => r.cabezas >= n], tiempo: () => ['En menos de ' + mmss(par), r => r.tiempo <= par],
      civiles: () => ['Ni un civil muerto', r => !r.civiles], sinCurar: () => ['Sin usar vendas', r => !r.curasUsadas], convoy: n => ['Los camiones llegan por encima del ' + n + ' %', r => r.convoy >= n],
      muro: () => ['La muralla intacta', r => r.muro >= 100], caravana: () => ['Ni un camión enemigo escapa', r => r.caravanaOk], salud: n => ['Termina con más de ' + n + ' de salud', r => r.vidaFinal > n],
      aterrizaje: n => ['Toma tierra a menos de ' + n + ' m del objetivo', r => r.aterrizaD != null && r.aterrizaD <= n], avion: () => ['Vuelve con el avión por encima del 50 %', r => r.vidaFinal > 50], rescates: () => ['Salva a un herido', r => r.rescates > 0] };
    return (m.estrellas || ['nadie', 'cabezas:4', 'tiempo']).map(e => { const [k, v] = e.split(':'), [t, f] = C[k](+v); return { t, ok: r => !r.aMedias && f(r) }; });
  }
  function datosR() {
    const L = G.sold.filter(s => s.team === 'L' && !s.rescate);
    return { vivos: L.filter(s => !s.muerto).length, aliadosIni: L.length, cabezas: G.cabezas, tiempo: G.t, civiles: G.civiles || 0, curasUsadas: G.curasUsadas || 0, convoy: G.camiones ? G.convoy : 0, muro: G.muro, caravanaOk: G.caravN > 0 && !G.caravEsc, vidaFinal: P.vida, aterrizaD: G.aterrizaD, rescates: G.rescates || 0, aMedias: !!G.rescatado };
  }
  // al cumplir una etapa: estrellas, premios por estrellas acumuladas y veteranía de la escuadra
  function cierreComun(m, r) {
    caidas[m.id] = 0;
    const ms = meritos(m), hechos = ms.filter(x => x.ok(r)), PP = Progreso.P;
    PP.pts += hechos.length * 100; PP.estrellas = PP.estrellas || {}; if (ms.length) PP.estrellas[m.id] = Math.max(PP.estrellas[m.id] || 0, hechos.length);
    let h = ms.length ? '<p><b>Méritos:</b> ' + ms.map(x => (x.ok(r) ? '★ ' : '☆ ') + x.t).join(' · ') + (hechos.length ? ' · <b>+₧ ' + hechos.length * 100 + '</b>' : '') + '</p>' : '';
    if (r.aMedias) h += '<p><b>Misión a medias:</b> te han rescatado tras el derribo. Sin méritos y con la mitad de los puntos.</p>';
    if (G.rescates) h += '<p>Heridos salvados: ' + G.rescates + '</p>';
    if (G.civiles) { const pen = Math.min(PP.pts, G.civiles * 200); PP.pts -= pen; h += '<p><b>Civiles muertos: ' + G.civiles + '</b> · sanción de ₧ ' + pen + '</p>'; }
    for (const p of Progreso.cobraEstrellas()) h += '<p><b>¡' + p.n + ' estrellas!</b> Premio: ₧ ' + p.pts.toLocaleString('es-ES') + ' y ◆ ' + p.oro + '</p>';
    const av = Progreso.cierraEscuadra(G.sold.filter(s => s.idEsc != null).map(s => ({ i: s.idEsc, muerto: s.muerto, bajas: s.bajasM || 0 })));
    if (av.length) h += '<p><b>Tu escuadra:</b> ' + av.join(' · ') + '</p>';
    Progreso.guardar();
    return { n: hechos.length, html: h };
  }
  // por qué has caído, con un consejo concreto
  function consejo() {
    const u = G.ultGolpe || {}, m = G.m;
    if (G.nido && G.muro <= 0) return 'Los asaltantes llegaron al pie del muro: tira primero a los más cercanos y suelta el gatillo antes de que se caliente el cañón.';
    if (G.camiones && G.convoy <= 0) return 'Los camiones reciben daño mientras alguien les tira desde cerca: limpia primero la emboscada más próxima a la columna.';
    if (m.caza) return 'Te han derribado: entra, tira y vuelve a subir. Quedarse bajo y despacio sobre el enemigo es lo que más castigan sus ametralladoras.';
    const t = { carga: 'Te alcanzaron cuerpo a cuerpo: cuando el enemigo levante el arma, apártate un par de pasos para que falle y clávale la BAYONETA mientras se rehace.', granada: 'Te alcanzó una granada de mano: si te quedas quieto tras el mismo parapeto te la tiran. Al grito de ¡GRANADA!, corre.', explosion: 'Te alcanzó una explosión: cuando oigas el silbido del mortero, muévete. Y busca a los sirvientes marcados para callarlo.', tirador: 'Te abatió un tirador lejano: agáchate y búscalo con la MIRA; el destello delata dónde está.', contracarro: 'Te destruyó un contracarro: no te quedes parado delante de ellos y bátelos primero.', camion: 'La ametralladora del camión te alcanzó: no te pares delante; bátelo de lado y a toda velocidad.', ametralladora: 'Te alcanzó la ametralladora enemiga: acércate a cubierto y cállala con una granada.' }[u.tipo];
    if (t) return t;
    if (G.nido) return 'En la ametralladora, AGACHAR te pone a cubierto tras el muro: úsalo para vendarte y para que se enfríe el cañón.';
    if (!u.agach) return 'Te dieron estando de pie y al descubierto: AGACHAR tras una roca o unos sacos reduce mucho los impactos.';
    return 'Te dieron a cubierto: véndate antes (botón CURA) y no te quedes asomado tanto tiempo.';
  }
  // orden del día: una misión con una condición, distinta cada día, con premio
  const MODS = [{ id: 'sinCuras', t: 'sin vendas' }, { id: 'pocos', t: 'con media escuadra' }, { id: 'duro', t: 'contra tiradores escogidos' }, { id: 'sinGranadas', t: 'sin granadas' }];
  let G_diaria = null;
  function fechaDia(off) { const d = new Date(Date.now() + (off || 0) * 864e5); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  // versión web de pruebas (el artefacto): todo abierto. La aplicación instalada corre sobre Capacitor y mantiene los desbloqueos
  const enPruebas = () => !!window.IFNI_PRUEBAS || !(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
  function campanaAbierta(ci) { const PP = Progreso.P, c = CAMPANAS[ci]; return ci === 0 || enPruebas() || !!(PP.campanas || {})[CAMPANAS[ci - 1].id] || CAMPANAS[ci - 1].etapas.every(id => PP.hechas[id]) || c.etapas.some(id => PP.hechas[id]); }
  function misionAbierta(id) { const ci = CAMPANAS.findIndex(c => c.etapas.includes(id)); return ci < 0 ? campanaAbierta(1) : campanaAbierta(ci); }
  function diaria() {
    const dia = fechaDia(0); let h = 0; for (const c of dia) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const lista = MISIONES.map((m, i) => i).filter(i => { const m = MISIONES[i]; return !m.carro && !m.nido && !m.salto && !m.caza && !m.extra && misionAbierta(m.id); });
    const idx = lista[h % lista.length], mod = MODS[(h >>> 5) % MODS.length], D = Progreso.P.diaria || {}, R = Progreso.P.racha || { n: 0, dia: '' }, hecha = D.dia === dia && D.hecha;
    const diaR = hecha ? R.n : R.dia === fechaDia(-1) ? R.n + 1 : 1, pr = Progreso.PREMIOS_RACHA[(diaR - 1) % 7];
    return { dia, idx, mod, hecha, diaR, texto: MISIONES[idx].tit + ', ' + mod.t, premio: '₧ ' + pr.pts.toLocaleString('es-ES') + ' y ◆ ' + pr.oro };
  }
  function semanal() { // reto de la semana: una misión más larga con dos condiciones a la vez; cambia cada lunes
    const d = new Date(), lun = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)), sem = 'S' + lun.getFullYear() + '-' + (lun.getMonth() + 1) + '-' + lun.getDate(); let h = 7; for (const c of sem) h = (h * 33 + c.charCodeAt(0)) >>> 0;
    const lista = MISIONES.map((m, i) => i).filter(i => { const m = MISIONES[i]; return !m.carro && !m.nido && !m.salto && !m.caza && !m.extra && m.fases.length >= 3 && misionAbierta(m.id); });
    if (!lista.length) return null;
    const idx = lista[h % lista.length], a = (h >>> 4) % MODS.length, mod = MODS[a], mod2 = MODS[(a + 1 + (h >>> 9) % (MODS.length - 1)) % MODS.length], S = Progreso.P.semanal || {};
    const dias = 7 - ((d.getDay() + 6) % 7);
    return { dia: sem, semanal: true, idx, mod, mod2, hecha: S.sem === sem && !!S.hecha, quedan: dias, texto: MISIONES[idx].tit + ', ' + mod.t + ' y ' + mod2.t, premio: '₧ 9.000 y ◆ 6' };
  }
  window.IfniSemanal = { info: semanal, jugar() { G_diaria = semanal(); if (G_diaria) abrirParte(G_diaria.idx); } };
  window.IfniDiaria = { info: diaria, jugar() { G_diaria = diaria(); abrirParte(G_diaria.idx); } };
  window.IfniInstruccion = { jugar() { G_diaria = null; abrirParte(MISIONES.findIndex(m => m.id === 'instruccion')); }, hecha: () => !!Progreso.P.instruido };
  window.Ifni2027 = { jugar(id) { G_diaria = null; abrirParte(MISIONES.findIndex(m => m.id === (id || 'ifni2027'))); } };
  window.IfniUltima = { abierta: () => misionAbierta('ultima'), jugar() { G_diaria = null; abrirParte(MISIONES.findIndex(m => m.infinito)); } };
  window.IfniDif = { get: () => ayuda ? ayuda.dif : AJ.dif, set(v) { ayuda = null; AJ.dif = v; guardarAJ(); } };
  // campaña: varias misiones seguidas como etapas; entre una y otra se conservan salud, vendas y granadas
  let G_camp = null;
  function informeHTML(c) {
    const hechas = c.etapas.filter(id => Progreso.P.hechas[id]).length;
    return '<div class="informe"><div class="retrato">' + Progreso.insignia(Math.max(0, Progreso.RANGOS.findIndex(x => x.nom === 'Sargento')), 54) + '<b>' + c.sargento + '</b><small>te informa</small></div><div>' + c.informe.map(p => '<p>' + p + '</p>').join('') + '</div></div>' +
      '<h3>Órdenes</h3><ol class="ordenes">' + c.etapas.map((id, k) => { const m = MISIONES.find(x => x.id === id); return '<li data-e="' + k + '" class="' + (Progreso.P.hechas[id] ? 'ok ' : '') + (G_camp && G_camp.i === k ? 'aqui' : '') + '"><b>' + m.tit + '</b> · ' + c.ordenes[k] + (G_camp && G_camp.i === k ? ' <i>← empiezas aquí</i>' : '') + '</li>'; }).join('') + '</ol><p class="nota">Toca una etapa de la lista para empezar por ella.</p>' +
      '<p class="nota">' + c.etapas.length + ' etapas seguidas. Si caes, repites solo la etapa en la que estabas, y si lo dejas a medias la campaña se retoma en esa etapa. Entre etapas conservas la salud, las vendas y las granadas.</p>' +
      (G_camp && G_camp.i > 0 ? '<p class="nota"><b>Retomas la campaña en la etapa ' + (G_camp.i + 1) + '.</b> <button type="button" class="mini" id="bDeCero">Empezar desde la etapa 1</button></p>' : '');
  }
  function abrirCampana(ci, desde) {
    Snd.init(); const c = CAMPANAS[ci]; G_diaria = null;
    G_camp = { ci, i: desde || 0, puntos: 0, pts: 0, lleva: null };
    misionIdx = MISIONES.findIndex(m => m.id === c.etapas[G_camp.i]);
    $('pDato').textContent = c.dato; $('pTit').textContent = c.tit; $('pTxt').innerHTML = informeHTML(c);
    document.querySelectorAll('#pTxt .ordenes li').forEach(li => li.onclick = () => { const k = +li.dataset.e; if (k !== G_camp.i) abrirCampana(ci, k); });
    if ($('bDeCero')) $('bDeCero').onclick = () => { (Progreso.P.campProg = Progreso.P.campProg || {})[c.id] = 0; Progreso.guardar(); abrirCampana(ci, 0); };
    $('menu').hidden = true; $('parte').hidden = false; $('parte').scrollTop = 0; Snd.musica(true); Snd.narrar('informe_' + c.id);
  }
  window.IfniCampana = { abrir: abrirCampana, abierta: campanaAbierta };
  function pasoEtapa() { // etapa cumplida: recuento breve y a la siguiente sin volver al menú
    jugando = false; pausado = true; $('hud').hidden = $('mandos').hidden = true; Snd.motor(-1); Snd.ambiente(null);
    if (document.pointerLockElement) document.exitPointerLock();
    const res = resultado(true), m = G.m, c = CAMPANAS[G_camp.ci], PP = Progreso.P;
    const CC = cierreComun(m, datosR()), hechos = { length: CC.n };
    (PP.campProg = PP.campProg || {})[c.id] = G_camp.i + 1; Progreso.guardar();
    G_camp.puntos += res.puntos; G_camp.pts += res.pts + hechos.length * 100; G_camp.lleva = { vida: P.vida, curas: P.curas, granadas: P.granadas }; G_camp.i++;
    const sig = MISIONES.find(x => x.id === c.etapas[G_camp.i]);
    $('eTit').textContent = 'Etapa ' + G_camp.i + ' de ' + c.etapas.length + ' cumplida';
    $('eTxt').innerHTML = '<p><b>' + m.tit + '</b> · ' + res.puntos.toLocaleString('es-ES') + ' puntos · ₧ ' + (res.pts + hechos.length * 100).toLocaleString('es-ES') + (hechos.length ? ' · ' + '★'.repeat(hechos.length) : '') + '</p>' + CC.html +
      '<h3>Siguiente: ' + sig.tit + '</h3><p>' + c.ordenes[G_camp.i] + '.</p><p class="nota">' + sig.parte[sig.parte.length - 1] + '</p><p class="nota">Sigues con ' + Math.ceil(Math.max(75, P.vida)) + ' de salud.</p>';
    $('etapa').hidden = false; Snd.musica(true);
    $('bEtapa').onclick = () => { $('etapa').hidden = true; empezar(MISIONES.indexOf(sig)); };
    $('bEtapaMenu').onclick = () => { $('etapa').hidden = true; alMenu(); };
  }
  function resultado(ok) {
    const R = datosR();
    return Progreso.terminar({ ok, aMedias: R.aMedias, valorBaja: G.m.valorBaja, revivido: G.revivido, mision: G.m.id, dif: AJ.dif, bajas: G.bajas, bajasJ: G.bajasJ, cabezas: G.cabezas, tiros: G.tiros, aciertos: G.aciertos, vivos: R.vivos, aliadosIni: R.aliadosIni, minVida: G.minVida, vidaFinal: P.vida, tiempo: G.t });
  }
  function victoria() {
    G.fin = true;
    Snd.corneta('victoria'); setTimeout(() => G && Snd.voz('coro_legion', 1), 2400);
    setTimeout(() => { if (!G) return; if (G_camp && G_camp.i < CAMPANAS[G_camp.ci].etapas.length - 1) pasoEtapa(); else finPantalla(true); }, 3500);
  }
  async function finPantalla(ok) {
    jugando = false; pausado = true; $('hud').hidden = $('mandos').hidden = true; Snd.motor(-1); Snd.ambiente(null);
    if (document.pointerLockElement) document.exitPointerLock();
    const m = G.m, inf = !!m.infinito, res = resultado(ok || inf), PP = Progreso.P;
    let extra = '';
    if (inf) { const o = G.ola || 0, kr = m.rec || 'ultima', rec = o > (PP[kr] || 0); if (rec) PP[kr] = o; Progreso.guardar(); extra = G.ganada ? '<p><b>¡Puesto defendido!</b> Has rechazado las ' + o + ' oleadas.</p>' : '<p><b>' + (rec && o ? '¡Nuevo récord! ' : '') + 'Has aguantado ' + o + ' oleadas' + (m.fases[0].olas ? ' de ' + m.fases[0].olas : '') + '.</b> Tu récord: ' + (PP[kr] || 0) + '.</p>'; }
    else if (ok) {
      extra = cierreComun(m, datosR()).html;
      if (G.diaria && G.diaria.semanal) { const S = PP.semanal || {}; if (!(S.sem === G.diaria.dia && S.hecha)) { PP.semanal = { sem: G.diaria.dia, hecha: true, n: (S.n || 0) + 1 }; PP.pts += 9000; PP.oro += 6; extra += '<p><b>Reto de la semana cumplido:</b> +₧ 9.000 y ◆ 6</p>'; } }
      else if (G.diaria) { const D = PP.diaria || {}; if (!(D.dia === G.diaria.dia && D.hecha)) { const R = PP.racha || { n: 0, dia: '' }; R.n = R.dia === fechaDia(-1) ? R.n + 1 : 1; R.dia = G.diaria.dia; PP.racha = R; const pr = Progreso.PREMIOS_RACHA[(R.n - 1) % 7]; PP.diaria = { dia: G.diaria.dia, hecha: true }; PP.pts += pr.pts; PP.oro += pr.oro; extra += '<p><b>Orden del día cumplida</b> (día ' + ((R.n - 1) % 7 + 1) + ' de 7 de tu racha): +₧ ' + pr.pts.toLocaleString('es-ES') + ' y ◆ ' + pr.oro + '</p>'; } }
      if (G_camp) {
        const c = CAMPANAS[G_camp.ci], nueva = !(PP.campanas || {})[c.id]; PP.campanas = PP.campanas || {}; PP.campanas[c.id] = 1; (PP.campProg = PP.campProg || {})[c.id] = 0; PP.pts += 300;
        let t = '<p><b>Campaña cumplida: ' + c.tit + '</b> · ' + c.etapas.length + ' etapas · ' + (G_camp.puntos + res.puntos).toLocaleString('es-ES') + ' puntos en total · premio de campaña ₧ 300</p>';
        if (AJ.dif >= 1.5 && !(PP.campVet || {})[c.id]) { (PP.campVet = PP.campVet || {})[c.id] = 1; PP.pts += 3000; PP.oro += 5; t += '<p><b>Cumplida en Veterano:</b> +₧ 3.000 y ◆ 5</p>'; }
        const sig = CAMPANAS[G_camp.ci + 1]; if (nueva && sig) t += '<p><b>Desbloqueada:</b> ' + sig.tit + (G_camp.ci === 0 ? ' y el modo «Última posición»' : '') + '</p>';
        extra = t + extra;
      }
      Progreso.guardar();
    } else { caidas[m.id] = (caidas[m.id] || 0) + 1; if (G_camp && G_camp.lleva) G_camp.lleva.vida = 100; }
    if (!inf && !m.instruccion && AJ.dif < 1.5) { const A = PP.ajuste || (PP.ajuste = {}), a0 = A[m.id] || 1; // Veterano no se toca
      if (!ok) { A[m.id] = Math.max(0.6, a0 * 0.88); if (A[m.id] < a0) extra += '<p class="nota">En el próximo intento el enemigo afinará un poco menos en esta misión.</p>'; }
      else if (G.minVida > 60 && !G.revivido && a0 < 1.15) A[m.id] = Math.min(1.15, a0 * 1.05);
      Progreso.guardar(); }
    if (!ok) extra += '<p class="consejo"><b>Consejo:</b> ' + consejo() + '</p>';
    const enCampana = !!G_camp; if (ok) G_camp = null;
    await Progreso.Anuncios.intersticial();
    $('fDato').textContent = m.dato;
    $('fTit').textContent = inf ? (G.ganada ? m.tit + ': puesto defendido' : (m.moderno ? m.tit : 'Última posición') + ': ' + (G.ola || 0) + ' oleadas') : ok ? (G.rescatado ? 'Misión a medias: ' : 'Misión cumplida: ') + m.tit : 'Has caído en combate';
    $('fTxt').innerHTML = '<p>' + (inf && G.ganada ? 'El puesto sigue en pie: el enemigo se retira.' : inf ? 'Caíste en tu puesto.' : ok ? m.historia : 'La misión ha fracasado. Vuelve a intentarlo: repites la etapa con la salud completa.') + '</p>' + extra;
    UI.fin(res, ok || inf);
    $('bSig').hidden = !ok || enCampana || inf || misionIdx >= MISIONES.length - 1 || !!MISIONES[misionIdx + 1].extra;
    const pideAyuda = !ok && !inf && caidas[m.id] >= 2 && AJ.dif > 0.6 && !ayuda; $('bAyuda').hidden = !pideAyuda;
    $('fin').hidden = false;
  }
  // al caer: volver al combate una vez por misión a cambio de un vídeo
  function ofrecerRevivir() {
    if (G.revivido || Progreso.Anuncios.quedanHoy() <= 0) return finPantalla(false);
    pausado = true; $('mandos').hidden = true; $('revivir').hidden = false;
    $('bRevivir').onclick = async () => {
      $('revivir').hidden = true;
      if (await Progreso.Anuncios.recompensado()) { G.revivido = true; P.muerto = false; P.vida = 60; if (G.nido && G.muro <= 0) G.muro = 40; if (G.caza) { const C = G.caza; C.caido = false; C.m.visible = true; C.suelo = false; C.aterrizando = false; C.pos.y = sueloCaza(C.pos.x, C.pos.z) + 95; C.pitch = 0.1; C.roll = 0; C.v = 60; } if (G.camiones && G.convoy <= 0) G.convoy = 40; P.pitch = 0; G.finT = 0; pausado = false; $('mandos').hidden = false; aviso('¡Arriba, legionario!', 2); voz('a_mi', '¡A MÍ LA LEGIÓN!'); }
      else finPantalla(false);
    };
    $('bRendirse').onclick = () => { $('revivir').hidden = true; finPantalla(false); };
  }

  // ---------- bucle ----------
  const _f = new V3();
  function saltar() {
    const S = G.salto; if (!S || S.fase !== 'puerta') return;
    if (S.avion.position.z > G.m.salto.zVerde) { aviso('Luz roja: todavía no estamos sobre la zona', 1.5); return; }
    S.fase = 'caida'; S.t = 0; S.vel.set(0, -1, -32);
    voz('viva_espana', '¡VIVA ESPAÑA!', 1); setTimeout(() => G && Snd.voz('coro_viva', 0.8), 1100);
    // la sección salta en la misma pasada: unos delante y otros detrás, ya con la campana abierta
    const av = S.avion.position;
    for (let k = 0; k < S.nAli; k++) {
      const z = av.z + (k % 2 ? 1 : -1) * (12 + Math.floor(k / 2) * 11), x = av.x + rnd(-6, 6);
      const s = crearSoldado('L', x, z, k, legionario(k));
      if (k === 1) s.tipoArma = 'fao';
      s.pos.y = av.y - 12 - rnd(0, 14) + (k % 2 ? -8 : 6); s.yaw = rnd(-0.5, 0.5);
      const c = paracaidas(k % 3 ? 0xd9d2b8 : 0x8c8a62); s.g.add(c);
      s.aire = { vx: rnd(-0.8, 0.8), vz: -rnd(0.5, 2), vy: -rnd(5.2, 6.2), campana: c };
    }
  }
  function actualizaSalto(dt) {
    const S = G.salto, av = S.avion; S.t += dt;
    (av.userData.helices || []).forEach(h => h.rotation.z += dt * 38);
    if (av.parent) { av.position.z -= 44 * dt; if (av.position.z < -430) scene.remove(av); }
    if (S.fase === 'puerta') {
      P.pos.set(av.position.x + 0.75, av.position.y - 1.75, av.position.z + 2.2);
      if (!S.verde && av.position.z < G.m.salto.zVerde) { S.verde = true; aviso('¡LUZ VERDE! Pulsa FUEGO para saltar', 4); voz('adelante', '¡ADELANTE!', 0.9); }
      if (av.position.z < G.m.salto.zMin) { aviso('¡Fuera!', 1.5); saltar(); }
      return;
    }
    if (S.fase === 'caida') {
      S.vel.y -= 9.8 * dt; S.vel.z *= 1 - Math.min(1, dt * 1.4);
      P.pos.addScaledVector(S.vel, dt); G.temblor = Math.max(G.temblor, 0.35);
      if (S.t > 1.7) {
        S.fase = 'campana'; S.campana = paracaidas(0xd9d2b8); scene.add(S.campana); G.temblor = 0.9; S.vel.y = -9;
        aviso('¡Campana abierta! Guía con el joystick y dispara desde el aire', 3.5);
      }
    } else {
      let mx = mov.x, my = mov.y;
      if (teclas.KeyW) my -= 1; if (teclas.KeyS) my += 1; if (teclas.KeyA) mx -= 1; if (teclas.KeyD) mx += 1;
      const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw), vh = 4.5;
      S.vel.x += ((mx * cy + my * sy) * vh - S.vel.x) * Math.min(1, dt * 1.5);
      S.vel.z += ((-mx * sy + my * cy) * vh - S.vel.z) * Math.min(1, dt * 1.5);
      S.vel.y += (-5.8 - S.vel.y) * Math.min(1, dt * 2);
      P.pos.addScaledVector(S.vel, dt);
      P.pos.x = clamp(P.pos.x, -150, 150); P.pos.z = clamp(P.pos.z, -255, 262);
      S.campana.position.copy(P.pos); S.campana.rotation.z = Math.sin(G.t * 0.9) * 0.06 - S.vel.x * 0.02; S.campana.rotation.x = S.vel.z * 0.02;
      const h = H(P.pos.x, P.pos.z);
      if (P.pos.y <= h) {
        P.pos.y = h; S.fase = 'suelo'; scene.remove(S.campana); G.temblor = 0.7; polvo(P.pos, 4, 0.8); if (!G.rescate) G.aterrizaD = Math.hypot(P.pos.x - G.m.fases[0].x, P.pos.z - G.m.fases[0].z);
        aviso('¡En tierra! Reúnete con la sección', 3); voz('a_mi', '¡A MÍ LA LEGIÓN!', 1);
        setTimeout(() => G && Snd.corneta('ataque'), 1200);
      }
    }
  }
  function actualizaCarro(dt) {
    const C = G.carro;
    let mx = mov.x, my = mov.y;
    if (teclas.KeyW) my -= 1; if (teclas.KeyS) my += 1; if (teclas.KeyA) mx -= 1; if (teclas.KeyD) mx += 1;
    mx += volante();
    if (P.muerto) mx = my = 0;
    const J = !!C.jeep; if (J) P.mira = false;
    C.vel += (clamp(-my, -0.5, 1) * (J ? 15 : 7.5) - C.vel) * Math.min(1, dt * (J ? 1.3 : 1.6));
    C.yaw -= clamp(mx, -1, 1) * dt * (J ? 1.5 * Math.min(1, Math.abs(C.vel) / 5) : 0.55 + 0.35 * Math.min(1, Math.abs(C.vel) / 4)) * (C.vel < -0.3 ? -1 : 1);
    const px = P.pos.x, pz = P.pos.z;
    P.pos.x -= Math.sin(C.yaw) * C.vel * dt; P.pos.z -= Math.cos(C.yaw) * C.vel * dt;
    World.colisiona(P.pos, J ? 1.3 : 2.1, J ? 1 : 2);
    const atasco = Math.hypot(P.pos.x - px, P.pos.z - pz) < Math.abs(C.vel) * dt * 0.4;
    if (!J && Math.abs(C.vel) > 0.6) { // el carro aplasta los sacos, entra en las casas reventando el muro y abre brecha en una manzana si empuja contra ella
      const sg = C.vel < 0 ? -1 : 1, fx = P.pos.x - Math.sin(C.yaw) * 2.7 * sg, fz = P.pos.z - Math.cos(C.yaw) * 2.7 * sg;
      World.aplasta(P.pos.x, P.pos.z, 2.3); World.aplasta(fx, fz, 1.6);
      const ca = World.embiste({ x: fx, z: fz }, 0.4); if (ca.length) { derrumbes(ca); C.vel *= 0.3; G.temblor = Math.max(G.temblor, 0.8); }
      C.brT = (C.brT || 0) - dt; if (atasco && C.brT <= 0 && World.brecha({ x: fx - Math.sin(C.yaw) * 1.2 * sg, z: fz - Math.cos(C.yaw) * 1.2 * sg }, 3.3)) { C.brT = 0.7; derrumbes([{ x: fx, y: P.pos.y + 2, z: fz, r: 2.5, alto: 7, blanco: false, masa: true }]); G.temblor = Math.max(G.temblor, 0.7); }
    }
    if (atasco) C.vel *= 0.85;
    P.pos.x = clamp(P.pos.x, -150, 150); P.pos.z = clamp(P.pos.z, -255, 262); P.pos.y = H(P.pos.x, P.pos.z);
    P.mov = 0;
    // la barcaza sigue el terreno; la torre sigue la mirada
    const sy = Math.sin(C.yaw), cy = Math.cos(C.yaw), hA = H(P.pos.x - sy * 2.2, P.pos.z - cy * 2.2), hB = H(P.pos.x + sy * 2.2, P.pos.z + cy * 2.2), hI = H(P.pos.x - cy * 1.2, P.pos.z + sy * 1.2), hD = H(P.pos.x + cy * 1.2, P.pos.z - sy * 1.2);
    C.cab += (Math.atan2(hA - hB, 4.4) - C.cab) * Math.min(1, dt * 5); C.bal += (Math.atan2(hD - hI, 2.4) - C.bal) * Math.min(1, dt * 5);
    C.g.position.set(P.pos.x, (hA + hB + hI + hD) / 4, P.pos.z); C.g.rotation.set(C.cab, C.yaw, C.bal, 'YXZ');
    let dy = P.yaw - C.yaw - C.torre.rotation.y; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283;
    C.torre.rotation.y += clamp(dy, -dt * (J ? 5 : 1.6), dt * (J ? 5 : 1.6));
    C.retro *= Math.pow(0.02, dt);
    C.cuna.rotation.x += (clamp(P.pitch + 0.1, J ? -0.3 : -0.17, J ? 0.5 : 0.35) - C.cuna.rotation.x) * Math.min(1, dt * 6); if (!J) C.cuna.position.z = -1.15 + C.retro;
    // polvo de las cadenas y enemigos arrollados
    if (Math.abs(C.vel) > 1) { C.polvoT -= dt; if (C.polvoT <= 0) { C.polvoT = 0.09; for (const l of [-1.2, 1.2]) particula(new V3(P.pos.x + cy * l + sy * 2.6, P.pos.y + 0.3, P.pos.z - sy * l + cy * 2.6), 0xc9a982, 1.1, rnd(1, 1.8), 2.4, 0.5); } }
    if (Math.abs(C.vel) > 2) for (const s of G.sold) if (s.team === 'E' && !s.muerto && dist2D(s.pos, P.pos) < 2.3) { sangre(new V3(s.pos.x, s.pos.y + 0.8, s.pos.z), null, true); herir(s, 999, P.pos, true); }
    if (C.rec > 0) { C.rec -= dt; if (C.rec <= 0) { C.rec = 0; Snd.cerrojo(); } }
    actualizaCarrosAliados(dt);
    Snd.motor(P.muerto ? -1 : Math.min(1, Math.abs(C.vel) / (J ? 15 : 7.5)));
  }
  function actualizaCarrosAliados(dt) {
    const f = G.fase, enem = f ? enemigosVivos().concat(tanquesVivos()) : [];
    for (const c of G.carros) {
      if (c.jeep) { // jeep de escolta: sigue al del jugador y su ametralladora bate a los que tiran
        const sj = Math.sin(G.carro.yaw), cj = Math.cos(G.carro.yaw), tx = P.pos.x + sj * 11 + cj * 3.5, tz = P.pos.z + cj * 11 - sj * 3.5, dx = tx - c.pos.x, dz = tz - c.pos.z, d = Math.hypot(dx, dz);
        let v = 0; if (d > 3) { let dy = Math.atan2(-dx, -dz) - c.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283; c.yaw += clamp(dy, -dt * 1.8, dt * 1.8); v = Math.abs(dy) < 0.9 ? Math.min(17, 2 + d * 0.9) : 3; }
        c.vel += (v - c.vel) * Math.min(1, dt * 2); c.pos.x -= Math.sin(c.yaw) * c.vel * dt; c.pos.z -= Math.cos(c.yaw) * c.vel * dt; World.colisiona(c.pos, 1.3);
        const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), hA = H(c.pos.x - sy * 1.3, c.pos.z - cy * 1.3), hB = H(c.pos.x + sy * 1.3, c.pos.z + cy * 1.3);
        c.pos.y = (hA + hB) / 2; c.g.position.copy(c.pos); c.g.rotation.set(Math.atan2(hA - hB, 2.6), c.yaw, 0, 'YXZ');
        if (c.vel > 2) { c.polvoT -= dt; if (c.polvoT <= 0) { c.polvoT = 0.12; particula(new V3(c.pos.x + sy * 1.8, c.pos.y + 0.3, c.pos.z + cy * 1.8), 0xc9a982, 1, rnd(0.8, 1.5), 2.2, 0.5); } }
        if (!c.obj || c.obj.muerto) { c.obj = null; let md = 110; for (const e of enem) if (e.alerta) { const de = dist2D(e.pos, c.pos); if (de < md) { md = de; c.obj = e; } } }
        c.t -= dt;
        if (c.obj) {
          let dy = Math.atan2(-(c.obj.pos.x - c.pos.x), -(c.obj.pos.z - c.pos.z)) - c.yaw - c.torre.rotation.y; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283;
          c.torre.rotation.y += clamp(dy, -dt * 4, dt * 4);
          if (c.t <= 0 && Math.abs(dy) < 0.2) {
            if (c.raf <= 0) c.raf = 7; c.raf--; c.t = c.raf > 0 ? 0.1 : rnd(1.2, 2.2);
            c.g.updateMatrixWorld(true); const b = c.boca.clone().applyMatrix4(c.cuna.matrixWorld), fin = new V3(c.obj.pos.x + rnd(-0.8, 0.8), c.obj.pos.y + rnd(0.6, 1.5), c.obj.pos.z + rnd(-0.8, 0.8));
            particula(b, 0xffffff, 0.6, 0.06, 0.5, 0, true); if (c.raf % 2) trazadora(b, fin); if (c.raf % 3 === 0) Snd.disparo('mg', dist2D(c.pos, P.pos) + 6, panDe(c.pos));
            if (Math.random() < 0.09) { sangre(fin, null, false); herir(c.obj, 60, c.pos, false); }
          }
        }
        continue;
      }
      let dest = null;
      if (f) {
        const dx = G.m.inicio[0] - f.x, dz = G.m.inicio[1] - f.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, dist = c.apoyo ? (enem.length ? 46 : 20) + (c.lado > 0 ? 10 : 0) : enem.length ? 62 : 26, lat = c.apoyo ? 2.6 : 24;
        dest = { x: f.x + ux * dist - uz * c.lado * lat, z: f.z + uz * dist + ux * c.lado * lat };
        if (Math.hypot(c.pos.x - f.x, c.pos.z - f.z) < Math.hypot(P.pos.x - f.x, P.pos.z - f.z) - (c.apoyo ? 12 : 30)) dest = null; // no se adelanta al jefe de sección
      }
      let v = 0;
      if (dest) {
        const dx = dest.x - c.pos.x, dz = dest.z - c.pos.z, d = Math.hypot(dx, dz);
        if (d > 5) {
          let dy = Math.atan2(-dx, -dz) - c.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283;
          c.yaw += clamp(dy, -dt * 0.7, dt * 0.7); v = Math.abs(dy) < 0.6 ? 5.5 : 1.5;
        }
      }
      c.vel += (v - c.vel) * Math.min(1, dt * 1.5);
      c.pos.x -= Math.sin(c.yaw) * c.vel * dt; c.pos.z -= Math.cos(c.yaw) * c.vel * dt; World.colisiona(c.pos, 2.1);
      const dj = dist2D(c.pos, P.pos); if (dj < 7) { c.pos.x += (c.pos.x - P.pos.x) / (dj || 1) * dt * 6; c.pos.z += (c.pos.z - P.pos.z) / (dj || 1) * dt * 6; }
      const sy = Math.sin(c.yaw), cy = Math.cos(c.yaw), hA = H(c.pos.x - sy * 2.2, c.pos.z - cy * 2.2), hB = H(c.pos.x + sy * 2.2, c.pos.z + cy * 2.2);
      c.pos.y = (hA + hB) / 2; c.g.position.copy(c.pos); c.g.rotation.set(Math.atan2(hA - hB, 4.4), c.yaw, 0, 'YXZ');
      if (c.vel > 1) { c.polvoT -= dt; if (c.polvoT <= 0) { c.polvoT = 0.14; particula(new V3(c.pos.x + sy * 2.6, c.pos.y + 0.3, c.pos.z + cy * 2.6), 0xc9a982, 1.3, rnd(1, 1.8), 2.4, 0.5); } }
      // fuego: gira la torre hacia un enemigo y dispara
      c.t -= dt;
      if (!c.obj || c.obj.muerto) c.obj = enem.length ? enem[Math.floor(Math.random() * enem.length)] : null;
      if (c.obj) {
        let dy = Math.atan2(-(c.obj.pos.x - c.pos.x), -(c.obj.pos.z - c.pos.z)) - c.yaw - c.torre.rotation.y; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283;
        c.torre.rotation.y += clamp(dy, -dt * 1.2, dt * 1.2);
        const d = dist2D(c.obj.pos, c.pos);
        if (c.t <= 0 && Math.abs(dy) < 0.08 && d < 230 && d > 18 && dist2D(c.obj.pos, P.pos) > 18 && !G.sold.some(s => s.team === 'L' && !s.muerto && dist2D(s.pos, c.obj.pos) < 14)) {
          c.t = c.apoyo ? rnd(6, 9) : rnd(9, 14);
          c.g.updateMatrixWorld(true); const b = c.boca.clone().applyMatrix4(c.cuna.matrixWorld);
          const de = c.apoyo ? 3 : 8, fin = new V3(c.obj.pos.x + rnd(-de, de), 0, c.obj.pos.z + rnd(-de, de)); fin.y = H(fin.x, fin.z) + 0.3;
          const dir = fin.clone().sub(b), L = dir.length(); dir.divideScalar(L);
          Snd.explosion(dist2D(c.pos, P.pos) * 0.6, panDe(c.pos)); particula(b, 0xffe2a0, 3, 0.14, 1.5, 0, true); for (let i = 0; i < 4; i++) particula(b.clone().addScaledVector(dir, rnd(0.5, 3)), 0xb9ab95, rnd(1.5, 3), rnd(1.2, 2), 2, 0.6);
          const m = new THREE.Mesh(geoTraza, matTraza); m.scale.set(4, 4, 3); m.position.copy(b); m.lookAt(fin); scene.add(m);
          G.proy.push({ tipo: 'obus', m, v: dir.multiplyScalar(260), t: L / 260, fin, jug: false, r: c.apoyo ? 8 : 0, l: c.apoyo ? 3.5 : 0, solo: !!c.apoyo });
          c.obj = null;
        } else if (c.t < -6) c.obj = null;
      }
    }
  }
  function canonazo() {
    const C = G.carro; if (!C || C.rec > 0 || P.muerto) return;
    if (C.obuses <= 0) { aviso('No quedan proyectiles: usa la ametralladora', 2); return; }
    C.obuses--; C.rec = 3.4; C.retro = 0.45; G.tiros++;
    cam.updateMatrixWorld(); cam.getWorldPosition(_o); dirCamara(_d, 0.004);
    const r = trazar(_o, _d, 380, 'L'); let tImp = r.t;
    for (const c of tanquesVivos()) { _v.set(c.pos.x - _o.x, c.pos.y + 1.4 - _o.y, c.pos.z - _o.z); const k = _v.dot(_d); if (k > 4 && k < tImp && _v.addScaledVector(_d, -k).length() < 3 + k * 0.004) tImp = k; }
    const obj = _o.clone().addScaledVector(_d, tImp);
    C.g.updateMatrixWorld(true); const b = C.boca.clone().applyMatrix4(C.cuna.matrixWorld), dir = obj.clone().sub(b), L = dir.length(); dir.divideScalar(L || 1);
    Snd.disparo('canon', 0, 0); G.temblor = Math.max(G.temblor, 0.8);
    particula(b, 0xffe2a0, 3.2, 0.14, 1.5, 0, true); for (let i = 0; i < 5; i++) particula(b.clone().addScaledVector(dir, rnd(0.5, 3)), 0xb9ab95, rnd(1.5, 3), rnd(1.2, 2.2), 2, 0.6);
    const m = new THREE.Mesh(geoTraza, matTraza); m.scale.set(4, 4, 3); m.position.copy(b); m.lookAt(obj); scene.add(m);
    G.proy.push({ tipo: 'obus', m, v: dir.multiplyScalar(260), t: L / 260, fin: obj, jug: true, r: 12 }); // dos cañonazos derriban una casa
    for (const s of G.sold) if (s.team === 'E' && !s.muerto && dist2D(s.pos, P.pos) < 200) s.alerta = true;
  }
  function armaCarro(dt) {
    const C = G.carro; C.mgT -= dt;
    cam.updateMatrixWorld(); cam.getWorldPosition(_o); _f.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const r0 = trazar(_o, _f, 260, 'L'); G.apuntado = !!(r0.s && r0.s.team === 'E'); $('mira').classList.toggle('blanco', G.apuntado);
    if (G.pedido > 0) { G.pedido = 0; if (!C.jeep) canonazo(); }
    const auto = AJ.auto && tactil && G.apuntado && !app.classList.contains('raton');
    if ((G.mgCarro || teclas.Space || auto || (C.jeep && disparando)) && C.mgT <= 0 && !P.muerto) {
      C.mgT = 0.09; C.n++; G.tiros++;
      dirCamara(_d, 0.012); const r = trazar(_o, _d, 280, 'L'); _hit.copy(_o).addScaledVector(_d, r.t);
      C.g.updateMatrixWorld(true); const b = (C.jeep ? C.boca.clone() : new V3(0.24, 0.02, -0.7)).applyMatrix4(C.cuna.matrixWorld);
      Snd.disparo('mg', 0, 0); particula(b, 0xffffff, 0.6, 0.06, 0.5, 0, true);
      if (C.n % 2 === 0) trazadora(b, _hit.clone());
      if (r.s) { G.aciertos++; sangre(_hit, _d, r.cabeza); herir(r.s, 60 * (r.cabeza ? 2 : 1), P.pos, true, r.cabeza); } else if (!impactoCamion(_o, _hit) && r.t < 279) polvo(_hit, 1, 0.45);
      for (const s of G.sold) if (s.team === 'E' && !s.muerto && dist2D(s.pos, P.pos) < 140) s.alerta = true;
    }
  }
  // ---------- derribo: el piloto salta, se defiende con la pistola y espera al destacamento ----------
  function derriboCaza(texto) {
    const C = G.caza; if (!C) return; G.caza = null; Snd.motor(-1);
    const suelo = H(C.pos.x, C.pos.z), fw = new V3(-Math.sin(C.yaw) * Math.cos(C.pitch), -0.35, -Math.cos(C.yaw) * Math.cos(C.pitch));
    G.restos = { m: C.m, v: fw.multiplyScalar(Math.max(45, C.v)), giro: rnd(-2, 2), humoT: 0 }; C.m.userData.tren.visible = false;
    for (let i = 0; i < 5; i++) particula(C.pos.clone().add(new V3(rnd(-2, 2), rnd(-1, 1), rnd(-2, 2))), i < 2 ? 0xff8a28 : 0x1c1c1c, rnd(3, 5), rnd(0.6, 1.5), 1.6, 1, i < 2);
    // el piloto, colgado del paracaídas, solo con la pistola
    modelos.forEach(m => vm.remove(m.g));
    ARMAS = [Object.assign({ id: 'astra' }, Progreso.ARMAS.astra, { mun: Progreso.ARMAS.astra.carg, res: 64 })];
    modelos = [modeloArma('astra')]; modelos[0].g.visible = false; vm.add(modelos[0].g); construyeBrazos(modelos[0].izq, Progreso.P.equipo.tat);
    Object.assign(P, { arma: 0, vida: 75, muerto: false, curas: 2, granadas: 2, mira: false, agach: false, pitch: -0.3, retroceso: 0 });
    P.pos.set(clamp(C.pos.x, -140, 140), Math.max(C.pos.y, suelo + 75), clamp(C.pos.z, -245, 250)); G.finT = 0; G.recT = 0; G.cool = 0.5;
    const cam2 = paracaidas(0xd9d2b8); scene.add(cam2);
    G.salto = { fase: 'campana', t: 0, avion: { parent: null, userData: {}, position: new V3() }, vel: new V3(-Math.sin(C.yaw) * 6, -8, -Math.cos(C.yaw) * 6), nAli: 0, campana: cam2 };
    ['bAgach', 'bCorre', 'bArma', 'bGran', 'bRec', 'bCura', 'bMira', 'bViva'].forEach(id => $(id).style.visibility = ''); $('bFuego').textContent = 'FUEGO'; $('fuego2').textContent = 'FUEGO'; $('mira').style.transform = '';
    G.fase = { tipo: 'rescate', x: P.pos.x, z: P.pos.z, nom: 'Aguanta hasta que llegue el destacamento' }; G.rescate = { t: 55, oleada: 9, llego: false }; G.obj2 = '';
    for (const s of G.sold) if (s.team === 'E' && !s.muerto) { s.aa = false; }
    cartel('¡DERRIBADO!'); aviso(texto + '. Guía la campana y defiéndete con la pistola', 5.5); voz('a_mi', null, 1);
  }
  function actualizaRescate(dt) {
    const R = G.rescate, f = G.fase, enTierra = G.salto && G.salto.fase === 'suelo';
    if (G.restos) { const r = G.restos; r.v.y -= 9.8 * dt; r.m.position.addScaledVector(r.v, dt); r.m.rotation.z += r.giro * dt; r.m.rotation.x -= dt * 0.25; r.humoT -= dt; if (r.humoT <= 0) { r.humoT = 0.06; particula(r.m.position.clone(), 0x1c1c1c, rnd(2.5, 4), rnd(1.5, 2.5), 2, 0.6); }
      if (r.m.position.y < H(r.m.position.x, r.m.position.z) + 1) { explosionFx(r.m.position); explosionGrande(r.m.position.clone()); Snd.explosion(dist2D(r.m.position, P.pos), panDe(r.m.position)); scene.remove(r.m); G.restos = null; } }
    if (!R || !f || f.tipo !== 'rescate') return;
    G.rescatado = true;
    f.x = P.pos.x; f.z = P.pos.z;
    if (!enTierra) { G.obj2 = 'Baja lejos del enemigo'; return; }
    if (!R.llego) {
      R.t -= dt; R.oleada -= dt;
      if (R.oleada <= 0) { // partidas que vienen a por el piloto
        R.oleada = 11; const vivos = G.sold.filter(s => s.team === 'E' && !s.muerto);
        vivos.sort((a, b) => dist2D(a.pos, P.pos) - dist2D(b.pos, P.pos)).slice(0, 3).forEach(s => { s.estado = 'avanza'; s.alerta = true; s.fase = G.faseI; s.dest = { x: P.pos.x + rnd(-14, 14), z: P.pos.z + rnd(-14, 14) }; s.vel = 3.4; s.t = rnd(4, 7); });
        if (vivos.length < 3) for (let k = 0; k < 3; k++) { const a = rnd(0, 6.28), s = crearSoldado('E', clamp(P.pos.x + Math.cos(a) * 85, -145, 145), clamp(P.pos.z + Math.sin(a) * 85, -250, 255), k + G.sold.length, { fase: G.faseI, estado: 'avanza', alerta: true, dest: { x: P.pos.x + rnd(-12, 12), z: P.pos.z + rnd(-12, 12) }, vel: 3.4, t: rnd(4, 7) }); s.yaw = 0; }
      }
      const mm = Math.max(0, Math.ceil(R.t)); G.obj2 = 'El destacamento llega en 0:' + String(mm).padStart(2, '0') + ' · busca cobertura';
      if (R.t <= 0) { // llega la sección de la Legión
        R.llego = true; const a = Math.atan2(G.m.inicio[0] - P.pos.x, G.m.inicio[1] - P.pos.z);
        for (let k = 0; k < 6; k++) { const x = clamp(P.pos.x + Math.sin(a) * 55 + (k - 2.5) * 3.5, -148, 148), z = clamp(P.pos.z + Math.cos(a) * 55 + (k % 2) * 3, -252, 258); const s = crearSoldado('L', x, z, k, { hueco: k, cad: rnd(2, 3), nombre: NOMBRES[k % NOMBRES.length], rescate: true }); if (k === 1) s.tipoArma = 'fao'; }
        Snd.corneta('ataque'); voz('viva_legion_b', '¡VIVA LA LEGIÓN!', 1, 0); aviso('¡Llega el destacamento! Aguanta, que ya están aquí', 4);
      }
    } else {
      G.obj2 = 'El destacamento viene a por ti';
      if (G.sold.some(s => s.team === 'L' && !s.muerto && dist2D(s.pos, P.pos) < 9) && !G.fin) { G.fase = null; G.rescatado = true; aviso('Rescatado. Vuelves a casa por tierra: misión a medias', 4); victoria(); }
    }
  }
  // ---------- caza Buchón: despegue, ataque a tierra y toma ----------
  const _fw = new V3(), _ap = new V3();
  function sueloCaza(x, z) { return H(x, z); }
  function actualizaCaza(dt) {
    const C = G.caza, pista = G.m.pista, py = World.refs.pistaY + 1.93, SR = !!G.m.sierra;
    (C.m.userData.helices || []).forEach(h => h.rotation.z += dt * (C.gasT <= 0 ? 42 : 14));
    let mx = mov.x, my = mov.y;
    if (teclas.KeyA) mx -= 1; if (teclas.KeyD) mx += 1; if (teclas.KeyS) my += 1; if (teclas.KeyW) my -= 1;
    mx += volante();
    const sube = clamp(AJ.invVuelo ? my : -my, -1, 1); // >0 = morro arriba
    const dYaw = P.yaw - C.lastYaw, dPit = P.pitch - C.lastPitch; // lo que se arrastra en la mitad derecha también pilota
    if (P.muerto) { // tocado: cae en barrena
      if (!C.caido) { C.pitch += (-0.7 - C.pitch) * Math.min(1, dt); C.roll += dt * 1.6; C.v = Math.min(80, C.v + dt * 8); }
    } else if (C.aterrizando) { // toma automática: alinea, posa y frena
      C.yaw += (0 - C.yaw) * Math.min(1, dt * 2); C.roll += (0 - C.roll) * Math.min(1, dt * 3); C.pitch += ((C.pos.y > py + 0.3 ? -0.09 : 0) - C.pitch) * Math.min(1, dt * 2.5);
      C.pos.x += (pista.x - C.pos.x) * Math.min(1, dt * 1.2); C.pos.y = Math.max(py, C.pos.y - dt * Math.max(4, (C.pos.y - py) * 0.9));
      if (C.pos.y <= py + 0.05) C.v = Math.max(0, C.v - dt * 13); else C.v += (48 - C.v) * Math.min(1, dt);
      C.pos.z -= C.v * dt;
      if (C.v < 2 && !C.parado) { C.parado = true; C.gasT = 99; if (G.fase && G.fase.tipo === 'aterriza') faseCumplida('Has tomado tierra. ¡Buen trabajo!'); }
    } else if (C.suelo) { // carrera de despegue
      C.gasT -= dt; if (C.gasT > 0 && (disparando || G.pedido > 0 || Math.abs(my) > 0.3)) C.gasT = 0;
      if (C.gasT <= 0) { if (!C.rodando) { C.rodando = true; aviso('¡Motor a fondo! El avión despega solo al coger velocidad', 4); } C.v = Math.min(60, C.v + 8 * dt); }
      C.pos.z -= C.v * dt; C.pos.y = py;
      if (C.v > 46 || (C.v > 40 && (sube > 0.25 || dPit > 0.004)) || C.pos.z < pista.z1 + 30) { C.suelo = false; C.pitch = 0.2; C.subeT = 4.5; $('bFuego').textContent = 'CAÑÓN'; aviso('¡En el aire! Joystick ' + (AJ.invVuelo ? 'abajo' : 'arriba') + ' = subir, a los lados = girar', 6); setTimeout(() => { if (G && G.caza === C && !C.aterrizando) C.m.userData.tren.visible = false; }, 2200); }
    } else {
      C.roll += (clamp(mx, -1, 1) * 1.1 - C.roll) * Math.min(1, dt * 3.2);
      C.yaw += dYaw - Math.tan(C.roll) * 9.8 / Math.max(42, C.v) * dt * (SR ? 2.5 : 1.7);
      C.pitch = clamp(C.pitch + sube * 0.85 * dt + dPit, -0.85, 0.75);
      // ayudas: tras despegar sube solo unos segundos, y cerca del suelo el avión tiende a levantar el morro
      if (C.subeT > 0) { C.subeT -= dt; C.pitch = Math.max(C.pitch, 0.14); }
      { const a0 = C.pos.y - sueloCaza(C.pos.x, C.pos.z); if (a0 < 22 && C.pitch < 0.06 && !(G.fase && G.fase.tipo === 'aterriza')) C.pitch += (0.1 - C.pitch) * Math.min(1, dt * (a0 < 10 ? 4 : 1.6)); }
      C.v += ((SR ? 92 : 62) - Math.sin(C.pitch) * 26 - C.v) * Math.min(1, dt * (SR ? 0.45 : 0.8));
      if (SR) { // aviso y ayuda si hay una ladera delante
        const q = 2.2 * C.v, hx = C.pos.x - Math.sin(C.yaw) * q, hz = C.pos.z - Math.cos(C.yaw) * q, falta = sueloCaza(hx, hz) + 28 - (C.pos.y + Math.sin(C.pitch) * q);
        if (falta > 0 && !(G.fase && G.fase.tipo === 'aterriza' && C.pos.y - py < 90)) { C.pitch += Math.min(0.9, falta / 60) * dt * 1.6; C.terrT = (C.terrT || 0) - dt; if (C.terrT <= 0) { C.terrT = 3; aviso('¡TERRENO! Sube', 1.6); } }
      }
      const alt = C.pos.y - sueloCaza(C.pos.x, C.pos.z);
      if (alt > (SR ? 330 : 220) || (SR && C.pos.y > 400)) C.pitch += (-0.08 - C.pitch) * Math.min(1, dt * 1.5); // techo de la misión
      if (SR ? Math.hypot(C.pos.x - 40, C.pos.z * 0.55) > 560 : Math.hypot(C.pos.x, C.pos.z) > 400) { // se sale de la zona: el avión vira solo hacia el combate
        let d = Math.atan2(C.pos.x, C.pos.z) - C.yaw; while (d > Math.PI) d -= 6.283; while (d < -Math.PI) d += 6.283;
        C.yaw += clamp(d, -dt * 1.0, dt * 1.0); C.roll += (clamp(-d, -1, 1) * 0.9 - C.roll) * Math.min(1, dt * 2);
        C.avisoT -= dt; if (C.avisoT <= 0) { C.avisoT = 5; aviso('Virando de vuelta a la zona de combate', 2.5); }
      }
      // toma de tierra: basta con llegar bajo y enfilado a la cabecera
      if (G.fase && G.fase.tipo === 'aterriza' && Math.abs(C.pos.x - pista.x) < 45 && C.pos.z < pista.z0 + 150 && C.pos.z > pista.z1 + 60 && C.pos.y - py < 48 && Math.cos(C.yaw) > 0.55) { C.aterrizando = true; C.m.userData.tren.visible = true; aviso('Tren fuera: tomando tierra', 3); }
    }
    if (!C.suelo || P.muerto) {
      _fw.set(-Math.sin(C.yaw) * Math.cos(C.pitch), Math.sin(C.pitch), -Math.cos(C.yaw) * Math.cos(C.pitch));
      if (!C.aterrizando && !C.caido) C.pos.addScaledVector(_fw, C.v * dt);
      if (!C.aterrizando && !C.caido && C.pos.y < sueloCaza(C.pos.x, C.pos.z) + 1.3) { // contra el suelo
        C.caido = true; C.m.visible = false; explosionFx(C.pos); explosionGrande(C.pos.clone()); Snd.explosion(0, 0); G.temblor = 1;
        if (!P.muerto) { P.vida = 0; P.muerto = true; G.finT = 2.8; aviso('Te has estrellado', 4); }
      }
    }
    // armas: se tira al punto que marca la cruz
    C.cT -= dt;
    if (!C.suelo && !C.aterrizando && !P.muerto) {
      const apunta = () => { cam.updateMatrixWorld(); cam.getWorldPosition(_o); _f.set(0, 0, -1).applyQuaternion(cam.quaternion); const r = trazar(_o, _f, 650, 'L'); _ap.copy(_o).addScaledVector(_f, r.t); return r; };
      if (disparando && C.cT <= 0) {
        if (C.mun <= 0) { C.cT = 0.6; Snd.clic(); } else {
          C.cT = 0.075; C.mun--; C.n++; G.tiros++; apunta();
          const b = C.pos.clone().add(new V3(Math.cos(C.yaw) * (C.n % 2 ? 2 : -2), -0.2, -Math.sin(C.yaw) * (C.n % 2 ? 2 : -2)));
          _d.copy(_ap).add(new V3(rnd(-2.2, 2.2), rnd(-1, 1), rnd(-2.2, 2.2))).sub(b).normalize();
          const r = trazar(b, _d, 650, 'L'); _hit.copy(b).addScaledVector(_d, r.t);
          if (G.cazasE) { cam.getWorldPosition(_o); _f.set(0, 0, -1).applyQuaternion(cam.quaternion); tiroACazaE(_o, _f, 420, 14); }
          Snd.disparo('mg', 0, 0); if (C.n % 2 === 0) trazadora(b, _hit.clone());
          if (r.s) { G.aciertos++; sangre(_hit, _d, true); herir(r.s, 95, P.pos, true, r.cabeza); } else if (r.t < 649) polvo(_hit, 2, 0.8);
          impactoCamion(b, _hit); // impacto en un camión del convoy
          // proyectil explosivo de 20 mm: la metralla alcanza a quien esté junto al impacto
          if (r.t < 649) derrumbes(World.danar(_hit, 0.34, 5));
          if (r.t < 649) for (const s of G.sold) if (s.team !== 'L' && !s.muerto && s !== r.s && s.pos.distanceTo(_hit) < 4) { sangre(new V3(s.pos.x, s.pos.y + 1.1, s.pos.z), null, false); herir(s, 55, P.pos, true); }
        }
      }
      const pide = G.cohetePed || (teclas.Space && !C.spc); C.spc = !!teclas.Space; G.cohetePed = false;
      if (pide) {
        if (C.cohetes <= 0) aviso('No quedan cohetes', 1.5); else {
          const jm = G.cazasE ? blancoMisil() : null, bt = jm ? null : blancoTierra();
          if (bt) { C.cohetes--; G.tiros++; const fin = new V3(bt.x, H(bt.x, bt.z) + 1.5, bt.z), b = C.pos.clone(), dir = fin.clone().sub(b), L = dir.length(); dir.divideScalar(L || 1);
            const m = new THREE.Mesh(geoTraza, matTraza); m.scale.set(5, 5, 2.5); m.position.copy(b); m.lookAt(fin); scene.add(m);
            G.proy.push({ tipo: 'obus', m, v: dir.multiplyScalar(300), t: L / 300, fin, jug: true, r: 13, estela: true, bl: bt }); Snd.silbido(0); aviso('Misil al blanco · quedan ' + C.cohetes, 1.5); } else
          if (jm) { C.cohetes--; G.tiros++; const m = new THREE.Mesh(geoTraza, matTraza); m.scale.set(5, 5, 2.5); m.position.copy(C.pos); scene.add(m); G.proy.push({ tipo: 'misil', m, obj: jm, t: 7 }); Snd.silbido(0); aviso('Misil fuera · quedan ' + C.cohetes, 1.5); } else {
          C.cohetes--; G.tiros++; apunta(); const fin = _ap.clone(), lado = C.cohetes % 2 ? 3 : -3;
          const b = C.pos.clone().add(new V3(Math.cos(C.yaw) * lado, -0.4, -Math.sin(C.yaw) * lado)), dir = fin.clone().sub(b), L = dir.length(); dir.divideScalar(L || 1);
          const q = C.m.children.find(x => x.name === 'cohete' && x.visible); if (q) q.visible = false;
          const m = new THREE.Mesh(geoTraza, matTraza); m.scale.set(5, 5, 2.5); m.position.copy(b); m.lookAt(fin); scene.add(m);
          G.proy.push({ tipo: 'obus', m, v: dir.multiplyScalar(190), t: L / 190, fin, jug: true });
          Snd.disparo('mauser', 0, 0); Snd.silbido(0); for (let i = 0; i < 4; i++) particula(b.clone().addScaledVector(dir, -i * 0.004), 0xe8e0d0, rnd(1, 2), rnd(0.8, 1.6), 2, 0.3);
          aviso(C.cohetes + ' cohetes', 1);
        } }
      }
    } else G.cohetePed = false;
    if (!C.suelo && !C.aterrizando && !P.muerto && C.mun <= 0 && C.cohetes <= 0 && G.fase && G.fase.tipo === 'take') {
      if (C.sinT == null) { C.sinT = 7; aviso('Sin munición: última pasada rasante para marcar la posición', 4); }
      C.sinT -= dt; if (C.sinT <= 0) return derriboCaza('Sin munición y a poca altura: te han dado');
    }
    if (!C.suelo && !C.caido && P.vida < 60 && Math.random() < dt * (P.vida < 30 ? 28 : 11)) particula(C.pos.clone().add(new V3(rnd(-0.5, 0.5), -0.3, rnd(-0.5, 0.5))), 0x24211f, rnd(1.6, 3), rnd(1.2, 2.2), 2.4, 0.5);
    C.m.position.copy(C.pos); C.m.rotation.set(C.pitch, C.yaw, -C.roll, 'YXZ');
    if (SR) Sierra.actualizaCaza(C.m, scene, dt, C.caido || C.parado ? 0 : C.suelo && !C.rodando ? 0.12 : C.aterrizando ? 0.2 : clamp(0.45 + (C.v - 50) / 45, 0.3, 1.25), C.suelo ? 0 : C.roll, cam);
    P.pos.set(C.pos.x, C.pos.y - 1.35, C.pos.z); P.yaw = C.lastYaw = C.yaw; P.pitch = C.lastPitch = clamp(C.pitch, -1.2, 1.2); P.mov = 0;
    for (const s of G.sold) if (s.team === 'E' && !s.muerto && !s.alerta && s.pos.distanceTo(C.pos) < 240) s.alerta = true;
    Snd.motor(C.caido || C.parado ? -1 : Math.min(1, 0.35 + C.v / 95));
  }
  function actualizaJugador(dt) {
    if (G.caza) return actualizaCaza(dt);
    if (G.carros && !G.carro) actualizaCarrosAliados(dt);
    actualizaBotonCarro();
    if (G.carro) return actualizaCarro(dt);
    if (G.salto && G.salto.fase !== 'suelo') { actualizaSalto(dt); if (P.muerto) P.pitch = Math.max(P.pitch - dt * 0.6, -0.5); return; }
    if (G.nido) {
      const f = G.m.fases[0]; P.pos.set(f.x, H(f.x, f.z) + 5.0, f.z); P.mov = 0;
      P.yaw = clamp(P.yaw, -1.25, 1.25); P.pitch = clamp(P.pitch, -0.6, 0.3);
      if (P.muerto) P.pitch = Math.max(P.pitch - dt * 0.6, -0.5);
      return;
    }
    if (P.muerto) { P.pitch = Math.max(P.pitch - dt * 0.6, -0.5); return; }
    let mx = mov.x, my = mov.y;
    if (teclas.KeyW) my -= 1; if (teclas.KeyS) my += 1; if (teclas.KeyA) mx -= 1; if (teclas.KeyD) mx += 1;
    const ml = Math.hypot(mx, my); if (ml > 1) { mx /= ml; my /= ml; }
    if (P.aliento == null) P.aliento = 1;
    if (teclas.ShiftLeft && !P.shf) { P.corre = !P.corre; if (P.corre) { P.agach = false; P.mira = false; } } P.shf = !!teclas.ShiftLeft;
    P.corriendo = !!P.corre && !P.agach && !P.mira && ml > 0.3 && my < 0.2 && !G.recT;
    if (P.corriendo) { P.aliento -= dt / 9; if (P.aliento <= 0) { P.corre = P.corriendo = false; aviso('Sin aliento: recupera un momento', 2); } } else P.aliento = Math.min(1, P.aliento + dt / 6);
    const vel = P.agach ? 1.8 : P.mira ? 2.3 : P.corriendo ? 7.8 : 4.3, sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
    P.pos.x += (mx * cy + my * sy) * vel * dt; P.pos.z += (-mx * sy + my * cy) * vel * dt;
    World.colisiona(P.pos, 0.4);
    P.pos.x = clamp(P.pos.x, -150, 150); P.pos.z = clamp(P.pos.z, -255, 262); P.pos.y = World.piso(P.pos.x, P.pos.z, P.pos.y, H(P.pos.x, P.pos.z));
    P.mov = Math.min(1, ml); if (P.mov > 0.1) P.bob += dt * vel * 2.2;
    G.quietoT = P.mov > 0.3 ? Math.max(0, (G.quietoT || 0) - dt * 4) : (G.quietoT || 0) + dt; // el que no se mueve de su parapeto acaba recibiendo una granada
  }
  function recargaNido() {
    const N = G.nido; if (N.rec > 0 || N.mun >= 100) return;
    if (N.cintas <= 0) { aviso('No quedan cintas', 2); return; }
    N.rec = 3.2; Snd.recarga(); if (Math.random() < 0.5) voz('recargando', null, 0.9);
  }
  function tiroNido() {
    const N = G.nido;
    N.mun--; N.n++; G.cool = 0.08; N.calor += 1.7; G.tiros++;
    if (N.calor > 70 && !G.avisoCalor) { G.avisoCalor = true; aviso('Suelta el gatillo un momento: ráfagas cortas para que no se caliente el cañón', 3.5); }
    if (N.calor >= 100) { N.calor = 100; N.bloqueo = true; aviso('¡Cañón al rojo! Agáchate mientras se enfría', 2.5); }
    Snd.disparo('mg', 0, 0);
    fogonazo.visible = true; fogonazo.material.rotation = Math.random() * 6; luzDisparo.intensity = 2.4; G.flashT = 0.04;
    P.retroceso += 0.007; G.temblor = Math.max(G.temblor, 0.12);
    cam.updateMatrixWorld(); dirCamara(_d, P.mira ? 0.006 : 0.014); cam.getWorldPosition(_o);
    const r = trazar(_o, _d, 300, 'L');
    _hit.copy(_o).addScaledVector(_d, r.t);
    if (N.n % 3 === 0) { const b = new V3(); fogonazo.getWorldPosition(b); trazadora(b, _hit.clone()); }
    if (r.s) { G.aciertos++; sangre(_hit, _d, true); herir(r.s, 75 * (r.cabeza ? 2 : 1), P.pos, true, r.cabeza); }
    else if (r.t < 299) polvo(_hit, 2, 0.5);
    if (N.mun <= 0) recargaNido();
  }
  function armaNido(dt) {
    const N = G.nido;
    G.cool -= dt;
    if (N.rec > 0) { N.rec -= dt; if (N.rec <= 0) { N.rec = 0; N.cintas--; N.mun = 100; } }
    if (N.bloqueo && N.calor < 35) { N.bloqueo = false; aviso('Cañón frío: ¡fuego!', 1.5); }
    N.calor = Math.max(0, N.calor - dt * (P.agach ? 24 : disparando ? 5 : 15));
    if (G.pedido > 0) G.pedido -= dt;
    if ((disparando || G.pedido > 0) && P.agach && !G.avisoAgach) { G.avisoAgach = true; aviso('Agachado tras el muro no puedes disparar: pulsa AGACHAR para volver a la ametralladora', 3); }
    if ((disparando || G.pedido > 0) && G.cool <= 0 && N.rec <= 0 && !N.bloqueo && !P.muerto && !P.agach) { if (N.mun > 0) tiroNido(); G.pedido = 0; }
    if (G.flashT > 0) { G.flashT -= dt; if (G.flashT <= 0) { fogonazo.visible = false; luzDisparo.intensity = 0; } }
  }
  function actualizaArma(dt) {
    if (G.caza) return;
    if (G.cuchT > 0) G.cuchT -= dt;
    if (G.embiste) { // carrera corta hasta el enemigo y estocada
      const E = G.embiste, s = E.s, dx = s.pos.x - P.pos.x, dz = s.pos.z - P.pos.z, d = Math.hypot(dx, dz); E.t -= dt;
      if (s.muerto || E.t <= 0 || P.muerto || G.carro || G.nido) G.embiste = null;
      else if (d > 1.7) { const k = Math.min(d - 1.5, 12 * dt) / d; P.pos.x += dx * k; P.pos.z += dz * k; }
      else { G.embiste = null; G.estocada = 0.28; Snd.silbido(0); golpeBlanca(s); }
    }
    if (G.carro) return armaCarro(dt);
    if (G.nido) return armaNido(dt);
    if (G.salto && G.salto.fase !== 'suelo' && G.salto.fase !== 'campana') { if (disparando || G.pedido > 0) { G.pedido = 0; saltar(); } return; }
    const a = ARMAS[P.arma];
    if (a.cohete && a.mun > 0 && !G.coheteVisto) { G.coheteVisto = true; modelos[P.arma].g.children.forEach(o => { o.visible = true; }); }
    G.cool -= dt;
    if (G.recT > 0) { G.recT -= dt; if (G.recT <= 0) { G.recT = 0; terminaRecarga(); } }
    cam.updateMatrixWorld(); cam.getWorldPosition(_o); _f.set(0, 0, -1).applyQuaternion(cam.quaternion);
    const r = trazar(_o, _f, 320, 'L', P.mira ? 1.7 : 1.25); G.apuntado = !!r.s;
    $('mira').classList.toggle('blanco', G.apuntado);
    const auto = AJ.auto && tactil && G.apuntado && !app.classList.contains('raton');
    if (G.pedido > 0) G.pedido -= dt;
    const quiere = (disparando && (a.auto || !G.disparoHecho)) || G.pedido > 0 || auto;
    if (quiere && G.cool <= 0 && G.recT <= 0) { dispararJugador(); G.disparoHecho = true; G.pedido = 0; }
    if (!disparando && G.pedido <= 0) G.disparoHecho = false;
    if (G.flashT > 0) { G.flashT -= dt; if (G.flashT <= 0) { fogonazo.visible = false; luzDisparo.intensity = 0; } }
  }
  function actualizaProyectiles(dt) {
    for (let i = G.proy.length - 1; i >= 0; i--) {
      const p = G.proy[i]; p.t -= dt;
      if (p.tipo === 'mortero') { if (p.t <= 0) { G.proy.splice(i, 1); explotar(p.fin, p.r || 7.5, p.l || 3, !!p.jug, !!p.jug); if (p.jug) for (const c of tanquesVivos()) if (dist2D(c.pos, p.fin) < (p.r || 7.5) * 0.85) danoTanque(c, p.r >= 12 ? 2 : 1, true); } continue; }
      if (p.tipo === 'cohete') {
        p.m.position.addScaledVector(p.v, dt); if (Math.random() < dt * 30) particula(p.m.position.clone(), 0xd8d0c0, 0.7, 0.8, 1.6, 0.2);
        if (p.t <= 0) { scene.remove(p.m); G.proy.splice(i, 1); explosionFx(p.fin); Snd.explosion(dist2D(p.fin, P.pos) * 0.5, panDe(p.fin)); if (dist2D(p.fin, P.pos) < 4.5) { herir(P, 80, p.de, false, false, 'contracarro'); G.temblor = 1; } }
        continue;
      }
      if (p.tipo === 'obus') { p.m.position.addScaledVector(p.v, dt); if (p.estela && Math.random() < dt * 45) particula(p.m.position.clone(), 0xd8d0c0, 0.8, 0.9, 1.8, 0.2); if (p.t <= 0) { scene.remove(p.m); G.proy.splice(i, 1); if (p.bl && p.bl.vida > 0) { G.aciertos++; derrumbes(World.danar(p.fin, 9, 3)); } explotar(p.fin, p.r || 11, p.l || 5, true, !!p.solo); for (const c of tanquesVivos()) { const dc = dist2D(c.pos, p.fin); if (p.jug ? dc < 7 : dc < 5) danoTanque(c, p.jug && dc < 5.5 ? 2 : 1, p.jug); } } continue; }
      if (p.tipo === 'misil') { const j = p.obj; _v.copy(j.pos).sub(p.m.position); const L = _v.length(); p.m.lookAt(j.pos); p.m.position.addScaledVector(_v, Math.min(1, 230 * dt / (L || 1))); if (Sierra.estado) Sierra.estela(p.m.position, 2); else if (Math.random() < dt * 40) particula(p.m.position.clone(), 0xe8e0d0, 1.2, 0.9, 1.6, 0.2); if (j.hp <= 0 || p.t <= 0) { scene.remove(p.m); G.proy.splice(i, 1); } else if (L < 9) { scene.remove(p.m); G.proy.splice(i, 1); derribarCazaE(j, true); } continue; }
      if (p.tipo === 'obusE') { p.m.position.addScaledVector(p.v, dt); if (p.t <= 0) { scene.remove(p.m); G.proy.splice(i, 1); explosionFx(p.fin); polvo(p.fin, 2, 1); const dj = dist2D(p.fin, P.pos); Snd.explosion(dj * 0.5, panDe(p.fin)); G.temblor = Math.max(G.temblor, clamp(1.2 - dj / 30, 0, 1)); if (dj < 5.5) herir(P, dj < 2.5 ? 55 : 30, p.de, false, false, 'contracarro'); } continue; }
      p.v.y -= 9.8 * dt; p.m.position.addScaledVector(p.v, dt);
      if (p.tipo === 'bomba' && p.estela != null) { p.m.lookAt(_v.copy(p.m.position).add(p.v)); p.estela -= dt; if (p.estela <= 0) { p.estela = 0.05; particula(p.m.position.clone(), 0xffffff, 0.9, 0.5, 1.2, 0); } }
      const h = H(p.m.position.x, p.m.position.z);
      if (p.m.position.y < h + 0.07) { p.m.position.y = h + 0.07; p.v.y = Math.abs(p.v.y) * 0.3; p.v.x *= p.enem ? 0.2 : 0.5; p.v.z *= p.enem ? 0.2 : 0.5; if (p.tipo === 'bomba') p.t = 0; }
      if (p.enem && p.t <= 0) { scene.remove(p.m); G.proy.splice(i, 1); const q = p.m.position.clone(); explotar(q, 0.1, 0, false); polvo(q, 4, 1.2); const dj = q.distanceTo(P.pos); if (dj < 6.5) herir(P, Math.round((dj < 2.2 ? 55 : 50 * (1 - dj / 6.5)) * Math.min(1.3, AJ.dif)), q, false, false, 'granada'); for (const a of G.sold) if (a.team === 'L' && !a.muerto && a.pos.distanceTo(q) < 4) herir(a, 70, q); continue; }
      if (p.t <= 0) { scene.remove(p.m); G.proy.splice(i, 1); explotar(p.m.position.clone(), p.tipo === 'bomba' ? 13 : (Progreso.P.extras || {}).defensiva ? 10.5 : 8, p.tipo === 'bomba' ? 6 : (Progreso.P.extras || {}).defensiva ? 4.5 : 3.5, p.jug); }
    }
    const av = G.avion;
    if (av && av.libre) { av.m.position.addScaledVector(av.libre, dt); av.t -= dt; if (av.t <= 0) { scene.remove(av.m); G.avion = null; } }
    else if (av) {
      av.m.position.z -= 62 * dt;
      if (av.soltadas < 4 && av.m.position.z < av.f.z + 40 - av.soltadas * 9) {
        av.soltadas++;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.2, 8), World.mat(0x333333)); b.rotation.x = Math.PI / 2;
        b.position.copy(av.m.position).add(new V3(rnd(-6, 6), -1, 0)); scene.add(b);
        G.proy.push({ tipo: 'bomba', m: b, v: new V3(rnd(-3, 3) - 0.6, -2, -48), t: 10, jug: true });
      }
      if (av.m.position.z < av.f.z - 420) { scene.remove(av.m); G.avion = null; }
    }
  }
  // ---------- tercera persona: muñeco del jugador y cámara al hombro ----------
  let yo = null;
  function creaYo() {
    yo = null; if (!G || G.m.carro || G.m.caza || G.m.nido) return;
    if (AJ.calidad === 'alta') Humanos.detalle = 'alta'; // tu legionario se ve de cerca: malla de más detalle
    const m = World.soldado('L', 0, G.m.moderno ? null : Progreso.P.avatar); Humanos.detalle = AJ.calidad === 'alta' ? 'media' : 'baja';
    yo = Object.assign({ team: 'L' }, m, { pos: new V3(), yaw: 0, agach: false, mueve: false, anim: 0, obj: null, lejos: false, velAnim: 3 });
    const cj = new THREE.BoxGeometry(1, 1, 1), pz = (g, hex, x, y, z, sx, sy, sz) => { const o = new THREE.Mesh(cj, World.mat(hex)); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; g.add(o); return o; };
    if (m.humano) { // brazalete rojo y gualda: distingue al jugador de sus compañeros
      for (const [dy, hex] of [[-0.1, 0xb3261e], [-0.14, 0xf2b90f], [-0.18, 0xb3261e]]) pz(m.armR, hex, -dy * 0.32, dy, 0, 0.15, 0.04, 0.15).rotation.z = 0.31;
      const fus = m.arma.children.slice(), mgG = new THREE.Group(), rpG = new THREE.Group(); m.arma.add(mgG); m.arma.add(rpG);
      pz(mgG, 0x1c1d1e, 0, 0, 0.05, 0.06, 0.1, 0.62); pz(mgG, 0x1c1d1e, 0, 0.005, -0.5, 0.028, 0.028, 0.56); pz(mgG, 0x3a3d34, 0.075, -0.07, 0.02, 0.1, 0.13, 0.16); pz(mgG, 0x1c1d1e, 0, -0.02, 0.48, 0.045, 0.11, 0.24); pz(mgG, 0x2a2a2a, 0.06, -0.14, -0.62, 0.012, 0.26, 0.012).rotation.z = 0.3; pz(mgG, 0x2a2a2a, -0.06, -0.14, -0.62, 0.012, 0.26, 0.012).rotation.z = -0.3;
      pz(rpG, 0x4a5236, 0, 0.03, 0, 0.085, 0.085, 1.0); pz(rpG, 0x2a2e22, 0, 0.03, -0.56, 0.11, 0.11, 0.16); pz(rpG, 0x2a2e22, 0, 0.03, 0.54, 0.1, 0.1, 0.1); pz(rpG, 0x1c1d1e, 0, -0.07, -0.12, 0.03, 0.12, 0.04); pz(rpG, 0x1c1d1e, 0.06, 0.1, -0.05, 0.03, 0.05, 0.12);
      yo.armas = { fus, mgG, rpG }; }
    m.g.visible = false; scene.add(m.g);
  }
  function tercera() { // ¿se puede ir en tercera persona ahora mismo? Solo a pie
    return AJ.tercera && yo && G && !G.carro && !G.nido && !G.puestoJ && !G.vuelo && !G.caza && !P.muerto && !(G.salto && G.salto.fase !== 'suelo');
  }
  function cambiaVista() { AJ.tercera = !AJ.tercera; guardarAJ(); uiVista(); if (G && jugando) aviso(AJ.tercera ? 'Vista en tercera persona. Con MIRA apuntas desde los ojos' : 'Vista en primera persona', 2.2); }
  function uiVista() { const b = $('bVista'); b.classList.toggle('on', !!AJ.tercera); b.innerHTML = AJ.tercera ? 'VISTA<br>3ª' : 'VISTA<br>1ª'; b.style.display = G && (G.m.carro || G.m.caza || G.m.nido) ? 'none' : ''; }
  const _tp = new V3(), _tq = new V3();
  function camTercera(dt) { // coloca la cámara detrás del hombro derecho; si no cabe, se acerca o vuelve a los ojos
    let quiere = tercera() && !P.mira ? 1 : 0, L = 0;
    if (quiere) {
      const pc = clamp(P.pitch, -0.9, 0.5) * 0.45, cp = Math.cos(pc), fx = -Math.sin(P.yaw) * cp, fy = Math.sin(pc), fz = -Math.cos(P.yaw) * cp, lado = AJ.zurdo ? -0.62 : 0.62; // la cámara orbita poco en vertical: el legionario queda siempre cerca y entero
      _tq.set(Math.cos(P.yaw) * lado - fx * 1.75, 0.2 - fy * 1.75, -Math.sin(P.yaw) * lado - fz * 1.75); L = _tq.length(); _tq.divideScalar(L);
      const libre = World.obstaculo(cam.position, _tq, L + 0.35) - 0.35; if (libre < L) L = libre;
      const suelo = H(cam.position.x + _tq.x * L, cam.position.z + _tq.z * L) + 0.35; if (cam.position.y + _tq.y * L < suelo && _tq.y < 0) L = Math.min(L, Math.max(0, (cam.position.y - suelo) / -_tq.y));
      if (L < 0.95) quiere = 0;
    }
    G.tp = (G.tp || 0) + (quiere - (G.tp || 0)) * Math.min(1, dt * 9); G.tpL = quiere ? (G.tpL == null ? L : G.tpL + (L - G.tpL) * Math.min(1, dt * (L < G.tpL ? 30 : 6))) : G.tpL;
    const ver = G.tp > 0.4;
    if (yo) { yo.g.visible = ver && !P.muerto; if (yo.g.visible || G.tp > 0.02) {
      yo.pos.copy(P.pos); yo.yaw = P.yaw; yo.agach = P.agach; yo.mueve = P.mov > 0.15; yo.velAnim = P.corriendo ? 5.2 : 3.2; yo.obj = yo.mueve && P.corriendo ? null : P;
      if (yo.armas) { const a = ARMAS[P.arma] || {}, t = a.cohete ? 2 : /metrall|MG|Alfa|FAO/i.test(a.nom || '') ? 1 : 0; yo.armas.fus.forEach(o => o.visible = t === 0); yo.armas.mgG.visible = t === 1; yo.armas.rpG.visible = t === 2; }
      yo.torso.rotation.x -= yo.inc || 0; const baj = pose(yo, dt); yo.g.position.set(P.pos.x, P.pos.y - baj, P.pos.z); yo.g.rotation.y = P.yaw; yo.inc = clamp(P.pitch, -0.7, 0.7) * 0.22; yo.torso.rotation.x += yo.inc; } } // el tronco acompaña un poco a la mirada, sin acumularse
    if (G.tp > 0.01 && G.tpL > 0 && quiere) G.tpD = _tq.clone(); if (G.tp > 0.01 && G.tpL > 0 && G.tpD) { _tq.copy(G.tpD); cam.position.x += _tq.x * G.tpL * G.tp; cam.position.y += _tq.y * G.tpL * G.tp; cam.position.z += _tq.z * G.tpL * G.tp; }
    return ver;
  }
  // ---------- cobertura: pegado a una esquina, un muro o una barricada se recibe menos fuego; con MIRA se asoma solo ----------
  function cubierta(dt) {
    G.cubT = (G.cubT || 0) - dt; if (G.cubT > 0) return; G.cubT = 0.14;
    let c = 0, lado = 0, baja = false;
    if (!G.carro && !G.nido && !G.puestoJ && !G.vuelo && !G.caza && !P.muerto && !P.corriendo && !(G.salto && G.salto.fase !== 'suelo')) {
      const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = Math.cos(P.yaw), rz = -Math.sin(P.yaw);
      _o.set(P.pos.x, P.pos.y + 0.7, P.pos.z); _d.set(fx, 0, fz);
      if (World.obstaculo(_o, _d, 1.6) < 1.35) {
        _o.y = P.pos.y + 1.55; baja = World.obstaculo(_o, _d, 2) >= 1.9; c = baja ? 1 : 0;
        if (!baja) for (const sd of [1, -1]) { _o.set(P.pos.x, P.pos.y + 1.5, P.pos.z); _d.set(rx * sd, 0, rz * sd); if (World.obstaculo(_o, _d, 0.9) < 0.85) continue; _o.set(P.pos.x + rx * 0.75 * sd, P.pos.y + 1.5, P.pos.z + rz * 0.75 * sd); _d.set(fx, 0, fz); if (World.obstaculo(_o, _d, 2.6) >= 2.5) { lado = sd; c = 1; break; } }
      }
    }
    G.cub = c; G.cubLado = lado; G.cubBaja = baja;
    const el = $('cub'), ver = !!c; if (el.hidden === ver) el.hidden = !ver;
    if (ver) { const t = baja ? (P.agach ? 'A CUBIERTO · MIRA para asomarte por encima' : 'PARAPETO · agáchate para cubrirte') : 'A CUBIERTO · MIRA para asomarte por la esquina'; if (el.textContent !== t) el.textContent = t; }
  }
  const aCubierto = () => !!(G.cub && !P.mira && !disparando && (!G.cubBaja || P.agach));
  // ---------- jugador automático para el banco de pruebas (?bot en la dirección, o __ifni.bot = true) ----------
  const BOT = { on: /[?&]bot\b/.test(location.search), t: 0, ruta: null, k: 0, ux: 0, uz: 0, quieto: 0, atascos: 0, esq: 0 };
  function bot(dt) {
    if (!BOT.on || !G || P.muerto || G.carro || G.nido || G.caza || G.vuelo || (G.salto && G.salto.fase !== 'suelo')) return;
    const f = G.fase; let tx = f && f.x != null ? f.x : P.pos.x, tz = f && f.z != null ? f.z : P.pos.z;
    let en = null, md = 70; for (const s of G.sold) { if (s.muerto || s.team !== 'E' || s.civil) continue; const d = dist2D(s.pos, P.pos); if (d < md && puedeVer({ pos: P.pos, agach: P.agach }, s)) { md = d; en = s; } }
    if (en) { const dx = en.pos.x - P.pos.x, dz = en.pos.z - P.pos.z, dy = en.pos.y + (en.agach ? 0.9 : 1.3) - (P.pos.y + G.alt); P.yaw = Math.atan2(-dx, -dz); P.pitch = Math.atan2(dy, Math.hypot(dx, dz)); dispararJugador(); if (md < 30) return; }
    else if (f && f._casas && G_casas) { let mc = null, mdc = 60; for (const c of f._casas) { const e = G.casasE && G.casasE.get(c); if (e && e.hecho) continue; if (c.opc) continue; const d = Math.hypot(c.px - P.pos.x, c.pz - P.pos.z); if (d < mdc) { mdc = d; mc = c; } } if (mc) { tx = mc.px; tz = mc.pz; if (mdc < 2.2) { abrirPuerta(); const e = G.casasE && G.casasE.get(mc); if (e && e.abre) BOT.casa = { c: mc, paso: 0, t: 14 }; } } }
    if (BOT.casa) { // casa abierta: entra por la puerta hasta el centro, la registra y vuelve a salir por donde entró
      const B = BOT.casa, c = B.c, e = G.casasE.get(c), pts = [c.pc, [c.x, c.z], c.pc, [c.px, c.pz]], q = pts[B.paso]; B.t -= dt;
      if (B.paso === 1 && e && e.hecho) B.paso = 2; const dx = q[0] - P.pos.x, dz = q[1] - P.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.5) { if (B.paso !== 1) B.paso++; } else { const v = Math.min(d, 3.6 * dt); P.pos.x += dx / d * v; P.pos.z += dz / d * v; World.colisiona(P.pos, 0.4); P.mov = 1; if (!en) P.yaw = Math.atan2(-dx, -dz); }
      if (B.paso > 3 || B.t <= 0) { BOT.casa = null; BOT.t = 0; } return; }
    BOT.t -= dt; if (BOT.t <= 0 || !BOT.ruta) { BOT.t = 1.2; BOT.ruta = World.ruta(P.pos.x, P.pos.z, tx, tz); BOT.k = 0; }
    while (BOT.k < BOT.ruta.length - 1 && Math.hypot(BOT.ruta[BOT.k][0] - P.pos.x, BOT.ruta[BOT.k][1] - P.pos.z) < 1.6) BOT.k++;
    const w = BOT.ruta[BOT.k]; let dx = w[0] - P.pos.x, dz = w[1] - P.pos.z; const d = Math.hypot(dx, dz); if (d < 0.6) return; dx /= d; dz /= d;
    if (BOT.esq > 0) { BOT.esq -= dt; const t = dx; dx = -dz * BOT.lado; dz = t * BOT.lado; } // atascado: paso lateral para librar el obstáculo
    const v = 4.4 * dt, ax = P.pos.x, az = P.pos.z; P.pos.x += dx * v; P.pos.z += dz * v; World.colisiona(P.pos, 0.45); P.mov = 1; P.bob += dt * 9; if (!en) { P.yaw = Math.atan2(-dx, -dz); P.pitch = 0; }
    BOT.quieto = Math.hypot(P.pos.x - ax, P.pos.z - az) < v * 0.25 ? BOT.quieto + dt : 0; if (BOT.quieto > 0.6) { BOT.quieto = 0; BOT.atascos++; BOT.esq = 0.7; BOT.lado = Math.random() < 0.5 ? -1 : 1; BOT.t = 0; }
  }
  function actualizaCamara(dt) {
    bot(dt);
    if (G.caza && G.m.sierra) { // cámara de persecución con retraso: va unos cuarenta metros atrás, tarda en girar, se inclina con el caza y nunca atraviesa el terreno
      const C = G.caza, K = G.camK || (G.camK = { yaw: C.yaw, pit: C.pitch, roll: 0, d: 16 });
      let dy = C.yaw - K.yaw; while (dy > Math.PI) dy -= 6.283; while (dy < -Math.PI) dy += 6.283;
      K.yaw += dy * Math.min(1, dt * 3.4); K.pit += (C.pitch - K.pit) * Math.min(1, dt * 3.6); K.roll += (-C.roll * 0.62 - K.roll) * Math.min(1, dt * 2.6); K.d += ((C.suelo ? 17 : 38) - K.d) * Math.min(1, dt * 0.9);
      const cp = Math.cos(K.pit), kx = -Math.sin(K.yaw) * cp, ky = Math.sin(K.pit), kz = -Math.cos(K.yaw) * cp, tb = G.temblor * G.temblor;
      cam.position.set(C.pos.x - kx * K.d + rnd(-1, 1) * tb * 0.9, C.pos.y - ky * K.d + K.d * 0.2 + rnd(-1, 1) * tb * 0.9, C.pos.z - kz * K.d + rnd(-1, 1) * tb * 0.9);
      cam.position.y = Math.max(cam.position.y, sueloCaza(cam.position.x, cam.position.z) + 2.5, sueloCaza((cam.position.x + C.pos.x) / 2, (cam.position.z + C.pos.z) / 2) + 2.5);
      const cj = Math.cos(C.pitch); _v.set(C.pos.x - Math.sin(C.yaw) * cj * 260, C.pos.y + Math.sin(C.pitch) * 260, C.pos.z - Math.cos(C.yaw) * cj * 260); cam.lookAt(_v); cam.rotation.z = K.roll; // la cruz sigue marcando adonde apunta el morro
      G.temblor = Math.max(0, G.temblor - dt * 1.3);
      cam.fov += (clamp(64 + (C.v - 55) * 0.42, 62, 84) - cam.fov) * Math.min(1, dt * 2.2); cam.updateProjectionMatrix(); $('visor').hidden = true; $('mira').style.visibility = ''; $('mira').style.transform = 'scale(2.4)';
      modelos.forEach(m => m.g.visible = false); brazos.visible = false; mg.g.visible = false; fogonazo.visible = false;
      const R = World.refs; R.sun.position.copy(C.pos).addScaledVector(R.solDir, 120); R.sun.target.position.copy(C.pos);
      return;
    }
    if (G.caza) { // cámara tras la cola del caza; la cruz del centro es adonde van los disparos
      const C = G.caza, cp = Math.cos(C.pitch), fx = -Math.sin(C.yaw) * cp, fy = Math.sin(C.pitch), fz = -Math.cos(C.yaw) * cp, d = C.suelo ? 11 : 13;
      cam.position.set(C.pos.x - fx * d, C.pos.y - fy * d + (C.suelo ? 3.1 : 4.8), C.pos.z - fz * d); cam.position.y = Math.max(cam.position.y, sueloCaza(cam.position.x, cam.position.z) + 0.8);
      cam.rotation.set(C.pitch - (C.suelo ? 0.07 : 0.14), C.yaw, -C.roll * 0.5); G.temblor = Math.max(0, G.temblor - dt * 1.5);
      cam.fov += (68 - cam.fov) * Math.min(1, dt * 8); cam.updateProjectionMatrix(); $('visor').hidden = true; $('mira').style.visibility = ''; $('mira').style.transform = 'scale(2.4)';
      modelos.forEach(m => m.g.visible = false); brazos.visible = false; mg.g.visible = false; fogonazo.visible = false;
      const R = World.refs; R.sun.position.copy(C.pos).addScaledVector(R.solDir, 120); R.sun.target.position.copy(C.pos);
      return;
    }
    if (G.vuelo) { $('visor').hidden = true; // cámara de persecución tras el bombardero, mirando al punto de caída
      const V = G.vuelo, sy = Math.sin(V.rumbo), cy = Math.cos(V.rumbo);
      const cayendo = G.proy.some(p => p.tipo === 'bomba'); V.picado = (V.picado || 0) + ((cayendo ? 1 : 0) - (V.picado || 0)) * Math.min(1, dt * 2.5);
      if (V.sigue && G.proy.includes(V.sigue)) { // cada bomba se sigue con la cámara hasta el impacto
        const bp = V.sigue.m.position, vn = _v.copy(V.sigue.v).normalize();
        cam.position.set(bp.x - vn.x * 18, bp.y - vn.y * 18 + 6, bp.z - vn.z * 18); cam.lookAt(bp.x + vn.x * 20, bp.y + vn.y * 20, bp.z + vn.z * 20);
        (V.imp = V.imp || new V3()).copy(bp); V.impT = 2.6; V.impDir = Math.atan2(-vn.x, -vn.z);
      } else if (V.impT > 0) { // y se queda viendo el destrozo, apartándose despacio
        V.impT -= dt; V.vista = true; const k = 2.6 - V.impT, d = 26 + k * 5, sy2 = Math.sin(V.impDir), cy2 = Math.cos(V.impDir);
        cam.position.set(V.imp.x + sy2 * d, H(V.imp.x, V.imp.z) + 13 + k * 2.5, V.imp.z + cy2 * d); cam.lookAt(V.imp.x, H(V.imp.x, V.imp.z) + 3, V.imp.z);
      } else {
        if (V.vista) { // acabado de ver el impacto: nueva pasada si quedan bombas, o se acabó
          V.vista = false;
          if (V.bombas <= 0) { finVuelo(); return actualizaCamara(dt); }
          const f = G.fase || G.m.fases[G.m.fases.length - 1], r = V.rumbo0;
          V.pos.set(f.x + Math.sin(r) * 420, V.pos.y, f.z + Math.cos(r) * 420); V.rumbo = r; P.yaw = r; V.t = 0; V.alabeo = 0;
          aviso('Nueva pasada: quedan ' + V.bombas + ' bombas', 2.5);
        }
        // la cruz del centro de la pantalla es el punto donde caerá la bomba (parábola de caída)
        cam.position.set(V.pos.x + sy * 30, V.pos.y + 20, V.pos.z + cy * 30); cam.lookAt(_imp.x, _imp.y, _imp.z); cam.rotateZ(V.alabeo * 0.3);
      }
      cam.fov += (62 - cam.fov) * Math.min(1, dt * 8); cam.updateProjectionMatrix();
      modelos.forEach(m => m.g.visible = false); brazos.visible = false; mg.g.visible = false; fogonazo.visible = false;
      const R = World.refs; R.sun.position.copy(V.pos).addScaledVector(R.solDir, 120); R.sun.target.position.copy(V.pos);
      return;
    }
    const a = ARMAS[P.arma], md = modelos[P.arma];
    P.retroceso *= Math.pow(0.0005, dt); G.temblor = Math.max(0, G.temblor - dt * 1.5);
    cubierta(dt);
    const alt = P.muerto ? 0.35 : (P.agach ? (G.cub && G.cubBaja && P.mira ? 1.5 : 1.05) : 1.62);
    G.alt = G.alt == null ? alt : G.alt + (alt - G.alt) * Math.min(1, dt * 10);
    const bob = Math.sin(P.bob) * 0.035 * P.mov;
    if (G.carro) {
      C_visor: if (P.mira) { const C = G.carro; C.g.visible = false; C.g.updateMatrixWorld(true); cam.position.set(0, 0.42, -0.9).applyMatrix4(C.cuna.matrixWorld); } else G.carro.g.visible = true;
      const pt = clamp(P.pitch, -0.45, 0.4), cp = Math.cos(pt); let d = G.carro.jeep ? 8.5 : 7.5;
      if (G.m.mapa) while (d > 2.2 && World.libreCerca(P.pos.x + Math.sin(P.yaw) * cp * d, P.pos.z + Math.cos(P.yaw) * cp * d)) d -= 0.6; // en la ciudad la cámara no se mete en las fachadas
      if (!P.mira) {
      cam.position.set(P.pos.x + Math.sin(P.yaw) * cp * d, P.pos.y + (G.carro.jeep ? 3.1 : 4.3) - Math.sin(pt) * d * 0.6, P.pos.z + Math.cos(P.yaw) * cp * d);
      cam.position.y = Math.max(cam.position.y, H(cam.position.x, cam.position.z) + 1); }
    } else
    cam.position.set(P.pos.x, P.pos.y + G.alt + bob, P.pos.z);
    { // asomarse: apuntando o agachado, ladear el teléfono saca el cuerpo por el costado del parapeto
      let q = (P.mira || P.agach) && !P.corriendo && !P.muerto && !(G.salto && G.salto.fase !== 'suelo') ? volante(0.12) + (teclas.KeyX ? 1 : 0) - (teclas.KeyZ ? 1 : 0) : 0; q = clamp(q, -1, 1);
      if (!q && G.cub && G.cubLado && P.mira && !P.muerto) q = G.cubLado; // en la esquina, MIRA saca el cuerpo solo
      if (q) { _o.copy(cam.position); _d.set(Math.cos(P.yaw) * Math.sign(q), 0, -Math.sin(P.yaw) * Math.sign(q)); q *= clamp((World.obstaculo(_o, _d, 0.9) - 0.25) / 0.55, 0, 1); }
      G.asomo = (G.asomo || 0) + (q - (G.asomo || 0)) * Math.min(1, dt * 9);
      if (Math.abs(G.asomo) > 0.01) { cam.position.x += Math.cos(P.yaw) * 0.55 * G.asomo; cam.position.z -= Math.sin(P.yaw) * 0.55 * G.asomo; }
    }
    const enTercera = !G.carro && camTercera(dt);
    const tb = G.temblor * 0.03;
    const balanceo = G.salto && G.salto.fase === 'campana' ? Math.sin(G.t * 0.9) * 0.05 : G.salto && G.salto.fase === 'caida' ? Math.sin(G.t * 7) * 0.25 : 0;
    cam.rotation.set(clamp(P.pitch + P.retroceso, -1.35, 1.35) + rnd(-tb, tb), P.yaw + rnd(-tb, tb), P.muerto ? 0.6 : balanceo - (G.asomo || 0) * 0.13 + (G.golpeado > 0 ? (G.golpeado -= dt, Math.sin(G.golpeado * 20) * 0.14 * Math.max(0, G.golpeado) / 0.35) : 0));
    const visor = !!(G.carro && P.mira && !P.muerto); $('visor').hidden = !visor; $('mira').style.visibility = visor ? 'hidden' : '';
    const fov = visor ? 15 : P.mira ? (G.nido ? 30 : ARMAS[P.arma] && ARMAS[P.arma].tipo === 'mauser' ? 19 : 27) : P.corriendo ? 78 : 72; cam.fov += (fov - cam.fov) * Math.min(1, dt * 12); cam.updateProjectionMatrix();
    const enPuerta = (G.salto && (G.salto.fase === 'puerta' || G.salto.fase === 'caida')) || !!G.carro;
    modelos.forEach((m, i) => m.g.visible = i === P.arma && !P.muerto && !G.nido && !enPuerta && !enTercera); brazos.visible = !P.muerto && !G.nido && !enPuerta && !enTercera; mg.g.visible = !!G.nido && !P.muerto;
    const rec = G.recT > 0 ? Math.sin(Math.min(1, (a.rec - G.recT) / a.rec) * Math.PI) : 0;
    const cambio = G.cambioT > 0 ? (G.cambioT -= dt, G.cambioT / 0.4) : 0;
    const tx = G.nido ? 0 : P.mira ? 0 : 0.22, ty = (G.nido ? (P.mira ? -0.17 : -0.27) : P.mira ? -((modelos[P.arma] || {}).miraY || 0.085) : -0.22) - rec * 0.25 - cambio * 0.3 + Math.sin(P.bob * 0.5) * 0.01 * P.mov, tz = G.nido ? -0.5 : P.mira ? -0.27 : -0.42;
    vm.position.x += (tx - vm.position.x) * Math.min(1, dt * 14); vm.position.y += (ty - vm.position.y) * Math.min(1, dt * 14); const est = G.estocada > 0 ? (G.estocada -= dt, Math.sin(Math.max(0, G.estocada) / 0.28 * Math.PI)) : 0; // estocada: el fusil sale a fondo hacia el centro
    vm.position.x -= est * 0.03; vm.position.z += (tz + P.retroceso * 0.8 - est * 0.32 - vm.position.z) * Math.min(1, dt * 24);
    vm.rotation.set(rec * 0.6 + P.retroceso * 2 - est * 0.05, (P.mira ? 0 : 0.04) + est * 0.1, rec * 0.4 - est * 0.12);
    if (G.carro) fogonazo.visible = false;
    if (G.nido) fogonazo.position.set(0, 0.01, mg.muzz); else fogonazo.position.set(0, 0.03, md.muzz);
    const R = World.refs; R.sun.position.copy(P.pos).addScaledVector(R.solDir, 120); R.sun.target.position.copy(P.pos);
    if (R.bandera) { const p = R.bandera.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) + 1.2; p.setZ(i, Math.sin(x * 2.4 - G.t * 6) * 0.12 * x); } p.needsUpdate = true; }
    if (G.m.noche) {
      G.flareT -= dt;
      if (G.flareT <= 0) { G.flareT = rnd(16, 24); const f = G.fase || G.m.fases[0]; R.flare.position.set(f.x + rnd(-30, 30), H(f.x, f.z) + 75, f.z + rnd(-20, 30)); G.flareVida = 14; }
      if (G.flareVida > 0) { G.flareVida -= dt; R.flare.position.y -= dt * 3.2; R.flare.intensity = (G.flareVida > 1 ? 2.2 : G.flareVida * 2.2) * (0.85 + Math.random() * 0.15); } else R.flare.intensity = 0;
    }
  }
  // marcas de enemigos: flecha roja sobre los que combaten y flechas en el borde para los que están fuera de la vista
  const capaMarcas = $('marcas'), marcas = [], _m = new V3();
  function marcaN(i) {
    while (marcas.length <= i) { const e = document.createElement('div'); e.className = 'mken'; e.innerHTML = '<i></i><small></small>'; capaMarcas.appendChild(e); marcas.push(e); }
    return marcas[i];
  }
  function actualizaMarcas() {
    const w = capaMarcas.clientWidth || innerWidth, h = capaMarcas.clientHeight || innerHeight;
    const lista = G.sold.filter(s => s.team === 'E' && !s.muerto && s.estado !== 'huye' && (s.alerta || (s.ultimoTiro && G.t - s.ultimoTiro < 4)))
      .map(s => ({ s, d: dist2D(s.pos, P.pos) })).filter(o => o.d < (G.caza ? 520 : 170)).sort((a, b) => a.d - b.d).slice(0, 10)
      .concat(G.caza && G.fase && G.fase.tipo === 'take' ? World.blancosDe(G.fase).map(e => ({ s: { pos: { x: e.x, y: H(e.x, e.z) + 3.5, z: e.z }, blanco: true, agach: true }, d: Math.hypot(e.x - P.pos.x, e.z - P.pos.z) })) : [])
      .concat(G.sold.filter(s => s.herido > 0 || (s.civil && !s.muerto)).map(s => ({ s, d: dist2D(s.pos, P.pos) })).filter(o => !o.s.civil || o.d < 70))
      .concat(camionesVivos().map(T => ({ s: { pos: T.pos, blanco: true, camion: true, armado: !!T.armado, agach: true, ultimoTiro: T.ultimoTiro }, d: dist2D(T.pos, P.pos) })))
      .concat(G.botin && pocaMunicion() ? G.botin.map(b => ({ s: { pos: { x: b.g.position.x, y: b.g.position.y - 1, z: b.g.position.z }, botin: true, agach: true }, d: Math.hypot(b.g.position.x - P.pos.x, b.g.position.z - P.pos.z) })).sort((a, b) => a.d - b.d).slice(0, 3) : []);
    let i = 0;
    for (const { s, d } of lista) {
      _m.set(s.pos.x, s.pos.y + (s.herido > 0 ? 1.2 : s.agach ? 1.5 : 2.05), s.pos.z).project(cam);
      const detras = _m.z > 1; let x = _m.x, y = _m.y; if (detras) { x = -x; y = -y; }
      const dentro = !detras && Math.abs(x) < 0.94 && Math.abs(y) < 0.9;
      const e = marcaN(i++); e.hidden = false; e.classList.toggle('borde', !dentro); e.classList.toggle('tira', !!(s.ultimoTiro && G.t - s.ultimoTiro < 0.4)); e.classList.toggle('jefe', !!(s.jefe || s.morterista || s.nidoMG || s.contracarro)); e.classList.toggle('herido', s.herido > 0); e.classList.toggle('civil', !!s.civil); e.classList.toggle('blanco', !!s.blanco); e.classList.toggle('botin', !!s.botin);
      if (dentro) { e.style.left = ((x + 1) / 2 * w) + 'px'; e.style.top = ((1 - y) / 2 * h) + 'px'; e.style.transform = ''; e.lastChild.textContent = s.botin ? 'MUNICIÓN · ' + Math.round(d) + ' m' : s.camion ? (s.armado ? 'CAMIÓN ARMADO · ' : 'CAMIÓN · ') + Math.round(d) + ' m' : s.morterista ? 'MORTERO · ' + Math.round(d) + ' m' : s.nidoMG ? 'AMETRALLADORA · ' + Math.round(d) + ' m' : s.contracarro ? 'CONTRACARRO · ' + Math.round(d) + ' m' : s.blanco ? 'BLANCO · ' + Math.round(d) + ' m' : s.civil ? 'CIVIL' : s.herido > 0 ? '✚ ' + Math.ceil(s.herido) + ' s' : s.jefe ? 'JEFE · ' + Math.round(d) + ' m' : Math.round(d) + ' m'; }
      else {
        const a = Math.atan2(y, x), k = Math.min(0.9 / Math.abs(Math.cos(a) || 1e-6), 0.82 / Math.abs(Math.sin(a) || 1e-6));
        e.style.left = ((Math.cos(a) * k + 1) / 2 * w) + 'px'; e.style.top = ((1 - Math.sin(a) * k) / 2 * h) + 'px';
        e.style.transform = 'rotate(' + (-a) + 'rad)'; e.lastChild.textContent = '';
      }
    }
    for (; i < marcas.length; i++) marcas[i].hidden = true;
  }

  function actualizaHUD(dt) {
    actualizaMarcas();
    { const cen = !!G.m.centinela; let ni = 0, nd = 0, cerca = 99;
      if (cen) for (const e of G.sold) { if (e.team !== 'E' || e.muerto) continue; let r = Math.atan2(-(e.pos.x - P.pos.x), -(e.pos.z - P.pos.z)) - P.yaw; while (r > Math.PI) r -= 6.283; while (r < -Math.PI) r += 6.283; if (Math.abs(r) < 0.75) continue; if (r > 0) ni++; else nd++; cerca = Math.min(cerca, dist2D(e.pos, P.pos)); }
      { const bm = $('bMort'); if (bm.hidden === !!G.m.moderno) bm.hidden = !G.m.moderno; if (G.m.moderno && G.hudM !== G.mort + '|' + P.avion) { G.hudM = G.mort + '|' + P.avion; bm.innerHTML = 'MORTERO<br>' + (G.mort || 0); bm.classList.toggle('agotado', !(G.mort > 0)); $('bAvion').innerHTML = '✈ AÉREO<br>' + P.avion; } else if (!G.m.moderno && !G.hudM) { G.hudM = 'x'; $('bAvion').innerHTML = '✈<br>AVIÓN'; } }
      { const hA = $('hudAire'), act = !!(G.cazasE && G.caza && !G.caza.suelo && !P.muerto); if (hA.hidden === act) hA.hidden = !act;
        if (act) { // cajas de blanco sobre cada caza enemigo, rombo rojo cuando el misil lo tiene, y radar
          const cj = hA.querySelectorAll('.caj'), W = app.clientWidth, Hh = app.clientHeight, lock = blancoMisil(), C = G.caza; cam.updateMatrixWorld();
          G.cazasE.forEach((j, i) => { const c = cj[i]; if (!c) return; if (j.hp <= 0) { c.style.display = 'none'; return; }
            _v.copy(j.pos).project(cam); const detras = _v.z > 1; let x = (_v.x + 1) / 2, y = (1 - _v.y) / 2; if (detras) { x = 1 - x; y = 1 - y; }
            const fuera = detras || x < 0.04 || x > 0.96 || y < 0.08 || y > 0.92; if (fuera) { const ax = x - 0.5, ay = y - 0.5, k = 0.44 / Math.max(Math.abs(ax), Math.abs(ay), 0.001); x = 0.5 + ax * k * (detras ? 3 : 1); y = 0.5 + ay * k * (detras ? 3 : 1); x = clamp(x, 0.05, 0.95); y = clamp(y, 0.1, 0.9); }
            c.style.display = 'block'; c.style.left = (x * W) + 'px'; c.style.top = (y * Hh) + 'px'; c.className = 'caj' + (fuera ? ' fuera' : j === lock ? ' lock' : ''); c.dataset.t = fuera ? '' : (j === lock ? 'MISIL · ' : '') + Math.round(j.pos.distanceTo(C.pos)) + ' m'; });
          for (let i = G.cazasE.length; i < cj.length; i++) cj[i].style.display = 'none';
          const g = $('radar').getContext('2d'); g.clearRect(0, 0, 192, 192); g.fillStyle = 'rgba(6,26,12,.55)'; g.beginPath(); g.arc(96, 96, 94, 0, 6.3); g.fill(); g.strokeStyle = 'rgba(87,255,138,.75)'; g.lineWidth = 2; g.stroke(); g.beginPath(); g.arc(96, 96, 47, 0, 6.3); g.moveTo(96, 2); g.lineTo(96, 190); g.moveTo(2, 96); g.lineTo(190, 96); g.lineWidth = 1; g.stroke();
          g.fillStyle = '#57ff8a'; g.beginPath(); g.moveTo(96, 86); g.lineTo(103, 104); g.lineTo(89, 104); g.fill();
          const sy = Math.sin(C.yaw), cy = Math.cos(C.yaw); for (const j of G.cazasE) { if (j.hp <= 0) continue; const dx = j.pos.x - C.pos.x, dz = j.pos.z - C.pos.z, rx = dx * cy - dz * sy, rz = dx * sy + dz * cy, d = Math.hypot(rx, rz), k = Math.min(1, 700 / (d || 1)) * 94 / 700; g.fillStyle = j === lock ? '#ff3b30' : '#ff8a70'; g.beginPath(); g.arc(96 + rx * k, 96 + rz * k, 7, 0, 6.3); g.fill(); }
        } }
      const I = $('cenI'), D = $('cenD'); I.hidden = !ni; D.hidden = !nd; if (ni) I.textContent = '◀ ' + ni; if (nd) D.textContent = nd + ' ▶'; I.classList.toggle('cerca', cerca < 25); D.classList.toggle('cerca', cerca < 25); }
    const a = ARMAS[P.arma];
    $('tVida').textContent = Math.ceil(P.vida); $('vida').firstElementChild.style.width = P.vida + '%';
    $('tCuras').textContent = P.curas; $('tBajas').textContent = G.bajas;
    $('tEsc').textContent = G.sold.filter(s => s.team === 'L' && !s.muerto).length;
    if (G.caza) { const C = G.caza; $('tMun').textContent = C.mun; $('tRes').textContent = C.cohetes + (G.m.moderno ? ' misiles' : ' cohetes'); $('tArma').textContent = (G.m.moderno ? 'Caza · ' : 'Buchón · ') + Math.round(C.v * (G.m.sierra ? 10 : 3.6)) + ' km/h · ' + Math.max(0, Math.round(C.pos.y - sueloCaza(C.pos.x, C.pos.z))) + ' m'; $('tArma').style.color = ''; }
    else if (G.vuelo) { $('tMun').textContent = G.vuelo.bombas; $('tRes').textContent = 'bombas'; $('tArma').textContent = 'Heinkel CASA 2.111'; $('tArma').style.color = ''; }
    else if (G.carro && G.carro.jeep) { $('tMun').textContent = Math.round(Math.abs(G.carro.vel) * 3.6); $('tRes').textContent = 'km/h'; $('tArma').textContent = 'Jeep Willys · ametralladora'; $('tArma').style.color = ''; }
    else if (G.carro) { const C = G.carro; $('tMun').textContent = C.rec > 0 ? '··' : 'LISTO'; $('tRes').textContent = C.obuses + ' proyectiles'; $('tArma').textContent = (G.m.moderno ? 'Carro de combate · cañón 120' : 'M-24 · cañón 75'); $('tArma').style.color = ''; }
    else if (G.nido) { const N = G.nido; $('tMun').textContent = N.rec > 0 ? '··' : N.mun; $('tRes').textContent = N.cintas + ' cintas'; $('tArma').textContent = 'ALFA mod. 44 · calor ' + Math.round(N.calor) + ' %'; $('tArma').style.color = N.bloqueo ? '#ff5a4a' : N.calor > 70 ? '#ffb347' : ''; }
    else if (G.puestoJ) { $('tMun').textContent = '∞'; $('tRes').textContent = 'fija'; $('tArma').textContent = 'Ametralladora pesada 12,70'; $('tArma').style.color = ''; }
    else { $('tMun').textContent = G.recT > 0 ? '··' : a.mun; $('tRes').textContent = a.res; $('tArma').textContent = a.nom; $('tArma').style.color = ''; }
    $('municion').classList.toggle('seca', !G.caza && !G.vuelo && !G.carro && !G.nido && a.res <= 0 && a.mun <= a.carg * 0.4);
    $('tGran').textContent = P.granadas;
    $('bGran').classList.toggle('agotado', P.granadas <= 0); $('bCura').classList.toggle('agotado', P.curas <= 0); if (G.hudG !== P.granadas) { G.hudG = P.granadas; $('bGran').innerHTML = 'GRANADA<br>' + P.granadas; } if (G.hudC !== P.curas) { G.hudC = P.curas; $('bCura').innerHTML = 'CURA<br>' + P.curas; } $('bAvion').disabled = P.avion <= 0; $('bAvion').hidden = !(G.m.avion > 0 || G.m.moderno);
    $('bViva').disabled = G.vivaCD > 0; $('bViva').textContent = G.vivaCD > 0 ? Math.ceil(G.vivaCD) + 's' : '¡VIVA!';
    { const cerca = !G.carro && !G.nido && !G.vuelo && !P.muerto && !(G.salto && G.salto.fase !== 'suelo') && (!!enemigoAMano() || sinMunicion()); if ($('bCuch').hidden === cerca) $('bCuch').hidden = !cerca; $('bCuch').classList.toggle('alerta', cerca && G.sold.some(e => e.atq && e.presa === P && !e.muerto)); }
    $('bAgach').classList.toggle('on', P.agach); $('bMira').classList.toggle('on', P.mira); $('bCorre').classList.toggle('on', !!P.corre); $('bCorre').style.opacity = 0.45 + 0.55 * (P.aliento == null ? 1 : P.aliento);
    const f = G.fase;
    if (G.anillo) { const da = Math.hypot(G.anillo.position.x - P.pos.x, G.anillo.position.z - P.pos.z); G.anillo.material.opacity = da < 1.3 ? 0.25 : 0.55 + Math.sin(G.t * 5) * 0.3; }
    if (f) {
      const dx = f.x - P.pos.x, dz = f.z - P.pos.z, d = Math.hypot(dx, dz);
      $('tObj').textContent = f.tipo === 'nido' || f.tipo === 'tiradores' || f.tipo === 'carga' ? f.nom : f.nom + ' · ' + Math.round(d) + ' m'; $('tObj2').textContent = (G.m.mapa ? (c => c ? c + ' · ' : '')(World.calle(P.pos.x, P.pos.z)) : '') + (G.obj2 || '') + (G.camiones ? ' · convoy ' + Math.ceil(G.convoy) + ' %' : '');
      $('flecha').style.transform = 'rotate(' + (-(Math.atan2(-dx, -dz) - P.yaw)) + 'rad)';
      G.marca.visible = d > 12 && f.tipo !== 'tiradores' && f.tipo !== 'carga'; G.marca.position.set(f.x, H(f.x, f.z) + 7, f.z);
    } else G.marca.visible = false;
    const dano = $('dano'); let op = Math.max(0, (parseFloat(dano.style.opacity) || 0) - dt * 0.9);
    if (P.vida < 30 && !P.muerto) op = Math.max(op, 0.25 + Math.sin(G.t * 4) * 0.1);
    dano.style.opacity = op;
    if (G.dirT > 0) { G.dirT -= dt; $('dir').style.opacity = Math.max(0, G.dirT); }
    if (avisoT > 0) { avisoT -= dt; if (avisoT <= 0) $('aviso').style.opacity = 0; }
  }

  let ultimo = performance.now(), menuT = 0;
  function bucle(ahora) {
    requestAnimationFrame(bucle);
    let dt = Math.min(0.05, (ahora - ultimo) / 1000); const ultimoReal = ultimo; ultimo = ahora; const dtReal = pausado ? 0 : dt;
    if (jugando && !pausado && G) {
      if (G.lento > 0) { G.lento -= dt; dt *= 0.3; }
      G.t += dt; gritoT -= dt; G.viva = Math.max(0, G.viva - dt); G.vivaCD = Math.max(0, G.vivaCD - dt);
      aplicaGiro();
      if (!AJ.movVisto && G.t > 7 && (MOV.giro || MOV.grav) && !G.caza && !G.vuelo) { AJ.movVisto = true; guardarAJ(); aviso('Tu teléfono también es un mando: gíralo para mirar y apuntar; ladéalo para asomarte o conducir', 6); }
      if (G.vuelo) actualizaVuelo(dt); else { actualizaJugador(dt); actualizaArma(dt); }
      for (const s of G.sold) actualizaSoldado(s, dt);
      if (G.armados.length) actualizaArmados(dt); actualizaBotin(dt); actualizaProyectiles(dt); if (G.drones && G.drones.length) actualizaDrones(dt); if (G.tanques) actualizaTanques(dt); if (G.puestos) actualizaPuestos(dt); if (G.cazasE) actualizaCazasE(dt); actualizaFase(dt); if (G.rescate || G.restos) actualizaRescate(dt); if (G.camiones) actualizaConvoy(dt); actualizaEfectos(dt); actualizaSangre(dt); actualizaVainas(dt);
      const combate = G.sold.some(s => s.team === 'E' && !s.muerto && s.alerta);
      G.gritoBat -= dt;
      if (combate && G.gritoBat <= 0) { G.gritoBat = rnd(11, 19); gritoAliado(); }
      if (G.finT > 0) { G.finT -= dt; if (G.finT <= 0) ofrecerRevivir(); }
      actualizaCamara(dt); actualizaHUD(dt);
      // calidad automática: si en los primeros segundos no llega a 28 fps, pasa a modo rendimiento
      if (AJ.calAuto && AJ.calidad === 'alta' && G.t > 2 && G.t < 8) { G.fpsN = (G.fpsN || 0) + 1; G.fpsT = (G.fpsT || 0) + (ahora - ultimoReal) / 1000; if (G.fpsN > 90 && G.fpsN / G.fpsT < 28) { AJ.calidad = 'baja'; AJ.calAuto = false; guardarAJ(); aplicaCalidad(); redim(); aviso('Gráficos en modo rendimiento para que vaya fluido', 3); } }
    } else if (!jugando) {
      menuT += dt * 0.04; const r = 70;
      cam.position.set(Math.sin(menuT) * r, H(Math.sin(menuT) * r, Math.cos(menuT) * r + 40) + 22, Math.cos(menuT) * r + 40);
      cam.rotation.set(-0.18, menuT + Math.PI, 0); cam.fov = 60; cam.updateProjectionMatrix();
    }
    vm.visible = jugando && !(G && G.puestoJ);
    if (!BOT.sinRender) Sierra.render(renderer, scene, cam, dtReal, jugando && G && G.m.sierra && G.caza && !G.caza.suelo ? clamp((G.caza.v - 50) / 45, 0, 1) : 0);
  }

  // ---------- menús ----------
  function abrirParte(i) {
    G_camp = null; Snd.narrar(null);
    Snd.init(); misionIdx = i; const m = MISIONES[i];
    $('pDato').textContent = m.dato; $('pTit').textContent = m.tit;
    $('pTxt').innerHTML = m.parte.map(p => '<p>' + p + '</p>').join('') + (G_diaria && G_diaria.idx === i ? '<p><b>' + (G_diaria.semanal ? 'Reto de la semana' : 'Orden del día') + ':</b> cúmplela ' + G_diaria.mod.t + (G_diaria.mod2 ? ' y ' + G_diaria.mod2.t : '') + '. Premio: ' + G_diaria.premio + '.</p>' : '') + (m.infinito ? '<p class="nota"><b>Tu récord:</b> ' + (Progreso.P[m.rec || 'ultima'] || 0) + ' oleadas</p>' : '<p class="nota"><b>Méritos (₧ 100 cada uno):</b> ' + meritos(m).map(x => x.t).join(' · ') + ((Progreso.P.mejorVet || {})[m.id] ? ' · <b>Tu mejor marca en Veterano:</b> ' + Progreso.P.mejorVet[m.id].toLocaleString('es-ES') : '') + '</p>');
    $('menu').hidden = true; $('parte').hidden = false; Snd.musica(true);
  }
  function alMenu() {
    if (ayuda) { AJ.dif = ayuda.dif; ayuda = null; }
    jugando = false; pausado = true; G = null; G_camp = null; Snd.narrar(null); Snd.motor(-1); $('etapa').hidden = true;
    ['hud', 'mandos', 'parte', 'fin', 'pausa', 'ajustes', 'revivir'].forEach(id => $(id).hidden = true);
    construir(MISIONES.find(m => m.id === 'tiliuin')); if (Snd.listo) Snd.musica(true); UI.tab('campana'); $('menu').hidden = false;
    if (document.pointerLockElement) document.exitPointerLock();
  }
  function pausar(v) {
    if (!jugando) return; pausado = v; $('pausa').hidden = !v; $('mandos').hidden = v; if (v) Snd.motor(-1);
    disparando = false; mov.x = mov.y = 0; toques.clear(); $('palanca').hidden = true;
    if (v && document.pointerLockElement) document.exitPointerLock();
  }
  let ajDesde = 'menu';
  function abrirAjustes(desde) {
    ajDesde = desde; $(desde).hidden = true; $('ajustes').hidden = false;
    { const L = window.IfniFallos ? IfniFallos.lee() : [], txt = L.map(f => f.d + ' · ' + f.v.replace('Versión ', '').slice(0, 9) + ' · ×' + f.n + ' · ' + f.t).join('\n');
      $('aFallos').textContent = L.length ? 'Fallos registrados: ' + L.length + '. Último: ' + L[L.length - 1].t : 'Sin fallos registrados en este teléfono.'; $('bFallos').hidden = !L.length;
      $('bFallos').onclick = () => { const fin = () => { $('aFallos').textContent = 'Registro copiado: pégalo en un mensaje.'; }; if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(fin, () => prompt('Copia el registro:', txt)); else prompt('Copia el registro:', txt); }; }
    $('aDiag').textContent = Nativo.anuncios ? 'Anuncios de Google: ' + (Nativo.ultimoError ? 'último aviso → ' + Nativo.ultimoError : 'sin errores') + (Nativo.CONFIG.pruebas ? ' · modo de prueba' : '') : 'Anuncios y compras simulados (versión web)';
    $('aSens').value = AJ.sens; $('aVol').value = AJ.vol; $('aAuto').checked = AJ.auto; $('aInv').checked = AJ.invVuelo; $('aZurdo').checked = AJ.zurdo; $('aTercera').checked = !!AJ.tercera; $('aDif').value = String(AJ.dif); $('aCal').value = AJ.calidad;
    $('aGiro').value = AJ.giro; $('aGiroS').value = AJ.giroSens; $('aVolante').checked = AJ.volante; $('aGesto').checked = AJ.gesto;
    $('aMov').textContent = MOV.giro ? 'Giroscopio detectado.' : MOV.grav ? 'Este teléfono no tiene giroscopio: solo funcionará ladearlo.' : 'Sensores de movimiento no detectados todavía (en la versión web dentro de Claude están bloqueados; en la app de Android sí funcionan).';
  }
  $('aGiro').onchange = e => AJ.giro = e.target.value;
  $('aGiroS').oninput = e => AJ.giroSens = +e.target.value;
  $('aVolante').onchange = e => AJ.volante = e.target.checked;
  $('aGesto').onchange = e => AJ.gesto = e.target.checked;
  $('aSens').oninput = e => AJ.sens = +e.target.value;
  $('aVol').oninput = e => { AJ.vol = +e.target.value; Snd.setVol(AJ.vol); };
  $('aAuto').onchange = e => AJ.auto = e.target.checked;
  $('aInv').onchange = e => AJ.invVuelo = e.target.checked;
  $('aTercera').onchange = e => { AJ.tercera = e.target.checked; uiVista(); };
  $('aZurdo').onchange = e => { AJ.zurdo = e.target.checked; app.classList.toggle('zurdo', AJ.zurdo); };
  $('aDif').onchange = e => { AJ.dif = +e.target.value; ayuda = null; };
  $('aCal').onchange = e => { AJ.calidad = e.target.value; AJ.calAuto = false; aplicaCalidad(); redim(); };
  // el himno suena desde que se entra al menú y se calla al empezar el combate
  $('bEntrar').addEventListener('click', () => { Snd.init(); Snd.setVol(AJ.vol); Snd.musica(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) Snd.musica(false); else if (!jugando && Snd.listo && $('portada').hidden) Snd.musica(true); });
  $('bAjOk').onclick = () => { guardarAJ(); $('ajustes').hidden = true; $(ajDesde).hidden = false; };
  $('bAjustes').onclick = () => abrirAjustes('menu');
  $('bAj2').onclick = () => abrirAjustes('pausa');
  $('bCombate').onclick = () => { Snd.init(); Snd.setVol(AJ.vol); Snd.musica(false); $('parte').hidden = true; empezar(misionIdx); };
  $('bVolver').onclick = () => { G_diaria = null; G_camp = null; Snd.narrar(null); $('parte').hidden = true; $('menu').hidden = false; };
  $('bSig').onclick = () => { $('fin').hidden = true; abrirParte(misionIdx + 1); };
  $('bRep').onclick = () => { $('fin').hidden = true; empezar(misionIdx); };
  $('bAyuda').onclick = () => { if (!G) return; ayuda = { id: G.m.id, dif: AJ.dif }; AJ.dif = 0.6; $('fin').hidden = true; empezar(misionIdx); };
  $('bMenu').onclick = alMenu;
  $('bSeguir').onclick = () => pausar(false);
  $('bSalir').onclick = alMenu;

  // ---------- mandos táctiles ----------
  const capa = $('mandos'), pal = $('palanca'), palI = pal.firstElementChild;
  const toques = new Map();
  function mirar(dx, dy, k) { const f = (k || 0.0048) * AJ.sens * (P.mira ? clamp(cam.fov / 72, 0.22, 1) : 1); P.yaw -= dx * f; P.pitch = clamp(P.pitch - dy * f, -1.25, 1.25); }
  capa.addEventListener('pointerdown', e => {
    if (e.target.closest('.bt')) return;
    Snd.init();
    if (e.pointerType === 'mouse') {
      app.classList.add('raton');
      if (!document.pointerLockElement && capa.requestPointerLock) { try { const r = capa.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch (er) {} }
      if (e.button === 0) { disparando = true; if (G) G.pedido = 0.3; } else if (e.button === 2) P.mira = true;
      toques.set(e.pointerId, { rol: 'raton', x: e.clientX, y: e.clientY });
      return;
    }
    const izq = AJ.zurdo ? e.clientX > innerWidth * 0.55 : e.clientX < innerWidth * 0.45;
    if (izq && ![...toques.values()].some(t => t.rol === 'mover')) {
      toques.set(e.pointerId, { rol: 'mover', x0: e.clientX, y0: e.clientY });
      pal.hidden = false; pal.style.left = e.clientX + 'px'; pal.style.top = e.clientY + 'px'; palI.style.transform = '';
    } else toques.set(e.pointerId, { rol: 'mirar', x: e.clientX, y: e.clientY });
  });
  addEventListener('pointermove', e => {
    const t = toques.get(e.pointerId); if (!t) return;
    if (t.rol === 'mover') {
      let dx = (e.clientX - t.x0) / 50, dy = (e.clientY - t.y0) / 50; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      mov.x = dx; mov.y = dy; palI.style.transform = 'translate(' + dx * 36 + 'px,' + dy * 36 + 'px)';
    } else if (t.rol === 'mirar' || t.mira || (t.rol === 'raton' && !document.pointerLockElement)) { mirar(e.clientX - t.x, e.clientY - t.y); t.x = e.clientX; t.y = e.clientY; }
  });
  function soltar(e) {
    const t = toques.get(e.pointerId); if (!t) return; toques.delete(e.pointerId);
    if (t.rol === 'mover') { mov.x = mov.y = 0; pal.hidden = true; }
    if (t.rol === 'raton') { if (e.button === 0 || e.buttons === 0) disparando = false; if (e.button === 2) P.mira = false; }
    if (t.up) { t.up(); t.b.classList.remove('on'); }
  }
  addEventListener('pointerup', soltar); addEventListener('pointercancel', soltar);
  addEventListener('mousemove', e => { if (document.pointerLockElement === capa && jugando && !pausado) mirar(e.movementX, e.movementY, 0.0022); });
  capa.addEventListener('contextmenu', e => e.preventDefault());
  function boton(id, abajo, arriba) {
    const b = $(id);
    b.addEventListener('pointerdown', e => {
      e.stopPropagation(); e.preventDefault(); Snd.init(); if (!G || pausado && id !== 'bPausa') return;
      b.classList.add('on'); abajo && abajo();
      if (arriba) toques.set(e.pointerId, { rol: 'boton', up: arriba, b, x: e.clientX, y: e.clientY, mira: true });
      else setTimeout(() => b.classList.remove('on'), 140);
    });
    b.addEventListener('click', e => e.preventDefault());
  }
  const pulsaFuego = () => { disparando = true; G.pedido = 0.3; };
  boton('bFuego', pulsaFuego, () => disparando = false);
  boton('fuego2', () => { if (G.caza) { G.cohetePed = true; return; } if (G.carro || G.vuelo) G.mgCarro = true; else pulsaFuego(); }, () => { disparando = false; if (G) G.mgCarro = false; });
  boton('bMira', () => { P.mira = !P.mira; if (P.mira) P.corre = false; });
  boton('bRec', recargar);
  boton('bAgach', () => { P.agach = !P.agach; if (P.agach) P.corre = false; });
  boton('bCorre', () => { P.corre = !P.corre; if (P.corre) { P.agach = false; P.mira = false; } });
  boton('bGran', lanzarGranada);
  boton('bViva', gritoViva);
  boton('bArma', cambiarArma);
  boton('bCura', curar);
  boton('bCuch', acuchillar);
  function ordenar() {
    const sig = { auto: 'cubrir', cubrir: 'asalto', asalto: 'auto' }[G.orden || 'auto']; G.orden = sig;
    $('bOrden').innerHTML = 'ORDEN<br>' + { auto: 'AUTO', cubrir: 'CUBRIR', asalto: 'ASALTO' }[sig];
    if (sig === 'cubrir') { voz('cubridme', '¡CUBRIDME!', 1); aviso('La escuadra se queda a cubierto y te cubre con su fuego', 3); }
    else if (sig === 'asalto') { voz('asalto', '¡AL ASALTO!', 1); aviso('La escuadra se lanza al asalto', 3); }
    else aviso('La escuadra avanza por saltos, a su aire', 2.5);
  }
  boton('bOrden', ordenar);
  boton('bAvion', pedirAvion); boton('bMort', apoyoMortero); boton('bCarro', subirCarro); boton('bRpg', armaRpg); boton('bVista', cambiaVista); boton('bPuerta', abrirPuerta);
  boton('bPausa', () => pausar(true));
  addEventListener('keydown', e => {
    if (!G || !jugando) return;
    teclas[e.code] = true;
    if (e.code === 'Escape') { pausar(!pausado); return; }
    if (pausado) return;
    if (e.code === 'KeyR') recargar(); else if (e.code === 'KeyG') lanzarGranada(); else if (e.code === 'KeyC') { P.agach = !P.agach; if (P.agach) P.corre = false; }
    else if (e.code === 'KeyV') gritoViva(); else if (e.code === 'KeyQ') cambiarArma(); else if (e.code === 'KeyH') curar(); else if (e.code === 'KeyF') acuchillar(); else if (e.code === 'KeyT') subirCarro(); else if (e.code === 'KeyG' && e.shiftKey) armaRpg(); else if (e.code === 'KeyE') abrirPuerta(); else if (e.code === 'KeyT') ordenar(); else if (e.code === 'KeyB') pedirAvion(); else if (e.code === 'KeyY') cambiaVista();
  });
  addEventListener('keyup', e => { teclas[e.code] = false; });
  addEventListener('blur', () => { for (const k in teclas) teclas[k] = false; if (jugando && !pausado) pausar(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && jugando && !pausado) pausar(true); });

  window.__ifni = { get yo() { return yo; }, BOT, set bot(v) { BOT.on = !!v; },  granadaEnemiga, MOV, get G() { return G; }, get escena() { return scene; }, get info() { return renderer.info.render; }, P, empezar, get ARMAS() { return ARMAS; }, trazar, cam, get jugando() { return jugando; } };

  UI.init(abrirParte);
  UI.portada();
  app.classList.toggle('zurdo', AJ.zurdo);
  redim(); alMenu(); requestAnimationFrame(bucle);
})();
