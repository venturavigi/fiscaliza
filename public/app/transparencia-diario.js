/* Aba Transparência, o que vem sozinho do Diário Oficial dos Municípios: "Orçamento", "Pessoal", "Licitações" e "Preços", e as novidades da Saúde.
   Quem lê as publicações é a função diario-dados; as contas ficam em diario-transp-regras.js; o banco, em supabase/diario-dados.sql. */
import { html, useState, useEffect, S, q, dataBR, hojeISO, msgErro, toast, comProgresso } from './base.js?v=9';
import { reais, curto, mesCurto, nomeIgual } from './transparencia-regras.js?v=1';
import { orcamento, pessoal, licitacoes, novidadesSaude, orgaoCurto, ORIGENS, FASES } from './diario-transp-regras.js?v=1';
import { n, cnpjBR, Quadro, Cartoes, Barras, Legenda, Colunas, baixarExcel } from './transparencia-pecas.js?v=3';
import { contratosDoDiario, DoPncp } from './transparencia-contratos.js?v=3';
import { IconeBaixar } from './icone-baixar.js?v=1';

let guardado = null;
export const doDiario = () => (guardado ||= q(S.sb.rpc('transp_diario')).catch((e) => { guardado = null; throw /transp_diario/.test(e.message) ? new Error('Falta preparar o banco para esta parte (arquivo supabase/diario-dados.sql).') : e; }));
function useDiario() {
  const [st, setSt] = useState(null), [erro, setErro] = useState('');
  useEffect(() => { let vivo = true; doDiario().then((x) => vivo && setSt(x), (e) => vivo && setErro(msgErro(e))); return () => { vivo = false; }; }, []);
  return [st, st ? '' : erro ? html`<p class="red">${erro}</p>` : html`<p class="vs-vazio">Carregando…</p>`];
}
const comSinal = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + curto(Math.abs(v));
const plural = (x, um, varios) => `${n(x)} ${x === 1 ? um : varios}`;
/* De quando a quando o Diário já foi lido e o que ficou sem texto, na mesma frase em todas as telas. */
function Periodo({ st, tipos }) {
  const s = st.situacao, t = s.tipos.filter((x) => tipos.includes(x.nome)), espera = t.reduce((a, x) => a + x.esperando, 0), falhou = t.reduce((a, x) => a + x.sem_texto, 0);
  return html`<p class="note">Tirado sozinho do Diário Oficial dos Municípios${s.desde ? `, de ${dataBR(s.desde)} a ${dataBR(s.ate)}` : ''}.${s.dias < 360 ? ` O app ainda está trazendo o resto do último ano (${n(s.dias)} de 365 dias).` : ''}${espera ? ` ${plural(espera, 'publicação ainda não foi lida', 'publicações ainda não foram lidas')}.` : ''}${falhou ? ` Em ${plural(falhou, 'publicação', 'publicações')} o arquivo não abriu, então ${falhou === 1 ? 'ela não entra' : 'elas não entram'} nas contas.` : ''}</p>`;
}
const Fonte = ({ u, children }) => (u ? html`<a href=${u} target="_blank" rel="noopener noreferrer">${children}</a>` : children);
/* Barras para os dois lados: o que entrou à direita e o que saiu à esquerda. */
function Saldos({ itens }) {
  const max = Math.max(1, ...itens.map((x) => Math.abs(x.saldo)));
  if (!itens.length) return html`<p class="vs-vazio">Nada no período.</p>`;
  return html`<ul class="vs-tr-saldos">${itens.map((x) => html`<li title=${`${x.nome}\nRecebeu: ${reais(x.entra)}\nPerdeu: ${reais(x.sai)}`}><span class="nome">${x.nome}</span><span class="trilho"><i class=${x.saldo < 0 ? 'menos' : 'mais'} style=${`width:${Math.max(x.saldo ? 0.6 : 0, (Math.abs(x.saldo) / max) * 50)}%`}></i></span><b class=${x.saldo < 0 ? 'red' : ''}>${comSinal(x.saldo)}</b></li>`)}</ul>`;
}

/* ---------- Orçamento ---------- */
export function Orcamento() {
  const [st, espera] = useDiario(), [por, setPor] = useState('o'), [mes, setMes] = useState(''), [so, setSo] = useState(''), [limite, setLimite] = useState(25); if (!st) return espera;
  const tudo = orcamento(st.orcamento, { por }), r = mes ? orcamento(st.orcamento, { por, de: mes + '-01', ate: mes + '-31' }) : tudo, saude = r.grupos.find((x) => x.nome === 'Saúde'), nomeDe = (p) => (por === 'o' ? orgaoCurto(p.o) : p.f);
  if (!tudo.decretos.length) return html`<${Periodo} st=${st} tipos=${['Decretos']} /><p class="vs-vazio">Nenhum decreto de orçamento lido até agora.</p>`;
  const lista = r.decretos.filter((x) => !so || x.partes.some((p) => nomeDe(p) === so)), maior = r.grupos[0], menor = r.grupos.at(-1);
  const excel = () => baixarExcel('mudancas-no-orcamento.xlsx', [{ nome: 'Saldo', colunas: [{ t: por === 'o' ? 'Órgão' : 'Área', l: 44 }, { t: 'Recebeu', l: 20 }, { t: 'Perdeu', l: 20 }, { t: 'Saldo', l: 20 }], linhas: r.grupos.map((x) => [x.nome, reais(x.entra), reais(x.sai), reais(x.saldo)]) },
    { nome: 'Decretos', colunas: [{ t: 'Decreto', l: 12 }, { t: 'Data', l: 12 }, { t: 'De onde veio', l: 30 }, { t: 'Órgão', l: 44 }, { t: 'Área', l: 26 }, { t: 'Recebeu ou perdeu', l: 20 }, { t: 'Situação', l: 14 }], linhas: r.decretos.flatMap((x) => (x.partes.length ? x.partes : [{ s: 1, o: '', f: '', v: x.v }]).map((p) => [x.n, dataBR(x.d), ORIGENS[x.origem], p.o, p.f, (p.s < 0 ? '-' : '') + reais(p.v), x.revogado ? 'Revogado' : '']) ) }]).catch((e) => toast(msgErro(e)));
  return html`<${Periodo} st=${st} tipos=${['Decretos']} />
    <div class="vs-ruas-busca"><label class="vs-linha">Período <select value=${mes} onChange=${(e) => { setMes(e.target.value); setLimite(25); }}><option value="">Tudo</option>${[...tudo.meses].reverse().map((m) => html`<option value=${m.mes}>${mesCurto(m.mes)}</option>`)}</select></label>
      <label class="vs-linha">Por <select value=${por} onChange=${(e) => { setPor(e.target.value); setSo(''); }}><option value="o">Órgão</option><option value="f">Área do gasto</option></select></label><button type="button" onClick=${excel}><${IconeBaixar} />Excel</button></div>
    <${Cartoes} itens=${[['Dinheiro novo', curto(r.novo), 'acima do previsto no ano ou sobra do anterior'], ['Trocado de lugar', curto(r.movido), 'tirado de uma despesa para outra'], ['Quem mais ganhou', maior?.saldo > 0 ? maior.nome : '-', maior?.saldo > 0 ? comSinal(maior.saldo) : ''], ['Quem mais perdeu', menor?.saldo < 0 ? menor.nome : '-', menor?.saldo < 0 ? comSinal(menor.saldo) : 'ninguém perdeu no saldo'],
      ['Saúde', saude ? comSinal(saude.saldo) : '-', saude ? `recebeu ${curto(saude.entra)}, perdeu ${curto(saude.sai)}` : 'sem mudança no período', saude?.saldo < 0 ? 'red' : '']]} />
    <${Quadro} largo titulo="Quem ganhou e quem perdeu" nota="O saldo dos decretos do período: azul recebeu mais, vermelho perdeu mais. Trocar dinheiro dentro do mesmo órgão não muda o saldo dele."><${Saldos} itens=${r.grupos} /><//>
    <div class="vs-fatos-grade"><${Quadro} titulo="De onde veio o dinheiro"><${Barras} itens=${r.origens.map((x) => ({ ...x, rotulo: curto(x.v), dica: reais(x.v) }))} /><//>
      ${tudo.meses.length > 1 ? html`<${Quadro} titulo="Mês a mês"><${Legenda} itens=${[['Dinheiro novo', 'var(--s1)'], ['Trocado de lugar', 'var(--s-other)']]} /><${Colunas} aria="Mudanças no orçamento por mês" cores=${['var(--s1)', 'var(--s-other)']} itens=${tudo.meses.slice(-13).map((m) => ({ nome: mesCurto(m.mes), v: [m.novo, m.movido], dica: `${mesCurto(m.mes)}: ${n(m.n)} decretos\nDinheiro novo: ${reais(m.novo)}\nTrocado de lugar: ${reais(m.movido)}` }))} /><//>` : ''}</div>
    <${Quadro} largo titulo="Decretos" nota=${`${plural(r.valem, 'decreto vale', 'decretos valem')} nas contas.${r.revogados ? ` ${plural(r.revogados, 'foi revogado e não conta', 'foram revogados e não contam')}.` : ''}${r.semDivisao ? ` Em ${n(r.semDivisao)} não deu para ler a divisão completa.` : ''}`}>
      <div class="vs-ruas-busca"><select aria-label="Órgão ou área" value=${so} onChange=${(e) => { setSo(e.target.value); setLimite(25); }}><option value="">Todos</option>${r.grupos.map((x) => x.nome).sort().map((x) => html`<option value=${x} selected=${x === so}>${x}</option>`)}</select><small class="muted">${plural(lista.length, 'decreto', 'decretos')}</small></div>
      <ul class="vs-tr-pubs">${lista.slice(0, limite).map((x) => html`<li key=${x.id}><div class="topo"><span class="vs-tr-tipo">${reais(x.v)}${x.revogado ? html` <span class="red">revogado</span>` : ''}</span><small class="muted">${dataBR(x.d)} · ${ORIGENS[x.origem]} · <${Fonte} u=${x.u}>Decreto ${x.n || x.titulo}<//></small></div>
        ${x.partes.length ? html`<ul class="vs-tr-partes">${x.partes.map((p) => html`<li><span class=${p.s < 0 ? 'red' : 'green'}>${p.s < 0 ? '−' : '+'} ${reais(p.v)}</span> ${orgaoCurto(p.o)}${p.f && nomeIgual(p.f) !== nomeIgual(orgaoCurto(p.o)) ? html` <small class="muted">${p.f}</small>` : ''}</li>`)}</ul>` : html`<p>${x.fundo ? 'Fundo Municipal de Saúde. ' : ''}O app não conseguiu ler a divisão deste decreto.</p>`}</li>`)}</ul>
      ${lista.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 50)}>Mostrar mais (${n(lista.length - limite)})</button></p>` : ''}<//>`;
}

/* ---------- Pessoal ---------- */
export function Pessoal() {
  const [st, espera] = useDiario(), [mes, setMes] = useState(''), [limite, setLimite] = useState(25); if (!st) return espera;
  const r = pessoal(st.pessoal, mes), tudo = mes ? pessoal(st.pessoal) : r, cores = ['var(--s1)', '#dc2626'], saldo = r.entradas - r.saidas;
  if (!tudo.meses.length) return html`<${Periodo} st=${st} tipos=${['Portarias', 'Decretos']} /><p class="vs-vazio">Nenhuma nomeação ou exoneração lida até agora.</p>`;
  const excel = () => baixarExcel('movimento-de-pessoal.xlsx', [{ nome: 'Por cargo', colunas: [{ t: 'Cargo', l: 44 }, { t: 'Área', l: 26 }, { t: 'Entradas', l: 12 }, { t: 'Saídas', l: 12 }], linhas: r.cargos.map((x) => [x.nome, x.area, x.entradas, x.saidas]) }, { nome: 'Por mês', colunas: [{ t: 'Mês', l: 12 }, { t: 'Entradas', l: 12 }, { t: 'Saídas', l: 12 }], linhas: tudo.meses.map((x) => [mesCurto(x.mes), x.entradas, x.saidas]) }]).catch((e) => toast(msgErro(e)));
  const duplo = (l) => html`<${Legenda} itens=${[['Entradas', cores[0]], ['Saídas', cores[1]]]} /><${Colunas} aria="Entradas e saídas" cores=${cores} rotulo=${n} itens=${l} />`;
  return html`<${Periodo} st=${st} tipos=${['Portarias', 'Decretos']} />
    <p class="note">Conta nomeações, contratações, exonerações e dispensas publicadas. Só totais: nenhum nome é guardado. Comissões, conselhos e correções de portarias não entram.</p>
    <div class="vs-ruas-busca"><label class="vs-linha">Período <select value=${mes} onChange=${(e) => setMes(e.target.value)}><option value="">Tudo</option>${[...tudo.meses].reverse().map((m) => html`<option value=${m.mes}>${mesCurto(m.mes)}</option>`)}</select></label><button type="button" onClick=${excel}><${IconeBaixar} />Excel</button></div>
    <${Cartoes} itens=${[['Entradas', n(r.entradas), 'nomeações e contratações'], ['Saídas', n(r.saidas), 'exonerações, dispensas e aposentadorias'], ['Diferença', (saldo > 0 ? '+' : '') + n(saldo), saldo >= 0 ? 'mais entradas que saídas' : 'mais saídas que entradas', saldo < 0 ? 'red' : ''], ...r.vinculos.slice(0, 3).map((x) => [{ Efetivo: 'Concursados', Temporário: 'Temporários', Comissão: 'Cargos em comissão', Outro: 'Vínculo não informado' }[x.nome], n(x.entradas), 'entradas'])]} />
    ${tudo.meses.length > 1 ? html`<${Quadro} largo titulo="Mês a mês">${duplo(tudo.meses.slice(-13).map((m) => ({ nome: mesCurto(m.mes), v: [m.entradas, m.saidas], dica: `${mesCurto(m.mes)}\nEntradas: ${n(m.entradas)}\nSaídas: ${n(m.saidas)}` })))}<//>` : ''}
    <${Quadro} largo titulo="Por área" nota="A publicação quase nunca diz a secretaria. A área é deduzida pelo cargo: professor na Educação, enfermeiro na Saúde."><div class="vs-tr-larga">${duplo(r.areas.map((x) => ({ nome: x.nome, v: [x.entradas, x.saidas], dica: `${x.nome}\nEntradas: ${n(x.entradas)}\nSaídas: ${n(x.saidas)}` })))}</div><//>
    <${Quadro} largo titulo="Por cargo"><div class="scroll" style="max-height:none"><table class="vs-tab"><thead><tr><th>Cargo</th><th>Área</th><th class="num">Entradas</th><th class="num">Saídas</th></tr></thead><tbody>${r.cargos.slice(0, limite).map((x) => html`<tr><td>${x.nome}</td><td>${x.area}</td><td class="num">${n(x.entradas)}</td><td class="num">${n(x.saidas)}</td></tr>`)}</tbody></table></div>
      ${r.cargos.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 50)}>Mostrar mais (${n(r.cargos.length - limite)})</button></p>` : ''}<//>`;
}

/* ---------- Licitações ---------- */
const COR = { 'Recebendo propostas': 'baixo', 'Aguardando resultado': 'medio', 'Com resultado': 'nada', 'Suspensa ou revogada': 'alto', 'Em andamento': 'nada' };
export function Licitacoes({ onAbrir }) {
  const [st, espera] = useDiario(), [sit, setSit] = useState(''), [busca, setBusca] = useState(''), [saude, setSaude] = useState(false), [limite, setLimite] = useState(20); if (!st) return espera;
  const l = licitacoes(st.licitacoes, hojeISO()), conta = (s) => l.filter((x) => x.situacao === s), com = l.filter((x) => x.dias != null && x.dias >= 0), media = com.length ? Math.round(com.reduce((s, x) => s + x.dias, 0) / com.length) : null, termo = nomeIgual(busca), valor = l.reduce((s, x) => s + (x.v || 0), 0);
  const vistas = l.filter((x) => (!sit || x.situacao === sit) && (!saude || x.saude) && (!termo || nomeIgual([x.obj, x.p, x.num, x.mod, ...x.venc.map((v) => v.n)].join(' ')).includes(termo))), g = new Map(); for (const x of l) for (const v of x.venc) if (v.v) { const k = nomeIgual(v.n), y = g.get(k) || { nome: v.n, v: 0, n: 0 }; y.v += v.v; y.n++; g.set(k, y); }
  const excel = () => baixarExcel('licitacoes.xlsx', [{ nome: 'Licitações', colunas: [{ t: 'Processo', l: 14 }, { t: 'Modalidade', l: 24 }, { t: 'Órgão', l: 20 }, { t: 'Situação', l: 24 }, { t: 'Objeto', l: 80 }, { t: 'Propostas até', l: 14 }, { t: 'Última publicação', l: 18 }, { t: 'Valor', l: 18 }, { t: 'Vencedores', l: 60 }], linhas: vistas.map((x) => [x.p, `${x.mod} ${x.num}`, x.org || 'Município', x.situacao, x.obj, dataBR(x.abre) || '', dataBR(x.ultima), x.v ? reais(x.v) : '', x.venc.map((v) => v.n).join('; ')]) }]).catch((e) => toast(msgErro(e)));
  const trocar = (f) => (v) => { f(v); setLimite(20); };
  return html`<${Periodo} st=${st} tipos=${['Licitações']} />
    <${Cartoes} itens=${[['Recebendo propostas', n(conta('Recebendo propostas').length), 'agora'], ['Aguardando resultado', n(conta('Aguardando resultado').length), 'o prazo das propostas acabou'], ['Com resultado', n(conta('Com resultado').length), curto(valor) + ' no total'], ['Do edital ao resultado', media == null ? '-' : media + ' dias', com.length ? `média de ${plural(com.length, 'licitação', 'licitações')}` : 'ainda sem casos completos'], ['Com mudança no edital', n(l.filter((x) => x.mudancas).length), 'alterado ou prorrogado']]} />
    <${DoPncp} licitacoes jaTem=${(x) => l.some((y) => nomeIgual(x.modalidade).startsWith(nomeIgual(y.mod)) && y.mod && parseInt(x.numero, 10) === parseInt(y.num, 10))} />
    ${g.size ? html`<${Quadro} largo titulo="Quem venceu mais, em valor"><${Barras} itens=${[...g.values()].sort((a, b) => b.v - a.v).slice(0, 10).map((x) => ({ nome: x.nome, v: x.v, rotulo: curto(x.v), dica: `${reais(x.v)} em ${plural(x.n, 'licitação', 'licitações')}`, ir: x.nome === 'Pessoa física' ? null : () => onAbrir({ nome: x.nome, cnpj: null, chave: nomeIgual(x.nome) }) }))} /><//>` : ''}
    <${Quadro} largo titulo="Andamento de cada licitação"><div class="vs-ruas-busca"><input type="search" placeholder="Assunto, número ou empresa" aria-label="Procurar licitação" value=${busca} onInput=${(e) => trocar(setBusca)(e.target.value)} />
        <select aria-label="Situação" value=${sit} onChange=${(e) => trocar(setSit)(e.target.value)}><option value="">Todas as situações</option>${Object.keys(COR).filter((s) => conta(s).length).map((s) => html`<option value=${s}>${s}</option>`)}</select>
        <label class="vs-linha"><input type="checkbox" checked=${saude} onChange=${(e) => trocar(setSaude)(e.target.checked)} /> Só da Saúde</label><button type="button" onClick=${excel}><${IconeBaixar} />Excel</button><small class="muted">${plural(vistas.length, 'licitação', 'licitações')}</small></div>
      ${vistas.length ? html`<ul class="vs-tr-pubs vs-tr-lic">${vistas.slice(0, limite).map((x) => html`<li key=${x.chave}><div class="topo"><span class="vs-tr-tipo">${x.mod ? `${x.mod} ${x.num}` : `Processo ${x.p}`}${x.org ? ` · ${x.org}` : ''}</span><span class=${'vs-risco ' + COR[x.situacao]}>${x.situacao}</span></div>
          <p>${x.obj || (x.p ? `Processo ${x.p}. O edital não está no período guardado.` : x.passos[0].titulo)}</p>
          ${x.situacao === 'Recebendo propostas' ? html`<p>Propostas até <b>${dataBR(x.abre)}</b>.</p>` : ''}${x.v ? html`<p><b>${reais(x.v)}</b>${x.venc.length ? html` · ${x.venc.slice(0, 3).map((v) => v.n).join(', ')}${x.venc.length > 3 ? ` e mais ${x.venc.length - 3}` : ''}` : ''}</p>` : ''}
          <ol class="vs-tr-passo">${x.passos.map((p) => html`<li class=${p.fase}><${Fonte} u=${p.u}><b>${FASES[p.fase]}</b><small>${dataBR(p.d)}</small><//></li>`)}</ol></li>`)}</ul>` : html`<p class="vs-vazio">Nenhuma licitação com esses filtros.</p>`}
      ${vistas.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 30)}>Mostrar mais (${n(vistas.length - limite)})</button></p>` : ''}<//>`;
}

/* ---------- Preços ---------- */
export function Precos({ onAbrir }) {
  const [st] = useDiario(), [busca, setBusca] = useState(''), [limite, setLimite] = useState(50), [r, setR] = useState(null), [erro, setErro] = useState(''), [atas, setAtas] = useState([]), [mais, setMais] = useState(10), pedir = (lim) => q(S.sb.rpc('transp_precos', { p_busca: busca, p_limite: lim }));
  useEffect(() => { let vivo = true; const t = setTimeout(() => pedir(limite).then((x) => vivo && (setR(x), setErro('')), (e) => vivo && setErro(msgErro(e))), busca ? 300 : 0); return () => { vivo = false; clearTimeout(t); }; }, [busca, limite]);
  useEffect(() => { let vivo = true; contratosDoDiario().then((l) => vivo && setAtas(l.filter((x) => x.tipo === 'Registro de preços')), () => {}); return () => { vivo = false; }; }, []);
  const excel = async () => { try { const x = await comProgresso(pedir(2000), 'Montando o Excel…'); await baixarExcel('precos.xlsx', [{ nome: 'Preços', colunas: [{ t: 'Item', l: 80 }, { t: 'Unidade', l: 14 }, { t: 'Quantidade', l: 12 }, { t: 'Preço', l: 16 }, { t: 'Total', l: 18 }, { t: 'Empresa', l: 44 }, { t: 'Licitação', l: 24 }, { t: 'Data', l: 12 }], linhas: x.itens.map((i) => [i.item, i.unidade, n(i.qtd), reais(i.preco), reais(i.total), i.empresa || '', `${i.modalidade} ${i.numero}`, dataBR(i.data)]) }]); } catch (e) { toast(msgErro(e)); } };
  const termo = nomeIgual(busca), vistas = atas.filter((x) => !termo || nomeIgual(x.empresa + ' ' + x.objeto).includes(termo));
  return html`${st ? html`<${Periodo} st=${st} tipos=${['Licitações', 'Ata de registro de preços']} />` : ''}
    <div class="vs-ruas-busca"><input type="search" placeholder="O que foi comprado ou a empresa" aria-label="Procurar preço" value=${busca} onInput=${(e) => { setBusca(e.target.value); setLimite(50); setMais(10); }} /><button type="button" disabled=${!r?.total} onClick=${excel}><${IconeBaixar} />Excel</button></div>
    <${Quadro} largo titulo="Preço de cada item" nota="Dos resultados das licitações. Só entram os itens cuja soma bateu com o total do documento.">${erro ? html`<p class="red">${erro}</p>` : !r ? html`<p class="vs-vazio">Carregando…</p>` : !r.itens.length ? html`<p class="vs-vazio">Nenhum item encontrado.</p>` : html`
      <p class="note">${plural(r.total, 'item', 'itens')}.</p><div class="scroll" style="max-height:none"><table class="vs-tab vs-tr-dados vs-tr-precos"><thead><tr><th>Item</th><th class="num">Preço</th><th class="num">Quantidade</th><th>Empresa</th><th>Licitação</th></tr></thead><tbody>
      ${r.itens.map((i) => html`<tr><td title=${i.item}><span class="item">${i.item}</span></td><td class="num"><b>${reais(i.preco)}</b><br /><small class="muted">${i.unidade ? 'por ' + i.unidade : ''}</small></td><td class="num">${n(i.qtd)}</td><td>${i.empresa && i.empresa !== 'Pessoa física' ? html`<button type="button" class="link-btn" onClick=${() => onAbrir({ nome: i.empresa, cnpj: null, chave: nomeIgual(i.empresa) })}>${i.empresa}</button>` : i.empresa || '-'}</td><td class="junto"><${Fonte} u=${i.url}>${i.modalidade} ${i.numero}<//><br /><small class="muted">${dataBR(i.data)}</small></td></tr>`)}</tbody></table></div>
      ${r.total > r.itens.length ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 100)}>Mostrar mais (${n(r.total - r.itens.length)})</button></p>` : ''}`}<//>
    <${Quadro} largo titulo="Registros de preços" nota="Preço combinado com a empresa para a Prefeitura comprar quando precisar, em geral por um ano. O extrato publicado traz só o valor total.">${vistas.length ? html`<ul class="vs-tr-pubs">${vistas.slice(0, mais).map((x) => html`<li key=${x.id}><div class="topo"><span class="vs-tr-tipo">Ata ${x.numero}</span><small class="muted">${dataBR(x.data)}${x.secretaria ? ' · ' + x.secretaria : ''}</small></div><button type="button" class="link-btn" onClick=${() => onAbrir({ nome: x.empresa, cnpj: x.cnpj, chave: x.cnpj || nomeIgual(x.empresa) })}>${x.empresa || 'Empresa não informada'}</button> ${x.cnpj ? html`<small class="muted">${cnpjBR(x.cnpj)}</small>` : ''}${x.valor ? html` <b>${reais(x.valor)}</b>` : ''}<p>${x.objeto || x.titulo}</p><${Fonte} u=${x.original}>Abrir a publicação<//></li>`)}</ul>${vistas.length > mais ? html`<p class="vs-acoes"><button type="button" onClick=${() => setMais(mais + 50)}>Mostrar mais (${n(vistas.length - mais)})</button></p>` : ''}` : html`<p class="vs-vazio">Nenhum registro de preços encontrado.</p>`}<//>`;
}

/* ---------- Novidades da Saúde ---------- */
const chaveVisto = () => 'vs_saude_visto_' + (S.user?.id || ''), visto = () => { try { return Number(localStorage.getItem(chaveVisto())) || 0; } catch { return 0; } };
let novidades = null, buscadoEm = 0;
/* → { lista, novas }: as publicações da Saúde dos últimos 90 dias e quais saíram desde a última vez que a pessoa abriu a parte Saúde. */
export function saudeNovidades() {
  if (!novidades || Date.now() - buscadoEm > 30 * 60000) { buscadoEm = Date.now(); novidades = q(S.sb.rpc('transp_saude_novidades')).then((l) => l || []).catch(() => { novidades = null; return []; }); }
  return novidades.then((lista) => ({ lista, novas: novidadesSaude(lista, visto(), hojeISO()) }));
}
const marcarVistas = (lista) => { if (!lista.length) return; try { localStorage.setItem(chaveVisto(), String(Math.max(...lista.map((x) => x.id)))); } catch { /* sem espaço */ } dispatchEvent(new Event('vs-saude-vista')); };
/* O número de novidades: no menu, ao lado de "Transparência", e no botão "Saúde". */
export function SaudeNumero() {
  const [x, set] = useState(0);
  useEffect(() => { let vivo = true; const f = () => saudeNovidades().then((r) => vivo && set(r.novas.length)); f(); const t = setInterval(f, 30 * 60000); addEventListener('vs-saude-vista', f); return () => { vivo = false; clearInterval(t); removeEventListener('vs-saude-vista', f); }; }, []);
  return x ? html`<span class="vs-badge vs-badge-azul" title=${`${plural(x, 'publicação nova', 'publicações novas')} da Saúde no Diário Oficial`}>${x}</span>` : null;
}
const oQue = (x) => { const d = x.dados; return d.t === 'orcamento' ? [d.origem === 'anulacao' ? 'Troca no orçamento' : 'Dinheiro novo no orçamento', reais(d.v), ORIGENS[d.origem]] : d.t === 'licitacao' ? [`Licitação: ${FASES[d.fase].toLowerCase()}`, d.v ? reais(d.v) : '', d.obj || d.venc?.map((v) => v.n).join(', ') || x.titulo] : [x.categoria === 'Contratos' ? 'Contrato' : x.categoria === 'Convênios' ? 'Convênio' : 'Registro de preços', d.empresa, d.obj || x.titulo]; };
/* No alto da parte Saúde: o que saiu desde a última visita, marcado. Abrir esta parte conta como visto. */
export function NovidadesSaude() {
  const [st, setSt] = useState(null), [limite, setLimite] = useState(6);
  useEffect(() => { let vivo = true; saudeNovidades().then((r) => { if (!vivo) return; setSt({ lista: r.lista, novas: new Set(r.novas.map((x) => x.id)) }); marcarVistas(r.lista); }); return () => { vivo = false; }; }, []);
  if (!st?.lista.length) return null;
  return html`<${Quadro} largo titulo="Novidades da Saúde no Diário Oficial" nota=${st.novas.size ? `${plural(st.novas.size, 'publicação nova', 'publicações novas')} desde a sua última visita: contratos, licitações e mudanças no orçamento.` : 'Contratos, licitações e mudanças no orçamento dos últimos 90 dias. Nada novo desde a sua última visita.'}>
    <ul class="vs-tr-pubs">${st.lista.slice(0, Math.max(limite, Math.min(st.novas.size, 15))).map((x) => { const [t, v, o] = oQue(x); return html`<li key=${x.id}><div class="topo"><span class="vs-tr-tipo">${st.novas.has(x.id) ? html`<span class="vs-tr-nova">Nova</span> ` : ''}${t}</span><small class="muted">${dataBR(x.d)} · <${Fonte} u=${x.u}>${x.titulo}<//></small></div>${v ? html`<b>${v}</b>` : ''}${o ? html`<p>${o}</p>` : ''}</li>`; })}</ul>
    ${st.lista.length > limite ? html`<p class="vs-acoes"><button type="button" onClick=${() => setLimite(limite + 30)}>Mostrar mais</button></p>` : ''}<//>`;
}
