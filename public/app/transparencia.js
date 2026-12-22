/* Aba Transparência: quem tem dinheiro a receber da Prefeitura, o que está atrasado e o que já foi pago. Os dados vêm dos arquivos que o Administrador
   salva no Portal da Transparência e envia aqui: o portal pede uma verificação contra robôs a cada consulta, então o app não busca sozinho.
   As contas e a leitura do arquivo ficam em transparencia-regras.js; as somas vêm prontas do banco (supabase/transparencia.sql). */
import { html, useState, useEffect, useRef, S, q, tentar, confirmar, toast, msgErro, quandoBR, dataBR, difDias, hojeISO, nomePessoa, Janela, Campo, comProgresso } from './base.js?v=9';
import { TIPOS, CATEGORIAS, FAIXAS, nomeIgual, semaforo, lerTabela, interpretar, reais, curto, mesesDoAno, vencimentos, mesCurto } from './transparencia-regras.js?v=1';
import { ultimoBimestre, endereco, ateMes, resumir, mudou, mudouTexto } from './siconfi-regras.js?v=1';
import { empresas, Ficha } from './empresas-dados.js?v=4';
import { IconeBaixar } from './icone-baixar.js?v=1';

const PORTAL = 'https://indaial.atende.net/transparencia/item/';
const TELAS = { ordem: 'ordem-cronologica-para-pagamento', a_pagar: 'empenhos-a-pagar', pagamento: 'pagamentos' };
const n = (x) => Number(x || 0).toLocaleString('pt-BR'), mb = (b) => (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB';
const administrador = () => S.perfil?.nivel === 'administrador';
const cnpjBR = (c) => (c ? c.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5') : '');
const POR_LINHA = 300; // bytes por registro no banco: 281 medidos com um PDF real de 3.375 linhas, com folga

/* ---------- peças ---------- */
const Quadro = ({ titulo, nota, largo, linha, children }) => html`<section class=${'vs-fato' + (largo ? ' largo' : '') + (linha ? ' linha' : '')}><h4>${titulo}</h4>${nota ? html`<p class="note">${nota}</p>` : ''}${children}</section>`;
const Cartoes = ({ itens }) => html`<div class="vs-emp-cartoes vs-tr-cartoes">${itens.map(([t, v, s, cor]) => html`<div><small>${t}</small><b class=${cor || ''}>${v}</b><small>${s}</small></div>`)}</div>`;
/* Barras deitadas. Com `parte`, o pedaço vencido aparece em vermelho dentro da barra. */
function Barras({ itens, cor = 'var(--s1)' }) {
  const max = Math.max(1, ...itens.map((x) => x.v));
  if (!itens.length) return html`<p class="vs-vazio">Nada para mostrar.</p>`;
  return html`<ul class="vs-barras">${itens.map((x) => { const l = (v) => (v > 0 ? Math.max(0.6, (v / max) * 100) : 0) + '%', d = html`<span class="nome">${x.nome}</span><span class="valor">${x.rotulo ?? reais(x.v)}</span>
      <span class="trilho vs-tr-trilho">${x.parte > 0 ? html`<i style=${`width:${l(x.parte)};background:#dc2626`}></i>` : ''}<i style=${`width:${l(x.v - (x.parte || 0))};background:${x.cor || cor}`}></i></span>`;
    return html`<li title=${x.dica || null}>${x.ir ? html`<button type="button" onClick=${x.ir}>${d}</button>` : html`<div>${d}</div>`}</li>`; })}</ul>`;
}
const Legenda = ({ itens }) => html`<p class="vs-fato-legenda">${itens.map(([t, c]) => html`<span><i style=${'background:' + c}></i>${t}</span>`)}</p>`;
/* Colunas em pé, uma ou duas séries: [{ nome, dica, v: [n, n] }]. */
function Colunas({ itens, cores, rotulo = curto, aria }) {
  const max = Math.max(1, ...itens.flatMap((x) => x.v));
  return html`<div class="vs-tr-colunas" role="img" aria-label=${aria}>${itens.map((x) => html`<div title=${x.dica}><small>${x.v[0] ? rotulo(x.v[0]) : ''}</small>
    <span>${x.v.map((v, i) => html`<i style=${`height:${v > 0 ? Math.max(2, (v / max) * 150) : 0}px;background:${x.cor || cores[i]}`}></i>`)}</span><b>${x.nome}</b></div>`)}</div>`;
}
const Sinal = ({ r }) => { const [c, t] = semaforo(r); return html`<span class=${'vs-risco ' + c}>${t}</span>`; };

async function baixarExcel(nome, abas) {
  const { montarXLSX } = await import('./planilha.js?v=2');
  const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([montarXLSX(abas)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  l.download = nome; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 60000);
}

/* ---------- as contas de um credor ---------- */
function Credor({ chave, onFechar }) {
  const [d, setD] = useState(null), [erro, setErro] = useState(''), [emp, setEmp] = useState(null), [ficha, setFicha] = useState(false);
  useEffect(() => { let vivo = true; q(S.sb.rpc('transp_credor', { p_chave: chave })).then((x) => { if (!vivo) return; setD(x);
    empresas().then((e) => { const r = x.cnpj ? e.lista.find((y) => y.id === x.cnpj) : e.lista.filter((y) => nomeIgual(y.razao) === chave).sort((a, b) => b.ativa - a.ativa)[0]; if (vivo && r) setEmp({ r, e }); }, () => {}); }, (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, [chave]);
  if (ficha) return html`<${Ficha} r=${emp.r} codigos=${emp.e.base.codigos} risco=${emp.e.risco} onFechar=${() => setFicha(false)} />`;
  if (!d) return html`<${Janela} titulo="Contas do credor" larga onFechar=${onFechar}>${erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Carregando…</p>`}<//>`;
  const hoje = hojeISO(), varias = new Set([...d.abertos, ...d.pagos].map((x) => x.entidade)).size > 1;
  return html`<${Janela} titulo=${d.credor || 'Credor'} larga onFechar=${onFechar}>
    <p class="note">${d.cnpj ? 'CNPJ ' + cnpjBR(d.cnpj) : 'O portal não mostrou o CNPJ deste credor.'} ${emp ? html`<button type="button" class="link-btn" onClick=${() => setFicha(true)}>Abrir a ficha da empresa${d.cnpj ? '' : ' com o mesmo nome na Receita'}</button>` : ''}</p>
    <${Cartoes} itens=${[['A receber', reais(d.a_pagar), n(d.n_abertos) + ' conta(s)'], ['Já vencido', reais(d.atrasado), Number(d.atrasado) > 0 ? 'passou do vencimento' : 'nada vencido', Number(d.atrasado) > 0 ? 'red' : ''], ['Já recebeu', reais(d.pago), n(d.n_pagos) + ' pagamento(s) guardado(s)']]} />
    ${d.anos.length > 1 ? html`<${Quadro} largo titulo="Recebido por ano"><${Colunas} aria="Recebido por ano" cores=${['var(--s1)']} itens=${d.anos.map((a) => ({ nome: a.ano, v: [Number(a.v)], dica: `${a.ano}: ${reais(a.v)} em ${n(a.n)} pagamento(s)` }))} /><//>` : ''}
    ${d.abertos.length ? html`<h4>Em aberto</h4><div class="scroll"><table class="vs-tab"><thead><tr><th>Situação</th><th>Vencimento</th><th>Liquidado em</th><th>Empenho</th><th>Vínculo</th>${varias ? html`<th>Entidade</th>` : ''}<th class="num">A receber</th></tr></thead><tbody>
      ${d.abertos.map((x) => html`<tr title=${x.descricao || null}><td class="junto"><${Sinal} r=${{ vence_em: x.vence_em, atraso: x.vence_em ? difDias(hoje, x.vence_em) : 0 }} /></td><td class="junto">${dataBR(x.vence_em) || '-'}</td><td class="junto">${dataBR(x.liquidado_em) || '-'}</td><td class="junto">${x.empenho || '-'}</td><td>${x.vinculo || '-'}</td>${varias ? html`<td>${x.entidade}</td>` : ''}<td class="num">${reais(x.a_pagar)}</td></tr>`)}</tbody></table></div>
      ${d.n_abertos > d.abertos.length ? html`<p class="note">Aqui estão as ${n(d.abertos.length)} mais antigas de ${n(d.n_abertos)}.</p>` : ''}` : ''}
    ${d.pagos.length ? html`<h4>Últimos pagamentos</h4><div class="scroll"><table class="vs-tab"><thead><tr><th>Pago em</th><th>Prazo</th><th>Empenho</th>${varias ? html`<th>Entidade</th>` : ''}<th class="num">Valor</th></tr></thead><tbody>
      ${d.pagos.map((x) => html`<tr title=${x.descricao || null}><td class="junto">${dataBR(x.pago_em)}</td><td>${x.liquidado_em && x.pago_em >= x.liquidado_em ? n(difDias(x.pago_em, x.liquidado_em)) + ' dia(s)' : '-'}</td><td>${x.empenho || '-'}</td>${varias ? html`<td>${x.entidade}</td>` : ''}<td class="num">${reais(x.pago)}</td></tr>`)}</tbody></table></div>` : ''}
  <//>`;
}

/* ---------- A receber ---------- */
const ORDENS = [['valor', 'Maior valor'], ['atrasado', 'Maior valor vencido'], ['atraso', 'Mais tempo de atraso'], ['notas', 'Mais contas'], ['nome', 'Nome, de A a Z']];
function Credores({ entidade, onAbrir }) {
  const [busca, setBusca] = useState(''), [sit, setSit] = useState(''), [ordem, setOrdem] = useState('valor'), [limite, setLimite] = useState(25), [st, setSt] = useState(null), [erro, setErro] = useState('');
  const pedir = (lim) => q(S.sb.rpc('transp_credores', { p_entidade: entidade || null, p_busca: busca, p_situacao: sit, p_ordem: ordem, p_limite: lim, p_pular: 0 }));
  useEffect(() => { let vivo = true; const t = setTimeout(() => pedir(limite).then((l) => { if (vivo) { setSt(l); setErro(''); } }, (e) => vivo && setErro(msgErro(e))), busca ? 300 : 0); return () => { vivo = false; clearTimeout(t); }; }, [entidade, busca, sit, ordem, limite]);
  const total = Number(st?.[0]?.total || 0), comCnpj = st?.some((r) => r.cnpj);
  const excel = async () => { try { const l = await comProgresso(pedir(5000), 'Montando o Excel…');
    await baixarExcel('credores-a-receber.xlsx', [{ nome: 'A receber', colunas: [{ t: 'Credor', l: 44 }, { t: 'CNPJ', l: 20 }, { t: 'A receber', l: 18 }, { t: 'Já vencido', l: 18 }, { t: 'Contas', l: 9 }, { t: 'Vencimento mais antigo', l: 22 }, { t: 'Situação', l: 16 }],
      linhas: l.map((r) => [r.credor, cnpjBR(r.cnpj), reais(r.a_pagar), reais(r.atrasado), r.notas, dataBR(r.vence_em), semaforo(r)[1]]) }]); } catch (e) { toast(msgErro(e)); } };
  const trocar = (f) => (e) => { f(e.target.value); setLimite(25); };
  return html`<${Quadro} largo titulo="Quem tem dinheiro a receber" nota="Clique numa linha para ver as contas do credor.">
    <div class="vs-ruas-busca"><input type="search" placeholder="Nome ou CNPJ" aria-label="Procurar credor" value=${busca} onInput=${trocar(setBusca)} />
      <select aria-label="Situação" value=${sit} onChange=${trocar(setSit)}><option value="">Todos</option><option value="atrasado">Com atraso</option><option value="em_dia">Sem atraso</option></select>
      <select aria-label="Ordem" value=${ordem} onChange=${trocar(setOrdem)}>${ORDENS.map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>
      <button type="button" disabled=${!total} onClick=${excel}><${IconeBaixar} />Excel</button><small class="muted">${n(total)} credor(es)</small></div>
    ${erro ? html`<p class="red">${erro}</p>` : !st ? html`<p class="vs-vazio">Carregando…</p>` : !st.length ? html`<p class="vs-vazio">Nenhum credor com essa busca.</p>` : html`
      <div class="scroll" style="max-height:none"><table class="vs-tab vs-tr-tab"><thead><tr><th>Situação</th><th>Credor</th>${comCnpj ? html`<th>CNPJ</th>` : ''}<th>Vencimento mais antigo</th><th class="num">Contas</th><th class="num">Já vencido</th><th class="num">A receber</th></tr></thead>
        <tbody>${st.map((r) => html`<tr key=${r.chave} tabindex="0" onClick=${() => onAbrir(r.chave)} onKeyDown=${(e) => { if (e.key === 'Enter') onAbrir(r.chave); }}>
          <td><${Sinal} r=${r} /></td><td><b>${r.credor}</b></td>${comCnpj ? html`<td class="cnpj">${cnpjBR(r.cnpj) || '-'}</td>` : ''}<td class="venc">${dataBR(r.vence_em) || '-'}</td><td class="num contas">${n(r.notas)}</td><td class=${'num vencido' + (Number(r.atrasado) > 0 ? ' red' : '')}>${reais(r.atrasado)}</td><td class="num"><b>${reais(r.a_pagar)}</b></td></tr>`)}</tbody></table></div>
      ${total > st.length ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 50)}>Mostrar mais (${n(total - st.length)})</button></p>` : ''}`}
  <//>`;
}

function AReceber({ p, entidade, onAbrir }) {
  if (!p.aberto.n) return html`<p class="vs-vazio">Nenhuma conta em aberto nos arquivos enviados${entidade ? ' para esta entidade' : ''}. Esta parte precisa da tela "${TIPOS.ordem}" ou "${TIPOS.a_pagar}" do portal.</p>`;
  const v = Number(p.aberto.v), at = Number(p.atrasado.v), hoje = hojeISO().slice(0, 7), faixa = (id) => p.faixas.find((f) => f.id === id);
  return html`<${Cartoes} itens=${[['Total a pagar', reais(v), `${n(p.aberto.n)} contas de ${n(p.aberto.credores)} credores`], ['Já vencido', reais(at), `${n(p.atrasado.n)} contas, ${Math.round((at / v) * 100)}% do total`, at ? 'red' : ''],
      ['Credores com atraso', n(p.atrasado.credores), `de ${n(p.aberto.credores)}`], ['Maior atraso', n(p.atrasado.maior) + ' dias', 'desde o vencimento'], ['Vence em até 7 dias', reais(p.semana.v), n(p.semana.n) + ' contas']]} />
    <div class="vs-fatos-grade">
      <${Quadro} titulo="Há quanto tempo está vencido"><${Barras} itens=${FAIXAS.filter(([id]) => faixa(id)).map(([id, nome, cor]) => ({ nome, cor, v: Number(faixa(id).v), dica: n(faixa(id).n) + ' contas' }))} /><//>
      <${Quadro} titulo="Maiores valores a receber"><${Barras} itens=${p.credores.map((x) => ({ nome: x.nome, v: Number(x.v), dica: n(x.n) + ' contas', ir: () => onAbrir(x.chave) }))} /><//>
      ${p.vinculos.length ? html`<${Quadro} linha=${p.categorias.length < 2 && p.entidades.length < 2} titulo="De onde vem o dinheiro" nota="O vínculo de cada conta no portal, os 10 maiores. Em vermelho, o que já venceu."><${Barras} itens=${p.vinculos.map((x) => ({ nome: x.nome, v: Number(x.v), parte: Number(x.atrasado), dica: `${reais(x.atrasado)} vencido, ${n(x.n)} contas` }))} /><//>` : ''}
      ${p.categorias.length > 1 ? html`<${Quadro} titulo="Por categoria" nota="Em vermelho, o que já venceu."><${Barras} itens=${p.categorias.map((x) => ({ nome: x.nome, v: Number(x.v), parte: Number(x.atrasado), dica: `${reais(x.atrasado)} vencido, ${n(x.n)} contas` }))} /><//>` : ''}
      ${p.entidades.length < 2 ? '' : html`<${Quadro} titulo="Por entidade" nota="Em vermelho, o que já venceu."><${Barras} itens=${p.entidades.map((x) => ({ nome: x.nome, v: Number(x.v), parte: Number(x.atrasado), dica: `${reais(x.atrasado)} vencido` }))} /><//>`}
    </div>
    <${Quadro} largo titulo="Pelo mês do vencimento" nota="Os meses que já passaram estão em vermelho."><${Colunas} aria="Valor a pagar por mês de vencimento" cores=${['var(--s1)']} itens=${vencimentos(p.vencimentos).map((x) => ({ nome: x.nome, v: [x.v], cor: x.mes < hoje ? '#dc2626' : null, dica: `${x.nome}: ${reais(x.v)} em ${n(x.n)} contas` }))} /><//>
    <${Credores} entidade=${entidade} onAbrir=${onAbrir} />`;
}

/* ---------- Pagamentos ---------- */
function Pagos({ p, ano, entidade, onAno, onAbrir }) {
  if (!p.anos.length) return html`<p class="vs-vazio">Nenhum pagamento nos arquivos enviados. Esta parte usa a tela "${TIPOS.pagamento}" do portal ou, sem ela, o que já foi pago na "${TIPOS.ordem}".</p>`;
  const meses = mesesDoAno(ano, p.pago_meses, p.pago_anterior), temAntes = p.pago_anterior.length > 0, cores = ['var(--s1)', 'var(--s-other)'], comPrazo = meses.filter((m) => m.prazo != null), maior = [...meses].sort((a, b) => b.v - a.v)[0];
  const excel = () => baixarExcel(`pagamentos-${ano}.xlsx`, [{ nome: 'Por mês', colunas: [{ t: 'Mês', l: 12 }, { t: 'Pago', l: 20 }, { t: 'Pagamentos', l: 13 }, { t: 'Credores', l: 11 }, { t: 'Prazo médio (dias)', l: 18 }], linhas: meses.map((m) => [mesCurto(m.mes), reais(m.v), m.n, m.credores, m.prazo ?? '']) },
    { nome: 'Quem mais recebeu', colunas: [{ t: 'Credor', l: 44 }, { t: 'Recebido', l: 20 }, { t: 'Pagamentos', l: 13 }], linhas: p.pago_credores.map((x) => [x.nome, reais(x.v), x.n]) }]).catch((e) => toast(msgErro(e)));
  return html`<div class="vs-ruas-busca"><label class="vs-linha">Ano <select value=${ano} onChange=${(e) => onAno(Number(e.target.value))}>${p.anos.map((a) => html`<option value=${a} selected=${a === ano}>${a}</option>`)}</select></label><button type="button" onClick=${excel}><${IconeBaixar} />Excel</button></div>
    <${Cartoes} itens=${[['Pago em ' + ano, reais(p.pago.v), n(p.pago.n) + ' pagamentos'], ['Credores', n(p.pago.credores), 'receberam no ano'], ['Mês com mais pagamentos', maior.v ? mesCurto(maior.mes) : '-', reais(maior.v)], ['Prazo médio', p.prazo == null ? '-' : n(p.prazo) + ' dias', p.prazo == null ? 'o arquivo não traz a data de liquidação' : 'da liquidação ao pagamento']]} />
    <${Quadro} largo titulo="Pago por mês">${temAntes ? html`<${Legenda} itens=${[[ano, cores[0]], [ano - 1, cores[1]]]} />` : ''}<${Colunas} aria="Pago por mês" cores=${cores} itens=${meses.map((m) => ({ nome: m.nome, v: temAntes ? [m.v, m.antes] : [m.v], dica: `${mesCurto(m.mes)}: ${reais(m.v)}${temAntes ? `\n${ano - 1}: ${reais(m.antes)}` : ''}` }))} /><//>
    ${Number(p.pago_sem_data) > 0 ? html`<p class="note">Além disso, ${reais(p.pago_sem_data)} aparecem como pagos no portal sem a data, em geral pagamentos parciais ou retenções. Eles não entram nos números desta tela.</p>` : ''}
    <div class="vs-fatos-grade">
      <${Quadro} titulo="Quem mais recebeu"><${Barras} itens=${p.pago_credores.map((x) => ({ nome: x.nome, v: Number(x.v), dica: n(x.n) + ' pagamentos', ir: () => onAbrir(x.chave) }))} /><//>
      <div>${comPrazo.length ? html`<${Quadro} titulo="Quantos dias a Prefeitura leva para pagar" nota="Média de dias entre a liquidação e o pagamento, pelo mês do pagamento."><${Colunas} aria="Prazo médio por mês" cores=${['var(--s3)']} rotulo=${(x) => n(Math.round(x))} itens=${meses.map((m) => ({ nome: m.nome, v: [Number(m.prazo || 0)], dica: m.prazo == null ? 'sem dados' : n(m.prazo) + ' dias' }))} /><//>` : ''}
        ${p.pago_entidades.length < 2 ? '' : html`<${Quadro} largo=${comPrazo.length > 0} titulo="Por entidade"><${Barras} itens=${p.pago_entidades.map((x) => ({ nome: x.nome, v: Number(x.v), dica: n(x.n) + ' pagamentos' }))} /><//>`}</div>
    </div>
    <${Quadro} largo titulo="Mês a mês"><div class="scroll"><table class="vs-tab"><thead><tr><th>Mês</th><th class="num">Pago</th>${temAntes ? html`<th class="num">Em ${ano - 1}</th>` : ''}<th class="num">Pagamentos</th><th class="num">Credores</th><th class="num">Prazo médio</th></tr></thead><tbody>
      ${meses.map((m) => html`<tr><td>${mesCurto(m.mes)}</td><td class="num">${reais(m.v)}</td>${temAntes ? html`<td class="num">${reais(m.antes)}</td>` : ''}<td class="num">${n(m.n)}</td><td class="num">${n(m.credores)}</td><td class="num">${m.prazo == null ? '-' : n(m.prazo) + ' dias'}</td></tr>`)}</tbody></table></div><//>`;
}

/* ---------- Contas do município (Siconfi) ---------- */
const GUARDA = 'vs_siconfi_1', ANOS = 6;
/* Os anos fechados quase não mudam: o resumo fica no aparelho por 30 dias, e o do ano corrente por 1 dia. */
async function contasDoMunicipio(hoje) {
  let guarda = {}; try { guarda = JSON.parse(localStorage.getItem(GUARDA)) || {}; } catch { /* sem armazenamento: busca de novo */ }
  const baixar = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error('O site do Tesouro Nacional (Siconfi) não respondeu. Tente de novo mais tarde.'); return (await r.json()).items || []; };
  const pegar = async (ano, b, dias) => {
    const k = ano + '-' + b, g = guarda[k]; if (g && Date.now() - g.em < dias * 864e5) return g.r;
    try { const [a1, a2] = await Promise.all([baixar(endereco(ano, b, '01')), baixar(endereco(ano, b, '02'))]), r = resumir(ano, b, a1, a2); guarda[k] = { em: Date.now(), r }; return r; } catch (e) { if (g) return g.r; throw e instanceof TypeError ? new Error('Não consegui abrir o site do Tesouro Nacional (Siconfi). Confira a internet; no trabalho, a rede pode estar bloqueando.') : e; }
  };
  let { ano, bimestre } = ultimoBimestre(hoje), atual = null;
  for (let i = 0; i < 4 && !atual; i++) { atual = await pegar(ano, bimestre, 1); if (!atual && --bimestre < 1) { ano--; bimestre = 6; } } // relatório ainda não entregue: usa o anterior
  if (!atual) throw new Error('O Siconfi não tem relatório recente de Indaial.');
  const anos = [atual];
  for (let a = ano - 1; a > ano - ANOS; a--) { const r = await pegar(a, 6, 30); if (r) anos.push(r); }
  const mesmoPeriodo = bimestre < 6 ? await pegar(ano - 1, bimestre, 30) : null;
  try { localStorage.setItem(GUARDA, JSON.stringify(guarda)); } catch { /* cheio: só não guarda */ }
  return { anos, mesmoPeriodo };
}
function Contas() {
  const [st, setSt] = useState(null), [erro, setErro] = useState(''), [ano, setAno] = useState(null), [vez, setVez] = useState(0);
  useEffect(() => { let vivo = true; setErro(''); comProgresso(contasDoMunicipio(hojeISO()), 'Lendo as contas no Siconfi…').then((x) => vivo && setSt(x), (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, [vez]);
  if (!st) return erro ? html`<p class="red">${erro}</p><p><button type="button" onClick=${() => setVez(vez + 1)}>Tentar de novo</button></p>` : html`<p class="vs-vazio">Lendo as contas do município no Tesouro Nacional…</p>`;
  const { anos } = st, r = anos.find((x) => x.ano === ano) || anos[0], parcial = r.bimestre < 6, antes = parcial ? st.mesmoPeriodo : anos.find((x) => x.ano === r.ano - 1), nomeAno = (x) => x.ano + (x.bimestre < 6 ? ` até ${ateMes(x.bimestre)}` : '');
  const periodo = parcial ? `janeiro a ${{ fev: 'fevereiro', abr: 'abril', jun: 'junho', ago: 'agosto', out: 'outubro' }[ateMes(r.bimestre)]} de ${r.ano}` : String(r.ano), contra = antes ? (parcial ? `mesmo período de ${antes.ano}` : String(antes.ano)) : '';
  const nota = (a, b) => (antes && b > 0 ? `${mudouTexto(mudou(a, b))} sobre ${contra}` : ''), saldo = r.receita - r.despesa, velhos = [...anos].reverse(), cores = ['var(--s1)', 'var(--s-other)'];
  const barras = (campo) => [...r[campo]].sort((a, b) => b.v - a.v).map((x) => { const y = antes?.[campo].find((z) => z.nome === x.nome)?.v, m = y ? mudouTexto(mudou(x.v, y)) : ''; return { nome: x.nome, v: x.v, rotulo: `${curto(x.v)}${m ? ` (${m})` : ''}`, dica: reais(x.v) + (y ? `\n${contra}: ${reais(y)}` : ''), cor: x.nome === 'Vigilância Sanitária' ? 'var(--s3)' : null }; });
  const excel = () => baixarExcel('contas-do-municipio.xlsx', [{ nome: 'Ano a ano', colunas: [{ t: 'Período', l: 16 }, { t: 'Arrecadado', l: 20 }, { t: 'Gasto', l: 20 }, { t: 'Diferença', l: 20 }, { t: 'Pago', l: 20 }, { t: 'Vigilância Sanitária', l: 20 }], linhas: anos.map((x) => [nomeAno(x), reais(x.receita), reais(x.despesa), reais(x.receita - x.despesa), reais(x.pago), x.vigilancia == null ? '' : reais(x.vigilancia)]) },
    ...[['Receita', 'fontes'], ['Despesa', 'gastos'], ['Áreas', 'areas'], ['Saúde', 'saude']].filter(([, c]) => r[c].length).map(([nome, c]) => ({ nome: `${nome} ${r.ano}`, colunas: [{ t: 'Item', l: 44 }, { t: nomeAno(r), l: 20 }, { t: contra || 'Antes', l: 24 }], linhas: r[c].map((x) => [x.nome, reais(x.v), reais(antes?.[c].find((z) => z.nome === x.nome)?.v)]) }))]).catch((e) => toast(msgErro(e)));
  return html`<div class="vs-ruas-busca"><label class="vs-linha">Período <select value=${r.ano} onChange=${(e) => setAno(Number(e.target.value))}>${anos.map((x) => html`<option value=${x.ano} selected=${x === r}>${nomeAno(x)}</option>`)}</select></label><button type="button" onClick=${excel}><${IconeBaixar} />Excel</button></div>
    <p class="note">Relatório que o município entrega ao Tesouro Nacional a cada dois meses (Siconfi). Aqui: ${periodo}${contra ? `, comparado com ${parcial ? 'o ' : ''}${contra}` : ''}, sem descontar a inflação.</p>
    <${Cartoes} itens=${[['Arrecadado', curto(r.receita), nota(r.receita, antes?.receita)], ['Gasto', curto(r.despesa), nota(r.despesa, antes?.despesa)], [saldo < 0 ? 'Faltou' : 'Sobrou', curto(Math.abs(saldo)), 'arrecadado menos gasto', saldo < 0 ? 'red' : ''],
      ['Gasto e ainda não pago', curto(r.despesa - r.pago), 'no fim do período'], ...(r.vigilancia == null ? [] : [['Vigilância Sanitária', curto(r.vigilancia), nota(r.vigilancia, antes?.vigilancia)]])]} />
    <${Quadro} largo titulo="Arrecadado e gasto por ano"><${Legenda} itens=${[['Arrecadado', cores[0]], ['Gasto', cores[1]]]} /><${Colunas} aria="Arrecadado e gasto por ano" cores=${cores} itens=${velhos.map((x) => ({ nome: nomeAno(x), v: [x.receita, x.despesa], dica: `${nomeAno(x)}\nArrecadado: ${reais(x.receita)}\nGasto: ${reais(x.despesa)}` }))} /><//>
    <div class="vs-fatos-grade">
      <${Quadro} titulo="De onde veio o dinheiro"><${Barras} itens=${barras('fontes')} /><//>
      <${Quadro} titulo="Em que foi gasto"><${Barras} itens=${barras('gastos')} /><//>
      ${r.areas.length ? html`<${Quadro} titulo="Gasto por área"><${Barras} itens=${barras('areas')} /><//>` : ''}
      <div>${r.saude.length ? html`<${Quadro} titulo="Dentro da Saúde"><${Barras} itens=${barras('saude')} /><//>` : ''}
        ${velhos.some((x) => x.vigilancia) ? html`<${Quadro} largo titulo="Vigilância Sanitária por ano"><${Colunas} aria="Gasto com Vigilância Sanitária por ano" cores=${['var(--s3)']} itens=${velhos.map((x) => ({ nome: nomeAno(x), v: [x.vigilancia || 0], dica: `${nomeAno(x)}: ${reais(x.vigilancia)}` }))} /><//>` : ''}</div>
    </div>
    <${Quadro} largo titulo="Ano a ano"><div class="scroll"><table class="vs-tab"><thead><tr><th>Período</th><th class="num">Arrecadado</th><th class="num">Gasto</th><th class="num">Diferença</th><th class="num">Vigilância Sanitária</th></tr></thead><tbody>
      ${anos.map((x) => html`<tr><td>${nomeAno(x)}</td><td class="num">${reais(x.receita)}</td><td class="num">${reais(x.despesa)}</td><td class=${'num' + (x.receita < x.despesa ? ' red' : '')}>${reais(x.receita - x.despesa)}</td><td class="num">${x.vigilancia == null ? '-' : reais(x.vigilancia)}</td></tr>`)}</tbody></table></div><//>
    <p class="note">"Gasto" é a despesa liquidada: o serviço foi feito ou o material foi entregue, mesmo que ainda não tenha sido pago. Os totais incluem o que um órgão do município paga a outro, como a previdência dos servidores.</p>`;
}

/* ---------- Arquivos do portal (só o Administrador) ---------- */
const chaveEnvio = (e) => [e.tipo, e.entidade.trim(), Number(e.ano), e.categoria || ''].join('|');
const nomeEnvio = (e) => `${TIPOS[e.tipo]}, ${e.entidade}, ${e.ano}${e.categoria ? ', ' + e.categoria : ''}`;
/* Os arquivos lidos, um por linha, antes de salvar. O PDF do portal já diz a entidade, o ano e a categoria; nos outros formatos a pessoa escolhe. */
function Conferir({ lidos, envios, uso, onFechar }) {
  const [l, setL] = useState(() => lidos.map(({ arquivo, r, erro }) => ({ arquivo, r, erro, tipo: r?.tipo, entidade: r?.entidades.length === 1 ? r.entidades[0] : '', ano: String(r?.anos[0] || new Date().getFullYear()), categoria: r?.categoria || '', fixo: !!r?.conferido }))), [ocupado, setOcupado] = useState(false);
  const mudar = (i, o) => setL(l.map((x, k) => (k === i ? { ...x, ...o } : x))), bons = l.filter((x) => x.r), chaves = bons.map(chaveEnvio);
  const problema = (x, i) => (x.erro ? x.erro : x.r.entidades.length > 1 ? 'Mistura mais de uma entidade. Salve no portal um arquivo para cada.' : x.tipo === 'pagamento' && x.r.anos.length > 1 ? 'Mistura mais de um ano. Salve no portal um arquivo por ano.'
    : l.findIndex((y) => y.r && chaveEnvio(y) === chaveEnvio(x)) !== i ? 'Igual a outro arquivo desta lista.' : '');
  const falta = bons.some((x) => !x.entidade.trim() || !(Number(x.ano) >= 2013) || (x.tipo === 'ordem' && !x.categoria)), linhas = bons.reduce((s, x) => s + x.r.itens.length, 0), cabe = !uso || uso.bytes + linhas * POR_LINHA < uso.limite;
  const nomes = [...new Set([...envios.map((e) => e.entidade), 'MUNICIPIO DE INDAIAL'])], salvaveis = l.filter((x, i) => !problema(x, i));
  const salvar = async (ev) => {
    ev.preventDefault();
    const menores = salvaveis.map((x) => [x, envios.find((e) => chaveEnvio(e) === chaveEnvio(x))]).filter(([x, e]) => e && x.r.itens.length < e.linhas);
    if (menores.length && !(await confirmar('Há menos linhas do que o guardado em: ' + menores.map(([x, e]) => `${nomeEnvio(x)} (${n(x.r.itens.length)} em vez de ${n(e.linhas)})`).join('; ') + '. Isso acontece quando a consulta foi feita com "Listar apenas a Pagar" ou com outro filtro. Trocar mesmo assim?', { ok: 'Trocar' }))) return;
    setOcupado(true); let feitos = 0;
    try {
      await comProgresso(async ({ signal, texto } = {}) => {
        for (const x of salvaveis) {
          const id = await q(S.sb.rpc('transp_comecar', { p_tipo: x.tipo, p_entidade: x.entidade, p_ano: Number(x.ano), p_categoria: x.categoria, p_arquivo: x.arquivo.name }));
          for (let i = 0; i < x.r.itens.length; i += 2000) { if (signal?.aborted) throw new Error('Cancelado.'); texto?.(`Salvando ${feitos + 1} de ${salvaveis.length}: ${Math.round((i / x.r.itens.length) * 100)}%`); await q(S.sb.rpc('transp_gravar', { p_envio: id, p_itens: x.r.itens.slice(i, i + 2000) })); }
          await q(S.sb.rpc('transp_publicar', { p_envio: id, p_linhas: x.r.itens.length })); feitos++;
        }
      }, 'Salvando os dados do portal…');
      toast(feitos === 1 ? 'Dados do portal salvos.' : feitos + ' arquivos do portal salvos.'); onFechar();
    } catch (e) { toast(msgErro(e) + (feitos ? ` ${feitos} arquivo(s) já tinham sido salvos.` : '')); setOcupado(false); setL(l.filter((x) => !salvaveis.slice(0, feitos).includes(x))); }
    dispatchEvent(new Event('vs-mudou'));
  };
  return html`<${Janela} titulo="Conferir antes de salvar" larga onFechar=${onFechar}><form class="vs-form" onSubmit=${salvar}>
    ${l.map((x, i) => { const p = problema(x, i), antes = x.r && envios.find((e) => chaveEnvio(e) === chaveEnvio(x)), pagos = x.tipo === 'pagamento'; return html`<section class="vs-tr-lido" key=${x.arquivo.name + i}>
      ${!x.r ? html`<b>${x.arquivo.name}</b>` : html`<b>${TIPOS[x.tipo]}${x.fixo ? `: ${x.entidade}, ${x.ano}` : ''}${x.fixo && x.categoria ? html`<br />${x.categoria}` : ''}</b>
        ${x.fixo ? '' : html`<div class="vs-2c"><${Campo} rotulo="Entidade escolhida no portal"><input list="vs-tr-ent" required maxlength="160" value=${x.entidade} onInput=${(e) => mudar(i, { entidade: e.target.value })} /><//>
          <${Campo} rotulo="Ano escolhido no portal"><input type="number" required min="2013" max="2099" value=${x.ano} onInput=${(e) => mudar(i, { ano: e.target.value })} /><//></div>
          ${x.tipo === 'ordem' ? html`<${Campo} rotulo="Categoria escolhida no portal"><select required value=${x.categoria} onChange=${(e) => mudar(i, { categoria: e.target.value })}><option value="">Escolha…</option>${CATEGORIAS.map((c) => html`<option value=${c}>${c}</option>`)}</select><//>` : ''}`}
        <span>${n(x.r.itens.length)} linhas, <b>${reais(x.r.soma)}</b> ${pagos ? 'pagos' : 'a pagar'}. ${x.r.conferido ? html`<span class="green">✓ Bate com os totais do portal.</span>` : 'Confira se este total é o mesmo do portal.'}</span>
        <small class="muted">${x.arquivo.name}${x.r.ignoradas ? ` · ${n(x.r.ignoradas)} linha(s) sem credor ou valor ficaram de fora` : ''}${x.r.semVencimento ? ` · ${n(x.r.semVencimento)} em aberto sem vencimento` : ''}${antes ? ` · entra no lugar do enviado ${quandoBR(antes.criado_em)} (${n(antes.linhas)} linhas)` : ''}</small>`}
      ${p ? html`<span class="red">${p}${l.length > 1 ? ' Este arquivo não será salvo.' : ''}</span>` : ''}</section>`; })}
    <datalist id="vs-tr-ent">${nomes.map((x) => html`<option value=${x} />`)}</datalist>
    ${salvaveis.length ? html`<p class="note">Vai ocupar cerca de ${mb(linhas * POR_LINHA)} no banco. CPF de pessoa física não é guardado.</p>` : ''}
    ${cabe ? '' : html`<p class="red">Não cabe no limite de ${mb(uso.limite)}. Apague um envio antigo antes.</p>`}
    <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button>${salvaveis.length ? html`<button class="primary" disabled=${ocupado || !cabe || falta}>${ocupado ? 'Salvando…' : salvaveis.length > 1 ? `Salvar os ${salvaveis.length} no banco` : 'Salvar no banco'}</button>` : ''}</div></form><//>`;
}

function Arquivos({ envios, uso }) {
  const campo = useRef(null), [lidos, setLidos] = useState(null), [sobre, setSobre] = useState(false);
  const abrir = async (fs) => {
    const l = []; if (!fs.length) return;
    try {
      await comProgresso(async ({ signal, texto } = {}) => { for (const [i, f] of fs.entries()) { if (signal?.aborted) throw new Error('Cancelado.'); texto?.(`Lendo ${i + 1} de ${fs.length}: ${f.name}…`);
        try { if (f.size > 60 * 1048576) throw new Error('Este arquivo passa de 60 MB.'); l.push({ arquivo: f, r: interpretar(await lerTabela(f)) }); } catch (e) { l.push({ arquivo: f, erro: msgErro(e) }); } } }, 'Lendo os arquivos…');
      setLidos(l);
    } catch (e) { toast(msgErro(e)); }
  };
  const apagar = async (e) => { if (await confirmar(`Apagar do banco "${nomeEnvio(e)}"? Para ter de novo, será preciso enviar o arquivo outra vez.`, { ok: 'Apagar', danger: true })) tentar(() => q(S.sb.rpc('transp_apagar', { p_envio: e.id })), 'Dados apagados.').catch(() => {}); };
  const pc = uso ? Math.min(100, (uso.bytes / uso.limite) * 100) : 0;
  return html`<${Quadro} largo titulo="Como atualizar" nota="O portal pede uma verificação contra robôs a cada consulta, por isso o app não consegue buscar sozinho.">
      <ol class="vs-tr-passos"><li>Abra a <a href=${PORTAL + TELAS.ordem} target="_blank" rel="noopener noreferrer">${TIPOS.ordem}</a> no portal.</li>
        <li>Escolha a entidade, a categoria e o ano. Deixe "Listar apenas a Pagar" desmarcado e clique em <b>Consultar</b>.</li>
        <li>Clique no desenho da <b>impressora</b>, embaixo da tabela, e salve o PDF.</li><li>Repita para as quatro categorias (bens, locações, serviços e obras) e, se quiser, para outras entidades, como o Fundo Municipal de Saúde.</li><li>Envie todos os PDFs aqui, de uma vez.</li></ol>
      <div class=${'vs-tr-solta' + (sobre ? ' sobre' : '')} onDragOver=${(e) => { e.preventDefault(); setSobre(true); }} onDragLeave=${() => setSobre(false)} onDrop=${(e) => { e.preventDefault(); setSobre(false); abrir([...e.dataTransfer.files]); }}>
        <button type="button" class="primary" onClick=${() => campo.current.click()}>Enviar arquivos do portal</button> <span class="muted">ou arraste os arquivos para cá</span>
        <input ref=${campo} type="file" multiple hidden accept=".pdf,.csv,.txt,.xlsx,.ods,.xls,.html,.htm" onChange=${(e) => { const fs = [...e.target.files]; e.target.value = ''; abrir(fs); }} /></div><//>
    ${uso ? html`<${Quadro} largo titulo="Espaço usado"><div class="vs-fato-medidor"><b>${mb(uso.bytes)}</b> <span>de ${mb(uso.limite)}</span><span class="trilho"><i style=${`width:${pc}%${pc > 85 ? ';background:#dc2626' : ''}`}></i></span><small>${pc > 85 ? 'Está perto do limite. Ao chegar nele, o app não aceita mais arquivos até você apagar algum.' : 'Ao chegar no limite, o app avisa e não salva mais nada, sem apagar o que já está guardado.'}</small></div><//>` : ''}
    <${Quadro} largo titulo="Arquivos enviados">${!envios.length ? html`<p class="vs-vazio">Nenhum arquivo enviado.</p>` : html`<div class="scroll"><table class="vs-tab"><thead><tr><th>Tela do portal</th><th>Entidade</th><th>Ano</th><th>Categoria</th><th class="num">Linhas</th><th>Enviado</th><th></th></tr></thead><tbody>
      ${envios.map((e) => html`<tr key=${e.id}><td>${TIPOS[e.tipo]}</td><td>${e.entidade}</td><td>${e.ano}</td><td>${e.categoria || '-'}</td><td class="num">${n(e.linhas)}</td><td>${quandoBR(e.criado_em)}, por ${nomePessoa(e.criado_por)}</td><td><button type="button" class="link-btn" onClick=${() => apagar(e)}>Apagar</button></td></tr>`)}</tbody></table></div>`}<//>
    ${lidos ? html`<${Conferir} lidos=${lidos} envios=${envios} uso=${uso} onFechar=${() => setLidos(null)} />` : ''}`;
}
/* Categorias que ainda não foram enviadas de cada entidade e ano: sem elas, os totais ficam menores do que são. */
const faltando = (envios, entidade) => { const g = {}; for (const e of envios) if (e.tipo === 'ordem' && (!entidade || e.entidade === entidade)) (g[`${e.entidade}, ${e.ano}`] ||= new Set()).add(e.categoria);
  return Object.entries(g).map(([k, s]) => [k, CATEGORIAS.filter((c) => !s.has(c))]).filter(([, f]) => f.length); };

/* ---------- a aba ---------- */
export function Transparencia() {
  const [parte, setParte] = useState(''), [entidade, setEntidade] = useState(''), [ano, setAno] = useState(new Date().getFullYear()), [st, setSt] = useState(null), [erro, setErro] = useState(''), [credor, setCredor] = useState('');
  useEffect(() => {
    let vivo = true;
    const f = async () => {
      try {
        const [envios, uso, p1] = await Promise.all([q(S.sb.from('transp_envios').select('*').eq('publicado', true).order('ano', { ascending: false }).order('entidade').order('categoria')), administrador() ? q(S.sb.rpc('transp_uso')) : null, q(S.sb.rpc('transp_painel', { p_entidade: entidade || null, p_ano: ano }))]);
        if (!vivo) return;
        if (p1.anos.length && !p1.anos.includes(ano)) { setAno(p1.anos[0]); return; } // ano sem pagamentos: abre no mais novo que tem
        setSt({ envios: envios || [], uso, p: p1, ano }); setErro('');
      } catch (e) { if (vivo) setErro(/transp_/.test(e.message) ? 'Falta preparar o banco para esta aba (arquivo supabase/transparencia.sql).' : msgErro(e)); }
    };
    f(); addEventListener('vs-mudou', f); return () => { vivo = false; removeEventListener('vs-mudou', f); };
  }, [entidade, ano]);
  if (!st) return html`<div class="panel vs-tr">${erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Carregando…</p>`}</div>`;
  const partes = [['receber', 'A receber'], ['pagos', 'Pagamentos'], ['contas', 'Contas do município'], ...(administrador() ? [['arquivos', 'Arquivos do portal']] : [])];
  const faltam = faltando(st.envios, entidade), vazio = !st.envios.length, atual = parte || (vazio ? (administrador() ? 'arquivos' : 'contas') : 'receber'), doPortal = atual === 'receber' || atual === 'pagos', entidades = [...new Set(st.envios.map((e) => e.entidade))].sort();
  const datas = st.envios.filter((e) => (atual === 'pagos' ? true : e.tipo !== 'pagamento') && (!entidade || e.entidade === entidade)).map((e) => e.criado_em).sort(), velho = datas.length ? difDias(hojeISO(), datas[0]) : 0;
  return html`<div class="panel vs-tr">
    <div class="vs-cab"><div><h2>${atual === 'contas' ? 'Contas do município' : 'Pagamentos da Prefeitura'}</h2><p class="note">${atual === 'contas' ? 'Tesouro Nacional, Siconfi.' : 'Portal da Transparência de Indaial.'}${datas.length && doPortal ? ` Dados enviados ao app em ${dataBR(datas[0])}${dataBR(datas.at(-1)) !== dataBR(datas[0]) ? ' a ' + dataBR(datas.at(-1)) : ''}.` : ''}</p></div>
      ${entidades.length > 1 && doPortal ? html`<select aria-label="Entidade" value=${entidade} onChange=${(e) => setEntidade(e.target.value)}><option value="">Todas as entidades</option>${entidades.map((x) => html`<option value=${x}>${x}</option>`)}</select>` : ''}</div>
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    <div class="vs-fatos-abas" role="group" aria-label="Partes">${partes.map(([id, nome]) => html`<button type="button" class=${id === atual ? 'ativo' : ''} aria-pressed=${id === atual} onClick=${() => setParte(id)}>${nome}</button>`)}</div>
      ${velho > 15 && atual === 'receber' ? html`<p class="vs-emp-novo">Estes dados são de ${n(velho)} dias atrás. Uma conta que aparece vencida pode já ter sido paga.</p>` : ''}
      ${doPortal && faltam.length ? html`<p class="note"><b>Totais incompletos.</b> Falta enviar: ${faltam.map(([k, f]) => `${k} (${f.map((c) => c.split(' - ')[1]).join(', ')})`).join('; ')}.</p>` : ''}
      ${atual === 'contas' ? html`<${Contas} />` : atual === 'arquivos' ? html`<${Arquivos} envios=${st.envios} uso=${st.uso} />` : vazio ? html`<p class="vs-vazio">Ainda não há dados. ${administrador() ? 'Envie os arquivos em "Arquivos do portal".' : 'O Administrador precisa enviar os arquivos do portal.'}</p>`
        : atual === 'receber' ? html`<${AReceber} p=${st.p} entidade=${entidade} onAbrir=${setCredor} />` : html`<${Pagos} p=${st.p} ano=${st.ano} entidade=${entidade} onAno=${setAno} onAbrir=${setCredor} />`}
    ${credor ? html`<${Credor} chave=${credor} onFechar=${() => setCredor('')} />` : ''}
  </div>`;
}
