/* Aba Manutenção (só o Administrador): mudar o app sem código. Partes, cada uma com endereço próprio:
   #/manutencao (ajustes), /tabelas (INSS e IRRF da Folha), /saude (o que está funcionando e o uso do plano grátis, em saude.js), /organizacao (organograma, acessos e mapa do app, em organizacao.js) e /manual (o manual do dono, em public/manual/). */
import { html, useState, useEffect, S, q, tentar, confirmar, Campo, Janela, hojeISO, useSalvar, useNaoSalvo, BotaoSalvar, useParte, Partes } from './base.js?v=4dce7c72';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { ajustes, gravarParte } from './ajustes.js?v=d2b32751';
import { abasAjustadas, QUEM, AGENDA, MEIAS_HORAS, problemaNaAgenda, COR, CORES, corLegivel, TIPOS_CAMPO, MAX_CAMPOS, problemaNosCampos, lerNumero, comDeducao, problemaNaTabela } from './ajustes-regras.js?v=e35f7f6d';
import { TIPOS_DOC } from './ler-arquivo.js?v=1936c664';
import { Saude } from './saude.js?v=d153657f';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';
import { Organizacao } from './organizacao.js?v=8212413a';

const PARTES = [['ajustes', 'Ajustes do app'], ['tabelas', 'Tabelas da Folha'], ['saude', 'Saúde do app'], ['organizacao', 'Organização'], ['manual', 'Manual do dono']];
const Opcoes = ({ lista, valor }) => lista.map(([k, t]) => html`<option value=${k} selected=${k === valor}>${t}</option>`);

/* Um quadro de ajuste, com "Voltar ao padrão" (só quando há algo mudado) e "Salvar". */
function Quadro({ parte, titulo, nota, valor, problema, mudou, children }) {
  const [ocupado, setOcupado] = useState(false);
  const temAjuste = ajustes()[parte] != null;
  const gravar = async (v, ok) => { setOcupado(true); try { await tentar(() => gravarParte('ajustes', parte, v), ok); } catch (e) { /* o aviso já apareceu */ } finally { setOcupado(false); } };
  const padrao = async () => { if (await confirmar(`Voltar "${titulo}" ao padrão do app?`, { ok: 'Voltar ao padrão' })) gravar(null, 'Voltou ao padrão.'); };
  return html`<section class=${'panel vs-mn-quadro' + (mudou ? ' mexido' : '')}>
    <h2>${titulo}${mudou ? html`<small class="vs-nao-salvo">Não salvo</small>` : ''}</h2><p class="note">${nota}</p>
    ${children}
    ${problema && mudou ? html`<p class="red">${problema}</p>` : ''}
    <div class="vs-acoes">${temAjuste ? html`<button type="button" class="esq" disabled=${ocupado} onClick=${padrao}>Voltar ao padrão</button>` : ''}
      <button type="button" class="primary" disabled=${ocupado || !mudou || !!problema} onClick=${() => gravar(valor, 'Salvo. As outras pessoas veem ao abrir o app de novo.')}>${ocupado ? 'Salvando…' : 'Salvar'}</button></div>
  </section>`;
}
/* Rascunho que acompanha o que está salvo: some depois de salvar ou de voltar ao padrão. */
function useRascunho(salvo) {
  const chave = JSON.stringify(salvo), [r, set] = useState(null);
  useEffect(() => set(null), [chave]);
  const mudou = r != null && JSON.stringify(r) !== chave;
  useNaoSalvo(mudou); // pergunta antes de trocar de aba ou fechar a página
  return [r ?? salvo, set, mudou];
}

function AjusteAbas() {
  const [l, set, mudou] = useRascunho(abasAjustadas(ajustes()).map(({ id, nome, original, quem, fixa }) => ({ id, nome, original, quem, fixa })));
  const troca = (i, x) => set(l.map((a, j) => (j === i ? { ...a, ...x } : a)));
  const mover = (i, d) => { const n = l.slice(); [n[i], n[i + d]] = [n[i + d], n[i]]; set(n); };
  const valor = { ordem: l.map((a) => a.id), nomes: Object.fromEntries(l.filter((a) => a.nome.trim() && a.nome.trim() !== a.original).map((a) => [a.id, a.nome.trim()])),
    quem: Object.fromEntries(l.filter((a) => !a.fixa).map((a) => [a.id, a.quem])) };
  return html`<${Quadro} parte="abas" titulo="Abas do menu" valor=${valor} mudou=${mudou}
    nota="Mude o nome, a ordem e quem vê cada aba. Você, como Administrador, vê sempre todas. Esconder uma aba tira do menu, mas não muda quem pode ver os dados.">
    <div class="scroll"><table class="vs-tab vs-mn-abas"><thead><tr><th>Ordem</th><th>Nome</th><th>Quem vê</th></tr></thead><tbody>
      ${l.map((a, i) => html`<tr key=${a.id}>
        <td><button type="button" disabled=${!i} aria-label=${'Subir ' + a.nome} onClick=${() => mover(i, -1)}>↑</button> <button type="button" disabled=${i === l.length - 1} aria-label=${'Descer ' + a.nome} onClick=${() => mover(i, 1)}>↓</button></td>
        <td><input value=${a.nome} maxlength="30" placeholder=${a.original} aria-label=${'Nome da aba ' + a.original} onInput=${(e) => troca(i, { nome: e.target.value })} /></td>
        <td>${a.fixa ? html`<span class="muted">${a.fixa}</span>` : html`<select aria-label=${'Quem vê ' + a.nome} value=${a.quem} onChange=${(e) => troca(i, { quem: e.target.value })}><${Opcoes} lista=${Object.entries(QUEM)} valor=${a.quem} /></select>`}</td></tr>`)}
    </tbody></table></div><//>`;
}

function AjusteAgenda() {
  const [g, set, mudou] = useRascunho(ajustes().agenda || AGENDA);
  const hora = (p, i, rot) => html`<select aria-label=${rot} value=${g[p][i]} onChange=${(e) => set({ ...g, [p]: g[p].map((h, j) => (j === i ? e.target.value : h)) })}><${Opcoes} lista=${MEIAS_HORAS.map((h) => [h, h])} valor=${g[p][i]} /></select>`;
  return html`<${Quadro} parte="agenda" titulo="Horários da Agenda" valor=${g} mudou=${mudou} problema=${problemaNaAgenda(g)}
    nota="Início e fim de cada período. Os agendamentos que já existem fora do horário novo continuam guardados e aparecem na linha mais próxima.">
    <div class="vs-form">
      <div class="vs-linha"><b class="vs-mn-rot">1º período</b> das ${hora('manha', 0, 'Início do primeiro período')} às ${hora('manha', 1, 'Fim do primeiro período')}</div>
      <label class="vs-linha"><input type="checkbox" checked=${!!g.tarde} onChange=${(e) => set({ ...g, tarde: e.target.checked ? (ajustes().agenda?.tarde || AGENDA.tarde) : null })} /> Há um segundo período, depois do almoço</label>
      ${g.tarde ? html`<div class="vs-linha"><b class="vs-mn-rot">2º período</b> das ${hora('tarde', 0, 'Início do segundo período')} às ${hora('tarde', 1, 'Fim do segundo período')}</div>` : ''}
    </div><//>`;
}

function AjusteCor() {
  const [cor, set, mudou] = useRascunho(ajustes().cor || COR);
  return html`<${Quadro} parte="cor" titulo="Cor principal" valor=${cor} mudou=${mudou} problema=${corLegivel(cor) ? '' : 'Esta cor é clara demais: não daria para ler o texto branco dos botões. Escolha uma mais escura.'}
    nota="A cor dos botões, dos links e da aba aberta. No tema escuro, o app usa um tom mais claro dela.">
    <div class="vs-linha vs-mn-cores" role="radiogroup" aria-label="Cor principal">
      ${CORES.map(([c, n]) => html`<button type="button" role="radio" aria-checked=${c === cor} class=${c === cor ? 'ativo' : ''} onClick=${() => set(c)}><i style=${'background:' + c}></i>${n}</button>`)}
      <label class="vs-linha">Outra: <input type="color" value=${cor} onInput=${(e) => set(e.target.value)} /></label>
    </div>
    <p class="vs-linha">Fica assim: <span class="vs-mn-amostra" style=${'background:' + cor}>Salvar</span> <b style=${'color:' + cor}>Um link</b></p><//>`;
}

function AjusteTipos() {
  const [t, set, mudou] = useRascunho((ajustes().tipos || TIPOS_DOC).join('\n'));
  const lista = [...new Set(t.split('\n').map((x) => x.trim().slice(0, 60)).filter(Boolean))];
  return html`<${Quadro} parte="tipos" titulo="Tipos de documento da Legislação" valor=${lista} mudou=${mudou} problema=${lista.length ? '' : 'Deixe pelo menos um tipo.'}
    nota="As opções da coluna Tipo na aba Legislação, uma por linha. Tirar um tipo daqui não muda os arquivos que já o usam.">
    <textarea rows="8" aria-label="Tipos de documento, um por linha" value=${t} onInput=${(e) => set(e.target.value)}></textarea><//>`;
}

function AjusteCampos() {
  const vazio = { agendamentos: [], retornos: [] };
  const [c, set, mudou] = useRascunho({ ...vazio, ...(ajustes().campos || {}) });
  const problema = problemaNosCampos(c.agendamentos) || problemaNosCampos(c.retornos);
  const lista = (tab, nome) => {
    const l = c[tab], troca = (id, x) => set({ ...c, [tab]: l.map((f) => (f.id === id ? { ...f, ...x } : f)) });
    const salvos = new Set((ajustes().campos?.[tab] || []).map((f) => f.id));
    // Campo que já foi salvo fica guardado (oculto), para não perder o que foi preenchido nele.
    const tirar = (f) => (salvos.has(f.id) ? troca(f.id, { oculto: true }) : set({ ...c, [tab]: l.filter((x) => x !== f) }));
    const visiveis = l.filter((f) => !f.oculto), ocultos = l.filter((f) => f.oculto);
    return html`<div class="vs-mn-campos"><h3>${nome}</h3>
      ${visiveis.map((f) => html`<div class="vs-linha" key=${f.id}>
        <input value=${f.rotulo} maxlength="40" placeholder="Nome do campo (ex.: Nº do processo)" aria-label="Nome do campo" onInput=${(e) => troca(f.id, { rotulo: e.target.value })} />
        <select value=${f.tipo} aria-label="Tipo do campo" onChange=${(e) => troca(f.id, { tipo: e.target.value })}><${Opcoes} lista=${Object.entries(TIPOS_CAMPO)} valor=${f.tipo} /></select>
        ${f.tipo === 'lista' ? html`<input key="op" class="vs-mn-op" defaultValue=${(f.opcoes || []).join(', ')} placeholder="Opções, separadas por vírgula" aria-label="Opções da lista"
          onInput=${(e) => troca(f.id, { opcoes: [...new Set(e.target.value.split(',').map((x) => x.trim().slice(0, 80)).filter(Boolean))] })} />` : ''}
        <button type="button" onClick=${() => tirar(f)}>Tirar</button></div>`)}
      ${!visiveis.length ? html`<p class="muted">Nenhum campo extra.</p>` : ''}
      <button type="button" disabled=${visiveis.length >= MAX_CAMPOS} onClick=${() => set({ ...c, [tab]: [...l, { id: 'c_' + Math.random().toString(36).slice(2, 10), rotulo: '', tipo: 'texto' }] })}>+ Novo campo</button>
      ${ocultos.length ? html`<p class="note">Tirados, com o que já foi preenchido guardado: ${ocultos.map((f) => html`<button type="button" class="link-btn" onClick=${() => troca(f.id, { oculto: false })}>${f.rotulo} (mostrar de novo)</button> `)}</p>` : ''}
    </div>`;
  };
  const limpos = Object.fromEntries(Object.entries(c).map(([k, l]) => [k, l.map((f) => ({ ...f, rotulo: f.rotulo.trim() }))]));
  // Sem "Voltar ao padrão" aqui: ele apagaria os nomes dos campos e o que foi preenchido ficaria sem dono.
  const [ocupado, setOcupado] = useState(false);
  const salvar = async () => { setOcupado(true); try { await tentar(() => gravarParte('ajustes', 'campos', limpos), 'Campos salvos.'); } catch (e) { /* avisado */ } finally { setOcupado(false); } };
  return html`<section class=${'panel vs-mn-quadro vs-mn-largo' + (mudou ? ' mexido' : '')}><h2>Campos extras${mudou ? html`<small class="vs-nao-salvo">Não salvo</small>` : ''}</h2>
    <p class="note">Campos a mais no formulário da Agenda e dos Retornos. Nos Retornos, aparecem na coluna Observação e entram na busca; na Agenda, ao parar o mouse no agendamento. Os dois vão para o Excel do backup.</p>
    <div class="vs-mn-duas">${lista('retornos', 'Retornos')}${lista('agendamentos', 'Agenda')}</div>
    ${problema && mudou ? html`<p class="red">${problema}</p>` : ''}
    <div class="vs-acoes"><button type="button" class="primary" disabled=${ocupado || !mudou || !!problema} onClick=${salvar}>${ocupado ? 'Salvando…' : 'Salvar'}</button></div></section>`;
}

/* ---------------------------------------------------------------- tabelas de INSS e IRRF */
const dinheiro = (n) => (n == null || n === Infinity ? '' : n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const pct = (n) => (n == null ? '' : String(Math.round(n * 1e6) / 1e4).replace('.', ','));
const mesAno = (m) => m.slice(5, 7) + '/' + m.slice(0, 4);
const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
const NOMES = { inss: 'INSS', ir: 'IRRF (imposto de renda)', reducao: 'Redução do IRRF (Lei 15.270/2025)' };

function FormTabela({ tipo, t, nova, outras, onFechar }) {
  const [mes, setMes] = useState(t.from);
  const lerFaixas = (rs) => rs.map(([l, a, d], i) => { const p = lerNumero(a), x = [tipo === 'ir' && i === rs.length - 1 ? null : lerNumero(l), p == null ? null : Math.round(p * 1e4) / 1e6]; return tipo === 'ir' ? [...x, lerNumero(d)] : x; });
  const [f, set] = useState(() => (tipo === 'reducao' ? { ate: dinheiro(t.ate), valor: dinheiro(t.valor), fim: dinheiro(t.fim), fixo: dinheiro(t.fixo), fator: String(t.fator).replace('.', ',') }
    : { rows: t.rows.map((r) => [dinheiro(r[0]), pct(r[1]), dinheiro(r[2])]), dep: dinheiro(t.dep), simplificado: dinheiro(t.simplificado) }));
  const lida = tipo === 'reducao' ? { from: mes, ...Object.fromEntries(Object.entries(f).map(([k, x]) => [k, lerNumero(x)])) } : (() => {
    const rows = lerFaixas(f.rows);
    return tipo === 'ir' ? { from: mes, rows, dep: lerNumero(f.dep), simplificado: lerNumero(f.simplificado) } : { from: mes, rows };
  })();
  const problema = problemaNaTabela(tipo, lida) || (nova && outras.includes(mes) ? `Já existe uma tabela que começa em ${mesAno(mes)}. Abra aquela para mudar.` : '');
  const [salvar, salvando] = useSalvar(async () => {
    if (problema) return;
    await tentar(async () => {
      const reg = await q(S.sb.from('configuracoes').select('valor').eq('chave', 'folha_tabelas').maybeSingle());
      await gravarParte('folha_tabelas', tipo, [...(reg?.valor?.[tipo] || []).filter((x) => x.from !== mes), lida]);
    }, 'Tabela salva. A Folha já usa os valores novos.');
    onFechar();
  });
  // Ao mudar um limite ou uma alíquota do IRRF, o app já calcula o valor a deduzir de cada faixa.
  const linha = (i, j, x) => {
    const rows = f.rows.map((r, k) => (k === i ? r.map((y, n) => (n === j ? x : y)) : r));
    if (tipo === 'ir' && j < 2) comDeducao(lerFaixas(rows).map(([l, a]) => [l, a || 0])).forEach((r, k) => { rows[k] = [rows[k][0], rows[k][1], dinheiro(r[2])]; });
    set({ ...f, rows });
  };
  const campo = (k, rot) => html`<${Campo} rotulo=${rot}><input inputmode="decimal" value=${f[k]} onInput=${(e) => set({ ...f, [k]: e.target.value })} /><//>`;
  const [ano, m] = mes.split('-');
  return html`<${Janela} titulo=${(nova ? 'Nova tabela: ' : 'Mudar a tabela: ') + NOMES[tipo]} onFechar=${onFechar}><form class="vs-form" onSubmit=${salvar}>
    <${Campo} rotulo="Vale a partir de" dica="Os recibos deste mês em diante usam esta tabela. Os meses anteriores continuam com a tabela deles."><span class="vs-linha">
      ${nova ? html`<select aria-label="Mês" value=${m} onChange=${(e) => setMes(ano + '-' + e.target.value)}><${Opcoes} lista=${MESES.map((x, i) => [String(i + 1).padStart(2, '0'), x])} valor=${m} /></select>
        <input type="number" min="2024" max="2099" aria-label="Ano" value=${ano} style="width:90px" onInput=${(e) => setMes(e.target.value + '-' + m)} />` : html`<b>${mesAno(mes)}</b>`}</span><//>
    ${tipo === 'reducao' ? html`<div class="vs-2c">${campo('ate', 'Rendimentos até (R$)')}${campo('valor', 'têm redução de até (R$)')}${campo('fim', 'A redução acaba em (R$)')}</div>
      <p class="note">Entre os dois limites, a redução é: valor fixo menos o fator vezes os rendimentos.</p><div class="vs-2c">${campo('fixo', 'Valor fixo (R$)')}${campo('fator', 'Fator')}</div>`
    : html`<table class="vs-tab vs-mn-faixas"><thead><tr><th>Faixa</th><th>${tipo === 'ir' ? 'Base até (R$)' : 'Salário até (R$)'}</th><th>Alíquota (%)</th>${tipo === 'ir' ? html`<th>Deduzir (R$)</th>` : ''}</tr></thead><tbody>
      ${f.rows.map((r, i) => html`<tr key=${i}><td>${i + 1}ª</td>
        <td>${tipo === 'ir' && i === f.rows.length - 1 ? html`<span class="muted">sem limite</span>` : html`<input inputmode="decimal" aria-label=${`Limite da ${i + 1}ª faixa`} value=${r[0]} onInput=${(e) => linha(i, 0, e.target.value)} />`}</td>
        <td><input inputmode="decimal" aria-label=${`Alíquota da ${i + 1}ª faixa`} value=${r[1]} onInput=${(e) => linha(i, 1, e.target.value)} /></td>
        ${tipo === 'ir' ? html`<td><input inputmode="decimal" aria-label=${`Valor a deduzir da ${i + 1}ª faixa`} value=${r[2]} onInput=${(e) => linha(i, 2, e.target.value)} /></td>` : ''}</tr>`)}</tbody></table>
      ${tipo === 'ir' ? html`<p class="note">O app calcula a coluna "Deduzir" quando você muda uma faixa. Compare com a tabela oficial: se só um centavo for diferente, corrija aqui.</p>
        <div class="vs-2c">${campo('dep', 'Dedução por dependente (R$)')}${campo('simplificado', 'Desconto simplificado (R$)')}</div>` : html`<p class="note">O limite da última faixa é o teto do INSS.</p>`}`}
    ${problema ? html`<p class="red">${problema}</p>` : ''}
    <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><${BotaoSalvar} salvando=${salvando} disabled=${!!problema}>Salvar tabela<//></div>
  </form><//>`;
}

function Testar() {
  const [mes, setMes] = useState(hojeISO().slice(0, 7)), [base, setBase] = useState('5.000,00');
  const F = window.CA_FOLHA, b = lerNumero(base), anoHoje = Number(hojeISO().slice(0, 4));
  const anos = []; for (let a = anoHoje + 1; a >= Math.min(anoHoje - 3, ...F.tabelas().inss.map((t) => Number(t.from.slice(0, 4)))); a--) anos.push(String(a));
  const inss = b ? F.inssTax(b, mes) : null, baseIR = b && inss != null ? Math.round((b - inss) * 100) / 100 : null;
  const ir = baseIR ? F.irTax(baseIR, mes) : null, red = ir != null ? F.irReduction(b, ir, mes) : 0;
  return html`<section class="panel"><h2>Testar as contas</h2><p class="note">Compare com um recibo ou com um simulador oficial para ver se a tabela foi digitada certo.</p>
    <div class="vs-linha"><label class="vs-linha">Mês <select aria-label="Mês" value=${mes.slice(5)} onChange=${(e) => setMes(mes.slice(0, 5) + e.target.value)}><${Opcoes} lista=${MESES.map((x, i) => [String(i + 1).padStart(2, '0'), x])} valor=${mes.slice(5)} /></select></label>
      <label class="vs-linha">Ano <select aria-label="Ano" value=${mes.slice(0, 4)} onChange=${(e) => setMes(e.target.value + mes.slice(4))}><${Opcoes} lista=${anos.map((a) => [a, a])} valor=${mes.slice(0, 4)} /></select></label>
      <label class="vs-linha">Salário R$ <input inputmode="decimal" value=${base} style="width:120px" onInput=${(e) => setBase(e.target.value)} /></label></div>
    <p>${!b ? 'Escreva um salário.' : inss == null || ir == null ? 'O app não tem tabela para esse mês.' : html`INSS: <b>R$ ${dinheiro(inss)}</b> · Base do IRRF: R$ ${dinheiro(baseIR)} · IRRF: <b>R$ ${dinheiro(Math.max(0, ir - red))}</b>${red ? ` (R$ ${dinheiro(ir)} menos R$ ${dinheiro(red)} de redução)` : ''}`}</p></section>`;
}

function Tabelas() {
  const [form, setForm] = useState(null), [guardadas, setGuardadas] = useState(null), [vez, setVez] = useState(0);
  useEffect(() => { let vivo = true; q(S.sb.from('configuracoes').select('valor').eq('chave', 'folha_tabelas').maybeSingle()).then((r) => vivo && setGuardadas(r?.valor || {})).catch(() => {}); return () => { vivo = false; }; }, [vez]);
  const F = window.CA_FOLHA; if (!F?.tabelas) return html`<div class="panel"><p class="vs-vazio">Recarregue o app para abrir as tabelas.</p></div>`;
  const T = F.tabelas(), fabrica = F.tabelasPadrao;
  const tirar = async (tipo, t) => {
    const deFabrica = fabrica[tipo].some((x) => x.from === t.from);
    if (!(await confirmar(deFabrica ? `Voltar a tabela de ${mesAno(t.from)} aos valores originais do app?` : `Tirar a tabela que começa em ${mesAno(t.from)}? Esses meses voltam a usar a tabela anterior.`, { ok: deFabrica ? 'Voltar ao original' : 'Tirar', danger: !deFabrica }))) return;
    const resto = (guardadas?.[tipo] || []).filter((x) => x.from !== t.from);
    await tentar(() => gravarParte('folha_tabelas', tipo, resto.length ? resto : null), 'Tabela tirada.').catch(() => {}); setVez(vez + 1);
  };
  const proxima = (l) => { const ano = Math.max(Number(l[0].from.slice(0, 4)) + 1, Number(hojeISO().slice(0, 4))); return ano + '-01'; };
  return html`<div>
    <div class="panel"><h2>Tabelas da Folha</h2><p class="note">Quando o governo publicar valores novos (o INSS costuma mudar em janeiro), clique em "+ Nova tabela", confira o mês e troque os números. As contas da Folha mudam na hora, para todos.
      Os valores oficiais estão em <a href="https://www.gov.br/inss" target="_blank" rel="noopener noreferrer">gov.br/inss</a> (procure "tabela de contribuição mensal") e em <a href="https://www.gov.br/receitafederal" target="_blank" rel="noopener noreferrer">gov.br/receitafederal</a> (procure "tabela do imposto de renda, incidência mensal").</p></div>
    ${['inss', 'ir', 'reducao'].map((tipo) => html`<section class="panel" key=${tipo}>
      <div class="vs-cab"><h2>${NOMES[tipo]}</h2><button type="button" class="primary" onClick=${() => setForm({ tipo, nova: true, t: { ...T[tipo][0], from: proxima(T[tipo]) } })}>+ Nova tabela</button></div>
      <div class="scroll" style="max-height:none"><${Ordem} itens=${T[tipo]} por=${[(t) => t.from, null, null]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Vale a partir de</th><th>Valores</th><th></th></tr></thead><tbody>
        ${ord.map((t) => html`<tr key=${t.from}><td><b>${mesAno(t.from)}</b></td>
          <td>${tipo === 'reducao' ? `Até R$ ${dinheiro(t.ate)}: redução de até R$ ${dinheiro(t.valor)}. Acaba em R$ ${dinheiro(t.fim)}.`
            : t.rows.map(([l, a]) => (l === Infinity ? 'acima' : 'até ' + dinheiro(l)) + ': ' + (a ? pct(a) + '%' : 'isento')).join(' · ')}</td>
          <td class="acoes"><button type="button" onClick=${() => setForm({ tipo, t })}>Mudar</button>
            ${(guardadas?.[tipo] || []).some((x) => x.from === t.from) ? html` <button type="button" onClick=${() => tirar(tipo, t)}>${fabrica[tipo].some((x) => x.from === t.from) ? 'Voltar ao original' : 'Tirar'}</button>` : ''}</td></tr>`)}
      </tbody></table>`}<//></div></section>`)}
    <${Testar} />
    ${form ? html`<${FormTabela} ...${form} outras=${T[form.tipo].map((x) => x.from)} onFechar=${() => { setForm(null); setVez(vez + 1); }} />` : ''}
  </div>`;
}

/* ---------------------------------------------------------------- manual */
const CAPITULOS = [['abrir', 'O site não abre'], ['supabase', 'O Supabase pausou o projeto'], ['voltar', 'Voltar à versão anterior do site'], ['funcao', 'Não cria contas ou não reseta senhas'], ['diario', 'O Diário Oficial não atualizou'],
  ['backup', 'O backup parou'], ['espaco', 'O espaço está acabando'], ['tempo', 'A previsão do tempo sumiu'], ['ajustes', 'Mudar abas, horários, cor e campos'], ['tabelas', 'Atualizar INSS e IRRF'], ['modelos', 'Mudar o texto de um documento'], ['pessoas', 'Pessoas, senhas e equipes'], ['ajuda', 'Quando chamar alguém que programa']];
const Manual = () => html`<section class="panel"><div class="vs-cab"><div><h2>Manual do dono</h2>
    <p class="note">Passo a passo, com imagens. <b>Baixe o PDF e guarde no computador:</b> se o site sair do ar, o manual daqui também sai.</p></div>
    <div class="vs-linha"><a class="vs-btn" href="/manual/" target="_blank" rel="noopener">Abrir o manual</a><a class="vs-btn vs-btn-forte" href="/manual/manual-do-dono.pdf" download="Manual do dono - Fiscaliza.pdf"><${IconeBaixar} />Baixar em PDF</a></div></div>
  <ul class="vs-mn-cap">${CAPITULOS.map(([k, t]) => html`<li><a href=${'/manual/#' + k} target="_blank" rel="noopener">${t}</a></li>`)}</ul></section>`;

export function Manutencao() {
  const parte = useParte('manutencao', PARTES.map(([k]) => k));
  return html`<div class="vs-mn">
    <${Partes} aba="manutencao" rotulo="Partes da Manutenção" lista=${PARTES} parte=${parte} />
    ${parte === 'ajustes' ? html`<div class="vs-mn-ajustes"><${AjusteAbas} /><div><${AjusteAgenda} /><${AjusteCor} /><${AjusteTipos} /></div><${AjusteCampos} /></div>`
      : parte === 'tabelas' ? html`<${Tabelas} />` : parte === 'saude' ? html`<${Saude} />` : parte === 'organizacao' ? html`<${Organizacao} />` : html`<${Manual} />`}
  </div>`;
}
