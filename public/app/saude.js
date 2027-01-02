/* Saúde do app (Manutenção, só o Administrador): o que está funcionando, quanto do plano grátis está em uso, os acessos e o que pode ser excluído.
   As contas ficam em saude-regras.js; os números vêm de saude_do_app() e uso_do_app() (supabase/uso-recursos.sql). */
import { html, useState, useEffect, S, q, msgErro, funcao, hojeISO, quandoBR, dataBR, pessoasVisiveis } from './base.js?v=8e0cd57f';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { URL_TEMPO } from './tempo.js?v=f787d822';
import { medidores, ocupacao, ritmo, diasDeAcesso, podeExcluir, contarEnvios, LIMITES, PAINEL, tamanho, num } from './saude-regras.js?v=d89f80e7';

const mesAno = (m) => m.slice(5, 7) + '/' + m.slice(0, 4);
/* ---------------------------------------------------------------- saúde do app */
const horasDesde = (ts) => (Date.now() - new Date(ts)) / 3600000;
const comPrazo = (p, s = 25) => Promise.race([p, new Promise((_, nao) => setTimeout(() => nao(new Error('demorou demais para responder')), s * 1000))]);
const TAREFAS = { 'coleta-manha': 'Busca das 6h nos Diários Oficiais', 'coleta-tarde': 'Busca das 18h no Diário dos Municípios', 'aniversarios-madrugada': 'Avisos de aniversário (madrugada)', 'aniversarios-manha': 'Avisos de aniversário (manhã)', 'feriado-madrugada': 'Aviso de feriado (madrugada)', 'feriado-manha': 'Aviso de feriado (manhã)', 'diarios-limpeza': 'Limpeza dos Diários com mais de 1 ano' };

/* Cada conferência devolve [situação, o que achou, o que fazer]; "ok", "atencao" ou "erro". manual = parte do manual com o passo a passo. */
const CONFERENCIAS = [
  { nome: 'Banco de dados', manual: 'supabase', f: async () => {
    const t = Date.now(); await q(S.sb.from('configuracoes').select('chave').limit(1)); const s = (Date.now() - t) / 1000;
    return s > 4 ? ['atencao', `Respondeu, mas devagar (${s.toFixed(1).replace('.', ',')} s).`, 'Confira a sua internet e tente de novo em alguns minutos.'] : ['ok', 'Respondendo normalmente.'];
  }, falha: 'O banco não respondeu. Confira a internet; se só o Fiscaliza não abre, veja se o Supabase pausou o projeto.' },
  { nome: 'Função do servidor e alertas do INMET', manual: 'funcao', f: async () => { await funcao({ acao: 'inmet_alertas' }); return ['ok', 'Respondendo normalmente.']; },
    falha: 'Sem ela, não dá para criar contas, resetar senhas nem buscar os Diários. Se o erro falar em INMET, é só o site deles fora do ar: espere algumas horas.' },
  { nome: 'Diário dos Municípios (Indaial)', manual: 'diario', f: async () => {
    const [d] = await q(S.sb.from('dom_dias').select('conferido_em').order('conferido_em', { ascending: false }).limit(1));
    if (!d) return ['atencao', 'Ainda não foi buscado.', 'Abra a aba Diário Oficial e clique em Buscar.'];
    return horasDesde(d.conferido_em) > 26 ? ['erro', 'Última busca ' + quandoBR(d.conferido_em) + '.', 'Abra a aba Diário Oficial e clique em Buscar. Se der erro por mais de 2 dias, o site do Diário pode ter mudado.'] : ['ok', 'Última busca ' + quandoBR(d.conferido_em) + '.'];
  } },
  { nome: 'Diário do Estado (SC)', manual: 'diario', saude: true, f: async (s) => (!s.coleta ? ['atencao', 'Ainda não foi buscado.', 'Clique em "Atualizar o site", no topo.']
    : horasDesde(s.coleta) > 26 ? ['erro', 'Última busca ' + quandoBR(s.coleta) + '.', 'Clique em "Atualizar o site", no topo. Se continuar assim por mais de 2 dias, o site do Diário pode ter mudado.'] : ['ok', 'Última busca ' + quandoBR(s.coleta) + '.']) },
  { nome: 'Tarefas automáticas', manual: 'diario', saude: true, f: async (s) => {
    if (!s.tarefas) return ['atencao', 'Não deu para conferir.', ''];
    const ruins = s.tarefas.filter((t) => !t.ativo || t.situacao === 'failed' || (t.quando && horasDesde(t.quando) > 26)), falta = Object.keys(TAREFAS).filter((n) => !s.tarefas.some((t) => t.nome === n));
    return ruins.length || falta.length ? ['erro', 'Com problema: ' + [...ruins.map((t) => TAREFAS[t.nome] || t.nome), ...falta.map((n) => TAREFAS[n])].join('; ') + '.', 'Enquanto isso, use o botão "Atualizar o site", no topo, uma vez por dia.'] : ['ok', `As ${s.tarefas.length} rodaram no último dia.`];
  } },
  { nome: 'Plano grátis', manual: 'espaco', uso: true, f: async (u) => {
    const l = medidores(u), perto = l.filter((x) => x.nivel === 'erro' || x.nivel === 'atencao'), pior = perto.some((x) => x.nivel === 'erro') ? 'erro' : 'atencao';
    return perto.length ? [pior, perto.map((x) => `${x.nome}: ${x.pcTxt} em uso`).join('; ') + '.', 'Veja o que fazer em "Uso do plano grátis", abaixo.'] : ['ok', 'Nenhum recurso perto do limite.'];
  } },
  { nome: 'Backup', manual: 'backup', f: async () => {
    const marcados = pessoasVisiveis().filter((p) => p.backup && p.ativo);
    if (!marcados.length) return ['erro', 'Ninguém está marcado para fazer o backup.', 'Em Configurações, clique numa pessoa e marque a caixa Backup.'];
    const r = await q(S.sb.from('backup_registros').select('perfil_id,quando,situacao').eq('situacao', 'ok').order('quando', { ascending: false }).limit(1));
    if (!r.length) return ['erro', 'Nenhum backup foi feito ainda.', 'Em Configurações, quem está marcado escolhe a pasta de destino.'];
    const d = horasDesde(r[0].quando) / 24, txt = 'Último backup ' + quandoBR(r[0].quando) + '.';
    return d > 7 ? ['erro', txt, 'Quem está marcado precisa abrir o Fiscaliza no Chrome ou no Edge e, se aparecer, clicar em "Permitir o backup".'] : d > 3 ? ['atencao', txt, 'O backup só sai com o Fiscaliza aberto. Peça para quem está marcado abrir o app.'] : ['ok', txt];
  } },
  { nome: 'Previsão do tempo', manual: 'tempo', f: async () => { const r = await fetch(URL_TEMPO); if (!r.ok) throw new Error('o site respondeu com erro ' + r.status); return ['ok', 'Respondendo normalmente.']; },
    falha: 'O site da previsão (Open-Meteo) está fora do ar ou bloqueado nesta rede. Só a temperatura da Visão Geral é afetada; costuma voltar sozinho.' },
  { nome: 'Tabelas de INSS e IRRF', manual: 'tabelas', f: async () => {
    const T = window.CA_FOLHA?.tabelas?.(); if (!T) throw new Error('a Folha não carregou');
    const hoje = hojeISO(), inss = T.inss.find((t) => t.from <= hoje.slice(0, 7)), ir = T.ir.find((t) => t.from <= hoje.slice(0, 7));
    const txt = `Em uso: INSS de ${mesAno(inss.from)} e IRRF de ${mesAno(ir.from)}.`;
    return inss.from.slice(0, 4) < hoje.slice(0, 4) ? ['atencao', txt, 'O INSS costuma mudar todo janeiro. Confira os valores novos e inclua em Tabelas da Folha.'] : ['ok', txt];
  } },
];
const SITUACAO = { ok: 'Funcionando', atencao: 'Atenção', erro: 'Com problema' };

/* Publicações do mês, contadas pelos envios de código ao GitHub (repositório público, sem chave). Vale por 1 hora neste aparelho. */
const ENVIOS = 'https://api.github.com/repos/venturavigi/fiscaliza/activity?per_page=100&time_period=month';
async function publicacoesDoMes() {
  const mes = new Date().toISOString().slice(0, 7), chave = 'vs_publicacoes';
  try { const g = JSON.parse(sessionStorage.getItem(chave)); if (g?.mes === mes && Date.now() - g.em < 3600000) return g.n; } catch (e) { /* sem cópia */ }
  let url = ENVIOS, n = 0;
  for (let i = 0; url && i < 10; i++) {
    const r = await fetch(url, { credentials: 'omit' }); if (!r.ok) throw new Error('GitHub ' + r.status);
    const l = await r.json(); n += contarEnvios(l, mes);
    const prox = /<([^>]+)>;\s*rel="next"/.exec(r.headers.get('link') || '')?.[1];
    url = prox?.startsWith('https://api.github.com/') && l.length && String(l[l.length - 1].timestamp).slice(0, 7) === mes ? prox : null;
  }
  try { sessionStorage.setItem(chave, JSON.stringify({ mes, em: Date.now(), n })); } catch (e) { /* sem espaço */ }
  return n;
}

function Medidor({ x, extra }) {
  if (x.nivel === 'sem') return html`<li class="vs-uso-rec"><b>${x.nome}</b><p>Não deu para medir agora. O total grátis é ${x.totalTxt}${x.mes ? ' por mês' : ''}.</p></li>`;
  const alerta = x.nivel !== 'ok';
  return html`<li class=${'vs-uso-rec ' + x.nivel}>
    <div class="vs-uso-topo"><b>${x.nome}</b><span class="vs-uso-pc">${x.pcTxt} em uso</span></div>
    <div class="vs-uso-num"><strong>${x.usadoTxt}</strong> de ${x.totalTxt}${x.mes ? ' neste mês' : ''}</div>
    <div class="vs-uso-trilho" role="meter" aria-label=${x.nome} aria-valuemin="0" aria-valuemax=${x.total} aria-valuenow=${Math.min(x.usado, x.total)} aria-valuetext=${`${x.usadoTxt} de ${x.totalTxt}`}><i style=${`width:${x.pc}%`}></i></div>
    <p>${x.oque}${extra ? ' ' + extra : ''}</p>
    ${alerta ? html`<p class="vs-uso-fazer"><b>${x.nivel === 'erro' ? 'Quase no limite.' : 'Atenção.'}</b> ${x.fazer} ${x.cheio}</p>` : ''}
  </li>`;
}

function Acessos({ u }) {
  const l = diasDeAcesso(u.acessos, hojeISO(), u.desde), max = Math.max(1, ...l.map((d) => d.vezes || 0)), soma = (n) => l.slice(-n).reduce((s, d) => s + (d.vezes || 0), 0), hoje = l[l.length - 1];
  const dica = (d) => `${dataBR(d.dia)}: ` + (d.vezes == null ? 'ainda não contava' : `${d.vezes} ${d.vezes === 1 ? 'acesso' : 'acessos'}, ${d.pessoas} ${d.pessoas === 1 ? 'pessoa' : 'pessoas'}`);
  return html`<section class="panel"><h2>Acessos</h2>
    <p class="note">Um acesso é cada vez que alguém abre o Fiscaliza, ou volta a ele depois de meia hora.${u.desde ? ` Contando desde ${dataBR(u.desde)}.` : ''}</p>
    <dl class="vs-uso-nums"><div><dt>Hoje</dt><dd>${num(hoje.vezes || 0)}</dd></div><div><dt>Últimos 7 dias</dt><dd>${num(soma(7))}</dd></div><div><dt>Últimos 30 dias</dt><dd>${num(soma(30))}</dd></div><div><dt>Pessoas em 30 dias</dt><dd>${num(u.pessoas30 || 0)}</dd></div></dl>
    <div class="vs-uso-dias" role="img" aria-label=${`Acessos por dia nos últimos 30 dias. Maior dia: ${max}.`}>${l.map((d) => html`<span key=${d.dia} data-dica=${dica(d)}><i style=${`height:${d.vezes ? Math.max(4, (d.vezes / max) * 100) : 0}%`}></i></span>`)}</div>
    <div class="vs-uso-eixo"><span>${dataBR(l[0].dia).slice(0, 5)}</span><span>hoje</span></div>
    <details><summary>Ver em tabela</summary><${Ordem} itens=${l.filter((d) => d.vezes != null).reverse()} por=${[(d) => d.dia, (d) => d.vezes, (d) => d.pessoas]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Dia</th><th class="num">Acessos</th><th class="num">Pessoas</th></tr></thead><tbody>${ord.map((d) => html`<tr key=${d.dia}><td>${dataBR(d.dia)}</td><td class="num">${d.vezes}</td><td class="num">${d.pessoas}</td></tr>`)}</tbody></table>`}<//></details>
  </section>`;
}

function Uso({ u }) {
  const l = medidores(u), partes = ocupacao(u.tabelas, u.banco), maior = partes[0]?.bytes || 1, fora = podeExcluir(u);
  const extra = { banco: ritmo(u.medidas, 'banco', LIMITES.banco), arquivos: ritmo(u.medidas, 'arquivos', LIMITES.arquivos) };
  return html`<section class="panel"><h2>Uso do plano grátis</h2><p class="note">A barra cheia é tudo o que o plano grátis dá. Fica amarela em 75% e vermelha em 90%, com o que fazer.</p>
      <ul class="vs-uso">${l.map((x) => html`<${Medidor} key=${x.id} x=${x} extra=${extra[x.id]} />`)}</ul>
      <h3>O que o app não consegue medir</h3>
      <p class="note">O Supabase só mostra estes números no painel dele, com a sua conta. O endereço abre direto na página de uso.</p>
      <ul class="vs-uso-fora"><li><b>Tráfego de dados</b><span>Total grátis: 5 GB por mês, mais 5 GB do que sai do cache</span></li><li><b>Avisos na hora (mensagens ao vivo)</b><span>Total grátis: 2 milhões por mês</span></li></ul>
      <p><a class="vs-btn" href=${PAINEL.supabase} target="_blank" rel="noopener noreferrer">Ver no painel do Supabase</a> <a class="vs-btn" href=${PAINEL.cloudflare} target="_blank" rel="noopener noreferrer">Ver no painel do Cloudflare</a></p>
      <p class="note">Sem limite no plano grátis: visitas ao site (Cloudflare) e consultas ao banco (Supabase).</p></section>
    <${Acessos} u=${u} />
    <section class="panel"><h2>O que pode ser excluído</h2>
      <p class="note">Nada é apagado por esta tela: ela mostra onde ocupa e onde clicar. Os Diários se limpam sozinhos depois de 1 ano, menos o que a Transparência usa.</p>
      ${fora.length ? html`<ul class="vs-uso-excl">${fora.map((x) => html`<li><div><b>${x.nome}</b><p>${x.perde}</p></div><span class="vs-uso-tam">${tamanho(x.bytes)}<small>${x.onde === 'banco' ? 'do banco' : 'dos arquivos'}</small></span>${x.link ? html`<a class="vs-btn" href=${x.link}>${x.como}</a>` : html`<small class="vs-uso-como">${x.como}</small>`}</li>`)}</ul>`
        : html`<p class="vs-vazio">Nada que valha a pena apagar agora: não há itens na lixeira nem arquivos com mais de 1 MB.</p>`}
      <h3>O que ocupa o banco</h3>
      <ul class="vs-uso-partes">${partes.map((x) => html`<li key=${x.nome}><span>${x.nome}</span><span class="vs-uso-trilho"><i style=${`width:${(x.bytes / maior) * 100}%`}></i></span><b>${tamanho(x.bytes)}</b></li>`)}</ul></section>`;
}

export function Saude() {
  const [r, setR] = useState({}), [vez, setVez] = useState(0), [em, setEm] = useState(null), [uso, setUso] = useState(null), [erroUso, setErroUso] = useState('');
  useEffect(() => {
    let vivo = true; setR({}); setErroUso('');
    const saude = comPrazo(q(S.sb.rpc('saude_do_app'))); saude.catch(() => {});
    const leuUso = Promise.all([comPrazo(q(S.sb.rpc('uso_do_app'))), comPrazo(publicacoesDoMes(), 15).catch(() => null)]).then(([u, publicacoes]) => ({ ...u, publicacoes }));
    leuUso.then((u) => vivo && setUso(u), (e) => vivo && setErroUso(msgErro(e)));
    Promise.all(CONFERENCIAS.map(async (c) => {
      let x;
      try { x = await comPrazo(c.saude ? saude.then(c.f) : c.uso ? leuUso.then(c.f) : c.f()); } catch (e) { x = ['erro', msgErro(e).replace(/\.?$/, '.'), c.falha || 'Tente de novo em alguns minutos.']; }
      if (vivo) setR((y) => ({ ...y, [c.nome]: x }));
    })).then(() => vivo && setEm(new Date().toISOString()));
    return () => { vivo = false; };
  }, [vez]);
  const prontas = Object.values(r), acabou = prontas.length === CONFERENCIAS.length, conta = (s) => prontas.filter((x) => x[0] === s).length;
  return html`<div><section class="panel">
    <div class="vs-cab"><div><h2>${!acabou ? 'Conferindo…' : conta('erro') ? `${conta('erro')} com problema` : conta('atencao') ? 'Funcionando, com um ponto de atenção' + (conta('atencao') > 1 ? ' ou mais' : '') : 'Está tudo funcionando'}</h2>
      <p class="note">${acabou && em ? 'Conferido ' + quandoBR(em) + '. ' : ''}O que estiver com problema diz o que fazer.</p></div>
      <button type="button" disabled=${!acabou} onClick=${() => setVez(vez + 1)}>Conferir de novo</button></div>
    <ul class="vs-saude">${CONFERENCIAS.map((c) => { const x = r[c.nome]; return html`<li key=${c.nome} class=${x?.[0] || 'espera'}>
      <span class="vs-saude-sit">${x ? SITUACAO[x[0]] : 'Conferindo…'}</span>
      <div><b>${c.nome}</b><p>${x?.[1] || ''}</p>${x?.[2] ? html`<p>${x[2]} <a href=${'/manual/#' + c.manual} target="_blank" rel="noopener">Ver no manual</a></p>` : ''}</div></li>`; })}</ul>
  </section>
    ${uso ? html`<${Uso} u=${uso} />` : erroUso ? html`<section class="panel"><h2>Uso do plano grátis</h2><p class="red">Não deu para ler o uso: ${erroUso}</p></section>` : html`<section class="panel"><h2>Uso do plano grátis</h2><p class="muted">Medindo…</p></section>`}</div>`;
}
