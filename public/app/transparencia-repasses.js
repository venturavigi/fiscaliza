/* Aba Transparência: "Repasses". O dinheiro que a União e o Estado mandam para Indaial, buscado sozinho nas fontes públicas do governo federal, sem usar o banco.
   Leitura e contas em repasses-regras.js. */
import { html, useState, useEffect, toast, msgErro, dataBR, hojeISO, comProgresso } from './base.js?v=1b00bd99';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { reais, curto, mesCurto } from './transparencia-regras.js?v=1bb4eb46';
import { ultimoBimestre, endereco, mudou, mudouTexto } from './siconfi-regras.js?v=65e9034a';
import { PRIMEIRO_ANO, enderecoMSC, resumirMSC, soma, doSUS, MENSAIS, mesesDosRepasses, tresMeses, QUEDA, FONTES_GASTO, VIGILANCIAS, TIPOS_EMENDA, ESTADOS, arrumarEmendas, aChegar, porAutor, autorIgual } from './repasses-regras.js?v=19f8cc58';
import { n, Quadro, Cartoes, Barras, Legenda, Colunas, linhaAbre, fonteLista, baixarExcel } from './transparencia-pecas.js?v=517d5e1f';
import { pedir, useSiconfi } from './transparencia-contas.js?v=916fe1cf';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';
import { DepositosFNS } from './transparencia-fns.js?v=2a10c01a';
import { useBuscaAba } from './transparencia-filtro.js?v=c00ae1c3';

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const pct = (x) => x.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
/* A matriz de um mês tem uns 2 MB; no aparelho fica só o resumo, por 1 dia no mês mais novo e por 90 nos anos fechados. */
const matriz = (ano, mes, dias) => pedir(`m-${ano}-${mes}`, dias, [enderecoMSC(ano, mes)], (l) => resumirMSC(ano, mes, l));
async function repassesPorAno(hoje) {
  let ano = Number(hoje.slice(0, 4)), mes = Number(hoje.slice(5, 7)) - 1, atual = null;
  for (let i = 0; i < 5 && !atual; i++) { if (mes < 1) { ano--; mes = 12; } atual = await matriz(ano, mes, 1); if (!atual) mes--; } // o mês ainda não foi entregue: usa o anterior
  if (!atual) throw new Error('O Siconfi não tem os repasses recentes de Indaial.');
  const anos = [atual]; let mesmoPeriodo = null;
  if (mes < 12) mesmoPeriodo = await matriz(ano - 1, mes, 90);
  for (let a = ano - 1; a >= Math.max(PRIMEIRO_ANO, ano - 4); a--) { const r = await matriz(a, 12, 90); if (r) anos.push(r); }
  return { anos, mesmoPeriodo };
}
async function repassesPorMes(hoje) {
  let { ano, bimestre } = ultimoBimestre(hoje);
  const linhas = (a, b, dias) => pedir(`r-${a}-${b}`, dias, [endereco(a, b, '03')], (l) => l.filter((x) => MENSAIS.some(([c]) => c === x.cod_conta) && /^<MR/.test(x.coluna)).map(({ cod_conta, coluna, valor }) => ({ cod_conta, coluna, valor })));
  let l = []; for (let i = 0; i < 4 && !l.length; i++) { l = await linhas(ano, bimestre, 1); if (!l.length && --bimestre < 1) { ano--; bimestre = 6; } }
  return mesesDosRepasses([{ ano, bimestre, linhas: l }, { ano: ano - 1, bimestre, linhas: await linhas(ano - 1, bimestre, 90) }]);
}

function MesAMes() {
  const [m, espera] = useSiconfi(repassesPorMes), [qual, setQual] = useState('ICMS');
  if (!m) return html`<${Quadro} num=${407} largo titulo="Mês a mês">${espera}<//>`;
  const meses = Object.keys(m).sort().slice(-12), antes = (x) => Number(x.slice(0, 4)) - 1 + x.slice(4), cores = ['var(--s1)', 'var(--s-other)'], tres = tresMeses(m), quedas = tres.filter((x) => x.pc != null && x.pc <= QUEDA), periodo = tres.length ? `${mesCurto(meses.at(-3))} a ${mesCurto(meses.at(-1))}` : '';
  return html`<${Quadro} num=${407} largo titulo="Mês a mês" nota="Últimos 12 meses contra os mesmos meses do ano anterior. Valores cheios, antes do desconto do Fundeb.">
    ${tres.length ? html`<p class=${quedas.length ? 'vs-emp-novo' : 'note'}>${quedas.length ? html`<b>Queda:</b> de ${periodo}, ${quedas.map((x) => `${x.nome} ${mudouTexto(x.pc)}`).join('; ')}, contra os mesmos meses do ano anterior.` : `Nenhum repasse caiu ${-QUEDA}% ou mais de ${periodo}, contra os mesmos meses do ano anterior.`}</p>` : ''}
    <div class="vs-ruas-busca"><label class="vs-linha">Repasse <select value=${qual} onChange=${(e) => setQual(e.target.value)}>${MENSAIS.map(([, nome, quem]) => html`<option value=${nome} selected=${nome === qual}>${nome === quem ? nome : `${nome} (${quem})`}</option>`)}</select></label></div>
    <${Legenda} itens=${[['Este período', cores[0]], ['Um ano antes', cores[1]]]} />
    <${Colunas} aria=${`${qual} por mês`} cores=${cores} itens=${meses.map((x) => { const v = m[x][qual] || 0, a = m[antes(x)]?.[qual] || 0; return { nome: mesCurto(x), v: [v, a], dica: `${mesCurto(x)}: ${reais(v)}\n${mesCurto(antes(x))}: ${reais(a)}` }; })} />
    ${tres.length ? html`<div class="scroll"><${Ordem} itens=${tres} por=${[(x) => x.nome, (x) => x.quem, (x) => x.v, (x) => x.antes, (x) => x.pc]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Repasse</th><th>Quem manda</th><th class="num">${periodo}</th><th class="num">Um ano antes</th><th class="num">Mudou</th></tr></thead><tbody>
      ${ord.map((x) => html`<tr><td>${x.nome}</td><td>${x.quem}</td><td class="num">${reais(x.v)}</td><td class="num">${reais(x.antes)}</td><td class=${'num' + (x.pc != null && x.pc <= QUEDA ? ' red' : '')}>${mudouTexto(x.pc) || '-'}</td></tr>`)}</tbody></table>`}<//></div>` : ''}<//>`;
}

/* O que veio para a Vigilância em Saúde e de onde saiu o dinheiro gasto. */
function Vigilancia({ r, antes, contra }) {
  const veio = r.uniao.find((x) => x.nome === 'SUS: Vigilância em Saúde')?.v || 0, veioAntes = antes?.uniao.find((x) => x.nome === 'SUS: Vigilância em Saúde')?.v, cores = { municipio: 'var(--s1)', uniao: 'var(--s3)', estado: 'var(--s2)', outras: 'var(--s-other)' };
  const areas = Object.entries(VIGILANCIAS).filter(([k]) => r.gasto[k]); if (!veio && !areas.length) return '';
  return html`<${Quadro} num=${406} largo titulo="Vigilância em Saúde: o que veio e o que foi gasto" nota="O balancete não separa o repasse da Sanitária: o valor só dela está na parte Vigilância Sanitária. O gasto mostra de onde saiu o dinheiro de cada uma.">
    <p>A União mandou <b>${reais(veio)}</b>${veioAntes ? ` (${mudouTexto(mudou(veio, veioAntes))} sobre ${contra})` : ''}.</p>
    <div class="vs-fatos-grade">${areas.map(([k, nome]) => { const g = r.gasto[k], total = Object.values(g).reduce((s, v) => s + v, 0); return html`<div><h4>${nome}: ${curto(total)}</h4><${Barras} itens=${FONTES_GASTO.filter(([f]) => g[f] > 0).map(([f, t]) => ({ nome: t, v: g[f], cor: cores[f], rotulo: `${curto(g[f])} (${pct((g[f] / total) * 100)})`, dica: reais(g[f]) }))} /></div>`; })}</div><//>`;
}

/* ---------- emendas, convênios e programas (TransfereGov) ---------- */
const GUARDA = 'vs_transferegov_1', DIA = 864e5;
const pedirTG = async (c) => { const r = await fetch('/transferegov/' + c), j = await r.json().catch(() => null); if (!r.ok || !j?.itens) throw new Error(j?.erro || 'O TransfereGov não respondeu.'); return j.itens; };
/* As listas valem por 1 dia no aparelho; o pagamento já completo de uma emenda não muda mais e não é pedido de novo. */
async function emendasFederais() {
  let g = {}; try { g = JSON.parse(localStorage.getItem(GUARDA)) || {}; } catch { /* sem armazenamento: busca de novo */ }
  if (g.em && Date.now() - g.em < DIA) return g;
  const partes = ['especiais', 'saude', 'convenios'], rs = await Promise.allSettled(partes.map(pedirTG)), faltou = [], l = [];
  rs.forEach((r, i) => { if (r.status === 'fulfilled') l.push(...r.value); else { faltou.push(partes[i]); l.push(...(g.l || []).filter((x) => ({ especial: 'especiais', saude: 'saude', convenio: 'convenios', programa: 'convenios' })[x.tipo] === partes[i])); } });
  if (faltou.length === partes.length) { if (g.l) return g; throw rs[0].reason; }
  const pagamentos = { ...g.pagamentos }, fila = l.filter((x) => x.tipo === 'especial' && !/imped|rejeit/i.test(x.situacao) && !(soma(pagamentos[x.id] || []) >= x.v - 1));
  await Promise.all([0, 1, 2, 3].map(async () => { for (let x = fila.shift(); x; x = fila.shift()) try { pagamentos[x.id] = await pedirTG('pagamento/' + x.id); } catch { /* fica sem a informação; tenta de novo no outro dia */ } }));
  const novo = { em: faltou.length ? 0 : Date.now(), l, pagamentos }; try { localStorage.setItem(GUARDA, JSON.stringify(novo)); } catch { /* cheio: só não guarda */ }
  return novo;
}
const CORES = { recebido: 'baixo', parte: 'medio', espera: 'medio', impedida: 'alto' };
function Emendas() {
  const [g, setG] = useState(null), [erro, setErro] = useState(''), [vez, setVez] = useState(0), [f, setF] = useState({ ano: '', tipo: '', autor: '' }), [limite, setLimite] = useState(15), [, , casa] = useBuscaAba(() => setLimite(15));
  useEffect(() => { let vivo = true; setErro(''); comProgresso(emendasFederais(), 'Lendo as emendas no TransfereGov…').then((x) => vivo && setG(x), (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, [vez]);
  const titulo = 'Emendas e convênios federais, um por um';
  if (!g) return html`<${Quadro} num=${408} largo titulo=${titulo}>${erro ? html`<p class="red">${erro}</p><p><button type="button" onClick=${() => setVez(vez + 1)}>Tentar de novo</button></p>` : html`<p class="vs-vazio">Lendo no TransfereGov…</p>`}<//>`;
  const hoje = hojeISO(), ano = hoje.slice(0, 4), l = arrumarEmendas(g.l, g.pagamentos, hoje), daqui = l.filter((x) => x.daqui), noAno = soma(daqui.flatMap((x) => x.pagos.filter((p) => p.em?.startsWith(ano)))), chegar = daqui.filter((x) => aChegar(x) > 0), autores = porAutor(daqui);
  const lista = l.filter((x) => (!f.ano || x.ano === Number(f.ano)) && (!f.tipo || x.tipo === f.tipo) && (!f.autor || autorIgual(x.autor) === f.autor) && casa(`${x.ano} ${TIPOS_EMENDA[x.tipo]} ${x.autor || ''} ${x.para || ''} ${x.orgao || ''} ${x.quem} ${reais(x.v)} ${x.recebido == null ? '' : reais(x.recebido)} ${ESTADOS[x.estado]} ${dataBR(x.quando)}`)), tg = (ls) => ({ fontes: [fonteLista('TransfereGov', [{ t: 'Ano', tipo: 'texto' }, { t: 'Autor', tipo: 'texto' }, { t: 'Para quê', tipo: 'texto' }, { t: 'Quem recebe', tipo: 'texto' }, { t: 'Valor', tipo: 'dinheiro' }, { t: 'Recebido', tipo: 'dinheiro' }, { t: 'Último pagamento', tipo: 'data' }], ls.map((x) => [String(x.ano), x.autor || TIPOS_EMENDA[x.tipo], x.para, x.quem, x.v, x.recebido, x.quando]), { link: 'https://www.gov.br/transferegov/pt-br', soma: ls.reduce((s, x) => s + Number(x.v || 0), 0) })] }), trocar = (k) => (e) => { setF({ ...f, [k]: e.target.value }); setLimite(15); }, valor = (x) => (x.recebido == null ? '-' : reais(x.recebido));
  const excel = () => baixarExcel('emendas-e-convenios.xlsx', [{ nome: 'Emendas e convênios', colunas: [{ t: 'Ano', l: 8 }, { t: 'Tipo', l: 30 }, { t: 'Autor', l: 30 }, { t: 'Para quê', l: 60 }, { t: 'Quem recebe', l: 34 }, { t: 'Valor', l: 18 }, { t: 'Recebido', l: 18 }, { t: 'Último pagamento', l: 18 }, { t: 'Situação', l: 26 }], linhas: lista.map((x) => [x.ano, TIPOS_EMENDA[x.tipo], x.autor, x.para, x.quem, reais(x.v), valor(x), dataBR(x.quando) || '', ESTADOS[x.estado]]) }]).catch((e) => toast(msgErro(e)));
  return html`<${Quadro} num=${408} largo titulo=${titulo} nota="Do TransfereGov, o site do governo federal. Este dinheiro já está nos totais lá de cima: não some de novo. As emendas de deputados estaduais não aparecem nesta lista.">
    <${Cartoes} num=${409} itens=${[[`Emendas pagas em ${ano}`, curto(noAno), 'para a Prefeitura e o Fundo de Saúde', '', tg(daqui.filter((x) => x.pagos.some((p) => p.em?.startsWith(ano))))], ['Ainda pode chegar', curto(soma(chegar.map((x) => ({ v: aChegar(x) })))), `${n(chegar.length)} emenda(s) e convênio(s) valendo`, '', tg(chegar)], ['Quem mais mandou', autores[0]?.nome || '-', autores[0] ? `${curto(autores[0].v)} em ${n(autores[0].n)}` : '', '', tg(daqui.filter((x) => autorIgual(x.autor) === autores[0]?.chave))]]} />
    ${autores.length ? html`<h4>Quem mais mandou dinheiro para Indaial, desde ${Math.min(...daqui.map((x) => x.ano))}</h4><${Barras} itens=${autores.slice(0, 10).map((x) => ({ nome: x.nome, v: x.v, rotulo: `${curto(x.v)} em ${n(x.n)}`, dica: `${reais(x.v)}`, ver: tg(daqui.filter((y) => autorIgual(y.autor) === x.chave)) }))} />` : ''}
    <div class="vs-ruas-busca"><select aria-label="Ano" value=${f.ano} onChange=${trocar('ano')}><option value="">Todos os anos</option>${[...new Set(l.map((x) => x.ano))].map((a) => html`<option value=${a}>${a}</option>`)}</select>
      <select aria-label="Tipo" value=${f.tipo} onChange=${trocar('tipo')}><option value="">Todos os tipos</option>${Object.entries(TIPOS_EMENDA).map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>
      <select aria-label="Autor" value=${f.autor} onChange=${trocar('autor')}><option value="">Todos os autores</option>${[...new Map(l.filter((x) => x.autor).map((x) => [autorIgual(x.autor), x.autor]))].sort((a, b) => a[0].localeCompare(b[0])).map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>
      <button type="button" disabled=${!lista.length} onClick=${excel}><${IconeBaixar} />Excel</button><small class="muted">${n(lista.length)} na lista</small></div>
    ${lista.length ? html`<div class="scroll" data-achados=${lista.length} style="max-height:none"><${Ordem} itens=${lista} por=${[(x) => x.ano, (x) => x.autor || TIPOS_EMENDA[x.tipo], (x) => x.para, (x) => x.quem, (x) => Number(x.v), (x) => (x.recebido == null ? null : Number(x.recebido)), (x) => ESTADOS[x.estado]]}>${(ord, clicar) => html`<table class="vs-tab vs-tr-emendas"><thead onClick=${clicar}><tr><th>Ano</th><th>Autor</th><th>Para quê</th><th>Quem recebe</th><th class="num">Valor</th><th class="num">Recebido</th><th>Situação</th></tr></thead><tbody>
      ${ord.slice(0, limite).map((x) => html`<tr key=${x.id} ...${linhaAbre({ titulo: x.para || TIPOS_EMENDA[x.tipo], valor: reais(x.v), ...tg([x]) })}><td>${x.ano}</td><td>${x.autor || TIPOS_EMENDA[x.tipo]}</td><td title=${x.orgao || null}>${x.para || '-'}</td><td>${x.quem}</td><td class="num">${reais(x.v)}</td><td class="num">${valor(x)}</td><td><span class=${'vs-risco ' + (CORES[x.estado] || '')}>${ESTADOS[x.estado]}</span>${x.quando ? html`<small class="muted"> ${dataBR(x.quando)}</small>` : ''}</td></tr>`)}</tbody></table>`}<//></div>
      ${lista.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 50)}>Mostrar mais (${n(lista.length - limite)})</button></p>` : ''}` : html`<p class="vs-vazio">Nada com estes filtros.</p>`}
    <p class="note">"Previsto": programa em que o TransfereGov não diz quanto já foi pago. Conferir na fonte: <a href="https://www.gov.br/transferegov/pt-br" target="_blank" rel="noopener noreferrer">TransfereGov</a> e, para a Saúde, <a href="https://consultafns.saude.gov.br/" target="_blank" rel="noopener noreferrer">Fundo Nacional de Saúde</a>.</p><//>`;
}

export function Repasses() {
  const [st, espera] = useSiconfi(repassesPorAno), [ano, setAno] = useState(null);
  if (!st) return html`${espera}<p class="note">Na primeira vez demora um pouco mais: o app lê os relatórios de vários anos. Depois fica guardado neste aparelho.</p>`;
  const { anos } = st, r = anos.find((x) => x.ano === ano) || anos[0], parcial = r.mes < 12, antes = parcial ? st.mesmoPeriodo : anos.find((x) => x.ano === r.ano - 1), nomeAno = (x) => x.ano + (x.mes < 12 ? ` até ${MESES[x.mes - 1].slice(0, 3)}` : '');
  const contra = antes ? (parcial ? `mesmo período de ${antes.ano}` : String(antes.ano)) : '', u = soma(r.uniao), e = soma(r.estado), f = soma(r.fundeb), o = soma(r.outros), total = u + e + f + o + r.proprio + r.emprestimos, velhos = [...anos].reverse(), cores = ['var(--s1)', 'var(--s2)'];
  const nota = (v, a) => `${pct((v / total) * 100)} do que entrou${antes && a > 0 ? `, ${mudouTexto(mudou(v, a))} sobre ${contra}` : ''}`;
  const abre = (linhas) => ({ fontes: [fonteLista('Balancete entregue ao Tesouro Nacional (Siconfi)', [{ t: 'Período', tipo: 'texto' }, { t: 'O que é', tipo: 'texto' }, { t: 'Valor', tipo: 'dinheiro' }], linhas.filter((x) => x[2] != null), { link: 'https://siconfi.tesouro.gov.br/', nota: 'O balancete traz o total de cada conta, sem cada depósito.' })] }), itensDe = (k) => abre([r, antes].filter(Boolean).flatMap((x) => (Array.isArray(x[k]) ? x[k].map((y) => [nomeAno(x), y.nome, y.v]) : [[nomeAno(x), k === 'proprio' ? 'Do próprio município' : 'Empréstimos', x[k]]])));
  const barras = (campo, filtro = (l) => l) => filtro(r[campo]).filter((x) => x.v > 0).map((x) => { const y = antes?.[campo].find((z) => z.nome === x.nome)?.v, m = y > 0 ? mudouTexto(mudou(x.v, y)) : ''; return { nome: x.nome, v: x.v, rotulo: curto(x.v) + (m ? ` (${m})` : ''), dica: reais(x.v) + (y ? `\n${contra}: ${reais(y)}` : ''), cor: /Vigilância/.test(x.nome) ? 'var(--s3)' : null, ver: abre([...velhos, ...(parcial && antes ? [antes] : [])].map((z) => [nomeAno(z), x.nome, z[campo].find((k) => k.nome === x.nome)?.v ?? null])) }; });
  const partes = [['Do próprio município', r.proprio, 'impostos, taxas, contribuições e rendimentos'], ['Do Estado', e, ''], ['Da União', u, ''], ['Fundeb', f, 'fundo da educação, com dinheiro da União, do Estado e dos municípios'], ['Empréstimos', r.emprestimos, ''], ['Empresas, pessoas e outros', o, '']].filter(([, v]) => v > 0);
  const excel = () => baixarExcel('repasses.xlsx', [{ nome: `Repasses ${r.ano}`, colunas: [{ t: 'Quem mandou', l: 16 }, { t: 'Repasse', l: 50 }, { t: nomeAno(r), l: 20 }, { t: contra || 'Antes', l: 26 }], linhas: [['União', 'uniao'], ['Estado', 'estado'], ['Fundeb', 'fundeb'], ['Outros', 'outros']].flatMap(([t, c]) => r[c].map((x) => [t, x.nome, reais(x.v), reais(antes?.[c].find((z) => z.nome === x.nome)?.v)])) },
    { nome: 'Ano a ano', colunas: [{ t: 'Período', l: 16 }, { t: 'União', l: 20 }, { t: 'Estado', l: 20 }, { t: 'Fundeb', l: 20 }, { t: 'Próprio', l: 20 }, { t: 'Emendas', l: 20 }], linhas: anos.map((x) => [nomeAno(x), reais(soma(x.uniao)), reais(soma(x.estado)), reais(soma(x.fundeb)), reais(x.proprio), reais(soma(x.emendas))]) }]).catch((er) => toast(msgErro(er)));
  return html`<div class="vs-ruas-busca"><label class="vs-linha">Período <select value=${r.ano} onChange=${(ev) => setAno(Number(ev.target.value))}>${anos.map((x) => html`<option value=${x.ano} selected=${x === r}>${nomeAno(x)}</option>`)}</select></label><button type="button" onClick=${excel}><${IconeBaixar} />Excel</button></div>
    <p class="note">Balancete que a Prefeitura entrega todo mês ao Tesouro Nacional (Siconfi). Aqui: ${parcial ? `janeiro a ${MESES[r.mes - 1]} de ${r.ano}` : r.ano}${contra ? `, comparado com ${parcial ? 'o ' : ''}${contra}` : ''}, sem descontar a inflação.</p>
    <${Cartoes} num=${401} itens=${[['Da União', curto(u), nota(u, antes && soma(antes.uniao)), '', itensDe('uniao')], ['Do Estado', curto(e), nota(e, antes && soma(antes.estado)), '', itensDe('estado')], ['Fundeb', curto(f), nota(f, antes && soma(antes.fundeb)), '', itensDe('fundeb')], ['Do próprio município', curto(r.proprio), nota(r.proprio, antes?.proprio), '', itensDe('proprio')]]} />
    <${Quadro} num=${402} largo titulo="De cada R$ 100 que entraram"><${Barras} itens=${partes.sort((a, b) => b[1] - a[1]).map(([nome, v, dica]) => ({ nome, v, rotulo: 'R$ ' + ((v / total) * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), dica: reais(v) + (dica ? '\n' + dica : ''), ver: itensDe({ 'Da União': 'uniao', 'Do Estado': 'estado', Fundeb: 'fundeb', 'Empréstimos': 'emprestimos', 'Empresas, pessoas e outros': 'outros' }[nome] || 'proprio') }))} />
      <p class="note">ICMS, IPVA, FPM, ITR e IPI já estão sem a parte que vai para o Fundeb (${curto(r.fundebRetido)}). Assim o mesmo dinheiro não conta duas vezes.</p><//>
    <div class="vs-fatos-grade">
      <${Quadro} num=${403} titulo="O que a União mandou"><${Barras} itens=${barras('uniao')} /><//>
      <${Quadro} num=${404} titulo="O que o Estado mandou"><${Barras} itens=${barras('estado')} /><//>
      <${Quadro} num=${405} titulo="União e Estado por ano"><${Legenda} itens=${[['União', cores[0]], ['Estado', cores[1]]]} /><${Colunas} aria="Repasses da União e do Estado por ano" cores=${cores} itens=${velhos.map((x) => ({ nome: nomeAno(x), v: [soma(x.uniao), soma(x.estado)], dica: `${nomeAno(x)}\nUnião: ${reais(soma(x.uniao))}\nEstado: ${reais(soma(x.estado))}`, ver: (i) => abre((i ? x.estado : x.uniao).map((y) => [nomeAno(x), y.nome, y.v])) }))} /><//>
      <${Quadro} num=${410} titulo="Emendas de deputados e senadores" nota="Só o que a Prefeitura marcou como emenda no balancete. Já está dentro dos repasses acima.">${r.emendas.length ? html`<${Barras} itens=${barras('emendas')} />` : html`<p class="vs-vazio">Nenhuma marcada neste período.</p>`}<//>
    </div>
    <${Vigilancia} r=${r} antes=${antes} contra=${contra} />
    <${DepositosFNS} repasses=${r} />
    <${MesAMes} />
    <${Emendas} />`;
}
/* Resumo para a parte "Saúde": quanto do SUS veio da União e do Estado. */
export function RepassesDaSaude() {
  const [st] = useSiconfi(repassesPorAno); if (!st) return '';
  const r = st.anos[0], l = [['uniao', 'União'], ['estado', 'Estado']].flatMap(([k, t]) => doSUS(r[k]).filter((x) => x.v > 0).map((x) => ({ nome: k === 'estado' ? x.nome : `${x.nome.replace(/^SUS: /, '')} (${t})`, v: x.v, rotulo: curto(x.v), dica: reais(x.v), cor: /Vigilância/.test(x.nome) ? 'var(--s3)' : null }))).sort((a, b) => b.v - a.v);
  return html`<${Quadro} num=${2206} titulo="O que veio de fora para a Saúde" nota=${`Repasses da União e do Estado, janeiro a ${MESES[r.mes - 1]} de ${r.ano}. Obras e equipamentos ficam em "Repasses".`}><${Barras} itens=${l} /><//>`;
}
