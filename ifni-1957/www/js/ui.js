// Menús: campaña, armería, hoja de servicios, ranking, tienda, fin de misión y diálogos.
const UI = (() => {
  const $ = id => document.getElementById(id);
  const fmt = n => Math.round(n).toLocaleString('es-ES');
  let alJugar = () => {};
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const eur = n => n.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  // precio en la moneda del juego con su equivalente en euros
  function precio(pts, oro) { return (oro ? '◆ ' + oro : '₧ ' + fmt(pts)) + ' <span class="eur">· ' + eur(Progreso.euros(oro ? 0 : pts, oro || 0)) + '</span>'; }
  // si falta dinero, ofrece la bolsa que lo cubre y la compra en el mismo paso
  async function conseguir(pts, oro, nombre) {
    const P = Progreso.P, falta = oro ? oro - P.oro : pts - P.pts;
    if (falta <= 0) return true;
    const id = Progreso.bolsaPara(oro ? 0 : falta, oro ? falta : 0), pr = Progreso.PRODUCTOS[id];
    const prueba = !Nativo.pagos ? ' En el navegador la compra es simulada y no se cobra nada.' : '';
    const ok = await confirmar('Te faltan ' + (oro ? '◆ ' + falta : '₧ ' + fmt(falta)), 'Para llevarte «' + nombre + '» compra ' + pr.nom + ' por ' + pr.precio + '. Lo que sobre se queda en tu saldo.' + prueba, 'Pagar ' + pr.precio);
    if (!ok) return false;
    await Progreso.comprar(id, true);
    return oro ? P.oro >= oro : P.pts >= pts;
  }

  function confirmar(tit, txt, ok, no) {
    return new Promise(res => {
      $('mTit').textContent = tit; $('mTxt').textContent = txt; $('mOk').textContent = ok || 'Aceptar'; $('mNo').textContent = no || 'Cancelar';
      $('modal').hidden = false;
      $('mOk').onclick = () => { $('modal').hidden = true; res(true); };
      $('mNo').onclick = () => { $('modal').hidden = true; res(false); };
    });
  }
  let toastT = null;
  function toast(txt) { const t = $('toast'); t.textContent = txt; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 2600); }

  function cabecera() {
    const P = Progreso.P, r = Progreso.rango(), R = Progreso.RANGOS, sig = R[r + 1];
    const pct = sig ? (P.xp - R[r].xp) / (sig.xp - R[r].xp) * 100 : 100;
    $('perfil').innerHTML = Progreso.insignia(r, 34) +
      '<div class="pf-txt"><b>' + R[r].nom + (P.avatar.nombre ? ' ' + esc(P.avatar.nombre) : '') + '</b><span>' + fmt(P.xp) + (sig ? ' / ' + fmt(sig.xp) + ' pts de servicio' : ' pts · rango máximo') + '</span><div class="barra"><i style="width:' + pct + '%"></i></div></div>' +
      '<div class="monedas"><span title="Pesetas">₧ ' + fmt(P.pts) + '</span><span class="oro" title="Oro">◆ ' + fmt(P.oro) + '</span></div>';
  }

  function tab(nombre) {
    document.querySelectorAll('.pestanas button').forEach(b => b.classList.toggle('on', b.dataset.tab === nombre));
    ['campana', 'avatar', 'armeria', 'hoja', 'bandera', 'ranking', 'tienda'].forEach(t => $('tab-' + t).hidden = t !== nombre);
    Avatar.activo = nombre === 'avatar';
    ({ campana, avatar, armeria, hoja, bandera, ranking, tienda })[nombre]();
    if (alistando) bandaAlistamiento(nombre);
    cabecera();
  }

  // ---------- bandera (clan) y compañero de escuadra ----------
  const codLeg = () => { const P = Progreso.P; return 'IFNI1.' + btoa(unescape(encodeURIComponent(JSON.stringify({ n: (P.avatar.nombre || 'Legionario').slice(0, 24), av: P.avatar, r: Progreso.rango(), a: P.equipo.p })))).replace(/=+$/, ''); };
  function leeCodigo(t) {
    try { const m = String(t || '').trim().match(/IFNI1\.([A-Za-z0-9+/]+)/); if (!m) return null; const o = JSON.parse(decodeURIComponent(escape(atob(m[1]))));
      if (!o || typeof o.av !== 'object') return null; return { n: String(o.n || 'Legionario').replace(/[<>&"']/g, '').slice(0, 24), av: o.av, r: o.r | 0, a: String(o.a || 'mauser') }; } catch (e) { return null; }
  }
  async function compartir(texto, titulo) {
    try { if (navigator.share) { await navigator.share({ title: titulo, text: texto }); return; } } catch (e) { return; }
    try { await navigator.clipboard.writeText(texto); toast('Copiado: pégalo en WhatsApp'); } catch (e) { toast('Mantén pulsado el código para copiarlo'); }
  }
  let miembrosB = null, errB = '', msgC = '';
  function bandera() {
    const P = Progreso.P, l = $('tab-bandera'), R = Progreso.RANGOS, amigos = P.amigos || (P.amigos = []);
    let h = '<h3>Compañero de escuadra</h3><p class="nota">Lleva al combate al legionario de un amigo: sale con su aspecto y su nombre, manejado por la máquina, y aguanta más que el resto.</p>';
    h += '<div class="cartas">' + (P.companero ? '<div class="carta eq"><b>' + esc(P.companero.n) + '</b><small>' + esc(R[Math.min(R.length - 1, P.companero.r | 0)].nom) + ' · va contigo</small><div class="acc"><button type="button" class="mini" data-b="sinComp">Dejarlo en el cuartel</button></div></div>' : '<div class="carta"><b>Sin compañero</b><small>Añade a un amigo con su código o elige a uno de tu bandera.</small></div>');
    amigos.forEach((a, i) => { if (P.companero && P.companero.n === a.n) return; h += '<div class="carta"><b>' + esc(a.n) + '</b><small>' + esc(R[Math.min(R.length - 1, a.r | 0)].nom) + '</small><div class="acc"><button type="button" class="mini" data-b="llevar" data-i="' + i + '">Llevar conmigo</button><button type="button" class="mini" data-b="quitar" data-i="' + i + '">Quitar</button></div></div>'; });
    h += '</div><div class="fila-b"><input id="bCod" placeholder="Pega aquí el código de tu amigo (IFNI1...)" autocomplete="off"><button type="button" class="mini" data-b="anadir">Añadir amigo</button></div>';
    h += '<p class="nota">Tu código, para que tus amigos te lleven a ti:</p><div class="codigo" id="bMio">' + esc(codLeg()) + '</div><div class="fila-b"><button type="button" class="mini" data-b="compartir">Enviar mi código</button></div>';
    h += '<h3>Bandera</h3>';
    if (!Nube.activa) h += '<p class="nota">Las banderas (grupos de jugadores que suman puntos juntos cada semana) se activarán cuando el juego tenga conectada su base de datos en la nube. El compañero de escuadra por código ya funciona sin conexión.</p>';
    else if (!P.bandera) h += '<p class="nota">Una bandera es un grupo de amigos que suma puntos cada semana. Crea la tuya y pasa el código, o únete a la de un amigo.</p><div class="fila-b"><input id="bNom" placeholder="Nombre de la bandera" maxlength="24"><button type="button" class="mini" data-b="crear">Crear bandera</button></div><div class="fila-b"><input id="bUnir" placeholder="Código de 5 letras" maxlength="5" autocapitalize="characters"><button type="button" class="mini" data-b="unir">Unirme</button></div>' + (errB ? '<p class="nota">' + esc(errB) + '</p>' : '');
    else {
      h += '<p class="nota"><b>' + esc(P.bandera.nombre) + '</b> · código <b>' + esc(P.bandera.codigo) + '</b> · semana ' + esc(Nube.semana()) + '</p>';
      if (!miembrosB) h += '<p class="nota">' + (errB ? esc(errB) : 'Cargando la bandera...') + '</p>';
      else {
        h += '<p class="nota">Puntos de la bandera esta semana: <b>' + fmt(miembrosB.reduce((s, m) => s + m.puntos, 0)) + '</b> · ' + miembrosB.length + ' legionarios</p><table class="tabla"><tbody>';
        miembrosB.forEach((m, i) => { h += '<tr><td>' + (i + 1) + '. ' + esc(m.nombre) + (m.yo ? ' (tú)' : '') + '</td><td>' + fmt(m.puntos) + '</td><td>' + (m.yo || !m.av ? '' : '<button type="button" class="mini" data-b="llevarM" data-i="' + i + '">Llevar conmigo</button>') + '</td></tr>'; });
        h += '</tbody></table>';
      }
      h += '<div class="fila-b"><button type="button" class="mini" data-b="invitar">Invitar a un amigo</button><button type="button" class="mini" data-b="recargar">Actualizar</button><button type="button" class="mini" data-b="salir">Salir de la bandera</button></div>';
    }
    // copia del progreso y recuperación en otro móvil
    h += '<h3>Copia de tu progreso</h3>';
    if (!Nube.activa) h += '<p class="nota">La copia en la nube no está disponible en esta versión.</p>';
    else {
      if (!P.clave) { P.clave = Nube.nuevaClave(); Progreso.guardar(); }
      h += '<p class="nota">Tu progreso se guarda solo en la nube al terminar cada misión, bajo esta clave. <b>Apúntala o envíatela</b>: es lo único que hace falta para recuperarlo en otro móvil. Quien tenga la clave puede cargar tu progreso, así que no la publiques.</p>' +
        '<div class="codigo" id="bClave">' + esc(Nube.verClave(P.clave)) + '</div>' +
        '<div class="fila-b"><button type="button" class="mini" data-b="enviarClave">Enviarme la clave</button><button type="button" class="mini" data-b="guardarYa">Guardar copia ahora</button></div>' +
        '<p class="nota">¿Móvil nuevo? Escribe aquí la clave del anterior:</p><div class="fila-b"><input id="bRec2" placeholder="XXXX-XXXX-XXXX" maxlength="14" autocapitalize="characters" autocomplete="off"><button type="button" class="mini" data-b="recuperar">Recuperar progreso</button></div>' + (msgC ? '<p class="nota"><b>' + esc(msgC) + '</b></p>' : '');
    }
    l.innerHTML = h;
    if (Nube.activa && P.bandera && !miembrosB && !errB) Nube.miembros(P).then(m => { miembrosB = m; if (!$('tab-bandera').hidden) bandera(); }).catch(e => { errB = 'No se pudo conectar: ' + e.message; if (!$('tab-bandera').hidden) bandera(); });
    l.onclick = async e => {
      const b = e.target.closest('[data-b]'); if (!b) return; const d = b.dataset, i = +d.i; errB = '';
      try {
        if (d.b === 'anadir') { const c = leeCodigo($('bCod').value); if (!c) { toast('Ese código no es válido'); return; } if (!amigos.some(a => a.n === c.n)) amigos.push(c); if (amigos.length > 12) amigos.shift(); P.companero = c; toast(c.n + ' irá contigo'); }
        else if (d.b === 'llevar') { P.companero = amigos[i]; toast(amigos[i].n + ' irá contigo'); }
        else if (d.b === 'quitar') { amigos.splice(i, 1); }
        else if (d.b === 'sinComp') P.companero = null;
        else if (d.b === 'compartir') { await compartir('Llévame en tu escuadra de Ifni 1957. Pega este código en Bandera → Añadir amigo:\n' + codLeg(), 'Mi legionario de Ifni 1957'); return; }
        else if (d.b === 'llevarM') { const m = miembrosB[i]; P.companero = { n: m.nombre, av: m.av, r: 0, a: m.arma || 'mauser' }; toast(m.nombre + ' irá contigo'); }
        else if (d.b === 'crear') { b.disabled = true; await Nube.crearBandera($('bNom').value, P); miembrosB = null; toast('Bandera creada'); }
        else if (d.b === 'unir') { b.disabled = true; await Nube.unirse($('bUnir').value, P); miembrosB = null; toast('Ya estás en la bandera'); }
        else if (d.b === 'salir') { if (!(await confirmar('Salir de la bandera', 'Dejarás de sumar puntos con ' + P.bandera.nombre + '.', 'Salir'))) return; await Nube.salir(P); miembrosB = null; }
        else if (d.b === 'recargar') miembrosB = null;
        else if (d.b === 'enviarClave') { await compartir('Mi clave de recuperación de Ifni 1957 (no la compartas): ' + Nube.verClave(P.clave), 'Clave de Ifni 1957'); return; }
        else if (d.b === 'guardarYa') { b.disabled = true; msgC = ''; try { await Nube.guardarProgreso(P); msgC = 'Copia guardada ahora mismo.'; } catch (er) { msgC = 'No se pudo guardar la copia: ' + (er.message || 'sin conexión'); } }
        else if (d.b === 'recuperar') {
          b.disabled = true; msgC = ''; let c = null;
          try { c = await Nube.leerProgreso($('bRec2').value); } catch (er) { msgC = er.message || 'No se pudo conectar'; }
          if (!c && !msgC) msgC = 'No hay ninguna copia con esa clave.';
          if (c) {
            const R = Progreso.RANGOS, r = R.filter(x => c.perfil.xp >= x.xp).length - 1, f = c.t ? new Date(c.t).toLocaleDateString('es-ES') : '';
            if (await confirmar('Recuperar progreso', 'Copia de «' + (c.perfil.avatar.nombre || 'Legionario') + '», ' + R[Math.max(0, r)].nom + (f ? ', guardada el ' + f : '') + '. Sustituirá al progreso que hay ahora en este móvil.', 'Recuperar')) {
              if (Progreso.restaurar(c.perfil)) { location.reload(); return; } msgC = 'La copia no se pudo leer.';
            }
          }
        }
        else if (d.b === 'invitar') { await compartir('Únete a mi bandera «' + P.bandera.nombre + '» en Ifni 1957. Código: ' + P.bandera.codigo, 'Bandera de Ifni 1957'); return; }
      } catch (er) { errB = er.message || 'No se pudo completar'; }
      Progreso.guardar(); bandera();
    };
  }

  function campana() {
    const l = $('tab-campana'); l.innerHTML = '';
    const P = Progreso.P, E = P.estrellas || {};
    { // estrellas acumuladas y siguiente premio
      const tot = Progreso.estrellasTotal(), max = MISIONES.filter(m => !m.extra).length * 3, sig = Progreso.PREMIOS_ESTRELLAS.find(p => p.n > (P.estrellasPremio || 0)), d = document.createElement('p');
      d.className = 'nota'; d.style.gridColumn = '1 / -1'; d.innerHTML = '<b>★ ' + tot + ' de ' + max + ' estrellas</b>' + (sig ? ' · al llegar a ' + sig.n + ': ₧ ' + fmt(sig.pts) + ' y ◆ ' + sig.oro : ' · todos los premios conseguidos') + '. Cada misión tiene tres méritos propios.'; l.appendChild(d);
    }
    if (window.IfniDiaria) { // orden del día, con racha de siete días
      const D = IfniDiaria.info(), b = document.createElement('button'), pos = (D.diaR - 1) % 7 + 1; b.className = 'mis diaria'; b.type = 'button'; b.disabled = !!D.hecha;
      b.innerHTML = '<span class="mis-n">Orden del día' + (D.hecha ? ' · cumplida' : '') + ' · racha: día ' + pos + ' de 7</span>' + esc(D.texto) + '<small>' + (D.hecha ? 'Vuelve mañana para seguir la racha' : 'Premio de hoy: ' + D.premio) + '</small><span class="racha">' + [1, 2, 3, 4, 5, 6, 7].map(k => '<i class="' + (k < pos || (k === pos && D.hecha) ? 'on' : '') + '"></i>').join('') + '</span>';
      b.onclick = () => IfniDiaria.jugar(); l.appendChild(b);
    }
    if (window.IfniSemanal) { const S = IfniSemanal.info(); if (S) { const b = document.createElement('button'); b.className = 'mis diaria'; b.type = 'button'; b.disabled = !!S.hecha;
      b.innerHTML = '<span class="mis-n">Reto de la semana' + (S.hecha ? ' · cumplido' : (S.quedan === 1 ? ' · último día' : ' · quedan ' + S.quedan + ' días')) + '</span>' + esc(S.texto) + '<small>' + (S.hecha ? 'El lunes sale otro' : 'Premio: ' + S.premio) + '</small>';
      b.onclick = () => IfniSemanal.jugar(); l.appendChild(b); } }
    { // cuadro de honor: lo mejor de este legionario
      const mej = P.mejor || {}, top = Object.keys(mej).map(id => [MISIONES.find(m => m.id === id), mej[id]]).filter(x => x[0]).sort((a, b) => b[1] - a[1]).slice(0, 3), d = document.createElement('p'); d.className = 'nota'; d.style.gridColumn = '1 / -1';
      d.innerHTML = '<b>Cuadro de honor</b> · Última posición: ' + (P.ultima || 0) + ' oleadas · Ceuta 2027: ' + (P.c2027 || 0) + ' oleadas · retos semanales: ' + ((P.semanal || {}).n || 0) + ' · medallas: ' + Object.values(P.medallas || {}).reduce((a, b) => a + b, 0) + (top.length ? '<br>Mejores marcas: ' + top.map(x => esc(x[0].tit) + ' ' + fmt(x[1])).join(' · ') : '');
      l.appendChild(d); }
    if (window.IfniCampana && typeof CAMPANAS !== 'undefined') CAMPANAS.forEach((c, ci) => { // campañas largas, por etapas: se abren en orden
      const abierta = IfniCampana.abierta(ci), hechas = c.etapas.filter(id => P.hechas[id]).length, est = c.etapas.reduce((a, id) => a + (E[id] || 0), 0), b = document.createElement('button'); b.className = 'mis camp' + (abierta ? '' : ' cerrada'); b.type = 'button';
      b.innerHTML = '<span class="mis-n">Campaña ' + ['I', 'II', 'III', 'IV', 'V', 'VI'][ci] + ((P.campanas || {})[c.id] ? ' · cumplida' : '') + (abierta ? '' : ' · cerrada') + '</span>' + esc(c.tit) + '<small>' + esc(c.dato) + '</small><small class="mejor">' + (abierta ? c.etapas.length + ' etapas · ' + ((P.campProg || {})[c.id] ? 'vas por la etapa ' + ((P.campProg || {})[c.id] + 1) : hechas + ' de ' + c.etapas.length + ' superadas') + ' · ★ ' + est + '/' + c.etapas.length * 3 : 'Se abre al cumplir «' + esc(CAMPANAS[ci - 1].tit) + '»') + '</small>';
      b.onclick = () => { if (alistando) return alJugar(MISIONES.findIndex(m => m.id === c.etapas[0])); if (!abierta) return toast('Primero cumple «' + CAMPANAS[ci - 1].tit + '»'); IfniCampana.abrir(ci, Math.min(c.etapas.length - 1, (P.campProg || {})[c.id] || 0)); }; l.appendChild(b);
    });
    if (window.Ifni2027) { // modo centinela con el teléfono
      const b = document.createElement('button'); b.className = 'mis camp'; b.type = 'button';
      b.innerHTML = '<span class="mis-n">Modo nuevo · con el teléfono</span>CEUTA 2027<small>Ficción: defiende la valla con armas de hoy. Ocho oleadas, drones, morteros y apoyo aéreo.</small><small class="mejor">Tu récord: ' + (P.c2027 || 0) + ' oleadas</small>';
      b.onclick = () => { if (alistando) return alJugar(MISIONES.findIndex(m => m.id === 'ifni2027')); Ifni2027.jugar(); }; l.appendChild(b);
      MISIONES.filter(m => m.ceuta).forEach(m => { const b = document.createElement('button'); b.className = 'mis camp'; b.type = 'button';
        b.innerHTML = '<span class="mis-n">Ceuta 2027 · ficción' + (P.hechas[m.id] ? ' · cumplida' : '') + '</span>' + esc(m.tit.replace('Ceuta 2027: ', '')) + '<small>' + esc(m.parte[0]) + '</small>';
        b.onclick = () => { if (alistando) return alJugar(MISIONES.findIndex(x => x.id === m.id)); Ifni2027.jugar(m.id); }; l.appendChild(b); });
    }
    if (window.IfniInstruccion) { const b = document.createElement('button'); b.className = 'mis camp'; b.type = 'button';
      b.innerHTML = '<span class="mis-n">Tres minutos' + (IfniInstruccion.hecha() ? ' · hecha' : '') + '</span>Instrucción<small>El sargento te enseña los mandos uno a uno: moverte, tirar, cubrirte, granadas, curas y órdenes a la escuadra.</small>';
      b.onclick = () => { if (alistando) return alJugar(MISIONES.findIndex(m => m.id === 'instruccion')); IfniInstruccion.jugar(); }; l.appendChild(b); }
    if (window.IfniUltima) { // modo sin fin
      const ab = IfniUltima.abierta(), b = document.createElement('button'); b.className = 'mis camp' + (ab ? '' : ' cerrada'); b.type = 'button';
      b.innerHTML = '<span class="mis-n">Modo extra' + (ab ? '' : ' · cerrado') + '</span>Última posición 2027<small>Ficción: oleadas sin fin contra tu puesto, con drones, carros, ametralladoras fijas, morteros y apoyo aéreo. ¿Cuántas aguantas?</small><small class="mejor">' + (ab ? 'Tu récord: ' + (P.ultima || 0) + ' oleadas' : 'Se abre al cumplir «' + esc(CAMPANAS[0].tit) + '»') + '</small>';
      b.onclick = () => { if (!ab) return toast('Primero cumple «' + CAMPANAS[0].tit + '»'); if (alistando) return alJugar(MISIONES.findIndex(m => m.id === 'ultima')); if (!ab) return toast('Primero cumple «' + CAMPANAS[0].tit + '»'); IfniUltima.jugar(); }; l.appendChild(b);
    }
  }

  // ---------- alistamiento: primera vez, crear el legionario y comprar arma ----------
  let alistando = false;
  function alistamiento() { alistando = true; tab('avatar'); }
  function bandaAlistamiento(nombre) {
    const pasos = {
      avatar: ['Alistamiento · paso 1 de 2', 'Crea tu legionario: apellido, físico, barba y cara. Lo que ganes en combate (medallas, tatuajes, heridas) se verá en él. Y dinos cuánto juegas a juegos de tiros (se cambia cuando quieras en Ajustes):', 'Siguiente: armería', () => tab('armeria')],
      armeria: ['Alistamiento · paso 2 de 2', 'Tienes ₧ ' + fmt(Progreso.P.pts) + ' de enganche. Compra tu arma (el subfusil Z-45 ya está a tu alcance) o guárdalas para más adelante.', '¡A filas!', () => { alistando = false; Progreso.P.alistado = true; Progreso.guardar(); tab('campana'); toast('¡Bienvenido a la Legión!'); Snd.voz('coro_legion', 1); if (window.IfniInstruccion && !IfniInstruccion.hecha() && !window.IFNI_PRUEBAS) IfniInstruccion.jugar(); }]
    };
    const p = pasos[nombre]; if (!p) return;
    const difs = nombre === 'avatar' && window.IfniDif ? '<span class="dif-al">' + [[0.6, 'Es mi primer juego de tiros'], [1, 'Juego de vez en cuando'], [1.5, 'Quiero que cueste']].map(x => '<button type="button" class="mini' + (IfniDif.get() === x[0] ? ' on' : '') + '" data-difal="' + x[0] + '">' + x[1] + '</button>').join('') + '</span>' : '';
    $('tab-' + nombre).insertAdjacentHTML('afterbegin', '<div class="alistamiento"><span><b>' + p[0] + '</b><small>' + p[1] + '</small>' + difs + '</span><button type="button" class="boton" id="bAlist">' + p[2] + '</button></div>');
    $('bAlist').onclick = e => { e.stopPropagation(); p[3](); };
    document.querySelectorAll('[data-difal]').forEach(b => b.onclick = e => { e.stopPropagation(); IfniDif.set(+b.dataset.difal); document.querySelectorAll('[data-difal]').forEach(x => x.classList.toggle('on', x === b)); toast({ 0.6: 'Dificultad: Recluta', 1: 'Dificultad: Legionario', 1.5: 'Dificultad: Veterano' }[b.dataset.difal]); });
  }

  // ---------- Mi legionario ----------
  function avatar() {
    const P = Progreso.P, A = Avatar.COSMETICOS, r = Progreso.rango(), R = Progreso.RANGOS;
    const nombres = { fisico: 'Físico', tocado: 'Tocado', camisa: 'Uniforme', barba: 'Barba', panuelo: 'Pañuelo' };
    let h = '<div class="avatar-grid"><div class="visor"><canvas id="avCanvas"></canvas><div class="fila visor-bt"><button type="button" class="mini" data-enf="cuerpo">Cuerpo</button><button type="button" class="mini" data-enf="cara">Cara</button></div></div><div class="av-opc">';
    h += '<label class="ajuste" for="avNombre">Apellido <input id="avNombre" maxlength="16" placeholder="Por ejemplo, Millán" value="' + esc(P.avatar.nombre) + '"></label>';
    h += '<div class="av-fila"><span>Piel</span>' + Avatar.PIEL.map((c, i) => '<button type="button" class="muestra' + (P.avatar.piel === i ? ' on' : '') + '" data-piel="' + i + '" style="background:#' + c.toString(16).padStart(6, '0') + '" aria-label="Tono ' + (i + 1) + '"></button>').join('') + '</div>';
    h += '<div class="av-fila"><span>Pelo</span>' + Avatar.PELO.map((c, i) => '<button type="button" class="muestra' + (P.avatar.pelo === i ? ' on' : '') + '" data-pelo="' + i + '" style="background:#' + c.toString(16).padStart(6, '0') + '" aria-label="Color ' + (i + 1) + '"></button>').join('') + '</div>';
    for (const cat in A) {
      h += '<div class="av-cat"><span>' + nombres[cat] + '</span><div class="chips">';
      for (const id in A[cat]) {
        const o = A[cat][id], tiene = P.cosmeticos[cat + ':' + id] || (!o.pts && !o.oro), puesto = (P.avatar[cat] || { fisico: 'cachas', barba: 'corta' }[cat]) === id, bloq = o.rango && r < o.rango;
        let etiqueta = o.nom;
        if (!tiene) etiqueta += bloq ? ' · ' + R[o.rango].nom : ' · ' + precio(o.pts || 0, o.oro || 0);
        h += '<button type="button" class="opc' + (puesto ? ' on' : '') + (o.oro && !tiene ? ' oro' : '') + '" data-cat="' + cat + '" data-id="' + id + '"' + (bloq && !tiene ? ' disabled' : '') + '>' + etiqueta + '</button>';
      }
      h += '</div></div>';
    }
    const her = Object.keys(Avatar.HERIDAS).filter(k => P.heridas[k]);
    h += '<div class="av-cat"><span>Heridas de guerra</span>' + (her.length ? '<ul class="heridas">' + her.map(k => '<li><b>' + Avatar.HERIDAS[k].nom + '</b> · ' + Avatar.HERIDAS[k].txt + '</li>').join('') + '</ul><label class="ajuste" for="avHer">Mostrar las heridas en mi legionario <input type="checkbox" id="avHer"' + (P.mostrarHeridas ? ' checked' : '') + '></label>' : '<p class="nota">Ninguna todavía. Quien sale de una misión con menos de 25 de salud, o vuelve al combate tras caer, puede quedar marcado: parche en el ojo, cicatriz o cabeza vendada.</p>') + '</div>';
    h += '<p class="nota">Las medallas que ganes aparecen como pasadores en el pecho y el tatuaje en el antebrazo izquierdo.</p></div></div>';
    const el = $('tab-avatar'); el.innerHTML = h;
    Avatar.montar($('avCanvas'));
    const refresca = () => { Progreso.guardar(); Avatar.actualizar(); };
    $('avNombre').oninput = e => { P.avatar.nombre = e.target.value.trim(); Progreso.guardar(); cabecera(); };
    $('avHer') && ($('avHer').onchange = e => { P.mostrarHeridas = e.target.checked; refresca(); });
    el.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
      if (d.enf) { Avatar.enfoque = d.enf; return; }
      if (d.piel) { P.avatar.piel = +d.piel; refresca(); avatar(); return; }
      if (d.pelo) { P.avatar.pelo = +d.pelo; refresca(); avatar(); return; }
      if (d.cat) {
        const o = A[d.cat][d.id], k = d.cat + ':' + d.id;
        if (!P.cosmeticos[k] && (o.pts || o.oro)) {
          const tenia = o.oro ? P.oro >= o.oro : P.pts >= o.pts;
          if (!(await conseguir(o.pts || 0, o.oro || 0, o.nom))) return;
          if (tenia && o.oro && !(await confirmar('Comprar con oro', o.nom + ' por ' + o.oro + ' de oro (' + eur(Progreso.euros(0, o.oro)) + ').', 'Comprar'))) return;
          if (!Progreso.gastar(o.pts || 0, o.oro || 0)) { toast('Te faltan pesetas'); return; }
          P.cosmeticos[k] = 1; toast('Comprado: ' + o.nom);
        }
        P.avatar[d.cat] = d.id; refresca(); avatar(); cabecera();
      }
    };
  }

  function barras(a) {
    const b = (n, v) => '<div class="st"><span>' + n + '</span><div class="barra"><i style="width:' + Math.min(100, v) + '%"></i></div></div>';
    return b('Daño', a.dmg / 1.2) + b('Cadencia', a.auto ? 100 - a.cad * 300 : 15) + b('Precisión', 100 - a.disp * 1300) + b('Cargador', a.carg * 3);
  }
  function armeria() {
    const P = Progreso.P, A = Progreso.ARMAS, T = Progreso.TATUAJES, R = Progreso.RANGOS, r = Progreso.rango();
    let h = '<h3>Armas</h3><p class="nota">Llevas dos armas: principal y secundaria (botón ARMA para cambiar). Se desbloquean al subir de empleo; con oro puedes adelantarte. La puesta a punto (tres niveles) mejora daño, precisión, cargador y recarga del arma que ya tienes.</p><div class="cartas">';
    for (const id in A) {
      const a = A[id], tiene = P.armas[id], eq = P.equipo.p === id ? 'Principal' : P.equipo.s === id ? 'Secundaria' : '';
      const sello = { z45: 'Recomendado', cetme: 'Prototipo 1958', fao: 'Potencia de fuego' }[id];
      h += '<div class="carta' + (eq ? ' eq' : '') + '"><div class="vitrina">' + Laminas.lamina(id, { mauser: '7,92 × 57 mm', z45: '9 mm Largo', naranjero: '9 mm Largo', fao: '7,92 × 57 mm', cetme: '7,92 × 40 mm', astra: '9 mm Largo', star: '9 mm Largo' }[id]) + (sello && !tiene ? '<span class="sello">' + sello + '</span>' : '') + '</div><b>' + esc(a.nom) + '</b><small>' + esc(a.desc) + '</small>' + barras(tiene ? Progreso.armaStats(id) : a) + '<div class="acc">';
      if (tiene) {
        const L = Progreso.nivelArma(id);
        h += eq ? '<span class="chip">' + eq + '</span>' : '';
        h += '<span class="chip">Puesta a punto ' + L + '/3</span>' + (L < 3 ? '<button type="button" class="mini" data-mej="' + id + '">Mejorar · ' + precio(Progreso.MEJORA_PTS[L], 0) + '</button>' : '');
        if (P.equipo.p !== id) h += '<button type="button" class="mini" data-eq="p" data-id="' + id + '">Principal</button>';
        if (P.equipo.s !== id && P.equipo.p !== id) h += '<button type="button" class="mini" data-eq="s" data-id="' + id + '">Secundaria</button>';
      } else {
        if (r >= a.rango) h += '<button type="button" class="mini" data-buy="' + id + '" data-pts="' + a.pts + '">' + precio(a.pts, 0) + '</button>';
        else h += '<span class="chip gris">Requiere ' + R[a.rango].nom + '</span>';
        h += '<button type="button" class="mini oro" data-buyoro="' + id + '" data-oro="' + a.oro + '">' + precio(0, a.oro) + '</button>';
      }
      h += '</div></div>';
    }
    const X = Progreso.EXTRAS, ex = P.extras || (P.extras = { bayoneta: 1 });
    h += '</div><h3>Granadas y arma blanca</h3><p class="nota">Las granadas se lanzan con el botón GRANADA. El botón CUCHILLO aparece cuando tienes a un enemigo a un paso.</p><div class="cartas">';
    for (const id in X) {
      const x = X[id], tiene = ex[id];
      h += '<div class="carta' + (tiene ? ' eq' : '') + '"><div class="vitrina">' + Laminas.lamina(id) + '</div><b>' + esc(x.nom) + '</b><small>' + esc(x.desc) + '</small><div class="acc">';
      if (tiene) h += '<span class="chip">En tu equipo</span>';
      else h += '<button type="button" class="mini" data-extra="' + id + '" data-pts="' + x.pts + '">' + precio(x.pts, 0) + '</button><button type="button" class="mini oro" data-extra="' + id + '" data-oro="' + x.oro + '">' + precio(0, x.oro) + '</button>';
      h += '</div></div>';
    }
    h += '</div><h3>Tatuajes</h3><p class="nota">Se ven en tu antebrazo mientras combates.</p><div class="cartas">';
    for (const id in T) {
      const t = T[id], tiene = P.tatuajes[id], eq = P.equipo.tat === id, bloq = t.rango && r < t.rango;
      h += '<div class="carta tat' + (eq ? ' eq' : '') + '"><canvas width="120" height="90" data-tat="' + id + '"></canvas><b>' + esc(t.nom) + '</b><div class="acc">';
      if (tiene) h += eq ? '<span class="chip">Puesto</span>' : '<button type="button" class="mini" data-tateq="' + id + '">Ponérmelo</button>';
      else if (bloq) h += '<span class="chip gris">Requiere ' + R[t.rango].nom + '</span>';
      else h += '<button type="button" class="mini' + (t.oro ? ' oro' : '') + '" data-tatbuy="' + id + '">' + precio(t.pts, t.oro) + '</button>';
      h += '</div></div>';
    }
    h += '</div>';
    const el = $('tab-armeria'); el.innerHTML = h;
    el.querySelectorAll('canvas[data-tat]').forEach(c => { const g = c.getContext('2d'); g.fillStyle = '#c8996f'; g.fillRect(0, 0, 120, 90); Progreso.dibujaTatuaje(c.dataset.tat, g, 60, 45, 1); });
    el.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if (d.eq) { if (d.eq === 'p') { if (P.equipo.s === d.id) P.equipo.s = P.equipo.p; P.equipo.p = d.id; } else P.equipo.s = d.id; Progreso.guardar(); armeria(); toast('Equipo actualizado'); }
      else if (d.buy) { if (await conseguir(+d.pts, 0, A[d.buy].nom) && Progreso.gastar(+d.pts, 0)) { P.armas[d.buy] = 1; if (!P.equipo.s) P.equipo.s = d.buy; Progreso.guardar(); toast('Comprado: ' + A[d.buy].nom); armeria(); } else toast('Te faltan pesetas'); }
      else if (d.buyoro) { const tenia = P.oro >= +d.oro; if (!(await conseguir(0, +d.oro, A[d.buyoro].nom))) return; if (!tenia || await confirmar('Comprar con oro', A[d.buyoro].nom + ' por ' + d.oro + ' de oro (' + eur(Progreso.euros(0, +d.oro)) + ').', 'Comprar')) { Progreso.gastar(0, +d.oro); P.armas[d.buyoro] = 1; if (!P.equipo.s) P.equipo.s = d.buyoro; Progreso.guardar(); toast('Comprado: ' + A[d.buyoro].nom); armeria(); } }
      else if (d.extra) { const x = Progreso.EXTRAS[d.extra], pts = +d.pts || 0, oro = +d.oro || 0; if (!(await conseguir(pts, oro, x.nom))) return; if (Progreso.gastar(pts, oro)) { (P.extras || (P.extras = { bayoneta: 1 }))[d.extra] = 1; Progreso.guardar(); toast('Comprado: ' + x.nom); armeria(); } else toast(oro ? 'Te falta oro' : 'Te faltan pesetas'); }
      else if (d.mej) { const L = Progreso.nivelArma(d.mej), pts = Progreso.MEJORA_PTS[L]; if (L < 3 && await conseguir(pts, 0, 'Puesta a punto de ' + A[d.mej].nom) && Progreso.gastar(pts, 0)) { (P.mejoras = P.mejoras || {})[d.mej] = L + 1; Progreso.guardar(); toast(A[d.mej].nom + ': puesta a punto ' + (L + 1) + '/3'); armeria(); } else if (L < 3) toast('Te faltan pesetas'); }
      else if (d.tateq) { P.equipo.tat = d.tateq; Progreso.guardar(); armeria(); }
      else if (d.tatbuy) { const t = T[d.tatbuy]; if (!(await conseguir(t.pts, t.oro, t.nom))) return; if (Progreso.gastar(t.pts, t.oro)) { P.tatuajes[d.tatbuy] = 1; P.equipo.tat = d.tatbuy; Progreso.guardar(); toast('Tatuaje: ' + t.nom); armeria(); } else toast('Te faltan pesetas'); }
      cabecera();
    };
  }

  function hoja() {
    const P = Progreso.P, R = Progreso.RANGOS, r = Progreso.rango(), M = Progreso.MEDALLAS, s = P.stats;
    let h = '<div class="dos"><div><h3>Escalafón</h3><ol class="escala">';
    R.forEach((x, i) => { h += '<li class="' + (i < r ? 'pasado' : i === r ? 'actual' : '') + '">' + Progreso.insignia(i, 24) + '<span><b>' + x.nom + '</b><small>' + fmt(x.xp) + ' pts · ' + x.ventaja + '</small></span></li>'; });
    h += '</ol></div><div><h3>Medallas</h3><div class="medallas">';
    for (const id in M) { const n = P.medallas[id] || 0; h += '<div class="med' + (n ? '' : ' no') + '">' + Progreso.medallaSVG(id) + '<span><b>' + M[id].nom + (n > 1 ? ' ×' + n : '') + '</b><small>' + M[id].req + ' · ₧ ' + M[id].pts + (M[id].oro ? ' · ◆ ' + M[id].oro : '') + '</small></span></div>'; }
    h += '</div><h3>Hoja de servicios</h3><dl class="datos">' +
      '<dt>Misiones cumplidas</dt><dd>' + s.misiones + '</dd><dt>Bajas propias</dt><dd>' + s.bajas + '</dd><dt>A la cabeza</dt><dd>' + s.cabezas + '</dd>' +
      '<dt>Puntería</dt><dd>' + (s.tiros ? Math.round(s.aciertos / s.tiros * 100) : 0) + ' %</dd><dt>Veces caído</dt><dd>' + s.caidas + '</dd></dl></div></div>';
    const EQ = Progreso.escuadra(), EM = Progreso.EMPLEOS_ESC;
    h += '<h3>Tu escuadra</h3><table class="tabla"><thead><tr><th>Legionario</th><th>Empleo</th><th>Misiones</th><th>Bajas</th></tr></thead><tbody>' + EQ.map(m => '<tr><td>' + esc(m.n) + '</td><td>' + EM[m.r].nom + '</td><td>' + m.mis + '</td><td>' + m.bajas + '</td></tr>').join('') + '</tbody></table>' +
      '<p class="nota">Los que sobreviven a una misión cumplida ganan veteranía: ascienden a las 3, 8 y 15 misiones y combaten mejor. Si uno cae, ocupa su puesto un recluta.' + (P.caidosEsc && P.caidosEsc.length ? ' <b>Caídos:</b> ' + P.caidosEsc.map(esc).join(', ') + '.' : '') + '</p>';
    $('tab-hoja').innerHTML = h;
  }

  function ranking() {
    const P = Progreso.P, glob = Progreso.Ranking.global();
    let h = '<h3>Ranking global</h3>';
    h += glob ? '<button type="button" class="boton" id="bGlobal">Ver ranking de Google Play Juegos</button>'
      : '<p class="parte">El ranking mundial de legionarios (puntos de servicio y medallas) funciona en la app de Android con Google Play Juegos. En el navegador solo se guardan tus marcas.</p>';
    h += '<h3>Tus marcas</h3><table class="tabla"><thead><tr><th>Misión</th><th>Estrellas</th><th>Mejor marca</th><th>En Veterano</th></tr></thead><tbody>';
    const MV = P.mejorVet || {}, ES = P.estrellas || {};
    MISIONES.forEach(m => { h += m.infinito ? '<tr><td>' + esc(m.tit) + '</td><td></td><td>' + (P[m.rec || 'ultima'] || 0) + ' oleadas</td><td></td></tr>' : '<tr><td>' + esc(m.tit) + '</td><td>' + '★'.repeat(ES[m.id] || 0) + '☆'.repeat(3 - (ES[m.id] || 0)) + '</td><td>' + (P.mejor[m.id] ? fmt(P.mejor[m.id]) : '—') + '</td><td>' + (MV[m.id] ? fmt(MV[m.id]) : '—') + '</td></tr>'; });
    const med = Object.values(P.medallas).reduce((a, b) => a + b, 0);
    h += '<tr class="total"><td>Puntos de servicio · ' + med + ' medallas</td><td></td><td>' + fmt(P.xp) + '</td><td></td></tr></tbody></table>';
    if (P.historial.length) { h += '<h3>Últimas misiones</h3><table class="tabla"><tbody>'; P.historial.slice(0, 8).forEach(x => { const m = MISIONES.find(y => y.id === x.m); h += '<tr><td>' + x.d + ' · ' + esc(m ? m.tit : x.m) + '</td><td>' + fmt(x.p) + '</td></tr>'; }); h += '</tbody></table>'; }
    $('tab-ranking').innerHTML = h;
    if (glob) $('bGlobal').onclick = () => Progreso.Ranking.abrirGlobal();
  }

  function tienda() {
    const P = Progreso.P, PR = Progreso.PRODUCTOS, quedan = Progreso.Anuncios.quedanHoy();
    let h = '<div class="cartas">';
    h += '<div class="carta destacada"><b>Vídeo de la Bandera</b><small>Mira un anuncio y gana 2 de oro. Quedan ' + quedan + ' hoy.</small><div class="acc"><button type="button" class="mini oro" id="bVideo"' + (quedan > 0 ? '' : ' disabled') + '>Ver vídeo · +2 ◆</button></div></div>';
    for (const id in PR) {
      const p = PR[id]; if (id === 'veterano' && P.veterano) continue; if (id === 'sin_anuncios' && P.sinAnuncios) continue;
      h += '<div class="carta' + (id === 'veterano' ? ' destacada' : '') + '"><b>' + p.nom + (p.etiqueta ? ' <span class="chip">' + p.etiqueta + '</span>' : '') + '</b><small>' + (p.desc || (p.pts ? 'Pesetas para armas, uniformes y tatuajes.' : 'Oro para objetos exclusivos y acceso anticipado a las armas.')) + '</small><div class="acc"><button type="button" class="mini" data-prod="' + id + '">' + p.precio + '</button></div></div>';
    }
    h += '</div>' + (Nativo.pagos ? '<p><button type="button" class="mini" id="bRestaurar">Restaurar compras</button></p>' : '') + '<p class="nota">Las pesetas y el oro son las monedas del juego: se ganan jugando y también se pueden comprar. Todo se paga en euros a través de Google Play, IVA incluido. Junto a cada precio de la armería verás su equivalente en euros.</p><p class="nota">Todo lo que se compra con oro también se puede conseguir jugando: con pesetas, subiendo de empleo y con las medallas.</p>';
    const el = $('tab-tienda'); el.innerHTML = h;
    $('bVideo') && ($('bVideo').onclick = async () => { if (await Progreso.Anuncios.recompensado()) { P.oro += 2; Progreso.guardar(); toast('+2 de oro'); tienda(); cabecera(); } });
    $('bRestaurar') && ($('bRestaurar').onclick = async () => { await Nativo.restaurar(); toast('Compras restauradas'); tienda(); cabecera(); });
    el.querySelectorAll('[data-prod]').forEach(b => b.onclick = async () => { if (await Progreso.comprar(b.dataset.prod)) { toast('Compra entregada'); tienda(); cabecera(); } });
  }

  // pantalla de fin de misión con desglose, medallas y ascenso
  function fin(res, ok, onDoblar) {
    const R = Progreso.RANGOS;
    let h = '<table class="tabla">';
    res.lineas.forEach(l => { h += '<tr><td>' + l[0] + '</td><td>' + l[1] + '</td><td>' + fmt(l[2]) + '</td></tr>'; });
    h += '<tr class="total"><td>Total' + (res.mult !== 1 ? ' (× ' + res.mult + ' dificultad)' : '') + (ok ? '' : ' (× 0,3 misión fallida)') + '</td><td></td><td>' + fmt(res.puntos) + '</td></tr></table>';
    h += '<p class="botin">₧ +' + fmt(res.pts) + (res.oro ? ' &nbsp; ◆ +' + res.oro : '') + '</p>';
    if (res.medallas.length) h += '<div class="medallas">' + res.medallas.map(id => '<div class="med">' + Progreso.medallaSVG(id) + '<span><b>' + Progreso.MEDALLAS[id].nom + '</b><small>Concedida</small></span></div>').join('') + '</div>';
    if (res.herida) h += '<div class="ascenso herida"><span><b>Herida de guerra: ' + Avatar.HERIDAS[res.herida].nom + '</b><small>' + Avatar.HERIDAS[res.herida].txt + ' Se verá en tu legionario (puedes ocultarla en «Mi legionario»).</small></span></div>';
    if (res.rangoNuevo > res.rangoAntes) h += '<div class="ascenso">' + Progreso.insignia(res.rangoNuevo, 40) + '<span><b>¡Ascenso a ' + R[res.rangoNuevo].nom + '!</b><small>' + R[res.rangoNuevo].ventaja + '</small></span></div>';
    $('fRes').innerHTML = h;
    const b = $('bDoblar'); b.hidden = !(res.pts > 0 && Progreso.Anuncios.quedanHoy() > 0); b.disabled = false;
    b.textContent = 'Doblar pesetas viendo un vídeo (+' + fmt(res.pts) + ')';
    b.onclick = async () => { b.disabled = true; if (await Progreso.Anuncios.recompensado()) { Progreso.P.pts += res.pts; Progreso.guardar(); b.textContent = 'Pesetas dobladas'; onDoblar && onDoblar(); } else b.disabled = false; };
  }

  // ---------- portada: bandera de España ondeando y distintivo del juego (dos fusiles cruzados, dibujo propio) ----------
  let nEmb = 0;
  function emblema(tam) {
    const id = 'emb' + (nEmb++);
    return '<svg width="' + tam + '" height="' + Math.round(tam * 1.15) + '" viewBox="0 0 200 230" role="img" aria-label="Dos fusiles cruzados"><defs>' +
      '<g id="' + id + 'r"><path d="M100 14 L103.5 50 L96.5 50 Z"/><rect x="97.5" y="48" width="5" height="62"/><rect x="95" y="78" width="10" height="72" rx="3"/><path d="M95 146 L105 146 L113 207 L92 214 Z"/><circle cx="108.5" cy="141" r="4"/></g>' +
      '<g id="' + id + 'f"><use href="#' + id + 'r" transform="rotate(38 100 120)"/><use href="#' + id + 'r" transform="rotate(-38 100 120)"/></g></defs>' +
      '<use href="#' + id + 'f" fill="#241307" stroke="#241307" stroke-width="10" stroke-linejoin="round"/><use href="#' + id + 'f" fill="#e8b923"/></svg>';
  }
  function portada(alEntrar) {
    $('pEmblema').innerHTML = emblema(150);
    $('mEmblema').innerHTML = emblema(46);
    const cv = $('bandera'), g = cv.getContext('2d'); let t = 0;
    const tono = (rgb, k) => 'rgb(' + rgb.map(v => Math.max(0, Math.min(255, Math.round(v * k)))).join(',') + ')';
    (function dib() {
      if ($('portada').hidden) return;
      requestAnimationFrame(dib); t += 0.016;
      const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      const fw = Math.min(w * 0.82, h * 1.1), fh = fw * 2 / 3, x0 = (w - fw) / 2 + 6, y0 = (h - fh) / 2;
      g.fillStyle = '#4a3b2a'; g.fillRect(x0 - 7, y0 - 14, 6, fh + h * 0.3); g.fillStyle = '#c9a227'; g.beginPath(); g.arc(x0 - 4, y0 - 16, 6, 0, 6.3); g.fill();
      for (let i = 0; i < fw; i += 2) {
        const k = i / fw, fase = k * 7.5 - t * 3.2, off = Math.sin(fase) * fh * 0.06 * k, luz = 1 + Math.cos(fase) * 0.2 * k;
        g.fillStyle = tono([198, 11, 30], luz); g.fillRect(x0 + i, y0 + off, 2.6, fh / 4);
        g.fillStyle = tono([255, 196, 0], luz); g.fillRect(x0 + i, y0 + off + fh / 4, 2.6, fh / 2);
        g.fillStyle = tono([198, 11, 30], luz); g.fillRect(x0 + i, y0 + off + fh * 3 / 4, 2.6, fh / 4);
      }
    })();
    $('portada').onclick = () => {
      Snd.init(); Snd.corneta('diana');
      setTimeout(() => Snd.voz('viva_legion', 1), 1900);
      setTimeout(() => Snd.voz('coro_viva', 1), 3100);
      $('portada').hidden = true; alEntrar && alEntrar();
      if (!Progreso.P.alistado) Humanos.cargar().then(() => alistamiento());
    };
  }

  function init(fJugar) {
    alJugar = fJugar;
    document.querySelectorAll('.pestanas button[data-tab]').forEach(b => b.onclick = () => tab(b.dataset.tab));
  }
  return { precio, conseguir, init, tab, cabecera, confirmar, toast, fin, fmt, portada, emblema };
})();
