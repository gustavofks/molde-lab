/** Salvamento automático: recuperar o trabalho depois de fechar sem querer. */
import { parseProject, type ProjectFile } from '../../core';
import { S, openProject } from '../state';
import { $, toast } from '../util';
import { afterLoad } from './loaded';
import { currentProject, projectSource } from './project';

const ULTIMO = 'corta-ultimo';
let autoT: ReturnType<typeof setTimeout> | undefined;
export function scheduleAutosave() {
  if (!S.src || S.isTest) return;
  clearTimeout(autoT);
  autoT = setTimeout(() => {
    try { localStorage.setItem(ULTIMO, JSON.stringify(currentProject())); } catch { /* cheio ou bloqueado: segue sem */ }
  }, 1200);
}

/** Mostra "continuar de onde parou" se houver trabalho guardado. */
export function offerRecover() {
  let p: ProjectFile | null = null;
  try { const t = localStorage.getItem(ULTIMO); if (t) p = parseProject(t); } catch { p = null; }
  if (!p) return;
  const when = new Date(p.salvo);
  const hora = isNaN(+when) ? '' : ` (${when.toLocaleDateString('pt-BR')} ${when.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })})`;
  $('recoverName').textContent = p.nome + hora;
  $('recover').hidden = false;
  $('recoverYes').onclick = async () => {
    $('recover').hidden = true;
    openProject(await projectSource(p!), p!.nome, p!.doc);
    afterLoad(p!.nome);
    toast('Trabalho recuperado');
  };
  $('recoverNo').onclick = () => { $('recover').hidden = true; try { localStorage.removeItem(ULTIMO); } catch { /* nada */ } };
}
