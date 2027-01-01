import { language, t } from './idioma.js';
import { previewProfile } from './perfil_pista.js';
import { recordRace } from './registro_carrera.js';
import { MAX_ALIAS, PAGE_SIZE, countries, validAlias, validRival } from './reglas_clasificacion.js';
import {
  profile,
  remember,
  forget,
  challengeURL,
  request,
  validBoard,
  loadRival,
} from './clasificacion_red.js';

const flag = (code) => String.fromCodePoint(...[...code].map((c) => c.charCodeAt(0) + 127397));
let names;
function countryName(code) {
  names ??= Intl.DisplayNames && new Intl.DisplayNames([language()], { type: 'region' });
  return names?.of(code) ?? code;
}
function countryOptions() {
  const regions = countries.map((code) => [code, countryName(code)]);
  regions.sort((a, b) => a[1].localeCompare(b[1], language()));
  return (
    '<option value="">' +
    t('tabla.sinBandera') +
    '</option>' +
    regions
      .map(([code, name]) => '<option value="' + code + '">' + flag(code) + ' ' + name + '</option>')
      .join('')
  );
}
function dates(week) {
  const fmt = new Intl.DateTimeFormat(language(), { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return fmt.format(new Date(week.start)) + ' – ' + fmt.format(new Date(week.end));
}
function errorText(error) {
  if (error.changedWeek) return t('tabla.cambio');
  if (error.status === 409) return t('tabla.version');
  if (error.status === 429) return t('tabla.espera');
  if (error.status === 404) return t('tabla.sinRival');
  if ([400, 413, 422].includes(error.status)) return t('tabla.invalida');
  return t('tabla.sinRed');
}

// Una hoja por apertura. Una lectura tardía no puede sustituir la pista
// siguiente, ni arrancar la carrera si el jugador ya ha vuelto a la meta.
class Standings {
  constructor(game, panel, finish) {
    this.game = game;
    this.app = game.app;
    this.icon = this.app.data.icons;
    this.root = panel.querySelector('#rankingBody');
    this.run = finish ? this.app.finishedRun : null;
    this.course = this.app.course.def.slug;
    this.weekly = !!this.run?.competition?.weekly;
    this.$ = (selector) => this.root.querySelector(selector);
    const i = this.icon;
    this.root.innerHTML =
      '<div class="rankSetup"><div class="rankTabs" role="group" aria-label="' +
      t('tabla.titulo') +
      '">' +
      '<button data-rank="global">' +
      i.Trophy +
      t('tabla.global') +
      '</button>' +
      '<button data-rank="weekly">' +
      i.CalendarDays +
      t('tabla.semana') +
      '</button></div>' +
      '<div class="rankCourse"><div id="rankShape"></div><label><i></i><select id="rankCourse" aria-label="' +
      t('portada.elegir') +
      '">' +
      game.circuits.map((c) => '<option value="' + c.slug + '">' + c.title + '</option>').join('') +
      '</select>' +
      i.ChevronDown +
      '</label><div id="rankFacts"></div></div>' +
      '<p id="rankWeek" hidden></p><p class="rankRules">' +
      t('tabla.reglas') +
      '</p>' +
      '<div id="rankEntry"></div><div class="rankLaunch"><button class="primary" data-rank="play">' +
      i.Play +
      t('tabla.correr') +
      '</button><button class="secondary" data-rank="leader" hidden>' +
      i.Ghost +
      t('tabla.lider') +
      '</button></div><div id="rankShare"></div><p id="rankNotice" role="status"></p></div>' +
      '<section class="rankResults" aria-label="' +
      t('tabla.tiempos') +
      '">' +
      '<div class="rankTop"><h3>' +
      t('tabla.tiempos') +
      '</h3><span id="rankCount"></span>' +
      '<button data-rank="refresh" title="' +
      t('tabla.actualizar') +
      '" aria-label="' +
      t('tabla.actualizar') +
      '">' +
      i.RotateCcw +
      '</button></div><div id="rankList" aria-live="polite"></div></section>' +
      '<div id="rankPrivacy"></div>';
    this.$('#rankCourse').onchange = (e) => {
      this.course = e.target.value;
      this.load();
    };
    this.root.onclick = (e) => {
      const button = e.target.closest('[data-rank]');
      if (button && !this.busy) this.act(button);
    };
    this.root.onsubmit = (e) => {
      e.preventDefault();
      if (!this.busy) this.publish();
    };
    this.load();
  }

  get live() {
    return this.root.isConnected && !this.closed;
  }
  close() {
    this.closed = true;
    this.reading?.abort();
  }
  notice(text = '', bad = false) {
    const node = this.$('#rankNotice');
    node.textContent = text;
    node.className = bad ? 'negative' : 'positive';
    if (text && this.live) node.scrollIntoView({ block: 'nearest' });
  }
  lock(value) {
    this.busy = value;
    for (const control of this.root.querySelectorAll('button, input, select')) {
      if (value) {
        if (control.disabled) continue;
        control.dataset.locked = '';
        control.disabled = true;
      } else if (control.hasAttribute('data-locked')) {
        delete control.dataset.locked;
        control.disabled = false;
      }
    }
  }
  act(button) {
    const action = button.dataset.rank;
    if (action === 'global' || action === 'weekly') {
      this.weekly = action === 'weekly';
      this.load();
    } else if (action === 'refresh') this.load();
    else if (action === 'mine') this.load(this.board.me.page, '.rankLine.isMe');
    else if (action === 'next' || action === 'prev')
      this.load(this.board.page + (action === 'next' ? 1 : -1), '.rankLine');
    else if (action === 'leader') this.start(this.board.leader);
    else if (action === 'play' || action === 'duel') this.start(button.dataset.id);
    else if (action === 'copy' || action === 'share') this.share(action);
    else if (action === 'remove') this.remove();
  }
  showCourse(slug, week) {
    const c = this.game.circuits.find((c) => c.slug === slug);
    const profile = this.app.data.profiles[c.id];
    const select = this.$('#rankCourse');
    select.value = slug;
    select.disabled = this.weekly;
    select.closest('.rankCourse').style.setProperty('--level', c.color);
    this.$('#rankShape').innerHTML = previewProfile(profile);
    this.$('#rankFacts').textContent = t('pista.cifras', {
      distancia: this.game.distance(profile.distance),
      desnivel: this.game.height((profile.points[0] - profile.points.at(-1)) / 10),
      n: c.gates.length,
    });
    this.$('#rankWeek').hidden = !this.weekly;
    this.$('#rankWeek').textContent = this.weekly && week ? t('tabla.fechas', { fechas: dates(week) }) : '';
    for (const scope of ['global', 'weekly'])
      this.$('[data-rank="' + scope + '"]').setAttribute(
        'aria-pressed',
        String(this.weekly === (scope === 'weekly'))
      );
  }
  async load(page = 0, focus = null) {
    this.reading?.abort();
    const ctrl = (this.reading = new AbortController());
    // Cambiar de tabla o consultar otra página no descarta un alias a medio
    // escribir. El borrador dura sólo lo que dure esta hoja.
    const alias = this.$('#rankAlias');
    if (alias) this.draft = { alias: alias.value, country: this.$('#rankCountry').value };
    const week = this.board?.week;
    this.showCourse(this.weekly && week ? week.course : this.course, week);
    this.board = null;
    this.notice();
    this.$('#rankList').innerHTML = '<p class="rankEmpty">' + t('tabla.cargando') + '</p>';
    for (const id of ['#rankEntry', '#rankCount', '#rankShare', '#rankPrivacy'])
      this.$(id).replaceChildren();
    this.$('[data-rank="play"]').disabled = this.weekly;
    this.$('[data-rank="leader"]').hidden = true;
    const query = { action: 'list', course: this.course, weekly: this.weekly, page, key: profile()?.key };
    try {
      // Si se cerró la hoja mientras se verificaba, recuperar el resultado
      // sólo tras la escritura. Un envío ya aceptado puede acabar sin la hoja.
      if (this.game.writing) await this.game.writing.catch(() => {});
      if (!this.live || ctrl.signal.aborted) return;
      const board = await request(query, 10000, ctrl.signal);
      if (!this.live || ctrl.signal.aborted) return;
      if (!validBoard(board, query, this.game.circuits)) throw Error('board');
      if (page && !board.entries.length) return this.load();
      this.render(board);
      if (focus) {
        const row = this.$(focus) ?? this.$('.rankLine');
        row?.focus({ preventScroll: true });
        row?.scrollIntoView({ block: 'nearest' });
      }
      if (this.weekly && this.run?.competition?.weekly && this.run.course.def.slug !== board.course)
        this.notice(t('tabla.cambio'), true);
    } catch (error) {
      if (!this.live || ctrl.signal.aborted) return;
      this.$('#rankList').innerHTML =
        '<div class="rankEmpty"><p>' +
        errorText(error) +
        '</p>' +
        '<button class="secondary" data-rank="refresh">' +
        t('carga.reintentar') +
        '</button></div>';
    }
  }

  render(board) {
    this.board = board;
    const { course, week, me, entries, total, page } = board;
    const { raceTime, number } = this.game;
    const i = this.icon;
    this.showCourse(course, week);
    const play = this.$('[data-rank="play"]');
    play.disabled = false;
    const run = this.run?.course.def.slug === course && this.run;
    const candidate = run?.proof && !run.published;
    const player = profile();
    const entry = this.$('#rankEntry');
    entry.replaceChildren();
    if (candidate) {
      entry.innerHTML =
        '<form id="rankForm"><div class="rankMark"><span>' +
        t('tabla.bajada') +
        '</span><strong>' +
        raceTime(run.time) +
        '</strong></div>' +
        '<div class="rankFields"><label>' +
        t('tabla.alias') +
        '<input id="rankAlias" type="text" autocapitalize="off" spellcheck="false" autocomplete="off" ' +
        'maxlength="' +
        MAX_ALIAS +
        '" aria-describedby="rankHelp" required></label>' +
        '<label>' +
        t('tabla.bandera') +
        '<select id="rankCountry">' +
        countryOptions() +
        '</select></label></div>' +
        '<p class="fine" id="rankHelp">' +
        t('tabla.aviso') +
        '</p>' +
        (week.course === course ? '<p class="fine">' + t('tabla.dos') + '</p>' : '') +
        '<button class="primary" type="submit">' +
        i.Trophy +
        t('tabla.publicar') +
        '</button></form>';
      this.$('#rankAlias').value = this.draft?.alias ?? player?.alias ?? '';
      this.$('#rankCountry').value = this.draft?.country ?? player?.country ?? '';
    } else if (run && !run.published) {
      entry.innerHTML =
        '<p class="fine">' + t(run.proof === null ? 'tabla.larga' : 'tabla.noPuntua') + '</p>';
    }
    play.className = candidate ? 'secondary' : 'primary';
    this.$('[data-rank="leader"]').hidden = !board.leader || me?.rank === 1;
    if (me) {
      const tenth = page === 0 && me.rank > PAGE_SIZE && entries[PAGE_SIZE - 1];
      const gap = tenth ? t('tabla.distancia', { tiempo: number((me.cs - tenth.cs) / 100, 2) }) : '';
      entry.insertAdjacentHTML(
        'beforeend',
        '<div class="rankPersonal"><div class="rankMark"><span>' +
          t('tabla.puesto', { n: me.rank }) +
          '</span><strong>' +
          raceTime(me.cs / 100) +
          '</strong></div>' +
          (gap ? '<p>' + gap + '</p>' : '') +
          (me.page !== page
            ? '<button data-rank="mine">' + t('tabla.ir') + i.ChevronRight + '</button>'
            : '') +
          '</div>'
      );
    }
    this.$('#rankCount').textContent = t('tabla.corredores', { n: total });
    const list = this.$('#rankList');
    if (entries.length) {
      list.innerHTML =
        '<p class="fine">' +
        t('tabla.elegir') +
        '</p>' +
        '<ol>' +
        entries.map((r) => this.line(r, r.id === me?.id)).join('') +
        '</ol>' +
        (total > PAGE_SIZE
          ? '<div class="rankPager">' +
            '<button data-rank="prev" aria-label="' +
            t('tabla.anterior') +
            '"' +
            (page ? '' : ' disabled') +
            '>' +
            i.ChevronLeft +
            '</button><span>' +
            t('tabla.pagina', { n: page + 1, total: Math.ceil(total / PAGE_SIZE) }) +
            '</span><button data-rank="next" aria-label="' +
            t('tabla.siguiente') +
            '"' +
            ((page + 1) * PAGE_SIZE >= total ? ' disabled' : '') +
            '>' +
            i.ChevronRight +
            '</button></div>'
          : '');
    } else {
      list.innerHTML =
        '<div class="rankEmpty">' +
        i.FlagTriangleRight +
        '<h3>' +
        t('tabla.vacia') +
        '</h3><p>' +
        t(candidate ? 'tabla.primera' : 'tabla.invitacion') +
        '</p></div>';
    }
    const label = t(me ? 'tabla.compartirMarca' : 'tabla.compartir');
    this.$('#rankShare').innerHTML =
      '<div class="rankActions"><button data-rank="copy">' +
      i.Link +
      label +
      '</button>' +
      (navigator.share
        ? '<button data-rank="share" aria-label="' + t('tabla.enviar') + '">' + i.Share2 + '</button>'
        : '') +
      '</div><input id="rankManual" readonly hidden aria-label="' +
      label +
      '">';
    this.$('#rankPrivacy').innerHTML =
      '<details><summary>' +
      t('tabla.datos') +
      '</summary>' +
      '<p class="fine">' +
      t('tabla.privacidad') +
      '</p>' +
      (player
        ? '<details class="rankDelete"><summary>' +
          t('tabla.borrar') +
          '</summary><p>' +
          t('tabla.confirmar') +
          '</p><button class="secondary" data-rank="remove">' +
          t('tabla.retirar') +
          '</button></details>'
        : '') +
      '</details>';
  }

  line(row, own) {
    // Solo se llama tras validBoard. El alias admite letras, cifras, espacios
    // interiores y guiones. bdi aísla los nombres escritos de derecha a izquierda.
    const { alias, country, rank, cs, id, penalty } = row;
    const time = this.game.raceTime(cs / 100);
    const title = t(penalty ? 'tabla.retarPenalizado' : 'tabla.retar', {
      alias,
      tiempo: time,
      n: rank,
      segundos: penalty,
    });
    const countryLabel = country
      ? '<span role="img" aria-label="' + countryName(country) + '">' + flag(country) + '</span>'
      : '';
    return (
      '<li><button data-rank="duel" data-id="' +
      id +
      '" class="rankLine' +
      (own ? ' isMe' : '') +
      '" title="' +
      title +
      '" aria-label="' +
      title +
      (own ? ' · ' + t('tabla.tu') : '') +
      '">' +
      '<span class="rankPlace" data-place="' +
      rank +
      '">' +
      rank +
      '</span>' +
      '<span class="rankName">' +
      countryLabel +
      '<bdi>' +
      alias +
      '</bdi>' +
      (own ? '<small>' + t('tabla.tu') + '</small>' : '') +
      '</span>' +
      '<span class="rankTime">' +
      time +
      (penalty ? '<small>' + t('tabla.penalizacion', { n: penalty }) + '</small>' : '') +
      '</span>' +
      this.icon.Ghost +
      '</button></li>'
    );
  }

  async start(id) {
    const slug = this.board?.course ?? this.course;
    const def = this.game.circuits.find((c) => c.slug === slug);
    this.reading?.abort();
    const ctrl = (this.reading = new AbortController());
    this.lock(true);
    try {
      if (id) this.notice(t('tabla.cargandoRival'));
      const rival = id ? await loadRival(slug, id, 10000, ctrl.signal) : null;
      if (!this.live || document.hidden) return;
      this.notice(t('portada.cargandoNieve', { pista: def.title }));
      await this.app.selectCourse(def.id, true, { weekly: this.weekly, rival, visible: true });
      if (this.live) this.notice(t('portada.sinNieve', { pista: def.title }), true);
    } catch (error) {
      if (this.live) this.notice(errorText(error), true);
    } finally {
      if (this.live) this.lock(false);
    }
  }

  async publish() {
    const run = this.run;
    if (!run?.proof || run.published || this.board?.course !== run.course.def.slug) return;
    const field = this.$('#rankAlias');
    const alias = field.value.trim().normalize('NFC');
    const country = this.$('#rankCountry').value;
    if (!validAlias(alias)) {
      this.notice(t('tabla.aliasError'), true);
      field.focus();
      return;
    }
    let key;
    try {
      key = remember(alias, country);
    } catch {
      return this.notice(t('tabla.sinGuardar'), true);
    }
    this.lock(true);
    this.notice(t('tabla.validando'));
    const query = {
      action: 'publish',
      course: this.board.course,
      weekly: this.weekly,
      alias,
      country,
      key,
      cs: this.game.hundredths(run.time),
      proof: run.proof,
    };
    try {
      const board = await this.game.write(async () => {
        const response = await request(query, 45000);
        if (!validBoard(response, query, this.game.circuits) || !response.me || !response.saved)
          throw Error('board');
        run.published = true;
        this.game.updateFinish(run);
        return response;
      });
      if (!this.live) return;
      this.draft = null;
      this.render(board);
      const { global, weekly } = board.saved;
      this.notice(
        t(
          global && weekly
            ? 'tabla.publicadaDos'
            : global
              ? 'tabla.publicada'
              : weekly
                ? 'tabla.publicadaSemana'
                : 'tabla.conservada'
        )
      );
      this.$('[data-rank="copy"]').focus({ preventScroll: true });
    } catch (error) {
      if (this.live) this.notice(errorText(error), true);
    } finally {
      if (this.live) this.lock(false);
    }
  }

  async remove() {
    const key = profile()?.key;
    if (!key) return this.load();
    this.lock(true);
    this.notice(t('tabla.retirando'));
    try {
      await this.game.write(async () => {
        await request({ action: 'remove', key });
        forget(key);
        if (this.run) {
          this.run.published = false;
          this.game.updateFinish(this.run);
        }
      });
      if (!this.live) return;
      this.draft = null;
      this.$('#rankEntry').replaceChildren();
      await this.load();
      if (this.live) this.notice(t('tabla.retirada'));
    } catch (error) {
      if (this.live) this.notice(errorText(error), true);
    } finally {
      if (this.live) this.lock(false);
    }
  }

  async share(action) {
    const { course, me } = this.board;
    const url = challengeURL(location.href, course, me?.id);
    const field = this.$('#rankManual');
    field.hidden = true;
    const pista = this.game.circuits.find((c) => c.slug === course).title;
    try {
      if (action === 'share') {
        const text = me
          ? t('tabla.retoTiempo', { pista, tiempo: this.game.raceTime(me.cs / 100) })
          : t('tabla.retoPista', { pista });
        await navigator.share({ title: document.title, text, url });
      } else {
        await navigator.clipboard.writeText(url);
        if (this.live && field.isConnected) this.notice(t('compartir.copiado'));
      }
    } catch (error) {
      if (error.name === 'AbortError' || !field.isConnected) return;
      field.hidden = false;
      field.value = url;
      field.focus();
      field.select();
      this.notice(t('tabla.copiaManual'));
    }
  }
}

class Ranking {
  constructor(app, tools) {
    this.app = app;
    Object.assign(this, tools);
    const home = document.createElement('button');
    home.id = 'worldRank';
    home.className = 'smallLink';
    home.dataset.action = 'ranking';
    home.setAttribute('aria-haspopup', 'dialog');
    home.innerHTML =
      app.data.icons.Trophy + '<span>' + t('tabla.titulo') + '</span>' + app.data.icons.ChevronRight;
    document.getElementById('homeLinks').append(home);
    const trophy = document.querySelector('#bar [data-action="records"]');
    trophy.title = t('tabla.trofeo');
    trophy.setAttribute('aria-label', trophy.title);
  }
  async invitation(slug) {
    const id = new URLSearchParams(location.search).get('rival');
    const competition = { weekly: false, visible: true };
    if (validRival(id)) {
      try {
        competition.rival = await loadRival(slug, id, 5500);
        competition.weekly = competition.rival.weekly;
      } catch {
        // La pista del enlace sigue siendo jugable aunque se retire la marca.
        competition.missing = true;
      }
    }
    return competition;
  }
  prepare() {
    const a = this.app;
    this.defaults ??= { mode: a.mode, surface: a.surface, freeSki: a.freeSki };
    a.mode = 'libre';
    a.surface = 'pista';
    a.freeSki = false;
  }
  restore() {
    if (this.defaults) Object.assign(this.app, this.defaults);
    this.defaults = null;
  }
  begin(run, competition) {
    if (run.mode !== 'libre' || run.surface !== 'pista' || run.ski.id !== '') return;
    run.competition = competition;
    run.recording = recordRace(run);
    // La indicación de salida ya deja hueco a la cuenta atrás en horizontal.
    if (competition?.missing) run.opponentHint = t('tabla.sinRival');
    if (competition?.rival)
      run.opponentHint = t('tabla.salida', {
        alias: competition.rival.alias,
        tiempo: this.raceTime(competition.rival.time),
      });
  }
  finish(run) {
    if (!run.recording) return;
    run.proof = run.recording.finish();
    run.recording = null;
  }
  mount(panel, finish) {
    this.sheet = new Standings(this, panel, finish);
  }
  close() {
    this.sheet?.close();
    this.sheet = null;
  }
  updateFinish(run) {
    if (run !== this.app.finishedRun) return;
    const dialog = this.app.dialog;
    const nodes =
      dialog.opened === 'finish'
        ? [dialog.panel]
        : (dialog.parents.find((p) => p.name === 'finish')?.nodes ?? []);
    for (const node of nodes) {
      const button = node.querySelector?.('[data-action="ranking"]');
      if (button)
        button.lastChild.textContent = t(run.proof && !run.published ? 'tabla.subir' : 'tabla.titulo');
    }
  }
  async write(operation) {
    this.writing = operation();
    try {
      return await this.writing;
    } finally {
      this.writing = null;
    }
  }
}

// La edición de disco no carga este módulo, tampoco consulta el servicio.
globalThis.cerlerRanking = (app, tools) => new Ranking(app, tools);
