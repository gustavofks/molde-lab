import { bindExport } from './app/export';
import { bindExamples, bindFiles, loadExample, offerRecover, saveProject, scheduleAutosave } from './app/files';
import { bindPanel, syncPanel } from './app/panel';
import { bindSheet } from './app/sheet';
import { bindCrop } from './app/crop';
import { S, hooks, redo, requestDraw, undo } from './app/state';
import { $, toast } from './app/util';
import { fit, readCss, setTool, setView, V, zoomAt } from './app/view';
import type { Tool, View } from './app/state';

readCss();
bindPanel();
bindExamples();
bindFiles();
bindExport();
bindSheet();
bindCrop();

document.querySelectorAll<HTMLElement>('.tb[data-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool as Tool)));
document.querySelectorAll<HTMLElement>('.views button').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view as View)));
$('undoBtn').addEventListener('click', () => { if (undo()) toast('Desfeito'); });
$('redoBtn').addEventListener('click', () => { if (redo()) toast('Refeito'); });
$('zoomIn').addEventListener('click', () => zoomAt(V.cw / 2, V.ch / 2, 1.25));
$('zoomOut').addEventListener('click', () => zoomAt(V.cw / 2, V.ch / 2, 0.8));
$('saveBtn').addEventListener('click', saveProject);
document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(); }
});
$('zoomFit').addEventListener('click', () => { V.autoFit = true; fit(); });

const theme = () => { readCss(); requestDraw(); syncThemeBtn(); };
const darkMq = matchMedia('(prefers-color-scheme: dark)');
darkMq.addEventListener('change', theme);
new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'class'] });
// tema claro/escuro: começa pelo do sistema; o botão troca e a escolha fica salva
const isDark = () => (document.documentElement.dataset.theme ?? (darkMq.matches ? 'dark' : 'light')) === 'dark';
function syncThemeBtn() {
  const dark = isDark();
  $('themeBtn').title = dark ? 'Mudar para modo claro' : 'Mudar para modo escuro';
  $('themeBtn').setAttribute('aria-label', $('themeBtn').title);
  $('themeBtn').dataset.mode = dark ? 'dark' : 'light';
}
$('themeBtn').addEventListener('click', () => {
  const next = isDark() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem('corta-theme', next); } catch { /* sem armazenamento: vale só nesta sessão */ }
});
syncThemeBtn();
document.fonts?.ready.then(theme).catch(() => {});

syncPanel();
hooks.changed = scheduleAutosave;
loadExample().finally(offerRecover);

// acesso para depuração no console
Object.assign(window, { corta: S, cortaView: V });
