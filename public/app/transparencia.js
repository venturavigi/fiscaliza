/* Aba Transparência: quem tem dinheiro a receber da Prefeitura, o que está atrasado e o que já foi pago. Os dados vêm dos arquivos que o Administrador
   salva no Portal da Transparência e envia aqui: o portal pede uma verificação contra robôs a cada consulta, então o app não busca sozinho.
   As contas e a leitura do arquivo ficam em transparencia-regras.js; as somas vêm prontas do banco (supabase/transparencia.sql). */
import { html, useState, useEffect, S, q, toast, msgErro, dataBR, difDias, hojeISO, Janela, comProgresso } from './base.js?v=9';
import { TIPOS, FAIXAS, nomeIgual, semaforo, reais, curto, mesesDoAno, vencimentos, mesCurto } from './transparencia-regras.js?v=3';
import { empresas, Ficha } from './empresas-dados.js?v=6';
import { n, administrador, cnpjBR, Quadro, Cartoes, Barras, Legenda, Colunas, Sinal, baixarExcel } from './transparencia-pecas.js?v=4';
import { Contas, Saude } from './transparencia-contas.js?v=7';
import { Repasses } from './transparencia-repasses.js?v=5';
import { Contratos, EmpresaContratada } from './transparencia-contratos.js?v=6';
import { ServidoresDoPortal } from './transparencia-consultas.js?v=9';
import { Arquivos } from './transparencia-buscar.js?v=1';
import { Orcamento, Pessoal, Licitacoes, Precos, SaudeNumero } from './transparencia-diario.js?v=5';
import { foraDosTotais } from './diario-transp-regras.js?v=4';
import { IconeBaixar } from './icone-baixar.js?v=1';
import { veioDoPortal } from './transparencia-favorito.js?v=4';
import { CompararAnos, RecebidoPorEmpresa, PrecosQueMudaram } from './transparencia-anos.js?v=1';
import { Parcerias, DocumentosPublicos } from './transparencia-listas.js?v=2';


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

/* ---------- a aba ---------- */
export function Transparencia() {
  const [parte, setParte] = useState(veioDoPortal() && administrador() ? 'arquivos' : ''), [entidade, setEntidade] = useState(''), [ano, setAno] = useState(new Date().getFullYear()), [st, setSt] = useState(null), [erro, setErro] = useState(''), [credor, setCredor] = useState(''), [empresa, setEmpresa] = useState(null);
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
  const vazio = !st.envios.length, atual = parte || (vazio ? 'contas' : 'receber');
  const partes = [['receber', 'A receber'], ['pagos', 'Pagamentos'], ['anos', 'Comparar anos'], ['contas', 'Contas do município'], ['repasses', 'Repasses'], ['orcamento', 'Orçamento'], ['pessoal', 'Pessoal'], ['saude', 'Saúde'], ['contratos', 'Contratos'], ['parcerias', 'Parcerias'], ['licitacoes', 'Licitações'], ['precos', 'Preços'], ['documentos', 'Documentos'], ['arquivos', 'Buscar no portal']];
  const TITULOS = { anos: ['Comparar anos', 'Planilhas do Portal da Transparência de Indaial.'], parcerias: ['Parcerias e convênios', 'Portal da Transparência de Indaial.'], documentos: ['Orçamento e auditorias', 'Documentos do Portal da Transparência de Indaial.'], repasses: ['Repasses da União e do Estado', 'Fontes do governo federal, buscadas sozinhas.'], contas: ['Contas do município', 'Tesouro Nacional, Siconfi.'], saude: ['Saúde', 'Tesouro Nacional e Diário Oficial dos Municípios.'], orcamento: ['Mudanças no orçamento', 'Decretos do Diário Oficial dos Municípios.'], pessoal: ['Movimento de pessoal', 'Portarias e decretos do Diário Oficial dos Municípios.'], contratos: ['Contratos', 'Diário Oficial dos Municípios, PNCP e Portal da Transparência.'], licitacoes: ['Licitações', 'Diário Oficial dos Municípios e PNCP.'], precos: ['Preços', 'O que a Prefeitura paga por item, no Diário Oficial dos Municípios.'], arquivos: ['Buscar no portal', 'O favorito faz o caminho e você só marca a verificação contra robôs.'] }, [titulo, fonte] = TITULOS[atual] || ['Pagamentos da Prefeitura', 'Portal da Transparência de Indaial.'];
  const doPortal = atual === 'receber' || atual === 'pagos', faltam = doPortal ? foraDosTotais(st.envios, { entidade, ano: atual === 'pagos' ? st.ano : null }) : [], entidades = [...new Set(st.envios.map((e) => e.entidade))].sort();
  const datas = st.envios.filter((e) => (atual === 'pagos' ? true : e.tipo !== 'pagamento') && (!entidade || e.entidade === entidade)).map((e) => e.criado_em).sort(), velho = datas.length ? difDias(hojeISO(), datas[0]) : 0;
  return html`<div class="panel vs-tr">
    <div class="vs-cab"><div><h2>${titulo}</h2><p class="note">${fonte}${datas.length && doPortal ? ` Dados enviados ao app em ${dataBR(datas[0])}${dataBR(datas.at(-1)) !== dataBR(datas[0]) ? ' a ' + dataBR(datas.at(-1)) : ''}.` : ''}</p></div>
      ${entidades.length > 1 && doPortal ? html`<select aria-label="Entidade" value=${entidade} onChange=${(e) => setEntidade(e.target.value)}><option value="">Todas as entidades</option>${entidades.map((x) => html`<option value=${x}>${x}</option>`)}</select>` : ''}</div>
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    <div class="vs-fatos-abas" role="group" aria-label="Partes">${partes.map(([id, nome]) => html`<button type="button" class=${id === atual ? 'ativo' : ''} aria-pressed=${id === atual} onClick=${() => setParte(id)}>${nome}${id === 'saude' ? html` <${SaudeNumero} />` : ''}</button>`)}</div>
      ${velho > 15 && atual === 'receber' ? html`<p class="vs-emp-novo">Estes dados são de ${n(velho)} dias atrás. Uma conta que aparece vencida pode já ter sido paga.</p>` : ''}
      ${doPortal && faltam.length ? html`<p class="vs-emp-novo"><b>Total parcial.</b> Não entram na soma: ${faltam.join('; ')}.</p>` : ''}
      ${atual === 'contas' ? html`<${Contas} />` : atual === 'repasses' ? html`<${Repasses} />` : atual === 'saude' ? html`<${Saude} onAbrir=${setEmpresa} />` : atual === 'anos' ? html`<${CompararAnos} onAbrir=${setEmpresa} />` : atual === 'parcerias' ? html`<${Parcerias} onAbrir=${setEmpresa} />` : atual === 'documentos' ? html`<${DocumentosPublicos} />` : atual === 'contratos' ? html`<${Contratos} onAbrir=${setEmpresa} />` : atual === 'licitacoes' ? html`<${Licitacoes} onAbrir=${setEmpresa} />` : atual === 'precos' ? html`<${Precos} onAbrir=${setEmpresa} /><${PrecosQueMudaram} onAbrir=${setEmpresa} />` : atual === 'orcamento' ? html`<${Orcamento} />` : atual === 'pessoal' ? html`<${ServidoresDoPortal} /><${Pessoal} />` : atual === 'arquivos' ? html`<${Arquivos} envios=${st.envios} uso=${st.uso} />` : vazio ? html`<p class="vs-vazio">Ainda não há dados. ${administrador() ? 'Comece por "Buscar no portal".' : 'O Administrador precisa enviar os arquivos do portal.'}</p>`
        : atual === 'receber' ? html`<${AReceber} p=${st.p} entidade=${entidade} onAbrir=${setCredor} />` : html`<${Pagos} p=${st.p} ano=${st.ano} entidade=${entidade} onAno=${setAno} onAbrir=${setCredor} /><${RecebidoPorEmpresa} onAbrir=${setEmpresa} />`}
    ${empresa ? html`<${EmpresaContratada} key=${empresa.chave} e=${empresa} onFechar=${() => setEmpresa(null)} />` : ''}
    ${credor ? html`<${Credor} chave=${credor} onFechar=${() => setCredor('')} />` : ''}
  </div>`;
}
