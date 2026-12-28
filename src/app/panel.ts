import { MACHINES, MATERIALS, PRESETS } from '../config';
import { autoThreshold, gridChanged, cutLengthMm, defaultDoc, plateDRange, upgradeDoc, type Doc, type FreeBridge, type Line } from '../core';
import {
  S, clearDefaults, commit, findSel, hooks, rebuild, relayout, requestBitmap, requestCompute, requestDraw, saveDefaults,
  savedDefaults, updateThin,
} from './state';
import { $, $in, fmt, r2, toast } from './util';
import { addLineAt, bridgeInfo, deleteSel, duplicateSel, fit, focusMm, select } from './view';

// ---------- status ----------
export function updateStatus() {
  const g = S.g, r = S.res;
  if (!g || !r) return;
  const loose = r.loose;
  const pill = loose === 0
    ? '<span class="pill good">nada cai</span>'
    : `<span class="pill bad">${loose} peça${loose > 1 ? 's' : ''} solta${loose > 1 ? 's' : ''}</span>`;
  let len = '…', time = '…';
  if (S.tr) {
    const mm = cutLengthMm({ g, doc: S.doc, trace: S.tr, dots: r.dots, name: S.name });
    len = fmt(mm / 1000, 2) + ' m';
    const min = (mm * S.doc.machine.passes) / S.doc.machine.speed;
    time = '~' + (min < 1 ? '<1' : Math.round(min)) + ' min';
  }
  $('status').innerHTML =
    `<span>placa <b>${fmt(g.W / g.ppm)} × ${fmt(g.H / g.ppm)} mm</b></span>` +
    `<span>linhas <b>${S.doc.lines.length}</b></span>` +
    `<span>filetes <b>${r.nFiletes + S.doc.bridges.length}</b></span>` +
    (r.dots.length ? `<span>bolinhas <b>${r.dots.length / 2}</b></span>` : '') +
    (r.slivers ? `<span>lascas tiradas <b>${r.slivers}</b></span>` : '') +
    pill + thinPill() + `<span>corte <b>${len}</b></span><span>tempo <b>${time}</b></span>`;
  $('plateDims').textContent = `${fmt(g.W / g.ppm)} × ${fmt(g.H / g.ppm)} mm`;
  ($('undoBtn') as HTMLButtonElement).disabled = !S.past.length;
  ($('redoBtn') as HTMLButtonElement).disabled = !S.future.length;
  const nb = S.doc.bridges.filter((b) => !b.auto).length, no = S.doc.overrides.length;
  $('editsInfo').innerHTML = nb || no
    ? `Ajustes à mão: <b>${nb}</b> filete${nb === 1 ? '' : 's'} livre${nb === 1 ? '' : 's'}, <b>${no}</b> trecho${no === 1 ? '' : 's'} ligado${no === 1 ? '' : 's'}/desligado${no === 1 ? '' : 's'}. <button class="btn small" id="clearManual" type="button">Desfazer ajustes à mão</button>`
    : 'Dica: <b>Filete livre</b> (B) põe um filete onde você clicar; <b>Liga/desliga</b> (F) tira um pedaço de linha.';
  const cm = document.getElementById('clearManual');
  if (cm) cm.onclick = () => { commit(); S.doc.bridges = S.doc.bridges.filter((b) => b.auto); S.doc.overrides = []; select(null); requestCompute(); toast('Ajustes à mão removidos. Ctrl+Z desfaz.'); };
}

function thinPill() {
  const n = S.thin?.spots.length ?? 0;
  if (!n) return '';
  return `<button class="pill warn" id="thinNext" type="button" title="Mostrar na placa (clique de novo para o próximo)">${n} ponto${n > 1 ? 's' : ''} fino${n > 1 ? 's' : ''}</button>`;
}
let thinIdx = -1;
function nextThin() {
  const sp = S.thin?.spots;
  if (!sp?.length) return;
  thinIdx = (thinIdx + 1) % sp.length;
  const t = sp[thinIdx];
  focusMm(t.x, t.y, t.w, t.h);
  const lim = t.kind === 'pvc' ? S.doc.minPvc : S.doc.minCut;
  toast(`${thinIdx + 1} de ${sp.length}: ${t.kind === 'pvc' ? 'PVC' : 'corte'} com ~${fmt(t.width, 1)} mm (mínimo ${fmt(lim, 1)} mm). ` +
    (t.kind === 'pvc' ? 'Pode quebrar ao passar o silicone.' : 'O silicone mal passa por ali.'));
}

// ---------- seleção ----------
export function syncSel() {
  const it = findSel(S.sel);
  const isLine = S.sel?.kind === 'line' && it, isBr = S.sel?.kind === 'bridge' && it;
  $('selSec').hidden = !isLine;
  $('brSec').hidden = !isBr;
  const focus = document.activeElement;
  const setv = (id: string, v: number) => { if (focus !== $(id)) $in(id).value = String(Math.round(v * 100) / 100); };
  if (isLine && S.g) {
    const l = it as Line;
    const [pmin] = plateDRange(S.g, S.doc.angle);
    const idx = [...S.doc.lines].sort((a, b) => a.d - b.d).indexOf(l) + 1;
    $('selName').textContent = `nº ${idx} de ${S.doc.lines.length}`;
    setv('selPos', l.d - pmin);
    setv('selThick', l.t);
  }
  if (isBr) {
    const b = it as FreeBridge;
    const { len, ang } = bridgeInfo(b);
    $('brName').textContent = `nº ${S.doc.bridges.indexOf(b) + 1} de ${S.doc.bridges.length}`;
    setv('brLen', len);
    setv('brW', b.w);
    setv('brAng', Math.round(ang * 10) / 10);
  }
}

// ---------- painel inteiro ----------
function presetActive(key: string) {
  const a = PRESETS[key].apply as Record<string, unknown>;
  const d = S.doc as unknown as Record<string, unknown>;
  return Object.keys(a).every((k) => d[k] === a[k]);
}
function renderPresets() {
  const box = $('presets');
  if (!box.childElementCount) {
    box.innerHTML = Object.entries(PRESETS).map(([k, p]) =>
      `<button class="preset" type="button" data-preset="${k}"><svg viewBox="0 0 100 22" aria-hidden="true"><g fill="currentColor">${p.icon}</g></svg><b>${p.name}</b><small>${p.hint}</small></button>`).join('');
    box.querySelectorAll<HTMLElement>('.preset').forEach((b) => b.addEventListener('click', () => {
      const p = PRESETS[b.dataset.preset!];
      commit();
      Object.assign(S.doc, p.apply);
      relayout();
      syncPanel();
      requestCompute();
      toast('Estilo: ' + p.name);
    }));
  }
  box.querySelectorAll<HTMLElement>('.preset').forEach((b) => b.setAttribute('aria-pressed', String(presetActive(b.dataset.preset!))));
}

// ---------- perfis de máquina e material (listas em src/config) ----------
const same = (part: object, whole: object) => Object.entries(part).every(([k, v]) => (whole as Record<string, unknown>)[k] === v);

/** Lista de perfis; "Personalizado" aparece quando os valores do painel não batem com nenhum. */
function syncProfile(id: string, profiles: Record<string, { name: string }>, active: string | undefined) {
  const sel = $(id) as HTMLSelectElement;
  sel.replaceChildren(...Object.entries(profiles).map(([k, p]) => new Option(p.name, k)));
  if (!active) sel.add(new Option('Personalizado', ''));
  sel.value = active ?? '';
}
function syncProfiles() {
  const d = S.doc;
  syncProfile('machineProfile', MACHINES, Object.keys(MACHINES).find((k) => same(MACHINES[k].machine, d.machine) && same(MACHINES[k].bed, d.sheet)));
  syncProfile('materialProfile', MATERIALS, Object.keys(MATERIALS).find((k) => same(MATERIALS[k].cut, d.machine) && same(MATERIALS[k].limits, d)));
  $('materialField').hidden = Object.keys(MATERIALS).length < 2;
}

export function syncPanel() {
  const d = S.doc;
  const a = d.angle;
  $in('dirH').checked = a === 0;
  $in('dirV').checked = a === 90;
  $in('dirA').checked = a !== 0 && a !== 90;
  $('angleField').hidden = a === 0 || a === 90;
  if (a !== 0 && a !== 90) { $in('angle').value = String(a); $('angleOut').textContent = a + '°'; }
  $in('distCount').checked = d.distMode === 'count';
  $in('distSpace').checked = d.distMode === 'spacing';
  $in('distLetter').checked = d.distMode === 'letter';
  $('bandsField').hidden = d.distMode !== 'count';
  $('spacingField').hidden = d.distMode !== 'spacing';
  $('perLetterField').hidden = d.distMode !== 'letter';
  $('modeField').hidden = $('ensureField').hidden = d.distMode === 'letter';
  $in('perLetter').value = String(d.perLetter); $('perLetterOut').textContent = String(d.perLetter);
  $in('bands').value = String(d.bands); $('bandsOut').textContent = String(d.bands);
  $in('spacing').value = String(d.spacing); $('spacingOut').textContent = fmt(d.spacing, d.spacing % 1 ? 1 : 0) + ' mm';
  $in('thick').value = String(d.thick); $('thickOut').textContent = fmt(d.thick) + ' mm';
  $in('modeFull').checked = d.mode === 'full';
  $in('modeNeed').checked = d.mode === 'needed';
  $in('ensure').checked = d.ensure;
  $in('dotsOn').checked = d.dots.on;
  $('dotsFields').hidden = !d.dots.on;
  $in('dotD').value = String(d.dots.d); $in('dotP').value = String(d.dots.p); $in('dotC').value = String(d.dots.c); $in('dotE').value = String(d.dots.e);
  $in('dotShape').checked = !d.dots.box; $in('dotBox').checked = d.dots.box; $in('dotStag').checked = d.dots.stagger;
  $in('logoMm').value = String(d.logoMm); $in('marginX').value = String(d.marginX); $in('marginY').value = String(d.marginY);
  $in('cornerMm').value = String(d.cornerMm); ($('quality') as HTMLSelectElement).value = String(d.quality); $in('sliver').value = String(d.sliver);
  $in('fiapo').value = String(d.fiapo); $in('minPvc').value = String(d.minPvc); $in('minCut').value = String(d.minCut);
  const tp = Math.round(d.threshold / 2.55); $in('threshold').value = String(tp); $('thrOut').textContent = tp + '%';
  $in('invert').checked = d.invert;
  const m = d.machine;
  $in('gPower').value = String(m.power); $in('gSpeed').value = String(m.speed); $in('gPasses').value = String(m.passes); $in('gSmax').value = String(m.smax); $in('gM4').checked = m.m4;
  $in('gKerf').value = String(m.kerf ?? 0); $in('gAir').checked = !!m.air;
  ($('cutColor') as HTMLSelectElement).value = d.color; $in('stroke').value = String(d.stroke); $in('smooth').checked = d.smooth; $in('outline').checked = d.outline;
  renderPresets();
  syncProfiles();
  syncSel();
  updateStatus();
  $('defaultsState').textContent = savedDefaults() ? 'seu' : 'de fábrica';
  $('cropState').textContent = d.crop ? 'recortado' : '';
}

/** Troca as configurações do doc atual (mantém linhas e filetes) e refaz o que depender delas. */
function applySettings(st: Partial<Doc>, msg: string) {
  commit();
  const d = S.doc;
  S.doc = upgradeDoc({ ...st, lines: d.lines, bridges: d.bridges, overrides: d.overrides, crop: d.crop });
  if (gridChanged(d, S.doc)) { rebuild(true, false); fit(); } else relayout();
  syncPanel();
  requestCompute();
  toast(msg);
}

// ---------- ligações ----------
function bindRange(id: string, apply: (v: number) => void) {
  const el = $in(id);
  let gesture = false;
  el.addEventListener('input', () => { if (!gesture) { commit(); gesture = true; } apply(+el.value); renderPresets(); });
  el.addEventListener('change', () => { gesture = false; updateStatus(); });
}
function bindNum(id: string, min: number, max: number, apply: (v: number) => void) {
  const el = $in(id);
  el.addEventListener('change', () => {
    // campo vazio (ou texto inválido, que o input number entrega como "") volta ao valor atual
    const raw = String(el.value).trim().replace(',', '.');
    let v = +raw;
    if (!raw || !isFinite(v)) { syncPanel(); return; }
    v = Math.min(max, Math.max(min, v));
    commit();
    apply(v);
    syncPanel();
  });
}
const onChange = (id: string, fn: (el: HTMLInputElement) => void) => $in(id).addEventListener('change', () => fn($in(id)));
const radios = (name: string, fn: (v: string) => void) =>
  document.querySelectorAll<HTMLInputElement>(`input[name=${name}]`).forEach((r) => r.addEventListener('change', () => fn(r.value)));
const relay = () => { relayout(); hooks.sel(); requestCompute(); };
const grid = () => { rebuild(true); fit(); };

export function bindPanel() {
  radios('dir', (v) => { commit(); S.doc.angle = v === 'custom' ? +$in('angle').value || 30 : +v; relayout(); syncPanel(); requestCompute(); });
  bindRange('angle', (v) => { S.doc.angle = v; $('angleOut').textContent = v + '°'; relay(); });
  radios('dist', (v) => { commit(); S.doc.distMode = v as Doc['distMode']; relayout(); syncPanel(); requestCompute(); });
  bindRange('bands', (v) => { S.doc.bands = v; $('bandsOut').textContent = String(v); relay(); });
  bindRange('perLetter', (v) => { S.doc.perLetter = v; $('perLetterOut').textContent = String(v); relay(); });
  bindRange('spacing', (v) => { S.doc.spacing = v; $('spacingOut').textContent = fmt(v, v % 1 ? 1 : 0) + ' mm'; relay(); });
  bindRange('thick', (v) => {
    S.doc.thick = v;
    $('thickOut').textContent = fmt(v) + ' mm';
    if (S.doc.distMode !== 'spacing') relay();
    else { S.doc.lines.forEach((l) => (l.t = v)); hooks.sel(); requestCompute(); }
  });
  radios('mode', (v) => {
    commit();
    S.doc.mode = v as Doc['mode'];
    renderPresets();
    requestCompute();
    toast(v === 'full' ? 'Toda linha que cruza o desenho vira filete' : 'Só ficam os filetes que seguram peça solta');
  });
  onChange('ensure', (el) => { commit(); S.doc.ensure = el.checked; relay(); renderPresets(); });
  onChange('snap', (el) => { S.snap = el.checked; });
  $('redistribute').addEventListener('click', () => { commit(); relay(); toast('Linhas redistribuídas (filetes livres ficam)'); });
  $('addLine').addEventListener('click', () => {
    if (!S.g) return;
    const [a, b] = plateDRange(S.g, S.doc.angle);
    const ds = S.doc.lines.map((l) => l.d).sort((p, q) => p - q);
    let d = (a + b) / 2;
    if (ds.length > 1) { let gap = -1; for (let i = 0; i < ds.length - 1; i++) if (ds[i + 1] - ds[i] > gap) { gap = ds[i + 1] - ds[i]; d = (ds[i] + ds[i + 1]) / 2; } }
    addLineAt(d);
    toast('Linha criada. Arraste para posicionar.');
  });
  $('clearLines').addEventListener('click', () => {
    if (!S.doc.lines.length && !S.doc.bridges.some((b) => b.auto)) return;
    commit();
    S.doc.lines = [];
    S.doc.bridges = S.doc.bridges.filter((b) => !b.auto);
    S.doc.overrides = [];
    if (S.sel?.kind === 'line') select(null);
    requestCompute();
    toast('Linhas apagadas. Ctrl+Z desfaz.');
  });

  onChange('dotsOn', (el) => { commit(); S.doc.dots.on = el.checked; $('dotsFields').hidden = !el.checked; requestCompute(); });
  bindNum('dotD', 0.3, 20, (v) => { S.doc.dots.d = v; requestCompute(); });
  bindNum('dotP', 0.5, 40, (v) => { S.doc.dots.p = Math.max(v, S.doc.dots.d + 0.2); requestCompute(); });
  bindNum('dotC', 0, 40, (v) => { S.doc.dots.c = v; requestCompute(); });
  bindNum('dotE', 0, 40, (v) => { S.doc.dots.e = v; requestCompute(); });
  radios('dotMode', (v) => { commit(); S.doc.dots.box = v === 'box'; requestCompute(); });
  onChange('dotStag', (el) => { commit(); S.doc.dots.stagger = el.checked; requestCompute(); });

  bindNum('logoMm', 20, 2000, (v) => { S.doc.logoMm = v; grid(); });
  bindNum('marginX', 2, 300, (v) => { S.doc.marginX = v; grid(); });
  bindNum('marginY', 2, 300, (v) => { S.doc.marginY = v; grid(); });
  bindNum('cornerMm', 0, 100, (v) => { S.doc.cornerMm = v; requestCompute(); });
  bindNum('sliver', 0, 50, (v) => { S.doc.sliver = v; requestCompute(); });
  bindNum('fiapo', 0, 2, (v) => { S.doc.fiapo = v; requestCompute(); });
  const rethin = () => { S.thin = null; updateThin(); thinIdx = -1; updateStatus(); requestBitmap(); };
  bindNum('minPvc', 0, 10, (v) => { S.doc.minPvc = v; rethin(); });
  bindNum('minCut', 0, 10, (v) => { S.doc.minCut = v; rethin(); });
  $('status').addEventListener('click', (e) => { if ((e.target as HTMLElement).closest('#thinNext')) nextThin(); });
  $('quality').addEventListener('change', (e) => { commit(); S.doc.quality = +(e.target as HTMLSelectElement).value; rebuild(false, false); fit(); });
  let thrT: ReturnType<typeof setTimeout> | undefined;
  bindRange('threshold', (v) => { S.doc.threshold = Math.round(v * 2.55); $('thrOut').textContent = v + '%'; clearTimeout(thrT); thrT = setTimeout(grid, 150); });
  onChange('invert', (el) => { commit(); S.doc.invert = el.checked; grid(); });
  $('thrAuto').addEventListener('click', () => {
    if (S.src?.kind !== 'raster') { toast('Logo vetorial: o limite só separa as cores escuras das claras do arquivo'); return; }
    commit();
    const a = autoThreshold(S.src.img);
    S.doc.threshold = a.threshold;
    S.doc.invert = a.invert;
    grid();
    syncPanel();
    toast(`Limite automático: ${Math.round(a.threshold / 2.55)}%${a.invert ? ', cores invertidas' : ''}`);
  });

  $('machineProfile').addEventListener('change', (e) => {
    const p = MACHINES[(e.target as HTMLSelectElement).value];
    if (!p) return;
    commit();
    Object.assign(S.doc.machine, p.machine);
    Object.assign(S.doc.sheet, p.bed);
    syncPanel();
    toast('Máquina: ' + p.name);
  });
  $('materialProfile').addEventListener('change', (e) => {
    const p = MATERIALS[(e.target as HTMLSelectElement).value];
    if (!p) return;
    commit();
    Object.assign(S.doc.machine, p.cut);
    Object.assign(S.doc, p.limits);
    rethin();
    syncPanel();
    toast('Material: ' + p.name);
  });
  bindNum('gPower', 1, 100, (v) => { S.doc.machine.power = v; });
  bindNum('gSpeed', 10, 20000, (v) => { S.doc.machine.speed = v; });
  bindNum('gPasses', 1, 20, (v) => { S.doc.machine.passes = Math.round(v); });
  bindNum('gSmax', 1, 100000, (v) => { S.doc.machine.smax = Math.round(v); });
  onChange('gM4', (el) => { commit(); S.doc.machine.m4 = el.checked; syncProfiles(); });
  bindNum('gKerf', 0, 1, (v) => { S.doc.machine.kerf = v; });
  onChange('gAir', (el) => { commit(); S.doc.machine.air = el.checked; });
  $('cutColor').addEventListener('change', (e) => { commit(); S.doc.color = (e.target as HTMLSelectElement).value; requestDraw(); });
  bindNum('stroke', 0.001, 1, (v) => { S.doc.stroke = v; });
  onChange('smooth', (el) => { commit(); S.doc.smooth = el.checked; S.tr = null; requestDraw(); updateStatus(); });
  onChange('outline', (el) => { commit(); S.doc.outline = el.checked; requestDraw(); updateStatus(); });

  // linha selecionada
  bindNum('selPos', -2000, 4000, (v) => { const l = findSel(S.sel) as Line | null; if (!l || !S.g || S.sel?.kind !== 'line') return; l.d = r2(v + plateDRange(S.g, S.doc.angle)[0]); requestCompute(); });
  bindNum('selThick', 0.3, 30, (v) => { const l = findSel(S.sel) as Line | null; if (!l || S.sel?.kind !== 'line') return; l.t = v; requestCompute(); });
  $('selDup').addEventListener('click', duplicateSel);
  $('selDel').addEventListener('click', deleteSel);

  // filete livre selecionado: comprimento e ângulo giram/esticam em volta do centro
  const editBridge = (fn: (b: FreeBridge, c: { cx: number; cy: number; len: number; ang: number }) => void) => {
    const b = findSel(S.sel) as FreeBridge | null;
    if (!b || S.sel?.kind !== 'bridge') return;
    delete b.auto;
    const { len, ang } = bridgeInfo(b);
    fn(b, { cx: (b.x1 + b.x2) / 2, cy: (b.y1 + b.y2) / 2, len, ang });
    requestCompute();
  };
  const place = (b: FreeBridge, cx: number, cy: number, len: number, angDeg: number) => {
    const a = (angDeg * Math.PI) / 180, ux = Math.cos(a), uy = -Math.sin(a);
    b.x1 = r2(cx - (ux * len) / 2); b.y1 = r2(cy - (uy * len) / 2);
    b.x2 = r2(cx + (ux * len) / 2); b.y2 = r2(cy + (uy * len) / 2);
  };
  bindNum('brLen', 0.5, 2000, (v) => editBridge((b, c) => place(b, c.cx, c.cy, v, c.ang)));
  bindNum('brW', 0.3, 30, (v) => editBridge((b) => { b.w = v; }));
  bindNum('brAng', -180, 180, (v) => editBridge((b, c) => place(b, c.cx, c.cy, c.len, v)));
  $('brDup').addEventListener('click', duplicateSel);
  $('brDel').addEventListener('click', deleteSel);

  $('defSave').addEventListener('click', () => {
    toast(saveDefaults(S.doc) ? 'Padrão guardado: o programa vai abrir com essas configurações' : 'Não deu para guardar neste navegador');
    syncPanel();
  });
  $('defApply').addEventListener('click', () => applySettings(savedDefaults() ?? defaultDoc(), savedDefaults() ? 'Seu padrão aplicado. Ctrl+Z desfaz.' : 'Sem padrão guardado: aplicado o de fábrica'));
  $('defClear').addEventListener('click', () => { clearDefaults(); applySettings(defaultDoc(), 'Voltou ao padrão de fábrica. Ctrl+Z desfaz.'); });

  hooks.panel = syncPanel;
  hooks.sel = syncSel;
  hooks.status = updateStatus;
}
