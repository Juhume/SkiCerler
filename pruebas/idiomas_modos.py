"""Las pantallas de los demás modos que recorre `idiomas.py`.

Montaña libre, Jornada, Explorar, Travesía, Mi temporada, Mis marcas, la clasificación y el
vestuario, en el modo compatible y con la imagen parada. Cada guion abre sus
pantallas dentro de la página y devuelve lo que se lee en cada una: `look`
da los textos y etiquetas visibles de una zona, `said` lo que se dice de
pasada y `drawn` lo que se escribe en un lienzo. No se lanza por separado.
"""

# Lo común a todos: esperar a que algo se cumpla, recoger lo que se dice y
# reconocer una frase aunque cambien sus cifras.
HELPERS = """() => {
  window.until = async (ready, what) => {
    for (let i = 0; i < 2400; i++) {
      if (ready()) return;
      await new Promise((go) => setTimeout(go, 50));
    }
    throw Error('No llega: ' + what);
  };
  window.heard = (act) => ((said.length = 0), act(), [...said]);
  window.written = (act) => ((drawn.length = 0), act(), [...drawn]);
  window.words = (sel) => document.querySelector(sel).innerText.replace(/\\s+/g, ' ').trim();
  window.shapes = (list) => [...new Set(list.map((s) => s.replace(/[\\d.,:]+/g, '#')))].sort();
  window.label = (sel) => document.querySelector(sel).getAttribute('aria-label');
}"""

MOUNTAIN = """async () => {
  const a = cerler, m = a.mountain, out = {};
  const side = () => look('#dialog', '#openStop');
  a.action('mountain');
  out['mapa preparando'] = look('#dialog');
  await until(() => m.course, 'la nieve de Montaña libre');
  out['mapa'] = side();
  out['mapa con ruta'] = (a.action('mountainValley'), side());
  a.action('mountainValley');
  a.action('mountainNorth');
  out['mapa con el norte arriba'] = [...written(() => m.refresh()), label('#atlas')];
  a.action('mountainPanorama');
  out['mapa en una base'] = (m.select('molino'), side());
  a.action('mountainZoom');
  out['mapa en una base de cerca'] = side();
  m.select('pista-labert');
  out['mapa en una pista'] = side();
  out['rótulos del mapa'] = written(() => m.refresh());
  a.action('mountainZoom');
  out['mapa en una pista de lejos'] = side();
  a.action('mountainSlope');
  out['mapa en su pala'] = side();
  // Una pista de cada color y de cada precisión del trazado.
  const kinds = new Map(m.trails.map((t) => [[t.level, t.status, !!t.shared?.length].join(), t.key]));
  out['mapa por pistas'] = [...kinds.values()].flatMap((key) => (m.select('pista-' + key),
    ['#atlasInfo', '#atlasHint'].map(words)));
  // Un punto en pista, otro fuera y otro sin nieve cargada.
  const [x, z] = m.byKey.get('labert').line[8];
  out['mapa en un punto'] = [[x, z], [-3400, 2900], [-1236, 2467]].map(([x, z]) => (m.pick(x, z), words('#atlasInfo')));
  m.select('pista-labert');
  a.action('mountainProfile');
  out['perfil del tramo'] = look('#dialog');
  const range = document.querySelector('#sectionDistance'), reads = [];
  for (const span of ['10', '50']) {
    document.querySelector('#dialog button[value="' + span + '"]').click();
    for (let d = 0; d <= +range.max; d += 15) {
      range.value = d;
      range.dispatchEvent(new Event('input'));
      reads.push(words('#sectionMeasure'), words('#sectionBounds'), range.getAttribute('aria-valuetext'));
    }
  }
  out['lecturas del tramo'] = shapes(reads);
  document.querySelector('#sectionChoose').click();
  out['mapa en un tramo'] = side();
  m.point = m.fromTrail(m.byKey.get('labert'), true, { where: 0, span: 10 });
  m.refresh();
  out['mapa en el primer tramo'] = words('#atlasHint');
  m.failed = true;
  m.refresh();
  out['mapa sin terreno'] = side();
  m.failed = false;
  // La salida bloqueada y la bajada: el marcador en la base, al alejarse y con mando.
  m.select('molino');
  const spawn = m.spawn;
  m.spawn = () => null;
  a.action('mountainGo');
  out['salida bloqueada'] = words('#atlasInfo');
  m.spawn = spawn;
  a.action('mountainGo');
  const s = a.run, hud = () => ((m.nextHud = 0), m.hud(), look('#mountainHUD'));
  const go = (x, z, speed = 0) => {
    Object.assign(s, { x, z, speed });
    s.p = m.course.locate(x, z, s.p);
  };
  out['marcador en la base'] = hud();
  const pad = Object.getOwnPropertyDescriptor(a.input, 'active');
  Object.defineProperty(a.input, 'active', { value: true, writable: true, configurable: true });
  out['marcador con mando'] = hud();
  if (pad) Object.defineProperty(a.input, 'active', pad);
  else delete a.input.active;
  s.speed = 9;
  out['marcador sin frenar'] = hud();
  out['subir sin frenar'] = heard(() => m.board());
  s.meters = 1240;
  go(x, z);
  out['marcador en la pista'] = hud();
  out['subir de lejos'] = heard(() => m.board());
  go(-3400, 2900);
  out['marcador fuera de pista'] = hud();
  a.action('mountain');
  out['mapa en marcha'] = look('#dialog', '#openStop option:not([value=here])');
  a.action('dismiss');
  // Un remonte nuevo se anuncia al llegar arriba.
  a.day.selected = m.network.lifts[0];
  a.day.tour.begin(0);
  out['remonte estrenado'] = heard(() => m.arrive(true));
  // La bajada al valle: sus pasos, la flecha, la llegada y la postal.
  a.action('mountain');
  m.select('pico');
  a.action('mountainValley');
  out['mapa hacia el valle'] = side();
  a.action('mountainGo');
  Object.assign(a.run, { clock: 0 });
  out['marcador hacia el valle'] = look('#mountainHUD');
  m.nextHud = 0;
  m.hud();
  out['flecha del valle'] = [words('#liftBearing')];
  const line = m.route.line.at(-1);
  Object.assign(a.run, { x: 3000, z: -2000 });
  m.nextHud = 0;
  m.hud();
  out['flecha del valle'].push(words('#liftBearing'));
  a.action('mountain');
  out['mapa con la ruta en marcha'] = side();
  a.action('mountainValley');
  out['mapa sin la ruta en marcha'] = side();
  a.action('mountainValley');
  a.action('mountainGo');
  out['pasos del valle'] = heard(() => {
    const run = a.run, { stops } = m.route;
    stops.forEach((p, i) => {
      Object.assign(run, { x: p.x, z: p.z, y: 2300 - 170 * i, meters: 1700 * (i + 1), clock: 95 * (i + 1), maxSpeed: 18.2 });
      run.itinerary.count = i + 1;
      m.reached(p.name);
    });
    run.recovered = 2;
    m.reached('El Molino');
  });
  a.action('mountain');
  out['mapa con la ruta hecha'] = side();
  out['postal del valle'] = written(() => a.action('mountainCard'));
  out['hoja de la postal del valle'] = look('#dialog');
  for (const recovered of [1, 0]) {
    m.card.recovered = recovered;
    a.dialog.back();
    out['postal del valle'].push(...written(() => a.action('mountainCard')).filter((s) => /5\\/5/.test(s)));
  }
  const file = [];
  HTMLAnchorElement.prototype.click = function () { file.push(this.download); };
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(['x'])); };
  a.action('mountainSave');
  HTMLCanvasElement.prototype.toBlob = function (done) { done(null); };
  out['guardar la postal'] = [...heard(() => a.action('mountainSave')), ...file];
  return out;
}"""

DAY = """async () => {
  const a = cerler, d = a.day, out = {};
  const hub = () => look('#day');
  a.action('day');
  out['jornada'] = hub();
  out['jornada en Ampriu'] = (d.fresh('ampriu'), hub());
  a.touch = true;
  a.mode = 'libre';
  a.surface = 'dura';
  d.settings();
  out['jornada sin ayudas'] = words('#daySettings');
  a.mode = 'guia';
  a.surface = 'pista';
  a.touch = false;
  d.fresh('molino');
  a.action('dayGo');
  d.ride.view(d);
  const chair = () => look('#dayChair');
  out['telesilla'] = chair();
  a.action('chairCamera');
  a.action('chairPause');
  out['telesilla a bordo y en pausa'] = chair();
  a.action('chairEnd');
  out['llegada en telesilla'] = hub();
  a.showTurns = false;
  d.settings();
  out['llegada en telesilla sin reto'] = words('#dayArrival');
  a.showTurns = true;
  // Una salida que no carga y su reintento.
  const route = d.options.find((r) => !r.lift);
  d.select(route);
  out['jornada en una pista'] = hub();
  const warm = d.depot.warm;
  d.depot.warm = () => Promise.reject(Error('sin red'));
  said.length = 0;
  await d.go();
  out['bajada sin nieve'] = [...said, words('#dayGo')];
  d.depot.warm = warm;
  d.depot.clear();
  const going = d.go();
  out['bajada preparándose'] = words('#dayGo');
  await going;
  a.count = -1;
  const step = () => a.run.advance(1 / 120, { tuck: true, brake: false, jump: false, steer: 0, digital: true });
  d.nextHUD = -1;
  a.updateRide(0);
  d.hud();
  out['marcador de la jornada'] = look('#dayHUD');
  const finish = () => {
    for (let i = 0; i < 120 * 400 && !a.run.completed; i++) step();
    if (a.view !== 'day') d.finish();
  };
  finish();
  out['llegada en una pista'] = hub();
  out['sello de la jornada'] = words('#dayStamp');
  // Una pista con cruce, con teclado, con el dedo y con mando.
  d.select(d.options.find((r) => r.forks?.length));
  await d.go();
  a.count = -1;
  for (let i = 0; i < 120 * 200 && !a.run.approaching && !a.run.completed; i++) step();
  a.updateRide(0);
  out['cruce por mandos'] = [];
  for (const [touch, active] of [[true, false], [false, true], [false, false]]) {
    a.touch = touch;
    const pad = Object.getOwnPropertyDescriptor(a.input, 'active');
    Object.defineProperty(a.input, 'active', { value: active, writable: true, configurable: true });
    d.nextHUD = -1;
    d.lastFork = null;
    d.hud();
    out['cruce por mandos'].push(words('#forkDistance'));
    if (pad) Object.defineProperty(a.input, 'active', pad);
    else delete a.input.active;
  }
  out['cruce'] = look('#dayHUD');
  a.action('pause');
  out['pausa de la jornada'] = look('#dialog');
  a.dialog.hide();
  finish();
  // Una jornada con de todo: virajes, series, subidas y vuelta a la base.
  const ride = (key, more = {}) => {
    const r = d.network.byKey.get(key);
    if (!d.log.add(r.lift ? { key } : { key, meters: r.distance, drop: 310, seconds: 180, maxSpeed: 17, turns: 9, bestTurns: 4, ...more }))
      throw Error('No encaja ' + key);
  };
  for (const n of [1, 2]) {
    const next = d.network.exits(d.log.stop);
    ride((n === 1 ? next.find((r) => r.lift) ?? next[0] : next.find((r) => !r.lift) ?? next[0]).key);
  }
  d.hub();
  out['jornada con virajes'] = hub();
  a.action('dayLog');
  document.querySelectorAll('#dialog details').forEach((x) => (x.open = true));
  out['mi jornada'] = look('#dialog');
  out['zonas de mi jornada'] = [...document.querySelectorAll('#dayZones li')].map((li) => li.getAttribute('aria-label'));
  out['postal de la jornada'] = written(() => a.action('dayCard'));
  out['hoja de la postal'] = look('#dialog');
  const file = [];
  HTMLAnchorElement.prototype.click = function () { file.push(this.download); };
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(['x'])); };
  a.action('dayDownload');
  out['guardar la postal de la jornada'] = file;
  a.dialog.hide();
  a.action('dayConfirm');
  out['terminar la jornada'] = look('#dialog');
  a.dialog.hide();
  a.action('daySettings');
  document.querySelectorAll('#dialog details').forEach((x) => (x.open = true));
  out['ajustes de la jornada'] = look('#dialog');
  a.dialog.hide();
  out['rótulos del plano'] = written(() => a.action('dayMap'));
  out['plano de la jornada'] = look('#dialog');
  const home = document.querySelector('#wayHome');
  if (home) {
    home.open = true;
    home.ontoggle();
    out['vuelta a la base'] = look('#dialog');
    a.action('dayGuide');
    out['jornada de vuelta'] = hub();
    a.action('dayMap');
    out['dejar la vuelta'] = document.querySelector('[data-action=dayGuide]').textContent;
    a.dialog.hide();
  }
  // La primera bajada, en singular, y la que no se puede guardar.
  d.save = () => false;
  out['jornada sin guardar'] = heard(() => d.fresh('molino'));
  ride(d.network.exits('molino')[0].key);
  ride(d.network.exits(d.log.stop).find((r) => !r.lift).key, { turns: 0, bestTurns: 0 });
  d.hub();
  out['una sola bajada'] = [words('#dayLog'), words('#dayArrival')];
  a.action('dayLog');
  out['mi jornada corta'] = look('#dialog');
  out['postal corta'] = written(() => a.action('dayCard'));
  a.dialog.hide();
  a.home();
  out['botón de la jornada'] = document.querySelector('#dayBtn').title;
  return out;
}"""

EXPLORE = """async () => {
  const a = cerler, out = {};
  a.action('explore');
  out['explorar'] = look('#explore', '#placeList, #profPanel, #layers');
  out['mandos de explorar'] = [...document.querySelectorAll('#explore [aria-label], #explore [title]')]
    .filter((el) => !el.closest('#observer')).flatMap((el) => [el.getAttribute('aria-label'), el.title]).filter(Boolean);
  a.action('places');
  out['lugares'] = look('#placeList');
  a.action('places');
  a.action('layers');
  document.querySelector('#paths').click();
  document.querySelector('[data-style="2"]').click();
  out['capas'] = look('#layers');
  a.action('layers');
  // El nombre del sitio en cada forma de llegar.
  const place = () => words('#placeBtn');
  out['nombres de sitio'] = a.points.map((_, i) => (a.goto(i), place()));
  a.day.tour.begin(0);
  a.day.tour.arrival(a);
  out['nombres de sitio'].push(place());
  // Perfiles: un descenso de cada tipo, un remonte, un enlace y un tramo corto.
  a.action('profiles');
  out['perfiles'] = look('#profPanel');
  const kinds = new Map();
  for (const [id, p] of a.profiles.items) {
    const data = p.profile ?? a.data.profiles[p.id];
    if (data) kinds.set([!!p.key, p.lift, p.level, p.type, p.status, !!p.shared?.length, p.interpolated, data.peak === null].join(), id);
  }
  out['perfiles por tipo'] = [...kinds.values()].flatMap((id) => {
    a.profiles.show(id);
    return ['#trackKind', '#steepest'].map(words).concat(document.querySelector('#steepest').title);
  });
  a.profiles.update(0.4);
  out['lectura del perfil'] = [words('#profileRead'), document.querySelector('#profileRange').getAttribute('aria-valuetext'), place()];
  a.action('hideProfile');
  out['avisos de explorar'] = heard(() => {
    for (const touch of [false, true]) {
      a.touch = touch;
      a.setMode('walk');
      a.setMode('fly');
    }
    a.touch = false;
  });
  a.setMode('walk');
  out['a pie'] = look('#dock');
  a.read({ x: 640, y: 300 }, true);
  out['lectura del terreno'] = [words('#sampleLabel')];
  a.setMode('orbit');
  a.goto(0);
  a.rig.motion = null;
  a.read({ x: 640, y: 420 }, true);
  out['lectura del terreno'].push(words('#sampleLabel'));
  // Seguir a un esquiador y subir en telesilla, cada uno con sus mandos.
  a.action('watch');
  out['seguir a un esquiador'] = look('#observer');
  a.action('watchToggle');
  out['seguir en marcha'] = look('#observer');
  a.action('watchBack');
  a.action('tour');
  a.watch.pause(true);
  document.querySelector('#observerArrival').hidden = false;
  out['subir en telesilla'] = look('#observer');
  a.action('watchPlay');
  out['subir a bordo'] = look('#observer');
  out['llegadas en telesilla'] = a.watch.ride.lines.map(() => (a.action('watchNext'), words('#observerArrival')));
  a.action('watchBack');
  return out;
}"""

JOURNEY = """async () => {
  const a = cerler, j = a.journey, out = {};
  a.action('cine');
  await until(() => !j.pending, 'la Travesía');
  if (j.failure) throw Error(words('#cineWait'));
  const ui = (skip) => look('#cinema', skip);
  out['travesía'] = ui();
  a.action('options');
  out['ajustes de la travesía'] = look('#cineOptions');
  a.action('close');
  a.action('list');
  out['itinerario'] = look('#cineIndex');
  a.action('close');
  const q = (id) => document.querySelector(id);
  const take = [];
  const state = () => take.push(words('#cineTake'), q('#cineTake').title, label('#cineTake'));
  out['tomar el control'] = heard(() => {
    j.hold = 2;
    j.ui.transport();
    state();
    j.hold = 0;
  });
  j.control();
  state();
  take.push(words('#cineHint'));
  j.control();
  take.push(words('#cineHint'));
  j.event('recover');
  take.push(words('#cineHint'));
  out['tomar el control'] = take;
  out['cámaras de la travesía'] = [0, 1, 2].flatMap(() => (a.action('camera'), [words('#cineView'), label('#cineView')]));
  j.pause(true);
  out['travesía en pausa'] = [q('#cinePause').title, label('#cinePause')];
  j.pause(false);
  out['luces de la travesía'] = [0, 1, 2, 3, 4].flatMap(() => (a.action('light'), [words('#cineSky'), q('#cineSky').title]));
  // La música, con el reproductor sustituido.
  window.Audio = class { play() { return window.mute ? Promise.reject(Error('no')) : Promise.resolve(); } pause() {} get paused() { return true; } };
  out['música'] = [];
  a.action('music');
  out['música'].push(words('#cineHint'));
  a.action('music');
  out['música'].push(words('#cineHint'));
  window.mute = true;
  a.action('music');
  await new Promise((go) => setTimeout(go, 50));
  out['música'].push(words('#cineHint'));
  // Un telesilla, con sus dos duraciones, y un tramo que no carga.
  const lift = j.route.legs.findIndex((l) => l.route.lift);
  j.reduced = false;
  a.action('camera');
  await j.go(lift);
  j.director.change('cine');
  j.ui.transport();
  j.liftStep(0);
  j.ui.nextUpdate = 0;
  j.ui.update(performance.now() + 1e6);
  out['travesía en telesilla'] = ui();
  a.action('climb');
  out['remonte completo'] = [words('#cineClimb'), q('#cineClimb').title];
  j.ui.preview(4000);
  out['posición en la travesía'] = [words('#cineSeekTip'), q('#cineSeek').getAttribute('aria-valuetext')];
  j.ui.loading(j.route.legs[2]);
  await until(() => !q('#cineWait').hidden, 'el aviso de carga');
  out['travesía cargando'] = words('#cineWait');
  const warm = j.depot.warm;
  j.network.current = null;
  const say = cerlerTextos[document.documentElement.lang];
  j.depot.warm = () => Promise.reject(Error(say['nieve.falloJornada']));
  await j.go(0);
  out['travesía sin nieve'] = look('#cineWait');
  j.depot.warm = () => Promise.resolve(null);
  await j.go(0);
  out['travesía sin pista'] = words('#cineWait');
  j.depot.warm = warm;
  // La foto del tramo y su nombre de archivo.
  const file = [];
  HTMLAnchorElement.prototype.click = function () { file.push(this.download); };
  HTMLCanvasElement.prototype.toBlob = function (done) { done(new Blob(['x'])); };
  await j.go(0);
  if (j.pending || j.failure) throw Error('El tramo no se recupera');
  j.skiStep(0, performance.now());
  a.action('photo');
  out['foto de la travesía'] = file;
  return out;
}"""

SEASON = """async () => {
  const a = cerler, s = a.season, d = a.dialog, out = {};
  const sheet = (skip) => look('#dialog', skip);
  a.action('season');
  out['mi temporada'] = sheet();
  Object.assign(s.skills, { arista: 30, bruma: 2, orbita: 2 });
  s.clean = true;
  s.linked = 2;
  a.kit = { ...a.kit, skis: 'bruma' };
  d.back();
  d.hide();
  a.action('season');
  out['mi temporada avanzada'] = sheet();
  document.querySelector('[data-skill="ritmo"]').click();
  a.setKit({ ...a.kit, skis: 'ritmo' });
  d.wardrobe.leave();
  await until(() => d.opened === 'season', 'volver a Mi temporada');
  out['mi temporada con otros esquís'] = [...document.querySelectorAll('[data-skill]')].flatMap((b) => [
    b.getAttribute('aria-label'), b.querySelector('.sBrand').textContent]);
  s.done.add('labert').add(s.lifts[0].key);
  document.querySelector('[data-sview="map"]').click();
  out['mi mapa'] = sheet();
  const pick = () => words('#seasonPick');
  const kinds = new Map(s.routes.map((t) => [[t.level, t.status, !!t.shared?.length].join(), t.key]));
  out['selección en mi mapa'] = [...kinds.values(), ...s.lifts.map((t) => t.key)].map((key) => {
    document.querySelector('[data-show-trail="' + key + '"]').click();
    return pick();
  });
  out['rótulos de mi mapa'] = written(() => d.seasonView?.paint?.() ?? document.querySelector('[data-show-trail="labert"]').click());
  const find = document.querySelector('#seasonFind');
  const search = (text) => {
    find.value = text;
    find.oninput();
    return words('#seasonList');
  };
  out['buscar en mi mapa'] = [search('zzz'), search('cog').length > 3 ? '✓' : ''];
  d.hide();
  // Las novedades de una bajada: un par dominado, un reto y una pista.
  const step = (goal) => {
    a.freeSki = true;
    a.play(true);
    const run = a.run, w = run.season;
    w.hasControl = true;
    return run;
  };
  out['títulos de los retos'] = s.goals.map((g) => g.title);
  step();
  a.freeSki = false;
  a.home();
  // Mis marcas: sin tiempo, con él, con los de físicas anteriores y sin reloj.
  a.action('records');
  out['marcas sin tiempo'] = sheet();
  d.hide();
  const key = (table) => 'cerler.v1.' + table + [a.course.def.slug, a.mode, a.surface].join('.');
  const keep = (table, time) => localStorage.setItem(key(table), JSON.stringify({ time }));
  keep('ski5.', 24.5);
  a.action('records');
  out['marcas con una física anterior'] = sheet();
  d.hide();
  keep('ski4.', 25.5);
  keep('ski3.', 26.5);
  keep('ski2.', 27.5);
  localStorage.setItem('cerler.v1.' + a.course.def.slug + '.' + a.mode, JSON.stringify({ time: 28.5 }));
  a.action('records');
  out['marcas con todas las físicas'] = sheet();
  d.hide();
  a.play(true);
  a.count = -1;
  for (let i = 0; i < 120 * 90 && !a.run.completed; i++)
    a.run.advance(1 / 120, { tuck: true, brake: false, jump: false, steer: 0, digital: true });
  a.home();
  a.turnBests.set('virajes.' + [a.course.def.slug, a.mode, a.surface].join('.'), 4);
  a.freeSki = true;
  a.action('records');
  document.querySelectorAll('#dialog details').forEach((x) => (x.open = true));
  out['marcas con tiempo y serie'] = sheet();
  d.hide();
  return out;
}"""

WARDROBE = """async () => {
  const a = cerler, d = a.dialog, out = {};
  a.action('wardrobe');
  const w = d.wardrobe;
  out['vestuario'] = look('#dialog');
  const mark = () => words('.wMark') + ' · ' + label('#kitPreview');
  const state = () => words('.wBottom');
  const press = (sel) => w.click(w.find(sel));
  for (const piece of ['all', 'jacket', 'pants', 'helmet', 'glasses', 'gloves', 'skis', 'boots', 'poles']) {
    w.select(piece);
    const rack = [...document.querySelectorAll('#dialog [data-design]')];
    out['vestuario ' + piece] = [
      ...document.querySelectorAll('#dialog .wEra'), ...document.querySelectorAll('#dialog .wPose button'),
    ].map((el) => el.textContent).concat(
      rack.flatMap((b) => [b.innerText.replace(/\\s+/g, ' '), b.getAttribute('aria-label'), b.title].filter(Boolean)),
      rack.flatMap((b) => (w.click(b), [mark(), state()]))
    );
  }
  w.select('jacket');
  press('[data-ward=bib]');
  w.select('jacket');
  w.view('bib');
  out['peto'] = [mark(), ...[...document.querySelectorAll('#dialog .wPose button')].map((b) => b.textContent)];
  w.select('boots');
  w.click(w.find('[data-design="arista"]'));
  w.view('closure');
  const latch = () => [words('[data-ward=latch]'), label('[data-ward=latch]'), words('#wHelp'), mark()];
  out['cierres'] = latch();
  press('[data-ward=latch]');
  out['cierres'].push(...latch());
  press('[data-ward=zoom]');
  out['cierres'].push(label('[data-ward=zoom]'));
  w.select('gloves');
  w.view('grip');
  out['agarre'] = [mark()];
  w.select('skis');
  w.click(w.find('[data-design="umbra"]'));
  out['esquís'] = look('#dialog');
  press('[data-ward=compare]');
  document.querySelectorAll('.wTest details').forEach((x) => (x.open = true));
  out['comparar esquís'] = look('#dialog');
  press('[data-sample=dura]');
  out['comparar en dura'] = look('.wTest');
  press('[data-ward=compare]');
  // Lo que se dice al equiparse: guardado, sólo puesto y con esquís en espera.
  out['equiparse'] = heard(() => press('[data-ward=save]'));
  a.action('wardrobe');
  const real = a.setKit;
  a.setKit = (kit) => (real.call(a, kit), false);
  out['equiparse'].push(...heard(() => d.wardrobe.click(d.wardrobe.find('[data-ward=save]'))));
  a.setKit = real;
  a.freeSki = false;
  a.play(true);
  a.action('pause');
  a.action('wardrobe');
  d.wardrobe.select('skis');
  d.wardrobe.click(d.wardrobe.find('[data-design="duna"]'));
  out['equiparse'].push(...heard(() => d.wardrobe.click(d.wardrobe.find('[data-ward=save]'))));
  d.hide();
  // Lo que el juego escribe sobre la nieve al saltar y en la última puerta.
  const s = a.run, sports = a.sports;
  sports.run = s;
  a.count = -1;
  const jump = (state) => {
    Object.assign(s, { airborne: false, charge: 0, stretch: 0, airDistance: 0, airTime: 0 }, state);
    return written(() => sports.after(a.input));
  };
  out['indicador de salto'] = [
    { charge: 0.2 }, { charge: 0.6 }, { charge: 0.3, stretch: 0.2 },
    { airborne: true, airDistance: 7.2, airTime: 0.6, speed: 12 }, { airborne: true, airDistance: 0.3, airTime: 0.4, speed: 1 },
  ].flatMap(jump);
  out['cartel de la meta'] = written(() => ((sports.lastGate = null), sports.gateSign(a.course.finish)));
  return out;
}"""

# Datos fijos para que el lunes, un cambio de puesto o la disponibilidad
# del servicio no alteren las capturas de idioma.
RANKING = """async () => {
  const a = cerler, out = {}, original = window.fetch;
  const week = {course: 'cogulla', start: '2027-01-04', end: '2027-01-10'};
  const top = {alias: 'Cerler', country: '', cs: 4123, rank: 1, penalty: 2, id: 'a'.repeat(24)};
  const read = () => look('#dialog', '#rankCountry');
  window.fetch = async (url, opts) => {
    if (url !== '/api/clasificacion') return original(url, opts);
    const { course, weekly, page } = JSON.parse(opts.body);
    return Response.json({page, week, course: weekly ? week.course : course, weekly,
        total: weekly ? 1 : 0, leader: weekly ? top.id : null,
        entries: weekly ? [top] : [], me: weekly ? {...top, page: 0} : null});
  };
  try {
    await a.action('ranking');
    const sheet = a.ranking.sheet;
    await until(() => sheet.board, 'la clasificación');
    document.querySelector('#rankPrivacy details').open = true;
    out['clasificación vacía'] = read();
    sheet.run = {course: a.course, proof: {}, time: 42.07};
    sheet.render(sheet.board);
    out['publicar una bajada'] = read();
    document.querySelector('[data-rank="weekly"]').click();
    await until(() => sheet.board?.weekly, 'el reto semanal');
    out['reto semanal'] = read();
    localStorage.setItem('cerler.clasificacion.1', JSON.stringify({
      key: '0'.repeat(64), alias: 'Cerler', country: '',
    }));
    const me = {...top, id: 'b'.repeat(24), rank: 12, cs: 4300, page: 1};
    const entries = Array.from({length: 10}, (_, i) => ({
      ...top, id: String(i).repeat(24), rank: i+1, cs: top.cs+i,
    }));
    sheet.render({...sheet.board, me, entries, total: 12, leader: entries[0].id});
    out['puesto fuera de la primera página'] = look('.rankSetup');
    document.querySelectorAll('#rankPrivacy details').forEach(el => el.open = true);
    out['retirar marcas públicas'] = look('#rankPrivacy');
    window.fetch = async () => new Response('{}', {status: 503});
    await sheet.load();
    out['clasificación sin conexión'] = look('#rankList');
    a.dialog.hide();
    const rival = {alias: 'Cerler', time: 41.23, splits: [12, 24, 41.23], frames: []};
    a.play(false, null, undefined, {weekly: false, rival, visible: true});
    a.action('pause');
    a.dialog.choose('difficulty', 'guia');
    out['salir de la clasificación con guía'] = look('.assistAgain');
    a.action('resume');
    // Sin órdenes también se llega a la meta de Ampriu.
    a.count = -1;
    a.run.advance(90);
    if (a.dialog.opened !== 'finish') throw Error('Sin resultado de la competición');
    out['diferencia con el rival en meta'] = look('.rankGap');
    a.action('practice', {dataset: {gate: '0'}});
    a.run.recover();
    out['volver a competir tras practicar'] = look('#dialog');
    return out;
  } finally {
    window.fetch = original;
    a.dialog.hide();
  }
}"""

# Cada grupo carga su página: así van a la vez y un fallo no tapa a los demás.
SCRIPTS = {
    "montana": MOUNTAIN,
    "jornada": DAY,
    "explorar": EXPLORE,
    "travesia": JOURNEY,
    "temporada": SEASON,
    "vestuario": WARDROBE,
    "clasificacion": RANKING,
}
