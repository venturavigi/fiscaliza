/* Fatos e curiosidades sobre as empresas ativas, abaixo da tabela da aba Empresas: Fiscalização, Cidade e Curiosidades, uma parte por vez,
   e o "Você sabia?" do dia, que também aparece na Visão Geral. As contas ficam em empresas-fatos-regras.js. Gráficos em HTML e SVG, sem biblioteca. */
import { html, useState, useEffect, useMemo, useRef, S, q, veTudo, nomeEquipe } from './base.js?v=1b00bd99';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { linhaQueAbre } from './ficha.js?v=35c19b71';
import { fatos, data, mesBR, bonito, NOME_RISCO, NIVEIS_RISCO } from './empresas-regras.js?v=f8c70863';
import { fiscalizacao, cidade, curiosidades, frases, doDia, nomeLimpo, MARCOS } from './empresas-fatos-regras.js?v=305b56e1';
import { empresas } from './empresas-dados.js?v=e167176b';

const n = (x) => Number(x).toLocaleString('pt-BR'), dec = (x) => Number(x).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const abertura = (r) => data(r.item[0][10]), I = (d) => html`<svg class="vs-fato-icone" viewBox="0 0 24 24" aria-hidden="true"><path d=${d} /></svg>`;
const LAMPADA = 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z';
const ICONE_SETOR = { 'Restaurantes e lanchonetes': 'M7 3v7a2 2 0 0 0 4 0V3M9 12v9M17 3c-2 2-3 5-3 8h3zM17 11v10', 'Mercados e alimentos': 'M3 4h2l2.4 11h10.2L20 7H6M9 20h.01M17 20h.01',
  'Salões e estética': 'M6 6a3 3 0 1 0 0 .01M6 18a3 3 0 1 0 0 .01M8.5 7.8 20 18M8.5 16.2 20 6', 'Clínicas e consultórios': 'M4 21V6l8-3 8 3v15M12 8v6M9 11h6M9 21v-4h6v4', 'Farmácias': 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z' };
const Risco = ({ x }) => html`<span class=${'vs-risco ' + (x || 'nada')}>${NOME_RISCO[x]}</span>`;

/* ---------- peças ---------- */
const Quadro = ({ titulo, nota, largo, children }) => html`<section class=${'vs-fato' + (largo ? ' largo' : '')}><h4>${titulo}</h4>${nota ? html`<p class="note">${nota}</p>` : ''}${children}</section>`;
/* Barras deitadas, com o valor escrito ao lado: [{ nome, v, rotulo, dica, ir }]. A cor diz o que se mede, igual em todas as linhas. */
function Barras({ itens, cor = 'var(--s1)' }) {
  const max = Math.max(1, ...itens.map((x) => Math.abs(x.v)));
  if (!itens.length) return html`<p class="vs-vazio">Nada para mostrar.</p>`;
  return html`<ul class="vs-barras">${itens.map((x) => { const d = html`<span class="nome">${x.nome}</span><span class="valor">${x.rotulo ?? n(x.v)}</span><span class="trilho"><i style=${`width:${Math.max(1, (Math.abs(x.v) / max) * 100)}%;background:${cor}`}></i></span>`;
    return html`<li title=${x.dica || null}>${x.ir ? html`<button type="button" onClick=${x.ir}>${d}</button>` : html`<div>${d}</div>`}</li>`; })}</ul>`;
}
/* Lista de empresas, poucas por vez. */
function Empresas({ itens, onAbrir, detalhe, vazio = 'Nenhuma empresa.' }) {
  const [quantas, setQuantas] = useState(6);
  if (!itens.length) return html`<p class="vs-vazio">${vazio}</p>`;
  return html`<ul class="vs-fato-lista">${itens.slice(0, quantas).map((r) => html`<li key=${r.id}><button type="button" onClick=${() => onAbrir(r)}><b>${nomeLimpo(r)}</b><small>${detalhe(r)}</small></button></li>`)}</ul>
    ${itens.length > quantas ? html`<button type="button" class="link-btn" onClick=${() => setQuantas(quantas + 20)}>Mostrar mais (${n(itens.length - quantas)})</button>` : ''}`;
}
const ABRIU = ['Abertas', 'var(--s1)'], FECHOU = ['Fechadas', 'var(--s2)'];
const Legenda = () => html`<p class="vs-fato-legenda">${[ABRIU, FECHOU].map(([t, c]) => html`<span><i style=${'background:' + c}></i>${t}</span>`)}</p>`;
const escala = (max) => { const p = 10 ** Math.floor(Math.log10(Math.max(1, max))), passo = [0.5, 1, 2, 5].map((x) => x * p).find((x) => max / x <= 4) || p * 5, u = Math.max(1, passo); return Array.from({ length: Math.ceil(max / u) + 1 }, (_, i) => i * u); };
function useLargura() {
  const ref = useRef(null), [l, setL] = useState(700);
  useEffect(() => { const o = new ResizeObserver(([e]) => setL(Math.max(260, Math.round(e.contentRect.width)))); o.observe(ref.current); return () => o.disconnect(); }, []);
  return [ref, l];
}
const Tabela = ({ anos, onAno }) => html`<details class="vs-fato-tabela"><summary>Ver em tabela</summary><div class="scroll"><${Ordem} itens=${[...anos].reverse()} por=${[(a) => a.ano, (a) => a.abertas, (a) => a.fechadas]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Ano</th><th>Abertas</th><th>Fechadas</th></tr></thead>
  <tbody>${ord.map((a) => html`<tr ...${linhaQueAbre(() => onAno(a.ano), `Ver as empresas abertas em ${a.ano}`)}><td>${a.ano}</td><td>${n(a.abertas)}</td><td>${n(a.fechadas)}</td></tr>`)}</tbody></table>`}<//></div></details>`;

/* Linha do tempo: abertas e fechadas por ano; passar o mouse, o dedo ou as setas mostra o ano. */
function LinhaDoTempo({ anos, parcial, mes, onAno }) {
  const [ref, L] = useLargura(), [sel, setSel] = useState(null), A = 250, e = 44, d = 12, t = 12, b = 26;
  const marcas = escala(Math.max(1, ...anos.map((a) => Math.max(a.abertas, a.fechadas)))), max = marcas.at(-1);
  const x = (i) => e + (i * (L - e - d)) / Math.max(1, anos.length - 1), y = (v) => t + (1 - v / max) * (A - t - b);
  const traco = (k) => anos.map((a, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(a[k]).toFixed(1)).join('');
  const mover = (ev) => { const c = ev.currentTarget.getBoundingClientRect(); setSel(Math.max(0, Math.min(anos.length - 1, Math.round(((ev.clientX - c.left - e) / (L - e - d)) * (anos.length - 1))))); };
  const tecla = (ev) => { const p = { ArrowLeft: -1, ArrowRight: 1 }[ev.key]; if (p) { ev.preventDefault(); setSel(Math.max(0, Math.min(anos.length - 1, (sel ?? anos.length - 1) + p))); } };
  const cada = Math.ceil(anos.length / Math.max(3, Math.floor(L / 75)) / 5) * 5, a = sel == null ? null : anos[sel];
  return html`<${Legenda} /><div class="vs-fato-graf" ref=${ref}>
    <svg width=${L} height=${A} role="img" tabindex="0" aria-label="Empresas abertas e fechadas por ano" onPointerMove=${mover} onPointerDown=${mover} onPointerLeave=${() => setSel(null)} onKeyDown=${tecla} onBlur=${() => setSel(null)}>
      ${marcas.map((v) => html`<line x1=${e} x2=${L - d} y1=${y(v)} y2=${y(v)} class="grade" /><text x=${e - 7} y=${y(v) + 4} text-anchor="end">${n(v)}</text>`)}
      ${anos.map((z, i) => (z.ano % cada === 0 ? html`<text x=${x(i)} y=${A - 7} text-anchor="middle">${z.ano}</text>` : ''))}
      <path d=${traco('abertas')} style="stroke:var(--s1)" class="linha" /><path d=${traco('fechadas')} style="stroke:var(--s2)" class="linha" />
      ${a ? html`<line x1=${x(sel)} x2=${x(sel)} y1=${t} y2=${A - b} class="mira" />${[['abertas', '--s1'], ['fechadas', '--s2']].map(([k, c]) => html`<circle cx=${x(sel)} cy=${y(a[k])} r="5" style=${`fill:var(${c})`} class="ponto" />`)}` : ''}
    </svg>
    ${a ? html`<div class="vs-fato-dica" style=${`left:${Math.min(Math.max(x(sel), 75), L - 75)}px`}><b>${a.ano}${a.ano === parcial ? ' (até ' + mesBR(mes) + ')' : ''}</b><span>Abertas: ${n(a.abertas)}</span><span>Fechadas: ${n(a.fechadas)}</span></div>` : ''}
  </div><${Tabela} anos=${anos} onAno=${onAno} />`;
}
/* Colunas de 2018 a 2023, com 2020 e 2021 marcados. */
function Pandemia({ anos }) {
  const max = Math.max(1, ...anos.flatMap((a) => [a.abertas, a.fechadas]));
  const col = (v, cor, t, a) => html`<span class="col" title=${`${t} em ${a}: ${n(v)}`}><small>${n(v)}</small><i style=${`height:${Math.max(1, (v / max) * 120)}px;background:${cor}`}></i></span>`;
  return html`<${Legenda} /><div class="vs-pandemia">${anos.map((a) => html`<div class=${a.ano === 2020 || a.ano === 2021 ? 'marcado' : ''}><div>${col(a.abertas, ABRIU[1], ABRIU[0], a.ano)}${col(a.fechadas, FECHOU[1], FECHOU[0], a.ano)}</div><b>${a.ano}</b></div>`)}</div>`;
}

/* ---------- Você sabia? ---------- */
function Sabia({ lista, link }) {
  const [mais, setMais] = useState(0);
  if (!lista?.length) return null;
  return html`<aside class="vs-sabia">${I(LAMPADA)}<p><b>Você sabia?</b> ${doDia(lista, new Date(), mais)}</p>
    <span><button type="button" class="link-btn" onClick=${() => setMais(mais + 1)}>Outro fato</button>${link ? html`<a href="#/empresas">Ver empresas</a>` : ''}</span></aside>`;
}
/* Na Visão Geral: as frases ficam guardadas no aparelho e só são refeitas quando a lista de empresas (ou a tabela de risco) muda, sem atrasar a tela. */
const CHAVE = 'vs_sabia';
const guardarFrases = (d) => { const f = frases(d.lista, d.meta, d.base.codigos); try { localStorage.setItem(CHAVE, JSON.stringify({ versao: d.meta.versao, f })); } catch (e) { /* sem espaço */ } return f; };
export function VoceSabia() {
  const [lista, setLista] = useState(null);
  useEffect(() => {
    let vivo = true, g = null; try { g = JSON.parse(localStorage.getItem(CHAVE)); } catch (e) { /* sem cópia */ }
    if (Array.isArray(g?.f)) setLista(g.f);
    const t = setTimeout(async () => {
      try {
        const m = await q(S.sb.from('empresas_base').select('versao').maybeSingle());
        if (!vivo || !m) { if (vivo) setLista(null); return; }
        if (g?.versao === m.versao) return;
        const d = await empresas(); if (vivo && d.base) setLista(guardarFrases(d));
      } catch (e) { /* sem internet: fica o que estava guardado */ }
    }, 2500);
    return () => { vivo = false; clearTimeout(t); };
  }, []);
  return html`<${Sabia} lista=${lista} link />`;
}

/* ---------- as três partes ---------- */
function Fiscalizacao({ st, onAbrir, onBuscar }) {
  const [retornos, setRetornos] = useState(null);
  useEffect(() => { let vivo = true; q(S.sb.from('retornos').select('cnpj,estabelecimento').limit(5000)).then((l) => vivo && setRetornos(l || []), () => vivo && setRetornos(false)); return () => { vivo = false; }; }, []);
  const f = useMemo(() => fiscalizacao(st.lista, st.meta.mes, retornos || []), [st.lista, retornos]), geral = useMemo(() => fatos(st.lista, st.meta.mes, st.base.codigos), [st.lista]);
  if (!Object.keys(st.risco || {}).length) return html`<p class="vs-vazio">Esta parte precisa da tabela de grau de risco na aba Arquivos.</p>`;
  const pc = f.alto ? (f.comRetorno / f.alto) * 100 : 0;
  return html`<div class="vs-emp-niveis">${[...NIVEIS_RISCO, ''].map((x) => html`<button type="button" onClick=${() => onBuscar('risco', NOME_RISCO[x])}><${Risco} x=${x} /> <b>${n(geral.risco[x])}</b></button>`)}</div>
    <${Quadro} largo titulo="Setores" nota="Pela atividade principal. Abertas e fechadas nos últimos 12 meses.">
      <div class="vs-setores">${f.setores.map((s) => html`<button type="button" onClick=${() => onBuscar('setor', s.nome)}>${I(ICONE_SETOR[s.nome])}<small>${s.nome}</small><b>${n(s.n)}</b>
        <span><span>+${n(s.abertas)} abertas</span>${st.meta.so_ativas ? '' : html`<span>−${n(s.fechadas)} fechadas</span>`}</span><span>${n(s.alto)} de alto risco</span></button>`)}</div><//>
    <div class="vs-fatos-grade">
      <${Quadro} titulo="Alto risco por bairro" nota="Empresas ativas com alguma atividade de alto risco."><${Barras} cor="#dc2626" itens=${f.bairros.map((b) => ({ nome: b.nome, v: b.n, dica: `${b.n} de ${b.total} empresas ativas do bairro`, ir: () => onBuscar(['bairro', 'risco'], [b.nome, 'Alto']) }))} /><//>
      <${Quadro} titulo="Abertas há pouco, com risco alto ou médio" nota=${`Últimos 6 meses: ${n(f.novas.length)} empresas. Podem ser boas candidatas a uma primeira vistoria.`}>
        <${Empresas} itens=${f.novas} onAbrir=${onAbrir} detalhe=${(r) => html`<${Risco} x=${r.risco} /> aberta em ${abertura(r)} · ${bonito(r.bairro)}`} /><//>
      <${Quadro} titulo="Alto risco sem retorno registrado" nota=${`Compara com a aba Retornos${veTudo() ? '' : ', só os da sua equipe (' + (nomeEquipe(S.perfil?.equipe_id) || 'sem equipe') + ')'}. Não quer dizer que faltou vistoria: só que não há retorno com essa empresa no Fiscaliza.`}>
        ${retornos === null ? html`<p class="vs-vazio">Carregando os retornos…</p>` : retornos === false ? html`<p class="red">Não consegui ler os retornos.</p>` : html`<div class="vs-fato-medidor"><b>${n(f.semRetorno.length)}</b> <span>sem retorno, de ${n(f.alto)}</span><span class="trilho" role="img" aria-label=${dec(pc) + '% têm retorno registrado'}><i style=${`width:${pc}%`}></i></span><small>${n(f.comRetorno)} com retorno registrado (${dec(pc)}%)</small></div>
        <${Empresas} itens=${f.semRetorno} onAbrir=${onAbrir} detalhe=${(r) => `${r.atividade} · ${bonito(r.bairro)}`} vazio="Todas têm retorno registrado." />`}<//>
      <${Quadro} titulo="Mesmo endereço, várias de alto risco" nota="Uma ida só pode resolver mais de uma vistoria."><${Barras} cor="#dc2626" itens=${f.enderecos.map((x) => ({ nome: x.nome, v: x.n, dica: x.empresas.slice(0, 12).join('\n'), ir: () => { const i = x.nome.lastIndexOf(','); onBuscar(['rua', 'numero', 'risco'], [x.nome.slice(0, i), x.nome.slice(i + 2), 'Alto']); } }))} /><//>
    </div>`;
}

function Cidade({ st, onBuscar }) {
  const f = useMemo(() => fatos(st.lista, st.meta.mes, st.base.codigos), [st.lista]), c = useMemo(() => cidade(st.lista, st.meta.mes, st.base.codigos), [st.lista]);
  const pc = (x) => dec((x / f.ativas) * 100) + '% das ativas', cheia = !st.meta.so_ativas, atividade = (x) => () => onBuscar('atividade', x.codigo);
  const varia = (v) => (v == null ? '' : v === 0 ? ', o mesmo que em 2018 e 2019' : `, ${Math.abs(v)}% a ${v > 0 ? 'mais' : 'menos'} que em 2018 e 2019`);
  const numeros = [['Ativas', n(f.ativas), 'na Receita'], ['Abertas em 12 meses', n(f.abertas), 'e que seguem ativas'], cheia && ['Fechadas em 12 meses', n(f.fechadas), 'baixadas na Receita'], ['MEI', n(f.mei), pc(f.mei), () => onBuscar('mei', 'Sim')], ['Simples Nacional', n(f.simples), pc(f.simples), () => onBuscar('simples', 'Sim')]].filter(Boolean);
  return html`<${Cartoes} itens=${numeros} />
    ${cheia ? html`<${Quadro} largo titulo="Linha do tempo: abertas e fechadas por ano" nota="Fechada é a empresa baixada na Receita, no ano da baixa. Às vezes a Receita baixa muitas de uma vez, o que faz um pico."><${LinhaDoTempo} anos=${c.anos} parcial=${c.parcial} mes=${st.meta.mes} onAno=${(a) => onBuscar('abertura', String(a))} /><//>`
      : html`<p class="note">A lista salva só tem as ativas. Para ver a linha do tempo, quanto duram, em alta e em queda e a pandemia, salve a lista com todas as empresas.</p>`}
    <div class="vs-fatos-grade">
      <${Quadro} titulo="Atividades com mais empresas"><${Barras} itens=${f.atividades.map((x) => ({ nome: x.nome, v: x.n, ir: atividade(x) }))} /><//>
      <${Quadro} titulo="Bairros com mais empresas"><${Barras} itens=${f.bairros.map((x) => ({ nome: x.nome, v: x.n, ir: () => onBuscar('bairro', x.nome) }))} /><//>
      ${cheia ? html`
      <${Quadro} titulo="Em alta" nota="Atividades que mais ganharam empresas ativas em 5 anos."><${Barras} itens=${c.alta.map((x) => ({ nome: x.nome, v: x.dif, rotulo: '+' + n(x.dif), dica: `De ${n(x.antes)} para ${n(x.hoje)}`, ir: atividade(x) }))} /><//>
      <${Quadro} titulo="Em queda" nota="Atividades que mais perderam empresas ativas em 5 anos."><${Barras} cor="var(--s2)" itens=${c.queda.map((x) => ({ nome: x.nome, v: x.dif, rotulo: '−' + n(-x.dif), dica: `De ${n(x.antes)} para ${n(x.hoje)}`, ir: atividade(x) }))} /><//>
      <${Quadro} titulo="Quanto tempo duram" nota=${`Média de anos entre abrir e fechar, só das que já fecharam. No geral: ${dec(c.mediaAnos)} anos. Atividades com pelo menos ${c.minimo} fechamentos.`}>
        <h5>As que mais duraram</h5><${Barras} itens=${c.duram.mais.map((x) => ({ nome: x.nome, v: x.anos, rotulo: dec(x.anos) + ' anos', dica: `${n(x.n)} fechadas` }))} />
        <h5>As que menos duraram</h5><${Barras} itens=${c.duram.menos.map((x) => ({ nome: x.nome, v: x.anos, rotulo: dec(x.anos) + ' anos', dica: `${n(x.n)} fechadas` }))} /><//>
      <${Quadro} titulo="Efeito da pandemia" nota=${`Em 2020 e 2021 abriram ${n(c.pandemia.abertas)} empresas${varia(c.pandemia.variaAbertas)}. Fecharam ${n(c.pandemia.fechadas)}${varia(c.pandemia.variaFechadas)}.`}>
        <${Pandemia} anos=${c.pandemia.anos} /><h5>O que mais abriu em 2020 e 2021</h5><${Barras} itens=${c.pandemia.atividades.map((x) => ({ nome: x.nome, v: x.n }))} /><//>` : ''}
    </div>`;
}
const Cartoes = ({ itens }) => html`<div class="vs-emp-cartoes">${itens.map(([t, v, s, ir]) => { const d = html`<small>${t}</small><b>${v}</b><small>${s}</small>`; return ir ? html`<button type="button" onClick=${ir}>${d}</button>` : html`<div>${d}</div>`; })}</div>`;

function Curiosidades({ st, onAbrir, onBuscar }) {
  const f = useMemo(() => fatos(st.lista, st.meta.mes, st.base.codigos), [st.lista]), c = useMemo(() => curiosidades(st.lista, st.base.codigos), [st.lista]);
  const cap = f.capitais[0], rua = f.ruas[0], end = f.endereco, i = end ? end.nome.lastIndexOf(',') : 0, max = c.palavras[0]?.n || 1;
  const recordes = [
    cap && ['Maior capital social', nomeLimpo(cap.r), cap.valor + ' declarados', () => onAbrir(cap.r)],
    f.antiga && ['Mais antiga em atividade', nomeLimpo(f.antiga), 'Aberta em ' + abertura(f.antiga), () => onAbrir(f.antiga)],
    f.nova && ['Mais nova', nomeLimpo(f.nova), 'Aberta em ' + abertura(f.nova), () => onAbrir(f.nova)],
    rua && ['Rua com mais empresas', rua.nome, n(rua.n) + ' empresas', () => onBuscar('rua', rua.nome)],
    end && ['Endereço com mais empresas', end.nome, n(end.n) + ' no mesmo número', () => onBuscar(['rua', 'numero'], [end.nome.slice(0, i), end.nome.slice(i + 2)])],
    f.filiais && ['Mais unidades em Indaial', nomeLimpo(f.filiais.r), n(f.filiais.n) + ' com a matriz e as filiais', () => onBuscar('cnpj', f.filiais.r.item[0][0])],
    f.maisAtividades && ['Mais atividades registradas', nomeLimpo(f.maisAtividades.r), n(f.maisAtividades.n) + ' atividades', () => onAbrir(f.maisAtividades.r)],
    f.maisSocios && ['Mais sócios', nomeLimpo(f.maisSocios.r), n(f.maisSocios.n) + ' sócios', () => onAbrir(f.maisSocios.r)],
  ].filter(Boolean);
  const [festa, setFesta] = useState(8), [raras, setRaras] = useState(8);
  return html`<${Cartoes} itens=${recordes} />
    <${Quadro} largo titulo="Aniversariantes de hoje" nota=${`${n(c.aniversarios.length)} empresas ativas abriram num dia ${new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })}. Os 10, 25, 50, 75 e 100 anos ficam em destaque.`}>
      ${c.aniversarios.length ? html`<div class="vs-festa">${c.aniversarios.slice(0, festa).map(({ r, anos }) => html`<button type="button" key=${r.id} class=${MARCOS.has(anos) ? 'marco' : ''} onClick=${() => onAbrir(r)}><b>${anos}</b><small>${anos === 1 ? 'ano' : 'anos'}</small><span>${nomeLimpo(r)}</span></button>`)}</div>
        ${c.aniversarios.length > festa ? html`<button type="button" class="link-btn" onClick=${() => setFesta(festa + 24)}>Mostrar mais (${n(c.aniversarios.length - festa)})</button>` : ''}` : html`<p class="vs-vazio">Nenhuma empresa faz aniversário hoje.</p>`}<//>
    <${Quadro} largo titulo="Nomes mais comuns" nota="As palavras que mais se repetem nos nomes fantasia das ativas. Quanto maior, mais empresas usam.">
      <p class="vs-nuvem">${[...c.palavras].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((p) => html`<button type="button" style=${`font-size:${(13 + 23 * Math.sqrt(p.n / max)).toFixed(1)}px`} title=${n(p.n) + ' empresas'} onClick=${() => onBuscar('fantasia', p.nome)}>${p.nome}<small>${n(p.n)}</small></button>`)}</p><//>
    <div class="vs-fatos-grade">
      <${Quadro} titulo="Atividades raras" nota=${c.raras.length === 1 ? 'Só uma atividade tem uma única empresa ativa na cidade.' : `${n(c.raras.length)} atividades têm uma única empresa ativa na cidade.`}><ul class="vs-fato-lista">${c.raras.slice(0, raras).map(({ r, nome }) => html`<li key=${r.id}><button type="button" onClick=${() => onAbrir(r)}><b>${nome}</b><small>${nomeLimpo(r)}</small></button></li>`)}</ul>
        ${c.raras.length > raras ? html`<button type="button" class="link-btn" onClick=${() => setRaras(raras + 24)}>Mostrar mais (${n(c.raras.length - raras)})</button>` : ''}<//>
      <${Quadro} titulo="Maiores capitais sociais" nota="O valor é o declarado pela própria empresa."><ul class="vs-fato-lista">${f.capitais.map((x) => html`<li><button type="button" onClick=${() => onAbrir(x.r)}><b>${nomeLimpo(x.r)}</b><small>${x.valor}</small></button></li>`)}</ul><//>
    </div>`;
}

const PARTES = [['fiscalizacao', 'Fiscalização', Fiscalizacao], ['cidade', 'Cidade', Cidade], ['curiosidades', 'Curiosidades', Curiosidades]];
export function Fatos({ st, onAbrir, onBuscar }) {
  const [parte, setParte] = useState(() => { try { const p = localStorage.getItem('vs_fatos_parte'); return PARTES.some(([id]) => id === p) ? p : 'fiscalizacao'; } catch (e) { return 'fiscalizacao'; } });
  const lista = useMemo(() => (st.meta ? guardarFrases(st) : []), [st.lista]);
  const trocar = (id) => { setParte(id); try { localStorage.setItem('vs_fatos_parte', id); } catch (e) { /* sem espaço */ } };
  if (!st.meta || !st.lista.some((r) => r.ativa)) return null;
  const Parte = PARTES.find(([id]) => id === parte)[2];
  return html`<section class="vs-emp-fatos"><h3>Fatos e curiosidades</h3>
    <p class="note">Dados da Receita de ${mesBR(st.meta.mes)}. "Ativa" é a situação na Receita: muita empresa que parou continua ativa lá. Use como pista, não como prova. Clique nos itens para ver as empresas.</p>
    <${Sabia} lista=${lista} />
    <div class="vs-fatos-abas" role="group" aria-label="Partes">${PARTES.map(([id, nome]) => html`<button type="button" class=${id === parte ? 'ativo' : ''} aria-pressed=${id === parte} onClick=${() => trocar(id)}>${nome}</button>`)}</div>
    <${Parte} st=${st} onAbrir=${onAbrir} onBuscar=${onBuscar} /></section>`;
}
