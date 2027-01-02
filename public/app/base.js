/* Peças comuns das abas: componentes (Preact + htm), acesso ao Supabase, datas e nomes. */
import { html, render, useState, useEffect, useRef, useMemo, useCallback } from '../vendor/preact-htm.mjs?v=9ba34bb6';
import { criarMemoria } from './memoria.js?v=ddaff18e';
import { linkMapa, comCidade, traduzirErro, sessaoVencida, dataEstranha, SEM_CONEXAO, qtd } from './regras.js?v=4475add1';
export { html, render, useState, useEffect, useRef, useMemo, useCallback, qtd };
/* Barra de progresso do canto inferior (progresso.js): await comProgresso(trabalho, 'Gerando o PDF…'). */
export const comProgresso = (p, texto) => (window.VS_PROGRESSO ? window.VS_PROGRESSO.comProgresso(p, texto) : (typeof p === 'function' ? p() : p));

export const NIVEIS = { pendente: 'Aguardando liberação', fiscal: 'Fiscal', administrativo: 'Administrativo', coordenacao: 'Coordenação', administrador: 'Administrador' };

/* Estado da sessão: quem está logado, o perfil dele, equipes e pessoas. */
export const S = { sb: null, user: null, perfil: null, nivelReal: '', modo: null, equipes: [], pessoas: [], diasExtra: 1, semResposta: false, ouvintes: new Set() }; // semResposta: entrou, mas o perfil não pôde ser lido
export const avisar = () => { for (const f of S.ouvintes) f(); };
export function useSessao() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); S.ouvintes.add(f); return () => S.ouvintes.delete(f); }, []);
  return S;
}
export const veTudo = () => ['administrativo', 'coordenacao', 'administrador'].includes(S.perfil?.nivel);
export const podeModerar = () => ['coordenacao', 'administrador'].includes(S.perfil?.nivel);
export const ehAdministrador = () => S.perfil?.nivel === 'administrador';
export const SENHA_PADRAO = '12345678'; // de toda conta nova e de todo reset; a pessoa troca ao entrar
export const souAutor = (r) => r?.criado_por && r.criado_por === S.user?.id;
export const equipe = (id) => S.equipes.find((e) => e.id === id);
export const nomeEquipe = (id) => equipe(id)?.nome || 'Sem equipe';
export const pessoa = (id) => S.pessoas.find((p) => p.id === id);
/* Quem criou ou mudou aparece só com o primeiro nome; quem é Administrador aparece só como "Bot" e some das listas de pessoas
   para os outros (só ele mesmo se vê). O banco nem manda o perfil dele aos outros: autor que não está na lista é o "Bot"
   (o de conta excluída fica vazio no banco). */
export const pessoasVisiveis = () => (S.perfil?.nivel === 'administrador' ? S.pessoas : S.pessoas.filter((p) => p.nivel !== 'administrador'));
export const primeiroNome = (n) => String(n || '').trim().split(/\s+/)[0] || '';
export const nomeCompleto = (id) => { if (!id) return 'Coleta automática'; const p = pessoa(id); return !p || p.nivel === 'administrador' ? 'Bot' : (p.nome || p.email); };
export const nomePessoa = (id) => { const p = pessoa(id); return p && p.nivel !== 'administrador' && p.nome ? primeiroNome(p.nome) : nomeCompleto(id); };
/* Equipes em que a pessoa pode gravar: a própria (Fiscal) ou todas. */
export const equipesGravaveis = () => (veTudo() ? S.equipes : S.equipes.filter((e) => e.id === S.perfil?.equipe_id));

export async function carregarBase() {
  const sb = S.sb;
  const [p, e, ps, cfg, modo] = await Promise.all([
    sb.from('perfis').select('*').eq('id', S.user.id).maybeSingle(),
    sb.from('equipes').select('*').order('nome'),
    sb.from('perfis').select('*').order('nome'),
    sb.from('configuracoes').select('chave,valor'),
    sb.rpc('meu_modo'),
  ]);
  // Uma leitura que falhou não vira lista vazia: fica o que já estava na tela.
  const falhou = p.error || e.error || ps.error || cfg.error; if (falhou) throw falhou;
  const extra = (cfg.data || []).find((c) => c.chave === 'retorno_dias_extra');
  S.diasExtra = extra ? Number(extra.valor) : 1; S.semResposta = false;
  // Modo administrador (modo.js): vale o nível que o banco está usando agora; o do perfil continua o mesmo.
  S.modo = modo.data || null; S.nivelReal = p.data?.nivel || '';
  S.perfil = p.data && S.modo?.ativo ? { ...p.data, nivel: 'administrador' } : p.data; S.equipes = e.data || []; S.pessoas = ps.data || [];
  avisar();
}

/* Consulta ao banco com mensagem de erro em português. Se a sessão venceu, renova e repete uma vez (o banco tinha recusado o pedido
   antes de fazer qualquer coisa), sem a pessoa perceber; se não der para renovar, o shell.js volta à tela de entrada. */
export async function q(promessa) {
  let { data, error } = await promessa;
  if (error && sessaoVencida(error) && typeof promessa.then === 'function' && promessa.url && await window.APP_RENOVAR?.()) ({ data, error } = await promessa);
  if (error) throw new Error(msgErro(error));
  return data;
}
export function msgErro(e) {
  const m = String(e?.message || e || '');
  if (e?.name === 'AbortError' || /AbortError|aborted|Cancelado pelo usu/i.test(m)) return 'Cancelado.';
  if (/row-level security|permission denied|violates row-level/i.test(m)) return 'Sem permissão para isso.';
  return traduzirErro(m);
}
/* Uma gravação por vez: const [salvar, salvando] = useSalvar(async (e) => { … }). Dois cliques em Salvar não gravam duas vezes. */
export function useSalvar(gravar) {
  const [salvando, set] = useState(false), preso = useRef(false);
  const f = async (e) => {
    e?.preventDefault?.();
    if (preso.current) return;
    preso.current = true; set(true);
    try { await gravar(e); } catch (err) { if (!err?.avisado) { console.warn('Salvar', err); toast(msgErro(err)); } }
    finally { preso.current = false; set(false); }
  };
  return [f, salvando];
}
export const BotaoSalvar = ({ salvando, disabled, fazendo = 'Salvando…', children = 'Salvar' }) => html`<button type="submit" class="primary" disabled=${salvando || disabled}>${salvando ? fazendo : children}</button>`;
/* Quando uma lista não pôde ser lida: o motivo e "Tentar de novo" (nunca zero nem lista vazia, que pareceriam verdade). */
export const Falha = ({ erro, tentar: de_novo }) => html`<div class="vs-falha" role="alert"><p class="red">${erro}</p>${de_novo ? html`<button type="button" onClick=${() => de_novo()}>Tentar de novo</button>` : ''}</div>`;
/* No modo administrador a conta continua com o nome dela: avisa antes de gravar o que um Fiscal não conseguiria e que mostra quem fez. */
export async function nomeAVista(...equipes) {
  if (!S.modo?.ativo || (equipes.length && equipes.every((e) => e === S.perfil?.equipe_id))) return true;
  return window.caConfirm(`Um ${NIVEIS[S.nivelReal] || 'Fiscal'} não faz isto, e os outros vão ver o nome ${primeiroNome(S.perfil?.nome)} nesta mudança. Gravar mesmo assim?`, { ok: 'Gravar' });
}
/* Abre (ou baixa) um arquivo do armazenamento. No aplicativo do celular, sem internet, usa a cópia guardada no aparelho. */
export async function abrirDoArmazenamento(caminho, nome, { baixar = false } = {}) {
  const local = window.VS_OFFLINE?.noApp && !window.VS_OFFLINE.rede() ? await window.VS_OFFLINE.arquivo(caminho) : null;
  const clicar = (href, arquivo) => { const l = document.createElement('a'); l.href = href; l.rel = 'noopener'; if (arquivo) l.download = arquivo; document.body.appendChild(l); l.click(); l.remove(); };
  if (local) { const u = URL.createObjectURL(local); clicar(u, nome); setTimeout(() => URL.revokeObjectURL(u), 60000); toast('Arquivo salvo em Downloads. Toque no aviso do Android para abrir.'); return; }
  const { data, error } = await S.sb.storage.from('arquivos').createSignedUrl(caminho, baixar ? 120 : 300, baixar ? { download: nome } : undefined);
  if (error) { toast(msgErro(error)); return; }
  if (baixar) clicar(data.signedUrl); else window.open(data.signedUrl, '_blank', 'noopener');
}
export const toast = (m) => window.CA_TOAST?.(m);
export const confirmar = (m, o) => window.caConfirm(m, o);
export async function tentar(f, ok) {
  try { const r = await f(); if (ok) toast(ok); dispatchEvent(new Event('vs-mudou')); return r; } catch (e) { toast(msgErro(e)); if (e && typeof e === 'object') e.avisado = true; throw e; }
}

/* Datas (dia sem fuso: "2026-12-16"). */
export const hojeISO = () => { const d = new Date(); return iso(d); };
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const deISO = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const somaDias = (s, n) => { const d = deISO(s); d.setDate(d.getDate() + n); return iso(d); };
export const difDias = (a, b) => Math.round((deISO(a) - deISO(b)) / 86400000);
export const dataBR = (s) => (s ? deISO(s).toLocaleDateString('pt-BR') : '');
export const quandoBR = (ts) => {
  if (!ts) return ''; const d = new Date(ts), hoje = hojeISO(), dia = iso(d);
  const h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (dia === hoje) return 'hoje às ' + h;
  if (dia === somaDias(hoje, -1)) return 'ontem às ' + h;
  return d.toLocaleDateString('pt-BR') + ' às ' + h;
};
/* Campo de data sempre em dd/mm/aaaa (o campo nativo do navegador segue o idioma do computador e pode vir em mm/dd/aaaa).
   valor e onTroca usam "2026-12-16"; o botão do calendário abre o seletor do próprio navegador. */
export const isoParaBR = (s) => (/^\d{4}-\d{2}-\d{2}/.test(String(s || '')) ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) + '/' + String(s).slice(0, 4) : '');
export const brParaISO = (t) => {
  const m = String(t || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/); if (!m) return '';
  const a = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]), d = new Date(a, m[2] - 1, m[1]);
  return d.getFullYear() === a && d.getDate() === Number(m[1]) && d.getMonth() === m[2] - 1 ? iso(d) : ''; // ano 0026 ou 31/02 não valem
};
const mascaraData = (t) => { const n = String(t).replace(/\D/g, '').slice(0, 8); return n.length > 4 ? n.slice(0, 2) + '/' + n.slice(2, 4) + '/' + n.slice(4) : n.length > 2 ? n.slice(0, 2) + '/' + n.slice(2) : n; };
export function CampoData({ valor, onTroca, required, min = '1800-01-01', max = '2100-12-31', title, aria, autofocus }) {
  const [txt, setTxt] = useState(isoParaBR(valor));
  const nativo = useRef(null), campo = useRef(null);
  // Data que não existe ou fora do período: o que foi digitado fica à vista, o formulário não é enviado e o navegador mostra o motivo no campo.
  const problema = dataEstranha(txt, brParaISO(txt), min, max);
  useEffect(() => { campo.current?.setCustomValidity(problema); }, [problema]);
  useEffect(() => { if (brParaISO(txt) !== (valor || '')) setTxt(isoParaBR(valor)); }, [valor]);
  const digitar = (e) => {
    const t = mascaraData(e.target.value); setTxt(t);
    const v = brParaISO(t);
    e.target.setCustomValidity(dataEstranha(t, v, min, max)); // na hora: Enter logo depois de digitar já vale
    if (v && (!min || v >= min) && (!max || v <= max)) onTroca(v); else if (!t) onTroca('');
  };
  const abrir = () => { const n = nativo.current; if (!n) return; try { n.showPicker(); } catch (err) { n.click(); } };
  return html`<span class="vs-data" title=${title}>
    <input ref=${campo} type="text" inputmode="numeric" placeholder="dd/mm/aaaa" aria-invalid=${problema ? 'true' : null} title=${problema || null} maxlength="10" autocomplete="off" required=${required} autofocus=${autofocus} aria-label=${aria || title}
      value=${txt} onInput=${digitar} />
    <button type="button" class="vs-data-cal" aria-label="Abrir o calendário" title="Abrir o calendário" onClick=${abrir}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14v15H5zM5 9h14M9 3v4M15 3v4" /></svg></button>
    <input ref=${nativo} type="date" tabindex="-1" aria-hidden="true" class="vs-data-nativo" min=${min} max=${max} value=${valor || ''}
      onChange=${(e) => { if (e.target.value) { onTroca(e.target.value); setTxt(isoParaBR(e.target.value)); } }} />
  </span>`;
}
export const DIAS_SEMANA = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'];
/* Quem fez: "por Ana, hoje às 10:12" e, se mudou, "mudado por Bruno". */
export function Autor({ r, curto }) {
  if (!r) return null;
  const mudou = r.atualizado_por && r.atualizado_em && Math.abs(new Date(r.atualizado_em) - new Date(r.criado_em)) > 2000;
  return html`<span class="vs-autor">por <b>${nomePessoa(r.criado_por)}</b>${curto ? '' : ', ' + quandoBR(r.criado_em)}${mudou && !curto
    ? html` · mudado por <b>${nomePessoa(r.atualizado_por)}</b>, ${quandoBR(r.atualizado_em)}` : ''}</span>`;
}

/* Mudanças ainda não salvas: useNaoSalvo(mudou) numa tela (ou uma Janela aberta com algo mudado) faz o app perguntar antes de trocar de aba,
   e o navegador antes de fechar ou recarregar a página. */
const rascunhos = new Set(), temRascunho = () => [...rascunhos].some((f) => f());
function usePergunta(f) { useEffect(() => { rascunhos.add(f); return () => rascunhos.delete(f); }, []); }
export function useNaoSalvo(mudou) { const m = useRef(mudou); m.current = !!mudou; usePergunta(useRef(() => m.current).current); }
let podeIr = false, perguntando = false;
addEventListener('beforeunload', (e) => { if (temRascunho()) { e.preventDefault(); e.returnValue = ''; } });
/* Este ouvinte é o primeiro: volta o endereço de antes e só troca de tela se a pessoa confirmar. */
addEventListener('hashchange', async (e) => {
  if (podeIr) { podeIr = false; return; }
  if (!temRascunho()) return;
  const destino = new URL(e.newURL).hash || '#/visao', antes = new URL(e.oldURL);
  e.stopImmediatePropagation(); history.replaceState(null, '', antes.pathname + antes.search + (antes.hash || '#/visao'));
  if (perguntando) return;
  perguntando = true;
  const sair = await window.caConfirm('Sair sem salvar? O que você mudou nesta tela será perdido.', { ok: 'Sair sem salvar', cancel: 'Continuar aqui', danger: true });
  perguntando = false; if (!sair || destino === location.hash) return;
  podeIr = true; location.hash = destino;
});

/* Janela de formulário (dialog nativo). Clicar fora, Esc ou ✕ com algo mudado num formulário (também listas e caixas) pergunta antes de fechar. */
let janelas = 0;
const estadoDe = (c) => (/^(checkbox|radio)$/.test(c.type) ? String(c.checked) : c.value);
export function Janela({ titulo, onFechar, children, larga }) {
  const ref = useRef(null), antes = useRef(new Map()), mexidos = useRef(new Set()), fora = useRef(false), veio = useRef(document.activeElement), id = useRef('dlg' + ++janelas); // antes: o que cada campo tinha quando a pessoa entrou nele
  useEffect(() => {
    const d = ref.current; if (!d) return undefined;
    const serve = (c) => c.matches?.('form :is(textarea,select,input):not([type=search],[type=file],[data-solto])'), guardar = (c) => { if (serve(c) && !antes.current.has(c)) antes.current.set(c, estadoDe(c)); };
    const entrou = (e) => guardar(e.target), mexeu = (e) => { if (!serve(e.target)) return; if (!antes.current.has(e.target)) antes.current.set(e.target, null); mexidos.current.add(e.target); };
    d.querySelectorAll('textarea,select,input').forEach(guardar);
    d.addEventListener('focusin', entrou); d.addEventListener('input', mexeu, true); d.addEventListener('change', mexeu, true);
    if (!d.open) d.showModal();
    return () => {
      d.removeEventListener('focusin', entrou); d.removeEventListener('input', mexeu, true); d.removeEventListener('change', mexeu, true);
      // Ao fechar, o foco volta para onde a pessoa estava (ou para o conteúdo, se aquilo saiu da tela).
      setTimeout(() => { if (document.activeElement && document.activeElement !== document.body) return;
        const v = veio.current; (v?.isConnected && v !== document.body ? v : document.querySelector('#conteudo:not(.vazio)'))?.focus({ preventScroll: true }); });
    };
  }, []);
  const mudou = useRef(() => [...mexidos.current].some((c) => c.isConnected && estadoDe(c) !== antes.current.get(c))).current;
  usePergunta(mudou);
  const fechar = async () => {
    if (mudou() && !(await window.caConfirm('Fechar sem salvar? O que você mudou será perdido.', { ok: 'Fechar sem salvar', cancel: 'Continuar editando', danger: true }))) return;
    onFechar();
  };
  return html`<dialog ref=${ref} aria-labelledby=${id.current} class=${'vs-dlg' + (larga ? ' larga' : '')} onCancel=${(e) => { if (e.target !== ref.current) return; e.preventDefault(); fechar(); }}
    onPointerDown=${(e) => { fora.current = e.target === ref.current; }} onClick=${(e) => { if (e.target === ref.current && fora.current) fechar(); }}>
    <div class="vs-dlg-top"><h3 id=${id.current}>${titulo}</h3><button type="button" class="link-btn" aria-label="Fechar" onClick=${fechar}>✕</button></div>
    ${children}
  </dialog>`;
}

/* Título da aba do navegador: a tela aberta e, na frente, quantas mensagens falta ler. */
const aba = { nome: '', novas: 0, alerta: '' }; // alerta: o título enquanto a aba pisca (aba-piscando.js)
export function tituloDaAba(muda) { Object.assign(aba, muda); if (aba.nome) document.title = (aba.novas ? `(${aba.novas > 99 ? '99+' : aba.novas}) ` : '') + (aba.alerta || aba.nome); }

/* Texto com os endereços (http://, https:// e www.) virando links que abrem em outra aba. */
const RE_REGISTRO = /^https?:\/\/([^/]+)\/(#\/(retornos|agenda)\/[0-9a-f-]{36})$/i;
const RE_LINK = /(https?:\/\/[^\s<>"']+|www\.[^\s<>"']+)/gi;
export function comLinks(texto) {
  const partes = String(texto || '').split(RE_LINK);
  return partes.map((t, i) => {
    if (i % 2 === 0) return t;
    const fim = (t.match(/[.,;:!?)\]]+$/) || [''])[0], url = fim ? t.slice(0, -fim.length) : t; // pontuação no fim não faz parte do link
    const reg = url.match(RE_REGISTRO); // retorno ou agendamento anexado a uma mensagem: abre aqui mesmo
    if (reg && (reg[1] === location.host || /(^|\.)fiscaliza-app\.pages\.dev$/.test(reg[1]))) return [html`<a class="vs-anexo" href=${reg[2]} onClick=${(e) => e.stopPropagation()}>Abrir o ${reg[3] === 'agenda' ? 'agendamento' : 'retorno'}</a>`, fim];
    const href = /^www\./i.test(url) ? 'https://' + url : url;
    return [html`<a href=${href} target="_blank" rel="noopener noreferrer" onClick=${(e) => e.stopPropagation()}>${url}</a>`, fim];
  });
}

/* O "?" ao lado de um título: a explicação da tela só aparece para quem pede. Fecha ao clicar fora ou no Esc. */
export function Ajuda({ sobre, children }) {
  const [aberta, setAberta] = useState(false), caixa = useRef(null);
  useEffect(() => {
    if (!aberta) return undefined;
    const fora = (e) => { if (!caixa.current?.contains(e.target)) setAberta(false); }, tecla = (e) => { if (e.key === 'Escape') { setAberta(false); caixa.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', fora); document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('pointerdown', fora); document.removeEventListener('keydown', tecla); };
  }, [aberta]);
  return html`<span class="vs-ajuda" ref=${caixa}><button type="button" aria-expanded=${aberta} aria-label=${'Como funciona: ' + sobre} title="Como funciona" onClick=${() => setAberta(!aberta)}>?</button>
    ${aberta ? html`<span class="vs-ajuda-txt" role="note">${children}</span>` : ''}</span>`;
}

/* As partes de uma aba, cada uma com endereço próprio (#/usuarios/equipes): o botão Voltar funciona e o endereço pode ser guardado. */
export function useParte(aba, ids) {
  const ler = () => { const [, a, p] = location.hash.split(/[/?]/); return a !== aba ? null : ids.includes(p) ? p : ids[0]; };
  const [parte, set] = useState(ler() || ids[0]);
  useEffect(() => { const f = () => { const p = ler(); if (p) set(p); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return ids.includes(parte) ? parte : ids[0];
}
export const Partes = ({ aba, rotulo, lista, parte }) => html`<nav class="vs-mn-partes" aria-label=${rotulo}>${lista.map(([k, t]) => html`<a href=${`#/${aba}/${k}`} class=${k === parte ? 'ativo' : ''} aria-current=${k === parte ? 'page' : null}>${t}</a>`)}</nav>`;

/* Endereço que abre um registro (#/retornos/<id>, #/agenda/<id>), usado no link anexado às mensagens. Depois de abrir, o endereço volta a ser o da aba. */
export const linkDoRegistro = (aba, id) => `${location.origin}/#/${aba}/${id}`;
export function useAlvo(aba, tabela, abrir) {
  const f = useRef(abrir); f.current = abrir;
  useEffect(() => {
    const ver = async () => {
      const [, a, id] = location.hash.split('/'); if (a !== aba || !/^[0-9a-f-]{36}$/i.test(id || '')) return;
      history.replaceState(null, '', '#/' + aba);
      try { const r = await q(S.sb.from(tabela).select('*').eq('id', id).maybeSingle()); if (r) f.current(r); else toast('Não achei. Pode ter sido apagado ou ser de outra equipe.'); } catch (e) { toast(msgErro(e)); }
    };
    ver(); addEventListener('hashchange', ver); return () => removeEventListener('hashchange', ver);
  }, []);
}

/* Campo de formulário com rótulo. */
export const Campo = ({ rotulo, children, dica }) => html`<label class="vs-campo"><span>${rotulo}</span>${children}${dica ? html`<small class="muted">${dica}</small>` : ''}</label>`;

export function SeletorEquipe({ valor, onTroca, todas, vazio, aria }) {
  const lista = todas ? S.equipes : equipesGravaveis();
  return html`<select aria-label=${aria} value=${valor || ''} onChange=${(e) => onTroca(e.target.value || null)}>
    ${vazio ? html`<option value="">${vazio}</option>` : ''}
    ${lista.map((e) => html`<option value=${e.id}>${e.nome}</option>`)}
  </select>`;
}

export const Etiqueta = ({ equipeId }) => { const e = equipe(equipeId); return e ? html`<span class="vs-tag" style=${'--tag:' + e.cor}>${e.nome}</span>` : null; };

/* ---------- o que cada aba já leu (memoria.js) ----------
   Uma leitura é [nome, função]. useLeitura mostra na hora o que já foi lido e lê de novo por trás; adiantarLeitura lê antes de a aba abrir.
   Sair da conta apaga tudo. */
const memoria = criarMemoria(() => [S.user?.id, S.perfil?.nivel, S.perfil?.equipe_id].join('|'));
document.addEventListener('app-leave', memoria.esquecer);
export const { lembrado, lembrar } = memoria;
export const adiantarLeitura = ([chave, carregar]) => memoria.adiantar(chave, carregar);
export const useLeitura = ([chave, carregar], tabelas) => useDados(carregar, tabelas, [chave], chave);
/* Quantas leituras de tela estão a caminho, para o carregamento por trás esperar a vez. */
let lendo = 0;
export const telaLendo = () => lendo > 0;

/* Carrega dados e recarrega quando algo muda no banco (tempo real do Supabase). chave: o nome da leitura na memória (useLeitura). */
export function useDados(carregar, tabelas, deps = [], chave = '') {
  const [st, set] = useState(() => ({ dados: lembrado(chave) ?? null, erro: '' })), vale = useRef(null);
  const ler = useCallback(async (junto) => {
    lendo++;
    // Uma resposta atrasada, de quando a tela mostrava outra coisa, não troca a de agora.
    try { const dados = await memoria.ler(chave, carregar, junto); if (vale.current === ler) set({ dados, erro: '' }); }
    catch (e) { if (vale.current === ler) set((s) => ({ dados: s.dados, erro: msgErro(e) })); }
    finally { lendo--; }
  }, deps);
  const rodar = useCallback(() => ler(false), [ler]);
  useEffect(() => {
    vale.current = ler;
    const antes = lembrado(chave); if (antes !== undefined) set((s) => (s.dados === antes ? s : { dados: antes, erro: '' }));
    ler(true);
    let canal = null, t = null;
    if (tabelas?.length && S.sb?.channel) {
      canal = S.sb.channel('vs-' + tabelas.join('-') + '-' + Math.random().toString(36).slice(2));
      for (const tb of tabelas) canal.on('postgres_changes', { event: '*', schema: 'public', table: tb }, () => { clearTimeout(t); t = setTimeout(rodar, 300); });
      canal.subscribe();
    }
    const local = () => { clearTimeout(t); t = setTimeout(rodar, 50); }; // gravação feita nesta tela
    addEventListener('vs-mudou', local); addEventListener('online', local); // a internet voltou: lê de novo sozinho
    return () => { clearTimeout(t); removeEventListener('vs-mudou', local); removeEventListener('online', local); if (canal) S.sb.removeChannel(canal); };
  }, [rodar]);
  return { ...st, recarregar: rodar };
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Ruas de Indaial guardadas no banco (lidas uma vez por sessão; lista vazia é lida de novo na próxima vez), para sugerir no campo de endereço. */
let ruas = null;
export async function carregarRuas(forcar) {
  if (ruas?.length && !forcar) return ruas;
  const tudo = [];
  for (let i = 0; i < 30; i++) {
    let r = await S.sb.from('enderecos').select('logradouro,bairro,bairros,tipo').order('logradouro').range(i * 1000, i * 1000 + 999);
    if (r.error && /bairros|tipo/.test(r.error.message || '')) r = await S.sb.from('enderecos').select('logradouro,bairro').order('logradouro').range(i * 1000, i * 1000 + 999);
    if (r.error) throw r.error;
    tudo.push(...(r.data || [])); if (!r.data || r.data.length < 1000) break;
  }
  ruas = tudo; numerosCache.clear(); return ruas;
}
/* Números cadastrados de uma rua (com CEP, complemento e bairro), lidos só quando a pessoa já escolheu a rua. */
const numerosCache = new Map();
export async function numerosDaRua(rua) {
  if (numerosCache.has(rua)) return numerosCache.get(rua);
  const { data, error } = await S.sb.from('endereco_numeros').select('numero,cep,complemento,bairro').eq('rua', rua).limit(3000);
  const lista = error ? [] : (data || []).sort((a, b) => (parseInt(a.numero) || 0) - (parseInt(b.numero) || 0) || a.numero.localeCompare(b.numero));
  numerosCache.set(rua, lista); return lista;
}
export const enderecoCompleto = (rua, n) => `${rua}, ${n.numero}${n.complemento ? ' (' + n.complemento + ')' : ''}${n.bairro ? ' - ' + n.bairro : ''}${n.cep ? ', CEP ' + n.cep : ''}`;
export const semAcento = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* Campo de endereço com sugestões das ruas de Indaial (a partir da 2ª letra) e o Google Maps (o endereço só vai para o Google quando a pessoa pede).
   Sem cidade escrita, o mapa procura em Indaial. */
export function CampoEndereco({ valor, onTroca, rotulo = 'Endereço (opcional)' }) {
  const [mapa, setMapa] = useState(false), [lista, setLista] = useState([]), [aberto, setAberto] = useState(false), [sel, setSel] = useState(-1), [nums, setNums] = useState({ rua: '', lista: [] });
  const campo = useRef(null);
  useEffect(() => { let vivo = true; carregarRuas().then((r) => vivo && setLista(r)).catch(() => {}); return () => { vivo = false; }; }, []);
  const v = String(valor || '');
  const tem = v.trim().length > 3;
  const t = semAcento(v.trim());
  // 1º passo: a rua (a partir da 2ª letra). 2º passo, depois da vírgula: o número, com CEP e bairro quando o mapa tem.
  const virg = v.indexOf(',');
  const ruaEscrita = virg > 0 ? v.slice(0, virg).trim() : '';
  const rua = ruaEscrita ? lista.find((r) => semAcento(r.logradouro) === semAcento(ruaEscrita)) : null;
  const resto = virg > 0 ? v.slice(virg + 1).trim() : '';
  useEffect(() => {
    if (!rua || nums.rua === rua.logradouro) return;
    let vivo = true; numerosDaRua(rua.logradouro).then((l) => vivo && setNums({ rua: rua.logradouro, lista: l })).catch(() => {});
    return () => { vivo = false; };
  }, [rua?.logradouro]);
  let sugestoes = [];
  if (t.length >= 2 && virg < 0) {
    const comeca = [], contem = [];
    for (const r of lista) { const n = semAcento(r.logradouro); if (n.startsWith(t) || n.split(' ').some((w) => w.startsWith(t))) comeca.push(r); else if (n.includes(t)) contem.push(r); }
    sugestoes = comeca.concat(contem).slice(0, 12).map((r) => ({ texto: r.logradouro + ', ', b: r.logradouro, s: (r.bairros?.length ? r.bairros.slice(0, 3).join(', ') : r.bairro) || r.tipo || 'Indaial', foco: true }));
  } else if (rua && !/ - |CEP/.test(resto)) {
    const n = resto.replace(/\s+/g, '');
    const daRua = nums.rua === rua.logradouro ? nums.lista : [];
    sugestoes = daRua.filter((x) => !n || semAcento(x.numero).startsWith(semAcento(n))).slice(0, 12)
      .map((x) => ({ texto: enderecoCompleto(rua.logradouro, x), b: rua.logradouro + ', ' + x.numero + (x.complemento ? ' (' + x.complemento + ')' : ''), s: [x.bairro, x.cep && 'CEP ' + x.cep].filter(Boolean).join(' · ') || 'Indaial' }));
    if (!sugestoes.length && /^\d+[a-z]?$/i.test(n)) {
      const bs = rua.bairros?.length ? rua.bairros : rua.bairro ? [rua.bairro] : [];
      sugestoes = bs.slice(0, 6).map((b) => ({ texto: `${rua.logradouro}, ${n} - ${b}`, b: `${rua.logradouro}, ${n}`, s: b }));
    }
  }
  const mostrar = aberto && sugestoes.length > 0;
  const escolher = (x) => { onTroca(x.texto); setAberto(!!x.foco); setSel(-1); setTimeout(() => campo.current?.focus(), 0); };
  const tecla = (e) => {
    if (!mostrar) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((sel + 1) % sugestoes.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setSel((sel - 1 + sugestoes.length) % sugestoes.length); }
    else if (e.key === 'Enter' && sel >= 0) { e.preventDefault(); escolher(sugestoes[sel]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setAberto(false); }
  };
  return html`<div class="vs-campo"><span>${rotulo}</span>
    <div class="vs-linha"><div class="vs-sug-caixa">
        <input ref=${campo} value=${valor} maxlength="300" placeholder="Comece a digitar a rua; depois, o número" autocomplete="off" role="combobox" aria-expanded=${mostrar}
          onInput=${(e) => { onTroca(e.target.value); setAberto(true); setSel(-1); }} onFocus=${() => setAberto(true)} onBlur=${() => setTimeout(() => setAberto(false), 150)} onKeyDown=${tecla} />
        ${mostrar ? html`<ul class="vs-sug" role="listbox">${sugestoes.map((x, i) => html`<li role="option" aria-selected=${i === sel} class=${i === sel ? 'sel' : ''}
          onMouseDown=${(e) => { e.preventDefault(); escolher(x); }}><b>${x.b}</b><small>${x.s}</small></li>`)}</ul>` : ''}
      </div>
      <button type="button" disabled=${!tem} onClick=${() => setMapa(!mapa)}>${mapa ? 'Esconder mapa' : 'Ver no mapa'}</button>
      ${tem ? html`<a class="vs-btn" href=${linkMapa(v)} target="_blank" rel="noopener noreferrer">Abrir no Google Maps</a>` : ''}</div>
    ${tem ? html`<small class="muted">No mapa: ${comCidade(v)}</small>` : ''}
    ${mapa && tem ? html`<iframe class="vs-mapa" title="Mapa" loading="lazy" referrerpolicy="no-referrer" src=${'https://www.google.com/maps?q=' + encodeURIComponent(comCidade(v)) + '&output=embed'}></iframe>` : ''}
  </div>`;
}
export const LinkMapa = ({ endereco, children }) => String(endereco || '').trim()
  ? html`<a href=${linkMapa(endereco)} target="_blank" rel="noopener noreferrer" title="Abrir no Google Maps" onClick=${(e) => e.stopPropagation()}>${children || endereco}</a>` : null;

/* Botões para escolher a equipe exibida (para quem vê todas as equipes). */
export function BotoesEquipe({ valor, onTroca }) {
  return html`<div class="vs-botoes-eq" role="group" aria-label="Equipe exibida">
    <button type="button" class=${!valor ? 'ativo' : ''} onClick=${() => onTroca('')}>Todas</button>
    ${S.equipes.map((e) => html`<button type="button" class=${valor === e.id ? 'ativo' : ''} style=${'--tag:' + e.cor} onClick=${() => onTroca(e.id)}>${e.nome}</button>`)}
  </div>`;
}

/* Chamada à função do servidor "legislacao" (contas, coleta, Diário Oficial, ruas). */
export async function funcao(body) {
  const { data, error } = await S.sb.functions.invoke('legislacao', { body });
  if (data?.erro) throw new Error(data.erro);
  if (error) {
    let m = ''; try { m = (await error.context?.json?.())?.erro || ''; } catch (e) { /* sem corpo */ }
    throw new Error(m || (/Fetch/.test(error.name || '') ? SEM_CONEXAO : 'O servidor não respondeu. Tente de novo em alguns minutos.'));
  }
  return data;
}
