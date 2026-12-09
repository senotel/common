// DOM user interface: menus, HUD, inventory and crafting.
import { blocks, items, getItem, recipes, matches, byName, CUBE, ITEM_BASE } from './blocks.js';
import { DEFAULTS, saveSettings, Storage } from './storage.js';
import { hashStr } from './noise.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class UI {
  constructor(game) {
    this.g = game;
    this.screen = $('#screen'); this.hud = $('#hud'); this.cursorEl = $('#cursor');
    this.icons = new Map();
    this.name = null; this.back = 'title';
    this.screen.addEventListener('click', (e) => this.onClick(e, false));
    this.screen.addEventListener('contextmenu', (e) => { e.preventDefault(); this.onClick(e, true); });
    this.screen.addEventListener('input', (e) => this.onInput(e));
    window.addEventListener('mousemove', (e) => { this.cursorEl.style.transform = `translate(${e.clientX - 20}px,${e.clientY - 20}px)`; });
    this.buildHud();
  }

  // ---------- icons ----------
  shaded(tile, k) {
    const c = document.createElement('canvas'); c.width = c.height = 16;
    const x = c.getContext('2d'); x.drawImage(tile, 0, 0);
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = `rgba(0,0,0,${1 - k})`; x.fillRect(0, 0, 16, 16);
    return c;
  }
  icon(id) {
    if (this.icons.has(id)) return this.icons.get(id);
    const d = getItem(id), T = this.g.tiles.canvases;
    const c = document.createElement('canvas'); c.width = c.height = 32;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = false;
    if (id < ITEM_BASE && d.type === CUBE) {
      x.setTransform(1, 0.5, -1, 0.5, 16, 0); x.drawImage(T[d.topTex], 0, 0);
      x.setTransform(1, 0.5, 0, 1, 0, 8); x.drawImage(this.shaded(T[d.sideTex], 0.8), 0, 0);
      x.setTransform(1, -0.5, 0, 1, 16, 16); x.drawImage(this.shaded(T[d.sideTex], 0.6), 0, 0);
    } else x.drawImage(T[id < ITEM_BASE ? d.sideTex : d.icon], 0, 0, 32, 32);
    const url = c.toDataURL();
    this.icons.set(id, url);
    return url;
  }
  stackHTML(st) {
    if (!st) return '';
    const d = getItem(st.id);
    let h = `<img src="${this.icon(st.id)}" alt="" draggable="false">`;
    if (st.n > 1) h += `<b>${st.n}</b>`;
    if (d.tool && st.d < d.tool.dur) h += `<i style="width:${Math.max(4, (st.d / d.tool.dur) * 100)}%"></i>`;
    return h;
  }
  slot(st, attr, extra = '') {
    return `<div class="slot ${extra}" ${attr} title="${st ? esc(getItem(st.id).label) : ''}">${this.stackHTML(st)}</div>`;
  }

  // ---------- HUD ----------
  buildHud() {
    this.hud.innerHTML = `<div id="cross"></div><div id="toast"></div><div id="hint"></div><pre id="debug"></pre>
      <div id="bars"><div id="health"></div><div id="air"></div></div><div id="hotbar"></div>`;
    this.elHot = $('#hotbar'); this.elHealth = $('#health'); this.elAir = $('#air'); this.elToast = $('#toast'); this.elDebug = $('#debug'); this.elHint = $('#hint');
    this.last = {};
  }
  hotbar() {
    const g = this.g;
    this.elHot.innerHTML = g.inv.slice(0, 9).map((st, i) => this.slot(st, '', i === g.selected ? 'sel' : '')).join('');
  }
  pips(el, v, cls) {
    let h = '';
    for (let i = 0; i < 10; i++) h += `<span class="${cls} ${v >= i * 2 + 2 ? 'full' : v >= i * 2 + 1 ? 'half' : ''}"></span>`;
    el.innerHTML = h;
  }
  updateHud() {
    const g = this.g, p = g.player, L = this.last;
    const surv = g.meta && g.meta.mode === 'survival';
    const hp = surv ? Math.ceil(p.health) : -1, air = surv && p.air < 10 ? Math.ceil(p.air * 2) : -1;
    if (L.hp !== hp) { L.hp = hp; this.elHealth.style.display = hp < 0 ? 'none' : ''; this.pips(this.elHealth, hp, 'hp'); }
    if (L.air !== air) { L.air = air; this.elAir.style.display = air < 0 ? 'none' : ''; this.pips(this.elAir, air, 'airp'); }
    if (g.invDirty) { g.invDirty = false; this.hotbar(); if (this.name === 'inventory') this.renderInventory(); }
    const hint = g.locked || g.noLock || g.state !== 'playing' ? '' : 'Click to capture the mouse';
    if (L.hint !== hint) { L.hint = hint; this.elHint.textContent = hint; }
  }
  toast(text) {
    this.elToast.textContent = text; this.elToast.classList.remove('show');
    void this.elToast.offsetWidth; this.elToast.classList.add('show');
  }
  debug(text) { this.elDebug.textContent = text; }

  // ---------- screens ----------
  hide() { this.name = null; this.screen.innerHTML = ''; this.screen.className = ''; this.cursorEl.innerHTML = ''; }
  show(name, data) {
    this.name = name; this.screen.className = 'on ' + name;
    this[name + 'Screen'](data);
  }
  panel(title, body, wide) { this.screen.innerHTML = `<div class="panel ${wide ? 'wide' : ''}"><h2>${title}</h2>${body}</div>`; }

  titleScreen() {
    this.screen.innerHTML = `<div class="title"><h1 class="logo">COMMON</h1><p class="tag">a world held in common</p>
      <div class="menu"><button data-a="worlds" class="primary">Play</button><button data-a="settings">Settings</button><button data-a="help">How to play</button></div>
      ${matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches ? '<p class="note">Common needs a keyboard and mouse. It will load on a phone or tablet, but you will not be able to move or build.</p>' : ''}
      <footer>Common 0.1 &middot; single player</footer></div>`;
    this.back = 'title';
  }
  async worldsScreen() {
    this.panel('Worlds', '<p class="dim">Loading…</p>');
    const list = await Storage.listWorlds();
    if (this.name !== 'worlds') return;
    this.worlds = list;
    const rows = list.map((w, i) => `<div class="row"><div><strong>${esc(w.name)}</strong><span class="dim">${w.mode === 'creative' ? 'Creative' : 'Survival'} &middot; seed ${esc(w.seedText)} &middot; ${new Date(w.played).toLocaleDateString()}</span></div>
      <span><button data-a="open" data-i="${i}" class="primary">Play</button><button data-a="del" data-i="${i}" class="danger">Delete</button></span></div>`).join('');
    this.panel('Worlds', `<div class="list">${rows || '<p class="dim">No worlds yet. Make one.</p>'}</div>
      <div class="btns"><button data-a="create" class="primary">New world</button><button data-a="title">Back</button></div>`, true);
  }
  createScreen() {
    this.panel('New world', `<label>Name<input id="wname" maxlength="32" value="New World"></label>
      <label>Seed <span class="dim">(leave blank for random)</span><input id="wseed" maxlength="32" placeholder="random"></label>
      <label>Mode</label><div class="seg"><button data-a="mode" data-m="survival" class="on">Survival</button><button data-a="mode" data-m="creative">Creative</button></div>
      <p class="dim" id="modehint">Gather, craft and build. You can get hurt.</p>
      <div class="btns"><button data-a="make" class="primary">Create world</button><button data-a="worlds">Back</button></div>`);
    this.newMode = 'survival';
  }
  loadingScreen() { this.screen.innerHTML = `<div class="title"><h1 class="logo small">COMMON</h1><p class="tag" id="loadmsg">Shaping the land…</p></div>`; }
  pauseScreen() {
    this.panel('Paused', `<div class="menu"><button data-a="resume" class="primary">Back to game</button><button data-a="settings">Settings</button><button data-a="help">How to play</button><button data-a="quit">Save and quit</button></div>`);
    this.back = 'pause';
  }
  deadScreen() { this.panel('You blacked out', `<p class="dim">You wake at your starting point with everything you carried.</p><div class="menu"><button data-a="respawn" class="primary">Wake up</button><button data-a="quit">Save and quit</button></div>`); }
  helpScreen() {
    const k = [['W A S D', 'Move'], ['Mouse or arrow keys', 'Look'], ['Space', 'Jump / swim up'], ['Ctrl or double-tap W', 'Sprint'], ['Shift', 'Sneak / fly down'], ['Double-tap Space', 'Fly (Creative)'],
      ['Left click', 'Break block'], ['Right click', 'Place block / use / eat'], ['Middle click', 'Pick block'], ['1–9 / wheel', 'Select hotbar slot'], ['E', 'Inventory and crafting'], ['F3', 'Debug info'], ['Esc', 'Pause']];
    this.panel('How to play', `<table class="keys">${k.map(([a, b]) => `<tr><td><kbd>${a}</kbd></td><td>${b}</td></tr>`).join('')}</table>
      <p class="dim">Survival: punch a tree for logs, turn them into planks and a workbench, then make tools. Right-click a workbench or kiln to use its recipes.</p>
      <div class="btns"><button data-a="back" class="primary">Done</button></div>`, true);
  }
  settingsScreen() {
    const s = this.g.settings;
    const sl = (key, label, min, max, step, fmt) => `<label>${label}<span class="val" id="v_${key}">${fmt(s[key])}</span><input type="range" data-k="${key}" min="${min}" max="${max}" step="${step}" value="${s[key]}"></label>`;
    this.fmt = { radius: (v) => v + ' chunks', fov: (v) => v + '°', sens: (v) => Math.round(v * 100) + '%', volume: (v) => Math.round(v * 100) + '%', dayLength: (v) => v + ' min' };
    const tg = (key, label) => `<button data-a="toggle" data-k="${key}" class="${s[key] ? 'on' : ''}">${label}: ${s[key] ? 'On' : 'Off'}</button>`;
    this.panel('Settings', sl('radius', 'Render distance', 2, 16, 1, this.fmt.radius) + sl('fov', 'Field of view', 50, 110, 1, this.fmt.fov) + sl('sens', 'Mouse sensitivity', 0.2, 3, 0.05, this.fmt.sens) +
      sl('volume', 'Sound volume', 0, 1, 0.05, this.fmt.volume) + sl('dayLength', 'Day length', 5, 60, 5, this.fmt.dayLength) +
      `<div class="seg wrap">${tg('clouds', 'Clouds')}${tg('bob', 'View bobbing')}${tg('debug', 'Debug info')}</div>
      <div class="btns"><button data-a="back" class="primary">Done</button><button data-a="defaults">Reset</button></div>`);
  }

  // ---------- inventory ----------
  inventoryScreen(station) {
    this.station = station || null;
    this.screen.innerHTML = `<div class="panel inv"><div id="invleft"></div><div id="invright"></div></div>`;
    this.renderInventory();
  }
  renderInventory() {
    const g = this.g, creative = g.meta.mode === 'creative';
    let left;
    if (creative) {
      const all = [...blocks.filter((b) => b.id && !b.hidden), ...items];
      left = `<h2>All blocks and items</h2><div class="grid pal">${all.map((d) => this.slot({ id: d.id, n: 1 }, `data-p="${d.id}"`)).join('')}</div><p class="dim">Click to take a stack. Click here while holding something to discard it.</p>`;
    } else {
      const st = this.station;
      const list = recipes.map((r, i) => [r, i]).filter(([r]) => !r.station || r.station === st);
      const title = st === 'workbench' ? 'Workbench' : st === 'kiln' ? 'Kiln' : 'Handcrafting';
      left = `<h2>${title}</h2><div class="recipes">${list.map(([r, i]) => {
        const out = byName[r.out], ok = g.canCraft(r);
        const ing = r.ins.map(([n, c]) => { const d = n[0] === '#' ? (n === '#planks' ? byName.oak_planks : byName.oak_log) : byName[n]; return `<span title="${esc(n[0] === '#' ? 'Any ' + n.slice(1) : d.label)}"><img src="${this.icon(d.id)}" alt="">${c}</span>`; }).join('');
        return `<button class="recipe ${ok ? '' : 'no'}" data-r="${i}"><img src="${this.icon(out.id)}" alt=""><span class="rn">${esc(out.label)}${r.n > 1 ? ' ×' + r.n : ''}</span><span class="ing">${ing}</span></button>`;
      }).join('')}</div>${st ? '' : '<p class="dim">Place a workbench or kiln and right-click it for more recipes.</p>'}`;
    }
    $('#invleft').innerHTML = left;
    const main = g.inv.slice(9).map((s, i) => this.slot(s, `data-s="${i + 9}"`)).join('');
    const hot = g.inv.slice(0, 9).map((s, i) => this.slot(s, `data-s="${i}"`, i === g.selected ? 'sel' : '')).join('');
    $('#invright').innerHTML = `<h2>Pack</h2><div class="grid">${main}</div><h2>Belt</h2><div class="grid">${hot}</div>`;
    this.cursorEl.innerHTML = g.cursor ? `<div class="slot ghost">${this.stackHTML(g.cursor)}</div>` : '';
  }
  invClick(el, right, shift) {
    const g = this.g, creative = g.meta.mode === 'creative';
    if (el.dataset.p) {
      if (g.cursor) g.cursor = null;
      else { const id = +el.dataset.p, d = getItem(id); g.cursor = { id, n: right ? 1 : d.stack }; if (d.tool) g.cursor.d = d.tool.dur; }
    } else if (el.dataset.r) {
      const r = recipes[+el.dataset.r];
      let times = shift ? 16 : 1, made = 0;
      while (times-- > 0 && g.craft(r)) made++;
      if (made) g.audio.pop();
    } else if (el.dataset.s) {
      const i = +el.dataset.s, st = g.inv[i], cur = g.cursor;
      const max = (s) => getItem(s.id).stack;
      if (shift && st) {
        g.inv[i] = null;
        const left = g.addItem(st.id, st.n, st.d, i < 9 ? [9, 36] : [0, 9]);
        if (left) g.inv[i] = { ...st, n: left };
      } else if (right) {
        if (!cur && st) { const take = Math.ceil(st.n / 2); g.cursor = { ...st, n: take }; st.n -= take; if (!st.n) g.inv[i] = null; }
        else if (cur && (!st || (st.id === cur.id && st.n < max(st)))) {
          if (st) st.n++; else g.inv[i] = { ...cur, n: 1 };
          if (!--cur.n) g.cursor = null;
        }
      } else if (!cur) { g.cursor = st; g.inv[i] = null; }
      else if (!st) { g.inv[i] = cur; g.cursor = null; }
      else if (st.id === cur.id && max(st) > 1) { const m = Math.min(cur.n, max(st) - st.n); st.n += m; cur.n -= m; if (!cur.n) g.cursor = null; }
      else { g.inv[i] = cur; g.cursor = st; }
    } else if (creative && el.closest('#invleft') && g.cursor) g.cursor = null;
    else return;
    g.audio.click();
    g.invDirty = true;
  }

  // ---------- events ----------
  onInput(e) {
    const k = e.target.dataset.k;
    if (!k) return;
    const s = this.g.settings;
    s[k] = +e.target.value;
    $('#v_' + k).textContent = this.fmt[k](s[k]);
    this.g.applySettings();
  }
  onClick(e, right) {
    const g = this.g;
    if (this.name === 'inventory') {
      const el = e.target.closest('[data-s],[data-p],[data-r]') || e.target;
      if (el === this.screen) { g.closeInventory(); return; }
      this.invClick(el, right, e.shiftKey);
      return;
    }
    const b = e.target.closest('[data-a]');
    if (!b || right) return;
    g.audio.click();
    const a = b.dataset.a;
    switch (a) {
      case 'title': case 'worlds': case 'create': case 'help': case 'settings': this.show(a); break;
      case 'back': this.show(this.back); break;
      case 'mode':
        this.newMode = b.dataset.m;
        for (const x of b.parentNode.children) x.classList.toggle('on', x === b);
        $('#modehint').textContent = this.newMode === 'creative' ? 'Every block, no damage, and you can fly.' : 'Gather, craft and build. You can get hurt.';
        break;
      case 'make': {
        const name = $('#wname').value.trim() || 'New World';
        const seedText = $('#wseed').value.trim() || String(Math.floor(Math.random() * 1e9));
        const meta = { id: 'w' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), name, seedText, seed: hashStr(seedText), mode: this.newMode, time: 0, created: Date.now(), played: Date.now() };
        g.openWorld(meta);
        break;
      }
      case 'open': g.openWorld(this.worlds[+b.dataset.i]); break;
      case 'del': {
        const w = this.worlds[+b.dataset.i];
        if (b.dataset.sure) Storage.deleteWorld(w.id).then(() => this.show('worlds'));
        else { b.dataset.sure = 1; b.textContent = 'Really delete?'; }
        break;
      }
      case 'resume': g.resume(); break;
      case 'quit': g.quitToTitle(); break;
      case 'respawn': g.respawn(); break;
      case 'toggle': { const k = b.dataset.k; g.settings[k] = !g.settings[k]; g.applySettings(); this.show('settings'); break; }
      case 'defaults': Object.assign(g.settings, DEFAULTS); g.applySettings(); this.show('settings'); break;
    }
    saveSettings(g.settings);
  }
}
