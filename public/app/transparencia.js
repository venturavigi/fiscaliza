/* Aba Transparência: quem tem dinheiro a receber da Prefeitura, o que está atrasado e o que já foi pago. Os dados vêm dos arquivos que o Administrador
   salva no Portal da Transparência e envia aqui: o portal pede uma verificação contra robôs a cada consulta, então o app não busca sozinho.
   As contas e a leitura do arquivo ficam em transparencia-regras.js; as somas vêm prontas do banco (supabase/transparencia.sql). */
import { html, useState, useEffect, useRef, S, q, tentar, confirmar, toast, msgErro, quandoBR, dataBR, difDias, hojeISO, nomePessoa, Janela, Campo, comProgresso } from './base.js?v=9';
import { TIPOS, CATEGORIAS, FAIXAS, nomeIgual, semaforo, lerTabela, interpretar, reais, curto, mesesDoAno, vencimentos, mesCurto } from './transparencia-regras.js?v=3';
import { empresas, Ficha } from './empresas-dados.js?v=6';
import { n, mb, administrador, marcaDe, cnpjBR, Quadro, Cartoes, Barras, Legenda, Colunas, Sinal, baixarExcel } from './transparencia-pecas.js?v=4';
import { Contas, Saude } from './transparencia-contas.js?v=6';
import { Repasses } from './transparencia-repasses.js?v=4';
import { Contratos, EmpresaContratada } from './transparencia-contratos.js?v=6';
import { Guia, Documentos, ConferirConsulta, ServidoresDoPortal } from './transparencia-consultas.js?v=8';
import { Orcamento, Pessoal, Licitacoes, Precos, SaudeNumero } from './transparencia-diario.js?v=5';
import { CompararAnos, RecebidoPorEmpresa, PrecosQueMudaram } from './transparencia-anos.js?v=1';
import { Parcerias, DocumentosPublicos } from './transparencia-listas.js?v=1';
import { reconhecer } from './consultas-regras.js?v=5';
import { conferirDocumentos, linhaDoEnvio, envioRepetido, foraDosTotais } from './diario-transp-regras.js?v=4';
import { IconeBaixar } from './icone-baixar.js?v=1';
import { gravarEnvio, chaveEnvio } from './transparencia-gravar.js?v=2';
import { ComoBuscar, DoFavorito, veioDoPortal } from './transparencia-favorito.js?v=3';

const POR_LINHA = 300; // bytes por registro no banco: 281 medidos com um PDF real de 3.375 linhas, com folga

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

/* ---------- Arquivos do portal (só o Administrador) ---------- */
const nomeEnvio = (e) => `${TIPOS[e.tipo]}, ${e.entidade}, ${e.ano}${e.categoria ? ', ' + e.categoria : ''}`;
/* Os arquivos lidos, um por linha, antes de salvar. O PDF do portal já diz a entidade, o ano e a categoria; nos outros formatos a pessoa escolhe. */
/* A planilha não diz a entidade nem a categoria: o nome do arquivo ajuda a preencher ("Fornecimento de Bens saude"), e a pessoa confere. */
const palpite = (nome) => { const t = nomeIgual(nome.replace(/\.\w+$/, '')), k = [/\bBENS\b/, /LOCAC/, /SERVICO/, /\bOBRAS?\b/].findIndex((r) => r.test(t)); return { entidade: /SAUDE|\bFMS\b/.test(t) ? 'FUNDO MUNICIPAL DE SAUDE' : /MUNICIPIO|PREFEITURA/.test(t) ? 'MUNICIPIO DE INDAIAL' : '', categoria: CATEGORIAS[k] || '' }; };
/* tabelas: as outras consultas guardadas. esperado: a linha da lista em que a pessoa clicou, ou nada. */
function Conferir({ lidos, envios, tabelas, esperado, uso, onFechar }) {
  const [l, setL] = useState(() => lidos.map(({ arquivo, r, erro, marca }) => ({ arquivo, r, erro, marca, tipo: r?.tipo, entidade: r?.entidades.length === 1 ? r.entidades[0] : r && !r.entidades.length ? palpite(arquivo.name).entidade : '', ano: String(r?.anos[0] || new Date().getFullYear()), categoria: r?.categoria || palpite(arquivo.name).categoria, fixo: !!r?.conferido }))), [ocupado, setOcupado] = useState(false);
  const guardados = envios.map((e) => ({ ...e, chave: chaveEnvio(e) })), repetido = (x) => envioRepetido({ chave: chaveEnvio(x), marca: x.marca }, guardados), mudar = (i, o) => setL(l.map((x, k) => (k === i ? { ...x, ...o } : x))), bons = l.filter((x) => x.r), chaves = bons.map(chaveEnvio);
  const hoje = hojeISO(), docs = conferirDocumentos({ envios, tabelas, hoje }).arquivos, linhaDe = (x) => linhaDoEnvio(docs, x, hoje), faltam = docs.filter((d) => d.situacao !== 'tem');
  const jaTem = (x, e) => { const d = linhaDe(x), quando = quandoBR(e.criado_em); return d && d.situacao !== 'tem' ? `Já está guardado, igual, desde ${quando}. Para atualizar "${d.nome}", faça a consulta de novo no portal e salve um PDF novo.`
    : `Já está guardado, igual, desde ${quando}. ${d ? `Ele é o de "${d.nome}", que está em dia.` : 'Não precisa enviar de novo.'}${faltam.length ? ` Ainda ${faltam.length > 1 ? 'faltam' : 'falta'}: ${faltam.map((f) => f.nome).join('; ')}.` : ''}`; };
  // Clicou numa linha e nenhum arquivo é dela: diz o que era esperado e o que veio.
  const trocado = esperado?.categoria && bons.length > 0 && !bons.some((x) => linhaDe(x)?.nome === esperado.nome) && bons.every((x) => x.fixo) && html`<p class="vs-emp-novo">Você clicou em <b>${esperado.nome}</b>, mas ${bons.length > 1 ? 'nenhum destes arquivos é dessa linha' : html`este arquivo é de <b>${linhaDe(bons[0])?.nome || nomeEnvio(bons[0])}</b>`}. Para o que falta, escolha no portal ${esperado.escolher.map(([k, v]) => `${k}: ${v}`).join(', ')}, clique em <b>Consultar</b>, espere a tabela mudar e só então clique na impressora.</p>`;
  const problema = (x, i) => (x.erro ? x.erro : x.r.entidades.length > 1 ? 'Mistura mais de uma entidade. Salve no portal um arquivo para cada.' : x.tipo === 'pagamento' && x.r.anos.length > 1 ? 'Mistura mais de um ano. Salve no portal um arquivo por ano.'
    : l.findIndex((y) => y.r && (chaveEnvio(y) === chaveEnvio(x) || y.marca === x.marca)) !== i ? 'Igual a outro arquivo desta lista.' : repetido(x).igual ? jaTem(x, repetido(x).igual)
    : repetido(x).outro ? `O mesmo conteúdo já está guardado como "${nomeEnvio(repetido(x).outro)}". Confira a entidade, o ano e a categoria.` : '');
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
          await gravarEnvio({ ...x, entidade: guardados.find((e) => e.chave === chaveEnvio(x))?.entidade || x.entidade, arquivo: x.arquivo.name }, (p) => { if (signal?.aborted) throw new Error('Cancelado.'); texto?.(`Salvando ${feitos + 1} de ${salvaveis.length}: ${p}%`); }); feitos++;
        }
      }, 'Salvando os dados do portal…');
      toast(feitos === 1 ? 'Dados do portal salvos.' : feitos + ' arquivos do portal salvos.'); onFechar();
    } catch (e) { toast(msgErro(e) + (feitos ? ` ${feitos} arquivo(s) já tinham sido salvos.` : '')); setOcupado(false); setL(l.filter((x) => !salvaveis.slice(0, feitos).includes(x))); }
    dispatchEvent(new Event('vs-mudou'));
  };
  return html`<${Janela} titulo="Conferir antes de salvar" larga onFechar=${onFechar}><form class="vs-form" onSubmit=${salvar}>${trocado || ''}
    ${l.map((x, i) => { const p = problema(x, i), antes = x.r && !repetido(x).igual && envios.find((e) => chaveEnvio(e) === chaveEnvio(x)), pagos = x.tipo === 'pagamento'; return html`<section class="vs-tr-lido" key=${x.arquivo.name + i}>
      ${!x.r ? html`<b>${x.arquivo.name}</b>` : html`<b>${TIPOS[x.tipo]}${x.fixo ? `: ${x.entidade}, ${x.ano}` : ''}${x.fixo && x.categoria ? html`<br />${x.categoria}` : ''}</b>
        ${x.fixo ? '' : html`<div class="vs-2c"><${Campo} rotulo="Entidade escolhida no portal"><input list="vs-tr-ent" required maxlength="160" value=${x.entidade} onInput=${(e) => mudar(i, { entidade: e.target.value })} /><//>
          <${Campo} rotulo="Ano escolhido no portal"><input type="number" required min="2013" max="2099" value=${x.ano} onInput=${(e) => mudar(i, { ano: e.target.value })} /><//></div>
          ${x.tipo === 'ordem' ? html`<${Campo} rotulo="Categoria escolhida no portal"><select required value=${x.categoria} onChange=${(e) => mudar(i, { categoria: e.target.value })}><option value="">Escolha…</option>${CATEGORIAS.map((c) => html`<option value=${c}>${c}</option>`)}</select><//>` : ''}`}
        <span>${n(x.r.itens.length)} linhas, <b>${reais(x.r.soma)}</b> ${pagos ? 'pagos' : 'a pagar'}. ${x.r.conferido ? html`<span class="green">✓ Bate com os totais do portal.</span>` : 'Confira se este total é o mesmo do portal.'}</span>
        <small class="muted">${x.arquivo.name}${x.r.ignoradas ? ` · ${n(x.r.ignoradas)} linha(s) sem credor ou valor ficaram de fora` : ''}${x.r.semVencimento ? ` · ${n(x.r.semVencimento)} em aberto sem vencimento` : ''}${antes ? ` · entra no lugar do enviado ${quandoBR(antes.criado_em)} (${n(antes.linhas)} linhas)` : ''}</small>`}
      ${p ? html`<span class=${/^Já está/.test(p) ? 'green' : 'red'}>${p}${l.length > 1 && !/^Já está/.test(p) ? ' Este arquivo não será salvo.' : ''}</span>` : ''}</section>`; })}
    <datalist id="vs-tr-ent">${nomes.map((x) => html`<option value=${x} />`)}</datalist>
    ${salvaveis.length ? html`<p class="note">Vai ocupar cerca de ${mb(linhas * POR_LINHA)} no banco. CPF de pessoa física não é guardado.</p>` : ''}
    ${cabe ? '' : html`<p class="red">Não cabe no limite de ${mb(uso.limite)}. Apague um envio antigo antes.</p>`}
    <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button>${salvaveis.length ? html`<button class="primary" disabled=${ocupado || !cabe || falta}>${ocupado ? 'Salvando…' : salvaveis.length > 1 ? `Salvar os ${salvaveis.length} no banco` : 'Salvar no banco'}</button>` : ''}</div></form><//>`;
}

/* "Buscar no portal". Qualquer arquivo do portal entra por qualquer botão: o app olha o conteúdo e leva cada um para o lugar dele (pagamentos ou uma das outras consultas); na dúvida, pergunta. */
function Arquivos({ envios, uso }) {
  const campo = useRef(null), clicado = useRef(''), linha = useRef(null), [lidos, setLidos] = useState(null), [fila, setFila] = useState([]), [sobre, setSobre] = useState(false), [tabelas, setTabelas] = useState(null), [erro, setErro] = useState(''), adm = administrador();
  useEffect(() => { let vivo = true; const f = () => q(S.sb.from('transp_tabelas').select('*').eq('publicado', true).order('ano', { ascending: false }).order('entidade')).then((l) => vivo && (setTabelas(l), setErro('')), (e) => vivo && (setTabelas([]), setErro(msgErro(e)))); f(); addEventListener('vs-mudou', f); return () => { vivo = false; removeEventListener('vs-mudou', f); }; }, []);
  const escolher = (consulta, doc = null) => { clicado.current = consulta; linha.current = doc; campo.current.click(); };
  const abrir = async (fs, consulta = '') => {
    const l = [], outras = []; if (!fs.length) return;
    try {
      await comProgresso(async ({ signal, texto } = {}) => { for (const [i, f] of fs.entries()) { if (signal?.aborted) throw new Error('Cancelado.'); texto?.(`Lendo ${i + 1} de ${fs.length}: ${f.name}…`);
        try {
          if (f.size > 60 * 1048576) throw new Error('Este arquivo passa de 60 MB.');
          const brutas = await lerTabela(f), pdf = !!brutas.meta; // meta: o PDF da Ordem Cronológica, conferido pelas somas dele
          const rec = pdf ? null : reconhecer(brutas, f.name); let r = null, falha = null;
          if (!rec || (rec.certeza !== 'certa' && rec.slug !== 'restos-a-pagar')) try { r = interpretar(brutas); } catch (e) { falha = e; }
          if (r && consulta && !pdf && rec.slug === consulta) r = null; // as colunas servem para as duas: vale onde a pessoa clicou
          if (r) l.push({ arquivo: f, r, marca: await marcaDe(r.itens) }); else if (pdf) throw falha; else outras.push({ arquivo: f, brutas, clicado: fs.length > 1 && rec.slug !== consulta && !rec.opcoes.includes(consulta) ? '' : consulta }); // vieram vários: a linha clicada só vale para o arquivo que combina com ela
        } catch (e) { l.push({ arquivo: f, erro: msgErro(e) }); } } }, 'Lendo os arquivos…');
      if (consulta && fs.length === 1 && l.some((x) => x.r)) toast('Este arquivo é de pagamentos, e não da consulta em que você clicou. Vai para "A receber" e "Pagamentos".');
      if (l.length) setLidos(l); setFila(outras.map((x, i) => ({ ...x, vez: outras.length > 1 ? `${i + 1} de ${outras.length}` : '' })));
    } catch (e) { toast(msgErro(e)); }
  };
  const apagar = async (e) => { if (await confirmar(`Apagar do banco "${nomeEnvio(e)}"? Para ter de novo, será preciso enviar o arquivo outra vez.`, { ok: 'Apagar', danger: true })) tentar(() => q(S.sb.rpc('transp_apagar', { p_envio: e.id })), 'Dados apagados.').catch(() => {}); };
  const pc = uso ? Math.min(100, (uso.bytes / uso.limite) * 100) : 0;
  if (!tabelas) return html`<p class="vs-vazio">Carregando…</p>`;
  return html`${erro ? html`<p class="red">${erro}</p>` : ''}
    <input ref=${campo} type="file" multiple hidden accept=".pdf,.csv,.txt,.xlsx,.ods,.xls,.docx,.odt,.json,.html,.htm" onChange=${(e) => { const fs = [...e.target.files]; e.target.value = ''; abrir(fs, clicado.current); }} />
    ${adm ? html`<div class=${'vs-tr-solta' + (sobre ? ' sobre' : '')} onDragOver=${(e) => { e.preventDefault(); setSobre(true); }} onDragLeave=${() => setSobre(false)} onDrop=${(e) => { e.preventDefault(); setSobre(false); linha.current = null; abrir([...e.dataTransfer.files]); }}>
      <button type="button" class="primary" onClick=${() => escolher('')}>Enviar arquivos do portal</button> <span class="muted">ou arraste para cá. Pode enviar vários de uma vez, em PDF, XLSX, XLS, CSV, ODS ou Word: o app reconhece cada um e põe no lugar certo.</span></div><${ComoBuscar} /><${DoFavorito} envios=${envios} tabelas=${tabelas} uso=${uso} />` : ''}
    <${Documentos} envios=${envios} tabelas=${tabelas} onEnviar=${escolher} />
    ${adm ? html`${uso ? html`<${Quadro} largo titulo="Espaço usado"><div class="vs-fato-medidor"><b>${mb(uso.bytes)}</b> <span>de ${mb(uso.limite)}</span><span class="trilho"><i style=${`width:${pc}%${pc > 85 ? ';background:#dc2626' : ''}`}></i></span><small>${pc > 85 ? 'Está perto do limite. Ao chegar nele, o app não aceita mais arquivos até você apagar algum.' : 'Ao chegar no limite, o app avisa e não salva mais nada, sem apagar o que já está guardado.'}</small></div><//>` : ''}
    <${Quadro} largo titulo="Arquivos de pagamentos enviados">${!envios.length ? html`<p class="vs-vazio">Nenhum arquivo enviado.</p>` : html`<div class="scroll"><table class="vs-tab"><thead><tr><th>Tela do portal</th><th>Entidade</th><th>Ano</th><th>Categoria</th><th class="num">Linhas</th><th>Enviado</th><th></th></tr></thead><tbody>
      ${envios.map((e) => html`<tr key=${e.id}><td>${TIPOS[e.tipo]}</td><td>${e.entidade}</td><td>${e.ano}</td><td>${e.categoria || '-'}</td><td class="num">${n(e.linhas)}</td><td>${quandoBR(e.criado_em)}, por ${nomePessoa(e.criado_por)}</td><td><button type="button" class="link-btn" onClick=${() => apagar(e)}>Apagar</button></td></tr>`)}</tbody></table></div>`}<//>
` : ''}
    <${Guia} tabelas=${tabelas} erro="" onEnviar=${escolher} />
    ${lidos ? html`<${Conferir} lidos=${lidos} envios=${envios} tabelas=${tabelas} esperado=${linha.current} uso=${uso} onFechar=${() => setLidos(null)} />` : fila.length ? html`<${ConferirConsulta} key=${fila.length + fila[0].arquivo.name} ...${fila[0]} tabelas=${tabelas} onFechar=${() => setFila(fila.slice(1))} />` : ''}`;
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
  const TITULOS = { anos: ['Comparar anos', 'Planilhas do Portal da Transparência de Indaial.'], parcerias: ['Parcerias e convênios', 'Portal da Transparência de Indaial.'], documentos: ['Orçamento e auditorias', 'Documentos do Portal da Transparência de Indaial.'], repasses: ['Repasses da União e do Estado', 'Fontes do governo federal, buscadas sozinhas.'], contas: ['Contas do município', 'Tesouro Nacional, Siconfi.'], saude: ['Saúde', 'Tesouro Nacional e Diário Oficial dos Municípios.'], orcamento: ['Mudanças no orçamento', 'Decretos do Diário Oficial dos Municípios.'], pessoal: ['Movimento de pessoal', 'Portarias e decretos do Diário Oficial dos Municípios.'], contratos: ['Contratos', 'Diário Oficial dos Municípios, PNCP e Portal da Transparência.'], licitacoes: ['Licitações', 'Diário Oficial dos Municípios e PNCP.'], precos: ['Preços', 'O que a Prefeitura paga por item, no Diário Oficial dos Municípios.'], arquivos: ['Buscar no portal', '4 arquivos por mês e os contratos a cada 3 meses. O resto é opcional.'] }, [titulo, fonte] = TITULOS[atual] || ['Pagamentos da Prefeitura', 'Portal da Transparência de Indaial.'];
  const doPortal = atual === 'receber' || atual === 'pagos', faltam = doPortal ? foraDosTotais(st.envios, { entidade, ano: atual === 'pagos' ? st.ano : null }) : [], entidades = [...new Set(st.envios.map((e) => e.entidade))].sort();
  const datas = st.envios.filter((e) => (atual === 'pagos' ? true : e.tipo !== 'pagamento') && (!entidade || e.entidade === entidade)).map((e) => e.criado_em).sort(), velho = datas.length ? difDias(hojeISO(), datas[0]) : 0;
  return html`<div class="panel vs-tr">
    <div class="vs-cab"><div><h2>${titulo}</h2><p class="note">${fonte}${datas.length && doPortal ? ` Dados enviados ao app em ${dataBR(datas[0])}${dataBR(datas.at(-1)) !== dataBR(datas[0]) ? ' a ' + dataBR(datas.at(-1)) : ''}.` : ''}</p></div>
      ${entidades.length > 1 && doPortal ? html`<select aria-label="Entidade" value=${entidade} onChange=${(e) => setEntidade(e.target.value)}><option value="">Todas as entidades</option>${entidades.map((x) => html`<option value=${x}>${x}</option>`)}</select>` : ''}</div>
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    <div class="vs-fatos-abas" role="group" aria-label="Partes">${partes.map(([id, nome]) => html`<button type="button" class=${id === atual ? 'ativo' : ''} aria-pressed=${id === atual} onClick=${() => setParte(id)}>${nome}${id === 'saude' ? html` <${SaudeNumero} />` : ''}</button>`)}</div>
      ${velho > 15 && atual === 'receber' ? html`<p class="vs-emp-novo">Estes dados são de ${n(velho)} dias atrás. Uma conta que aparece vencida pode já ter sido paga.</p>` : ''}
      ${doPortal && faltam.length ? html`<p class="vs-emp-novo"><b>Total parcial.</b> Não entram na soma: ${faltam.join('; ')}.</p>` : ''}
      ${atual === 'contas' ? html`<${Contas} />` : atual === 'repasses' ? html`<${Repasses} />` : atual === 'saude' ? html`<${Saude} onAbrir=${setEmpresa} />` : atual === 'anos' ? html`<${CompararAnos} onAbrir=${setEmpresa} />` : atual === 'parcerias' ? html`<${Parcerias} onAbrir=${setEmpresa} />` : atual === 'documentos' ? html`<${DocumentosPublicos} />` : atual === 'contratos' ? html`<${Contratos} onAbrir=${setEmpresa} />` : atual === 'licitacoes' ? html`<${Licitacoes} onAbrir=${setEmpresa} />` : atual === 'precos' ? html`<${Precos} onAbrir=${setEmpresa} /><${PrecosQueMudaram} onAbrir=${setEmpresa} />` : atual === 'orcamento' ? html`<${Orcamento} />` : atual === 'pessoal' ? html`<${ServidoresDoPortal} /><${Pessoal} />` : atual === 'arquivos' ? html`<${Arquivos} envios=${st.envios} uso=${st.uso} />` : vazio ? html`<p class="vs-vazio">Ainda não há dados. ${administrador() ? 'Envie os arquivos em "Buscar no portal".' : 'O Administrador precisa enviar os arquivos do portal.'}</p>`
        : atual === 'receber' ? html`<${AReceber} p=${st.p} entidade=${entidade} onAbrir=${setCredor} />` : html`<${Pagos} p=${st.p} ano=${st.ano} entidade=${entidade} onAno=${setAno} onAbrir=${setCredor} /><${RecebidoPorEmpresa} onAbrir=${setEmpresa} />`}
    ${empresa ? html`<${EmpresaContratada} key=${empresa.chave} e=${empresa} onFechar=${() => setEmpresa(null)} />` : ''}
    ${credor ? html`<${Credor} chave=${credor} onFechar=${() => setCredor('')} />` : ''}
  </div>`;
}
