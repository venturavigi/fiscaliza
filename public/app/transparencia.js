/* Aba Transparência: quem tem dinheiro a receber da Prefeitura, o que está atrasado e o que já foi pago. Os dados vêm dos arquivos que o Administrador
   salva no Portal da Transparência e envia aqui: o portal pede uma verificação contra robôs a cada consulta, então o app não busca sozinho.
   As contas e a leitura do arquivo ficam em transparencia-regras.js; as somas vêm prontas do banco (supabase/transparencia.sql). */
import { html, useState, useEffect, useRef, S, q, toast, msgErro, dataBR, difDias, hojeISO, comProgresso, qtd, Falha, lembrado, lembrar } from './base.js?v=4dce7c72';
import { Ordem, useOrdem } from './ordenar.js?v=1ef02d99';
import { TIPOS, FAIXAS, semaforo, reais, mesesDoAno, vencimentos, mesCurto } from './transparencia-regras.js?v=1bb4eb46';
import { n, administrador, cnpjBR, linhaAbre, abrirOrigem, Quadro, Cartoes, Barras, Legenda, Colunas, Sinal, baixarExcel } from './transparencia-pecas.js?v=fdb92b4b';
import { Contas, Saude } from './transparencia-contas.js?v=746858ce';
import { Repasses } from './transparencia-repasses.js?v=746858ce';
import { Contratos } from './transparencia-contratos.js?v=ad335e2e';
import { ServidoresDoPortal } from './transparencia-consultas.js?v=41dc33b3';
import { Arquivos } from './transparencia-buscar.js?v=cc931aa1';
import { Orcamento, Pessoal, Licitacoes, Precos, SaudeNumero } from './transparencia-diario.js?v=d0c728c4';
import { foraDosTotais } from './diario-transp-regras.js?v=77fa1da4';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';
import { veioDoPortal } from './transparencia-favorito.js?v=c0cb9dd3';
import { useBusca, CompararAnos, RecebidoPorEmpresa, PrecosQueMudaram } from './transparencia-anos.js?v=264962a8';
import { Parcerias, DocumentosPublicos } from './transparencia-listas.js?v=8a097da9';
import { Impostos, Receitas, Programas, Restos, Compras, EmendasDoPortal, Obras } from './transparencia-novas.js?v=1b3fd209';
import { Resumo, Conferencia, Caminho } from './transparencia-conferencia.js?v=1b3fd209';
import { dadosTratados, VisaoGeral, Entradas, Saidas, Dividas, Empresas, EmpresaPagina } from './transparencia-visao.js?v=28ce4698';
import { Diagnostico } from './transparencia-diagnostico.js?v=4dbbffa1';
import { resumir, orgaoBonito } from './visao-regras.js?v=26d23807';
import { VigilanciaSanitaria } from './transparencia-visa.js?v=7ae21906';
import { Origem } from './transparencia-origem.js?v=1b3fd209';
import { ehDom } from './transparencia-ficha.js?v=1b3fd209';
import { BuscaDaAba, useBuscaAba } from './transparencia-filtro.js?v=e05c49e7';

/* ---------- A receber ---------- */
const ORDENS = [['valor', 'Maior valor'], ['atrasado', 'Maior valor vencido'], ['atraso', 'Mais tempo de atraso'], ['notas', 'Mais contas'], ['nome', 'Nome, de A a Z']];
function Credores({ entidade, onAbrir }) {
  const [sit, setSit] = useState(''), [ordem, setOrdem] = useState('valor'), [limite, setLimite] = useState(25), [busca, setBusca] = useBuscaAba(() => setLimite(25)), [st, setSt] = useState(null), [erro, setErro] = useState(''), { ordem: coluna, ordenar, clicar } = useOrdem(), tudo = coluna.k != null;
  const pedir = (lim) => q(S.sb.rpc('transp_credores', { p_entidade: entidade || null, p_busca: busca, p_situacao: sit, p_ordem: ordem, p_limite: lim, p_pular: 0 }));
  useEffect(() => { let vivo = true; const t = setTimeout(() => pedir(tudo ? 5000 : limite).then((l) => { if (vivo) { setSt(l); setErro(''); } }, (e) => vivo && setErro(msgErro(e))), busca ? 300 : 0); return () => { vivo = false; clearTimeout(t); }; }, [entidade, busca, sit, ordem, tudo || limite]);
  const total = Number(st?.[0]?.total || 0), comCnpj = st?.some((r) => r.cnpj), valor = (r, k) => ({ sit: Number(r.atraso), nome: r.credor, cnpj: r.cnpj, vence: r.vence_em, notas: Number(r.notas), atrasado: Number(r.atrasado), valor: Number(r.a_pagar) })[k], vistos = ordenar(st || [], valor).slice(0, limite);
  const excel = async () => { try { const l = await comProgresso(pedir(5000), 'Montando o Excel…');
    await baixarExcel('credores-a-receber.xlsx', [{ nome: 'A receber', colunas: [{ t: 'Credor', l: 44 }, { t: 'CNPJ', l: 20 }, { t: 'A receber', l: 18 }, { t: 'Já vencido', l: 18 }, { t: 'Contas', l: 9 }, { t: 'Vencimento mais antigo', l: 22 }, { t: 'Situação', l: 16 }],
      linhas: l.map((r) => [r.credor, cnpjBR(r.cnpj), reais(r.a_pagar), reais(r.atrasado), r.notas, dataBR(r.vence_em), semaforo(r)[1]]) }]); } catch (e) { toast(msgErro(e)); } };
  const trocar = (f) => (e) => { f(e.target.value); setLimite(25); };
  return html`<${Quadro} num=${808} largo titulo="Quem tem dinheiro a receber" nota="Clique numa linha para ver as contas do credor.">
    <div class="vs-ruas-busca"><input type="search" placeholder="Nome ou CNPJ" aria-label="Procurar credor" value=${busca} onInput=${trocar(setBusca)} />
      <select aria-label="Situação" value=${sit} onChange=${trocar(setSit)}><option value="">Todos</option><option value="atrasado">Com atraso</option><option value="em_dia">Sem atraso</option></select>
      <select aria-label="Ordem" value=${ordem} onChange=${trocar(setOrdem)}>${ORDENS.map(([k, t]) => html`<option value=${k}>${t}</option>`)}</select>
      <button type="button" disabled=${!total} onClick=${excel}><${IconeBaixar} />Excel</button><small class="muted">${qtd(total, 'credor', 'credores')}</small></div>
    ${erro ? html`<p class="red">${erro}</p>` : !st ? html`<p class="vs-vazio">Carregando…</p>` : !st.length ? html`<p class="vs-vazio">Nenhum credor com essa busca.</p>` : html`
      <div class="scroll" data-achados=${total} style="max-height:none"><table class="vs-tab vs-tr-tab"><thead onClick=${clicar(vistos, valor, ['sit', 'nome', ...(comCnpj ? ['cnpj'] : []), 'vence', 'notas', 'atrasado', 'valor'])}><tr><th>Situação</th><th>Credor</th>${comCnpj ? html`<th>CNPJ</th>` : ''}<th>Vencimento mais antigo</th><th class="num">Contas</th><th class="num">Já vencido</th><th class="num">A receber</th></tr></thead>
        <tbody>${vistos.map((r) => html`<tr key=${r.chave} tabindex="0" onClick=${() => onAbrir({ nome: r.credor, chave: r.chave, cnpj: r.cnpj })} onKeyDown=${(e) => { if (e.key === 'Enter') onAbrir({ nome: r.credor, chave: r.chave, cnpj: r.cnpj }); }}>
          <td><${Sinal} r=${r} /></td><td><b>${r.credor}</b></td>${comCnpj ? html`<td class="cnpj">${cnpjBR(r.cnpj) || '-'}</td>` : ''}<td class="venc">${dataBR(r.vence_em) || '-'}</td><td class="num contas">${n(r.notas)}</td><td class=${'num vencido' + (Number(r.atrasado) > 0 ? ' red' : '')}>${reais(r.atrasado)}</td><td class="num"><b>${reais(r.a_pagar)}</b></td></tr>`)}</tbody></table></div>
      ${total > vistos.length ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 50)}>Mostrar mais (${n(total - vistos.length)})</button></p>` : ''}`}
  <//>`;
}

function AReceber({ p, entidade, onAbrir }) {
  if (!p.aberto.n) return html`<p class="vs-vazio">Nenhuma conta em aberto nos arquivos enviados${entidade ? ' para esta entidade' : ''}. Esta parte precisa da tela "${TIPOS.ordem}" ou "${TIPOS.a_pagar}" do portal.</p>`;
  const abre = (mais) => ({ fontes: [{ ordem: { de: 'abertos', ...(entidade ? { entidade } : {}), ...mais } }] });
  const v = Number(p.aberto.v), at = Number(p.atrasado.v), hoje = hojeISO().slice(0, 7), faixa = (id) => p.faixas.find((f) => f.id === id);
  return html`<${Cartoes} num=${801} itens=${[['Total a pagar', reais(v), `${n(p.aberto.n)} contas de ${n(p.aberto.credores)} credores`, '', abre()], ['Já vencido', reais(at), `${n(p.atrasado.n)} contas, ${Math.round((at / v) * 100)}% do total`, at ? 'red' : '', abre({ faixa: 'atrasado' })],
      ['Credores com atraso', n(p.atrasado.credores), `de ${n(p.aberto.credores)}`, '', abre({ faixa: 'atrasado' })], ['Maior atraso', n(p.atrasado.maior) + ' dias', 'desde o vencimento', '', abre({ faixa: 'mais90' })], ['Vence em até 7 dias', reais(p.semana.v), n(p.semana.n) + ' contas', '', abre({ faixa: 'semana' })]]} />
    <div class="vs-fatos-grade">
      <${Quadro} num=${802} titulo="Há quanto tempo está vencido"><${Barras} itens=${FAIXAS.filter(([id]) => faixa(id)).map(([id, nome, cor]) => ({ nome, cor, v: Number(faixa(id).v), dica: n(faixa(id).n) + ' contas', ver: abre({ faixa: id }) }))} /><//>
      <${Quadro} num=${803} titulo="Maiores valores a receber"><${Barras} itens=${p.credores.map((x) => ({ nome: x.nome, v: Number(x.v), dica: n(x.n) + ' contas', ver: { ...abre({ chave: x.chave }), empresa: { nome: x.nome, credor: x.chave } } }))} /><//>
      ${p.vinculos.length ? html`<${Quadro} num=${804} linha=${p.categorias.length < 2 && p.entidades.length < 2} titulo="De onde vem o dinheiro" nota="O vínculo de cada conta no portal, os 10 maiores. Em vermelho, o que já venceu."><${Barras} itens=${p.vinculos.map((x) => ({ nome: x.nome, v: Number(x.v), parte: Number(x.atrasado), dica: `${reais(x.atrasado)} vencido, ${n(x.n)} contas`, ver: abre({ vinculo: x.nome }) }))} /><//>` : ''}
      ${p.categorias.length > 1 ? html`<${Quadro} num=${805} titulo="Por categoria" nota="Em vermelho, o que já venceu."><${Barras} itens=${p.categorias.map((x) => ({ nome: x.nome, v: Number(x.v), parte: Number(x.atrasado), dica: `${reais(x.atrasado)} vencido, ${n(x.n)} contas`, ver: abre({ categoria: x.nome }) }))} /><//>` : ''}
      ${p.entidades.length < 2 ? '' : html`<${Quadro} num=${806} titulo="Por entidade" nota="Em vermelho, o que já venceu."><${Barras} itens=${p.entidades.map((x) => ({ nome: x.nome, v: Number(x.v), parte: Number(x.atrasado), dica: `${reais(x.atrasado)} vencido`, ver: abre({ entidade: x.nome }) }))} /><//>`}
    </div>
    <${Quadro} num=${807} largo titulo="Pelo mês do vencimento" nota="Os meses que já passaram estão em vermelho."><${Colunas} aria="Valor a pagar por mês de vencimento" cores=${['var(--s1)']} itens=${vencimentos(p.vencimentos).map((x) => ({ nome: x.nome, v: [x.v], cor: x.mes < hoje ? '#dc2626' : null, dica: `${x.nome}: ${reais(x.v)} em ${n(x.n)} contas`, ver: abre(/^até/.test(x.nome) ? { ate_mes: x.mes } : { mes: x.mes }) }))} /><//>
    <${Credores} entidade=${entidade} onAbrir=${onAbrir} />`;
}

/* ---------- Pagamentos ---------- */
function Pagos({ p, ano, entidade, onAno, onAbrir }) {
  if (!p.anos.length) return html`<p class="vs-vazio">Nenhum pagamento nos arquivos enviados. Esta parte usa a tela "${TIPOS.pagamento}" do portal ou, sem ela, o que já foi pago na "${TIPOS.ordem}".</p>`;
  const meses = mesesDoAno(ano, p.pago_meses, p.pago_anterior), temAntes = p.pago_anterior.length > 0, cores = ['var(--s1)', 'var(--s-other)'], comPrazo = meses.filter((m) => m.prazo != null), maior = [...meses].sort((a, b) => b.v - a.v)[0];
  const abre = (mais, de = 'pagos') => ({ fontes: [{ ordem: { de, ano, ...(entidade ? { entidade } : {}), ...mais } }] });
  const excel = () => baixarExcel(`pagamentos-${ano}.xlsx`, [{ nome: 'Por mês', colunas: [{ t: 'Mês', l: 12 }, { t: 'Pago', l: 20 }, { t: 'Pagamentos', l: 13 }, { t: 'Credores', l: 11 }, { t: 'Prazo médio (dias)', l: 18 }], linhas: meses.map((m) => [mesCurto(m.mes), reais(m.v), m.n, m.credores, m.prazo ?? '']) },
    { nome: 'Quem mais recebeu', colunas: [{ t: 'Credor', l: 44 }, { t: 'Recebido', l: 20 }, { t: 'Pagamentos', l: 13 }], linhas: p.pago_credores.map((x) => [x.nome, reais(x.v), x.n]) }]).catch((e) => toast(msgErro(e)));
  return html`<div class="vs-ruas-busca"><label class="vs-linha">Ano <select value=${ano} onChange=${(e) => onAno(Number(e.target.value))}>${p.anos.map((a) => html`<option value=${a} selected=${a === ano}>${a}</option>`)}</select></label><button type="button" onClick=${excel}><${IconeBaixar} />Excel</button></div>
    <${Cartoes} num=${701} itens=${[['Pago em ' + ano, reais(p.pago.v), n(p.pago.n) + ' pagamentos', '', abre()], ['Credores', n(p.pago.credores), 'receberam no ano', '', abre()], ['Mês com mais pagamentos', maior.v ? mesCurto(maior.mes) : '-', reais(maior.v), '', abre({ mes: maior.mes })], ['Prazo médio', p.prazo == null ? '-' : n(p.prazo) + ' dias', p.prazo == null ? 'o arquivo não traz a data de liquidação' : 'da liquidação ao pagamento', '', abre()], Number(p.pago_sem_data) > 0 ? ['Pago sem data', reais(p.pago_sem_data), 'fora dos outros números desta tela', '', abre({}, 'sem_data')] : null]} />
    <${Quadro} num=${702} largo titulo="Pago por mês">${temAntes ? html`<${Legenda} itens=${[[ano, cores[0]], [ano - 1, cores[1]]]} />` : ''}<${Colunas} aria="Pago por mês" cores=${cores} itens=${meses.map((m) => ({ nome: m.nome, v: temAntes ? [m.v, m.antes] : [m.v], dica: `${mesCurto(m.mes)}: ${reais(m.v)}${temAntes ? `\n${ano - 1}: ${reais(m.antes)}` : ''}`, ver: (i) => ({ titulo: `Pago em ${mesCurto(`${ano - i}${m.mes.slice(4)}`)}`, valor: reais(i ? m.antes : m.v), dica: '', ...abre({ ano: ano - i, mes: `${ano - i}${m.mes.slice(4)}` }) }) }))} /><//>
    ${Number(p.pago_sem_data) > 0 ? html`<p class="note">Além disso, ${reais(p.pago_sem_data)} aparecem como pagos no portal sem a data, em geral pagamentos parciais ou retenções. Eles não entram nos números desta tela.</p>` : ''}
    <div class="vs-fatos-grade">
      <${Quadro} num=${703} titulo="Quem mais recebeu"><${Barras} itens=${p.pago_credores.map((x) => ({ nome: x.nome, v: Number(x.v), dica: n(x.n) + ' pagamentos', ver: { ...abre({ chave: x.chave }), empresa: { nome: x.nome, credor: x.chave } } }))} /><//>
      <div>${comPrazo.length ? html`<${Quadro} num=${704} titulo="Quantos dias a Prefeitura leva para pagar" nota="Média de dias entre a liquidação e o pagamento, pelo mês do pagamento."><${Colunas} aria="Prazo médio por mês" cores=${['var(--s3)']} rotulo=${(x) => n(Math.round(x))} itens=${meses.map((m) => ({ nome: m.nome, v: [Number(m.prazo || 0)], dica: m.prazo == null ? 'sem dados' : n(m.prazo) + ' dias', ver: abre({ mes: m.mes }) }))} /><//>` : ''}
        ${p.pago_entidades.length < 2 ? '' : html`<${Quadro} num=${705} largo=${comPrazo.length > 0} titulo="Por entidade"><${Barras} itens=${p.pago_entidades.map((x) => ({ nome: x.nome, v: Number(x.v), dica: n(x.n) + ' pagamentos', ver: abre({ entidade: x.nome }) }))} /><//>`}</div>
    </div>
    <${Quadro} num=${706} largo titulo="Mês a mês"><div class="scroll"><${Ordem} itens=${meses} por=${[(m) => m.mes, (m) => Number(m.v), ...(temAntes ? [(m) => Number(m.antes)] : []), (m) => Number(m.n), (m) => Number(m.credores), (m) => (m.prazo == null ? null : Number(m.prazo))]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Mês</th><th class="num">Pago</th>${temAntes ? html`<th class="num">Em ${ano - 1}</th>` : ''}<th class="num">Pagamentos</th><th class="num">Credores</th><th class="num">Prazo médio</th></tr></thead><tbody>
      ${ord.map((m) => html`<tr ...${linhaAbre({ titulo: `Pago em ${mesCurto(m.mes)}`, valor: reais(m.v), ...abre({ mes: m.mes }) })}><td>${mesCurto(m.mes)}</td><td class="num">${reais(m.v)}</td>${temAntes ? html`<td class="num">${reais(m.antes)}</td>` : ''}<td class="num">${n(m.n)}</td><td class="num">${n(m.credores)}</td><td class="num">${m.prazo == null ? '-' : n(m.prazo) + ' dias'}</td></tr>`)}</tbody></table>`}<//></div><//>`;
}

/* ---------- a aba ---------- */
/* As cinco abas do alto, que respondem quase tudo. Os dados delas já vêm juntados e sem repetição (transparencia-visao.js). */
const ABAS = [['visao', 'Visão geral'], ['diagnostico', 'Diagnóstico'], ['entradas', 'Entradas'], ['saidas', 'Saídas'], ['dividas', 'Dívidas'], ['empresas', 'Empresas']];
/* O resto fica no botão "Mais", em grupos: [id, nome no botão, número provisório, título, fonte]. "Buscar no portal" tem o botão dele no canto. */
const PORTAL = 'Portal da Transparência de Indaial.', DOM = 'Diário Oficial dos Municípios';
const GRUPOS = [
  ['Conferir', [['resumo', 'Avisos', 100, 'Avisos', 'Portal da Transparência e Diário Oficial dos Municípios.'], ['conferencia', 'Conferência', 1400, 'Conferência entre o Diário e o portal', `${DOM}, Portal da Transparência e PNCP.`], ['caminho', 'Caminho do dinheiro', 1500, 'Caminho do dinheiro', 'Da licitação ao pagamento, com o Diário Oficial e o Portal da Transparência.'], ['anos', 'Comparar anos', 1300, 'Comparar anos', 'Planilhas do Portal da Transparência de Indaial.']]],
  ['O que entra', [['impostos', 'Impostos', 200, 'Impostos e taxas', PORTAL], ['receitas', 'Receitas', 300, 'Receitas do município', PORTAL], ['repasses', 'Repasses', 400, 'Repasses da União e do Estado', 'Fontes do governo federal, buscadas sozinhas.'], ['emendas', 'Emendas e convênios', 500, 'Emendas e convênios de receita', PORTAL]]],
  ['O que sai', [['contas', 'Contas do município', 600, 'Contas do município', 'Tesouro Nacional, Siconfi.'], ['pagos', 'Pagamentos', 700, 'Pagamentos da Prefeitura', PORTAL], ['receber', 'A receber', 800, 'Quem tem a receber da Prefeitura', PORTAL], ['restos', 'Restos a pagar', 900, 'Restos a pagar', PORTAL], ['programas', 'Programas e ações', 1000, 'Programas e ações', PORTAL], ['orcamento', 'Orçamento', 1100, 'Mudanças no orçamento', `Decretos do ${DOM}.`]]],
  ['Contratos e compras', [['contratos', 'Contratos', 1600, 'Contratos', `${DOM}, PNCP e Portal da Transparência.`], ['licitacoes', 'Licitações', 1700, 'Licitações', `${DOM} e PNCP.`], ['obras', 'Obras', 1800, 'Obras', PORTAL], ['compras', 'Compras', 1200, 'Compras', PORTAL], ['precos', 'Preços', 1900, 'Preços', `O que a Prefeitura paga por item, no ${DOM}.`], ['parcerias', 'Parcerias', 2000, 'Parcerias e convênios', PORTAL]]],
  ['Saúde, pessoal e documentos', [['visa', 'Vigilância Sanitária', 2500, 'Vigilância Sanitária', 'De onde vem o dinheiro, em que é gasto e o que falta pagar.'], ['saude', 'Saúde', 2200, 'Saúde', `Tesouro Nacional e ${DOM}.`], ['pessoal', 'Pessoal', 2100, 'Pessoal', `Portal da Transparência e ${DOM}.`], ['documentos', 'Documentos', 2300, 'Orçamento e auditorias', 'Documentos do Portal da Transparência de Indaial.']]],
];
const BUSCAR = ['arquivos', 'Buscar no portal', 2400, 'Buscar no portal', 'O favorito faz o caminho e você só marca a verificação contra robôs.'];
const PARTES = [...ABAS.map(([id, nome]) => [id, nome, 0, nome, '']), ...GRUPOS.flatMap(([, l]) => l), BUSCAR];
/* O botão "Mais": abre um quadro com as outras partes, em grupos. */
function Mais({ atual, nome, onIr }) {
  const [aberto, setAberto] = useState(false), ref = useRef(null);
  useEffect(() => { if (!aberto) return; const fora = (e) => { if (!ref.current?.contains(e.target)) setAberto(false); }, esc = (e) => { if (e.key === 'Escape') setAberto(false); }; addEventListener('pointerdown', fora); addEventListener('keydown', esc); return () => { removeEventListener('pointerdown', fora); removeEventListener('keydown', esc); }; }, [aberto]);
  return html`<div class="vs-tr-mais" ref=${ref}><button type="button" class=${nome ? 'ativo' : ''} data-parte=${nome || null} aria-expanded=${aberto} onClick=${() => setAberto(!aberto)}>${nome ? `Mais: ${nome}` : 'Mais'} <span aria-hidden="true">▾</span>${!nome ? html` <${SaudeNumero} />` : ''}</button>
    ${aberto ? html`<div class="quadro">${GRUPOS.map(([grupo, l]) => html`<section><small>${grupo}</small>${l.map(([id, t]) => html`<button type="button" class=${id === atual ? 'atual' : ''} onClick=${() => { setAberto(false); onIr(id); }}>${t}${id === 'saude' ? html` <${SaudeNumero} />` : ''}</button>`)}</section>`)}</div>` : ''}</div>`;
}
/* Clicar numa linha de tabela que não tem ação própria mostra a linha inteira e a fonte. */
function linhaClicada(e) {
  // O endereço de uma publicação do Diário abre o texto dela aqui dentro; o arquivo original fica num botão da janela.
  const pub = e.target.closest('a[href]'); if (pub && !pub.hasAttribute('data-original') && ehDom(pub.href) && !e.ctrlKey && !e.metaKey && !e.shiftKey) { e.preventDefault(); abrirOrigem({ titulo: 'Diário Oficial dos Municípios', publicacao: pub.href }); return; }
  const td = e.target.closest('td'), tr = td?.parentElement, tab = tr?.closest('table'); if (!tr || !tab?.tHead || tr.hasAttribute('tabindex') || e.target.closest('a,button,input,select,label') || e.target.closest('dialog') !== e.currentTarget.closest('dialog') || String(getSelection())) return;
  const cols = [...tab.tHead.rows[0].cells].map((c) => c.innerText.trim()), vals = [...tr.cells].map((c) => c.title || c.innerText.trim()), a = tr.querySelector('a[href]');
  abrirOrigem({ quadro: tab.closest('.vs-fato')?.querySelector('h4 .t')?.textContent || '', titulo: vals[0], campos: cols.map((c, i) => [c || 'Detalhe', vals[i], tr.cells[i]?.contains(a) && !ehDom(a.href) ? a.href : null]), publicacao: a && ehDom(a.href) ? a.href : null });
}
/* Cada parte tem endereço próprio (#/transparencia/saidas) e cada empresa também (#/transparencia/empresa?nome=…): o botão Voltar do navegador
   funciona e o endereço pode ser guardado. de = a parte de onde a pessoa abriu a empresa. */
const ehParte = (id) => PARTES.some(([x]) => x === id);
function lerEndereco() {
  const [caminho, resto = ''] = location.hash.replace(/^#\/?/, '').split('?'), id = caminho.split('/')[1] || '', v = new URLSearchParams(resto);
  if (id === 'empresa' && v.get('nome')) return { empresa: { nome: v.get('nome'), cnpj: v.get('cnpj') || undefined, chave: v.get('chave') || undefined }, parte: ehParte(v.get('de')) ? v.get('de') : 'empresas' };
  return { empresa: null, parte: ehParte(id) ? id : veioDoPortal() && administrador() ? 'arquivos' : 'visao' };
}
export function Transparencia() {
  const [{ parte: atual, empresa }, setOnde] = useState(lerEndereco), [entidade, setEntidade] = useState(''), [ano, setAno] = useState(new Date().getFullYear()), [st, setSt] = useState(() => lembrado(`transparencia::${new Date().getFullYear()}`) ?? null), [erro, setErro] = useState(''), [pilha, setPilha] = useState([]), [vez, setVez] = useState(0), [m, erroM, tentarM] = useBusca(dadosTratados), [emTudo, setEmTudo] = useState(''), buscas = useRef({}); // buscas: o que foi digitado em cada aba, para quem abre uma empresa e volta
  useEffect(() => {
    let vivo = true;
    const f = async () => {
      try {
        const [envios, uso, p1] = await Promise.all([q(S.sb.from('transp_envios').select('*').eq('publicado', true).order('ano', { ascending: false }).order('entidade').order('categoria')), administrador() ? q(S.sb.rpc('transp_uso')) : null, q(S.sb.rpc('transp_painel', { p_entidade: entidade || null, p_ano: ano }))]);
        if (!vivo) return;
        let p = p1, anoP = ano; if (p1.anos.length && !p1.anos.includes(ano)) { anoP = p1.anos[0]; p = await q(S.sb.rpc('transp_painel', { p_entidade: entidade || null, p_ano: anoP })); if (!vivo) return; } // ano sem pagamentos: "Pagamentos" abre no mais novo que tem
        setSt(lembrar(`transparencia:${entidade}:${ano}`, { envios: envios || [], uso, p, ano: anoP })); setErro('');
      } catch (e) { if (vivo) setErro(/transp_/.test(e.message) ? 'Falta preparar o banco para esta aba (arquivo supabase/transparencia.sql).' : msgErro(e)); }
    };
    f(); addEventListener('vs-mudou', f); return () => { vivo = false; removeEventListener('vs-mudou', f); };
  }, [entidade, ano, vez]);
  useEffect(() => {
    const f = () => { if (!/^#\/transparencia\b/.test(location.hash)) return; setOnde(lerEndereco()); setPilha([]); const el = document.querySelector('.vs-tr'); if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'start' }); };
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f);
  }, []);
  useEffect(() => { const f = (e) => setPilha((l) => [...l, { ...e.detail, vez: Date.now() + '-' + l.length }]); addEventListener('vs-tr-origem', f); return () => removeEventListener('vs-tr-origem', f); }, []);
  const tentar = () => { setErro(''); setVez((x) => x + 1); if (erroM) tentarM(); };
  if (!st) return html`<div class="panel vs-tr">${erro ? html`<${Falha} erro=${erro} tentar=${tentar} />` : html`<p class="vs-vazio">Carregando…</p>`}</div>`;
  const vazio = !st.envios.length, aba = ABAS.some(([id]) => id === atual), [, nomeParte, , titulo, fonte] = PARTES.find(([id]) => id === atual);
  const irPara = (id, busca = '') => { buscas.current = {}; setEmTudo(busca); location.hash = '#/transparencia/' + id; };
  // Clicar em qualquer empresa da aba abre a página dela; "Voltar" devolve a tela de onde a pessoa saiu.
  const abrir = (e) => { location.hash = '#/transparencia/empresa?' + new URLSearchParams(Object.entries({ nome: e.nome, cnpj: e.cnpj, chave: e.chave, de: atual }).filter(([, x]) => x)); }, voltar = () => { location.hash = '#/transparencia/' + atual; };
  const anoM = m && (m.anos.includes(ano) ? ano : m.anos[0]), r = m?.anos.length ? resumir(m, { ano: anoM, entidade }) : null;
  const doPortal = atual === 'receber' || atual === 'pagos', faltam = doPortal ? foraDosTotais(st.envios, { entidade, ano: atual === 'pagos' ? st.ano : null }) : [], entidades = [...new Set(st.envios.map((e) => e.entidade))].sort();
  const datas = st.envios.filter((e) => (atual === 'pagos' ? true : e.tipo !== 'pagamento') && (!entidade || e.entidade === entidade)).map((e) => e.criado_em).sort(), velho = datas.length ? difDias(hojeISO(), datas[0]) : 0;
  const nada = html`<p class="vs-vazio">Ainda não há dados. ${administrador() ? 'Comece por "Buscar no portal".' : 'O Administrador precisa enviar os arquivos do portal.'}</p>`;
  const painel = { p: st.p, ano: st.ano, anos: st.p.anos }, daAba = (f) => () => (r ? f() : erroM ? html`<${Falha} erro=${erroM} tentar=${tentarM} />` : m ? html`<p class="vs-vazio">Ainda não há dados. Comece por "Buscar no portal".</p>` : html`<p class="vs-vazio">Juntando os dados…</p>`);
  const TELAS = {
    visao: daAba(() => html`<${VisaoGeral} r=${r} irPara=${irPara} onEmpresa=${abrir} busca=${emTudo} />`), diagnostico: daAba(() => html`<${Diagnostico} m=${m} irPara=${irPara} />`), entradas: daAba(() => html`<${Entradas} r=${r} m=${m} irPara=${irPara} />`), saidas: daAba(() => html`<${Saidas} r=${r} p=${painel} irPara=${irPara} onEmpresa=${abrir} />`),
    dividas: daAba(() => html`<${Dividas} r=${r} p=${painel} irPara=${irPara} onEmpresa=${abrir} />`), empresas: daAba(() => html`<${Empresas} r=${r} onEmpresa=${abrir} />`),
    resumo: () => html`<${Resumo} p=${st.p} irPara=${irPara} />`, conferencia: () => html`<${Conferencia} />`, caminho: () => html`<${Caminho} />`,
    impostos: () => html`<${Impostos} />`, receitas: () => html`<${Receitas} />`, repasses: () => html`<${Repasses} />`, emendas: () => html`<${EmendasDoPortal} />`,
    contas: () => html`<${Contas} />`, restos: () => html`<${Restos} />`, programas: () => html`<${Programas} />`, orcamento: () => html`<${Orcamento} />`, compras: () => html`<${Compras} />`, anos: () => html`<${CompararAnos} onAbrir=${abrir} />`,
    pagos: () => (vazio ? nada : html`<${Pagos} p=${st.p} ano=${st.ano} entidade=${entidade} onAno=${setAno} onAbrir=${abrir} /><${RecebidoPorEmpresa} onAbrir=${abrir} />`), receber: () => (vazio ? nada : html`<${AReceber} p=${st.p} entidade=${entidade} onAbrir=${abrir} />`),
    contratos: () => html`<${Contratos} onAbrir=${abrir} />`, licitacoes: () => html`<${Licitacoes} onAbrir=${abrir} />`, obras: () => html`<${Obras} />`, precos: () => html`<${Precos} onAbrir=${abrir} /><${PrecosQueMudaram} onAbrir=${abrir} />`, parcerias: () => html`<${Parcerias} onAbrir=${abrir} />`,
    pessoal: () => html`<${ServidoresDoPortal} /><${Pessoal} />`, visa: () => html`<${VigilanciaSanitaria} onAbrir=${abrir} />`, saude: () => html`<${Saude} onAbrir=${abrir} />`, documentos: () => html`<${DocumentosPublicos} />`, arquivos: () => html`<${Arquivos} envios=${st.envios} uso=${st.uso} />`,
  };
  // Toda aba tem a busca dela no alto; a Visão geral tem "Procurar em tudo".
  const comBusca = (chave, nome, dica, tela) => html`<${BuscaDaAba} key=${chave} nome=${nome} dica=${dica} inicial=${buscas.current[chave] || ''} aoMudar=${(t) => { buscas.current[chave] = t; }} emTudo=${(t) => irPara('visao', t)} foco=${chave === 'empresas'}>${tela}<//>`;
  const mostra = empresa ? 'empresas' : atual, filtros = r && ((aba && atual !== 'diagnostico' && !(empresa && entidade)) || empresa), buscado = m?.buscado;
  return html`<div class="panel vs-tr" onClick=${linhaClicada}>
    <div class="vs-tr-topo"><div class="vs-fatos-abas vs-tr-menu" role="group" aria-label="Partes">${ABAS.map(([id, nome]) => html`<button type="button" data-parte=${nome} class=${id === mostra ? 'ativo' : ''} aria-pressed=${id === mostra} onClick=${() => irPara(id)}>${nome}</button>`)}
        <${Mais} atual=${atual} nome=${!empresa && !aba && atual !== 'arquivos' ? nomeParte : ''} onIr=${irPara} /></div>
      <button type="button" class=${'vs-tr-buscar' + (mostra === 'arquivos' ? ' ativo' : '')} onClick=${() => irPara('arquivos')}><${IconeBaixar} />Buscar no portal</button></div>
    ${filtros ? html`<div class="vs-tr-filtros"><label>Ano <select value=${anoM} onChange=${(e) => setAno(Number(e.target.value))}>${m.anos.map((a) => html`<option value=${a} selected=${a === anoM}>${a}</option>`)}</select></label>
        ${empresa ? '' : html`<label>Órgão <select value=${entidade} onChange=${(e) => setEntidade(e.target.value)}><option value="">Todos</option>${m.entidades.map((x) => html`<option value=${x} selected=${x === entidade}>${orgaoBonito(x)}</option>`)}</select></label>`}${buscado ? html`<small class="muted">Dados do portal buscados em ${dataBR(String(buscado).slice(0, 10))}</small>` : ''}</div>`
      : !aba ? html`<div class="vs-cab"><div><h2>${titulo}</h2><p class="note">${fonte}${datas.length && doPortal ? ` Dados enviados ao app em ${dataBR(datas[0])}${dataBR(datas.at(-1)) !== dataBR(datas[0]) ? ' a ' + dataBR(datas.at(-1)) : ''}.` : ''}</p></div>
      ${entidades.length > 1 && doPortal ? html`<select aria-label="Entidade" value=${entidade} onChange=${(e) => setEntidade(e.target.value)}><option value="">Todas as entidades</option>${entidades.map((x) => html`<option value=${x}>${x}</option>`)}</select>` : ''}</div>` : ''}
    ${erro ? html`<${Falha} erro=${erro} tentar=${tentar} />` : ''}
    ${empresa ? (r ? comBusca('empresa ' + empresa.chave + empresa.nome, 'esta empresa', 'Procurar nesta empresa: assunto, valor, número ou data', html`<${EmpresaPagina} key=${empresa.chave + empresa.nome} m=${m} e=${empresa} ano=${anoM} onVoltar=${voltar} voltarPara=${PARTES.find(([id]) => id === atual)?.[1]} />`) : TELAS.visao()) : html`
      ${velho > 15 && (atual === 'receber' || atual === 'dividas') ? html`<p class="vs-emp-novo">A fila de fornecedores é de ${n(velho)} dias atrás. Uma conta que aparece vencida pode já ter sido paga.</p>` : ''}
      ${doPortal && faltam.length ? html`<p class="vs-emp-novo"><b>Total parcial.</b> Não entram na soma: ${faltam.join('; ')}.</p>` : ''}
      ${atual === 'visao' ? html`<div key="visao">${TELAS.visao()}</div>` : comBusca(atual, nomeParte, atual === 'empresas' ? 'Digite o nome da empresa, o CNPJ ou um valor' : '', TELAS[atual]())}`}
    ${pilha.length ? html`<${Origem} key=${pilha.at(-1).vez} o=${pilha.at(-1)} parte=${empresa ? 'Empresas' : nomeParte} onFechar=${() => setPilha([])} onVoltar=${pilha.length > 1 ? () => setPilha(pilha.slice(0, -1)) : null} onEmpresa=${(e) => { setPilha([]); abrir({ ...e, chave: e.chave || e.credor }); }} />` : ''}
  </div>`;
}
