/* Celular: barra de atalhos de baixo (cada pessoa escolhe as abas dela), aviso de internet, tela "Uso sem internet" (#/offline)
   e o quadro com o QR code do aplicativo no menu do nome. A cópia e o envio ficam em ../offline.js. */
import { html, useState, useEffect, S, Janela, nomePessoa, quandoBR, dataBR, toast, confirmar, equipe } from './base.js?v=10';

const O = window.VS_OFFLINE;
export const noApp = !!O?.noApp;
export const LINK_APP = 'https://fiscaliza-app.pages.dev/instalar/';

const CELULAR = matchMedia('(max-width:700px)');
export function useCelular() {
  const [sim, set] = useState(CELULAR.matches);
  useEffect(() => { const f = () => set(CELULAR.matches); CELULAR.addEventListener('change', f); return () => CELULAR.removeEventListener('change', f); }, []);
  return sim;
}

/* ---------------- atalhos de baixo ---------------- */
export const MAX_ATALHOS = 4;
const chave = () => 'vs_atalhos_' + (S.user?.id || '');
/* Os atalhos guardados que a pessoa ainda pode ver; sem escolha, os quatro mais usados em campo. */
export function atalhosDe(guardados, abas) {
  const pode = new Map(abas.map((a) => [a.id, a]));
  const l = (Array.isArray(guardados) ? guardados : ['visao', 'agenda', 'retornos', 'legislacao']).map((id) => pode.get(id)).filter(Boolean).slice(0, MAX_ATALHOS);
  return l.length ? l : abas.slice(0, MAX_ATALHOS);
}
/* Os atalhos em uso neste aparelho, com as abas que a pessoa vê. */
export const atalhosEmUso = (abas) => atalhosDe(lerAtalhos(), abas);
const lerAtalhos = () => { try { return JSON.parse(localStorage.getItem(chave()) || 'null'); } catch (e) { return null; } };

export function BarraDeBaixo({ abas, atual, icone, numero, onMais, maisAberto }) {
  const lista = atalhosEmUso(abas);
  return html`<nav class="vs-baixo" aria-label="Atalhos">
    ${lista.map((a) => html`<a key=${a.id} href=${'#/' + a.id} class=${a.id === atual && !maisAberto ? 'ativo' : ''} aria-current=${a.id === atual ? 'page' : null}>
      <i>${icone(a.id)}${numero(a.id)}</i><span>${a.nome}</span></a>`)}
    <button type="button" class=${maisAberto || !lista.some((a) => a.id === atual) ? 'ativo' : ''} aria-expanded=${maisAberto} onClick=${onMais}><i>${icone('menu')}</i><span>Mais</span></button>
  </nav>`;
}

export function EscolherAtalhos({ abas, icone, onFechar }) {
  const [ids, setIds] = useState(atalhosDe(lerAtalhos(), abas).map((a) => a.id));
  const nome = (id) => abas.find((a) => a.id === id)?.nome || id;
  const mover = (i, d) => { const l = [...ids]; [l[i], l[i + d]] = [l[i + d], l[i]]; setIds(l); };
  const salvar = () => { try { localStorage.setItem(chave(), JSON.stringify(ids)); toast('Atalhos salvos.'); } catch (e) { toast('Não consegui guardar neste aparelho.'); } onFechar(); };
  return html`<${Janela} titulo="Escolher os atalhos" onFechar=${onFechar}>
    <p class="note">São as abas da barra de baixo, até ${MAX_ATALHOS}. As outras continuam em "Mais".</p>
    <ul class="vs-atalhos">
      ${ids.map((id, i) => html`<li key=${id}><span class="vs-atalho-nome">${icone(id)} ${nome(id)}</span>
        <button type="button" disabled=${!i} aria-label=${'Subir ' + nome(id)} onClick=${() => mover(i, -1)}>▲</button>
        <button type="button" disabled=${i === ids.length - 1} aria-label=${'Descer ' + nome(id)} onClick=${() => mover(i, 1)}>▼</button>
        <button type="button" class="danger-btn" disabled=${ids.length === 1} aria-label=${'Tirar ' + nome(id)} onClick=${() => setIds(ids.filter((x) => x !== id))}>✕</button></li>`)}
    </ul>
    <p class="note">${ids.length < MAX_ATALHOS ? 'Toque para incluir:' : 'Para incluir outra, tire uma de cima.'}</p>
    <div class="vs-escolha">${abas.filter((a) => !ids.includes(a.id)).map((a) => html`<button type="button" key=${a.id} disabled=${ids.length >= MAX_ATALHOS} onClick=${() => setIds([...ids, a.id])}>+ ${a.nome}</button>`)}</div>
    <div class="vs-acoes" style="margin-top:16px"><button type="button" onClick=${onFechar}>Cancelar</button><button type="button" class="primary" onClick=${salvar}>Salvar</button></div>
  <//>`;
}

/* ---------------- internet e envio ---------------- */
function useSituacao() {
  const [s, set] = useState(null);
  useEffect(() => {
    if (!noApp) return undefined;
    let vivo = true;
    const f = () => O.situacao().then((x) => vivo && set(x)).catch(() => {});
    f(); addEventListener('vs-offline-mudou', f);
    return () => { vivo = false; removeEventListener('vs-offline-mudou', f); };
  }, []);
  return s;
}
/* Faixa no alto: só aparece sem internet, com algo por enviar ou com algo para a pessoa decidir. */
export function AvisoRede() {
  const s = useSituacao(); if (!s) return null;
  const n = s.fila.length, decidir = s.fila.filter((o) => o.erro).length;
  if (s.rede && !n) return null;
  return html`<a href="#/offline" class=${'vs-rede' + (decidir ? ' decidir' : '')} role="status">
    ${decidir ? html`<b>${decidir === 1 ? 'Uma alteração precisa' : decidir + ' alterações precisam'} da sua decisão</b>`
      : html`<b>${s.rede ? 'Enviando…' : 'Sem internet'}</b>${!s.rede ? ' · ' + (s.quando ? 'cópia de ' + quandoBR(s.quando) : 'nada guardado ainda') : ''}${n ? ` · ${n} para enviar` : ''}`}</a>`;
}

const TIPOS = { incluir: 'Incluir', mudar: 'Mudar', apagar: 'Apagar' }, ONDE = { agendamentos: 'Agenda', retornos: 'Retornos' };
const CAMPOS = { titulo: 'O quê', dia: 'Dia', hora: 'Horário', duracao_min: 'Duração (min)', equipes: 'Equipes', equipe_id: 'Equipe', endereco: 'Endereço', observacao: 'Observação', extras: 'Outros campos', cnpj: 'Empresa (CNPJ)',
  estabelecimento: 'Estabelecimento', data_vistoria: 'Data da vistoria', dias_retorno: 'Dias para retorno', concluido_em: 'Concluído em', em_contato: 'Em contato', fiscal_id: 'Fiscal' };
function valor(k, v) {
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return 'vazio';
  if (k === 'equipes') return v.map((id) => equipe(id)?.nome || '?').join(', ');
  if (k === 'equipe_id') return equipe(v)?.nome || '?';
  if (k === 'fiscal_id') return nomePessoa(v);
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return dataBR(v);
  if (k === 'hora') return v.slice(0, 5);
  return typeof v === 'object' ? Object.values(v).join(', ') || 'vazio' : String(v);
}
function Pendente({ o }) {
  const [ocupado, setOcupado] = useState(false);
  const fazer = async (oque) => {
    if (oque === 'deles' && o.problema !== 'conflito' && !(await confirmar('Descartar esta alteração? Ela não será enviada.', { ok: 'Descartar', danger: true }))) return;
    setOcupado(true); try { await O.decidir(o.n, oque); } finally { setOcupado(false); }
  };
  return html`<li class=${'vs-pend' + (o.erro ? ' decidir' : '')}>
    <div><b>${TIPOS[o.tipo]} · ${o.resumo || 'sem nome'}</b><small class="muted">${ONDE[o.tabela]} · ${quandoBR(o.quando)}</small></div>
    ${o.erro ? html`<p>${o.erro}${o.por ? ` (${nomePessoa(o.por)})` : ''}</p>` : ''}
    ${o.problema === 'conflito' ? html`<div class="vs-pend-dif">${o.campos.map((k) => html`<p><b>${CAMPOS[k] || k}</b><br />${o.tipo === 'apagar' ? '' : html`Seu: ${valor(k, o.dados[k])}<br />`}Agora no site: ${valor(k, o.noBanco[k])}</p>`)}</div>` : ''}
    ${o.erro ? html`<div class="vs-linha">
      ${o.problema === 'conflito' ? html`<button type="button" class="primary" disabled=${ocupado} onClick=${() => fazer('minha')}>${o.tipo === 'apagar' ? 'Apagar mesmo assim' : 'Usar o meu'}</button>
        <button type="button" disabled=${ocupado} onClick=${() => fazer('deles')}>Ficar com o do site</button>`
      : html`${o.problema !== 'apagado' ? html`<button type="button" class="primary" disabled=${ocupado} onClick=${() => fazer('tentar')}>Tentar de novo</button>` : ''}
        <button type="button" class="danger-btn" disabled=${ocupado} onClick=${() => fazer('deles')}>Descartar</button>`}</div>` : ''}
  </li>`;
}
export function UsoSemInternet() {
  const s = useSituacao();
  const [ocupado, setOcupado] = useState(false);
  if (!noApp) return html`<div class="panel"><h2>Uso sem internet</h2><p>Esta parte funciona só no aplicativo do celular. Para instalar, abra o menu do seu nome, no alto, e leia o QR code.</p></div>`;
  if (!s) return html`<div class="panel"><p class="vs-vazio">Carregando…</p></div>`;
  const agora = async () => {
    setOcupado(true);
    try { if (!(await O.conferirRede())) toast('Sem internet agora.'); else toast((await O.sincronizar(true)) ? 'Aparelho atualizado.' : 'Não consegui atualizar agora. Tente de novo.'); }
    catch (e) { toast('Não consegui atualizar agora. Tente de novo.'); } finally { setOcupado(false); }
  };
  return html`<div>
    <div class="panel">
      <h2>${s.rede ? 'Com internet' : 'Sem internet'}</h2>
      <p>${s.baixando ? 'Guardando a cópia no aparelho…' : s.quando ? `Última cópia: ${quandoBR(s.quando)}.` : 'O aparelho ainda não tem a cópia. Fique com internet por um instante.'}
        ${s.faltou ? ' Alguns itens não foram baixados; o app tenta de novo sozinho.' : ''}</p>
      <ul class="vs-lista-simples"><li>${s.normas} norma(s) com o texto inteiro</li><li>${s.baixados} de ${s.arquivos} arquivo(s), com a lista de atividades</li><li>Agenda, Retornos, Colinhas, informes, post-its e mensagens</li><li>Ruas, bairros e CEPs de Indaial</li></ul>
      <button type="button" class="primary" disabled=${ocupado || s.baixando} onClick=${agora}>${ocupado || s.baixando ? 'Atualizando…' : 'Atualizar agora'}</button>
      <p class="note" style="margin-top:12px">Sem internet dá para ler tudo isso e incluir, mudar e apagar na Agenda e nos Retornos. O resto pode ser lido, mas só muda com internet.</p>
    </div>
    <div class="panel"><h2>Para enviar${s.fila.length ? ` (${s.fila.length})` : ''}</h2>
      ${s.fila.length ? html`<ul class="vs-pends">${s.fila.map((o) => html`<${Pendente} key=${o.n} o=${o} />`)}</ul>` : html`<p class="vs-vazio">Tudo enviado.</p>`}</div>
  </div>`;
}

/* ---------------- QR code do aplicativo (menu do nome) ---------------- */
export function BaixarApp() {
  if (noApp) return null;
  return html`<a class="vs-qr" href="/instalar/" target="_blank" rel="noopener">
    <img src="/instalar/qr.svg" alt="QR code para baixar o aplicativo" width="132" height="132" />
    <span><b>Aplicativo para Android</b><small class="vs-qr-pc">Aponte a câmera do celular para baixar</small><small class="vs-qr-cel">Toque para baixar neste celular</small></span></a>`;
}
