/* Aba Manutenção (só o Administrador): mudar o app sem código. Partes, cada uma com endereço próprio:
   #/manutencao (ajustes), /tabelas (INSS e IRRF da Folha), /saude (o que está funcionando), /organizacao (organograma, acessos e mapa do app, em organizacao.js) e /manual (o manual do dono, em public/manual/). */
import { html, useState, useEffect, S, q, tentar, confirmar, msgErro, Campo, Janela, funcao, hojeISO, quandoBR, pessoasVisiveis } from './base.js?v=9';
import { ajustes, gravarParte } from './ajustes.js?v=4';
import { abasAjustadas, QUEM, AGENDA, MEIAS_HORAS, problemaNaAgenda, COR, CORES, corLegivel, TIPOS_CAMPO, MAX_CAMPOS, problemaNosCampos, lerNumero, comDeducao, problemaNaTabela } from './ajustes-regras.js?v=3';
import { TIPOS_DOC } from './ler-arquivo.js?v=4';
import { URL_TEMPO } from './tempo.js?v=1';
import { IconeBaixar } from './icone-baixar.js?v=1';
import { Organizacao } from './organizacao.js?v=1';

const PARTES = [['ajustes', 'Ajustes do app'], ['tabelas', 'Tabelas da Folha'], ['saude', 'Saúde do app'], ['organizacao', 'Organização'], ['manual', 'Manual do dono']];
const Opcoes = ({ lista, valor }) => lista.map(([k, t]) => html`<option value=${k} selected=${k === valor}>${t}</option>`);

/* Um quadro de ajuste, com "Voltar ao padrão" (só quando há algo mudado) e "Salvar". */
function Quadro({ parte, titulo, nota, valor, problema, mudou, children }) {
  const [ocupado, setOcupado] = useState(false);
  const temAjuste = ajustes()[parte] != null;
  const gravar = async (v, ok) => { setOcupado(true); try { await tentar(() => gravarParte('ajustes', parte, v), ok); } catch (e) { /* o aviso já apareceu */ } finally { setOcupado(false); } };
  const padrao = async () => { if (await confirmar(`Voltar "${titulo}" ao padrão do app?`, { ok: 'Voltar ao padrão' })) gravar(null, 'Voltou ao padrão.'); };
  return html`<section class="panel vs-mn-quadro">
    <h2>${titulo}</h2><p class="note">${nota}</p>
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
  return [r ?? salvo, set, r != null && JSON.stringify(r) !== chave];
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
  return html`<section class="panel vs-mn-quadro vs-mn-largo"><h2>Campos extras</h2>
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
  const salvar = async (e) => {
    e.preventDefault(); if (problema) return;
    try {
      await tentar(async () => {
        const reg = await q(S.sb.from('configuracoes').select('valor').eq('chave', 'folha_tabelas').maybeSingle());
        await gravarParte('folha_tabelas', tipo, [...(reg?.valor?.[tipo] || []).filter((x) => x.from !== mes), lida]);
      }, 'Tabela salva. A Folha já usa os valores novos.');
      onFechar();
    } catch (err) { /* o aviso já apareceu */ }
  };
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
    <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary" disabled=${!!problema}>Salvar tabela</button></div>
  </form><//>`;
}

function Testar() {
  const [mes, setMes] = useState(hojeISO().slice(0, 7)), [base, setBase] = useState('5.000,00');
  const F = window.CA_FOLHA, b = lerNumero(base);
  const inss = b ? F.inssTax(b, mes) : null, baseIR = b && inss != null ? Math.round((b - inss) * 100) / 100 : null;
  const ir = baseIR ? F.irTax(baseIR, mes) : null, red = ir != null ? F.irReduction(b, ir, mes) : 0;
  return html`<section class="panel"><h2>Testar as contas</h2><p class="note">Compare com um recibo ou com um simulador oficial para ver se a tabela foi digitada certo.</p>
    <div class="vs-linha"><label class="vs-linha">Mês <input type="month" value=${mes} onInput=${(e) => e.target.value && setMes(e.target.value)} /></label>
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
      <div class="scroll" style="max-height:none"><table class="vs-tab"><thead><tr><th>Vale a partir de</th><th>Valores</th><th></th></tr></thead><tbody>
        ${T[tipo].map((t) => html`<tr key=${t.from}><td><b>${mesAno(t.from)}</b></td>
          <td>${tipo === 'reducao' ? `Até R$ ${dinheiro(t.ate)}: redução de até R$ ${dinheiro(t.valor)}. Acaba em R$ ${dinheiro(t.fim)}.`
            : t.rows.map(([l, a]) => (l === Infinity ? 'acima' : 'até ' + dinheiro(l)) + ': ' + (a ? pct(a) + '%' : 'isento')).join(' · ')}</td>
          <td class="acoes"><button type="button" onClick=${() => setForm({ tipo, t })}>Mudar</button>
            ${(guardadas?.[tipo] || []).some((x) => x.from === t.from) ? html` <button type="button" onClick=${() => tirar(tipo, t)}>${fabrica[tipo].some((x) => x.from === t.from) ? 'Voltar ao original' : 'Tirar'}</button>` : ''}</td></tr>`)}
      </tbody></table></div></section>`)}
    <${Testar} />
    ${form ? html`<${FormTabela} ...${form} outras=${T[form.tipo].map((x) => x.from)} onFechar=${() => { setForm(null); setVez(vez + 1); }} />` : ''}
  </div>`;
}

/* ---------------------------------------------------------------- saúde do app */
const LIMITE = { banco: 500 * 1048576, arquivos: 1024 * 1048576 }; // plano grátis do Supabase
const mb = (b) => (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB';
const horasDesde = (ts) => (Date.now() - new Date(ts)) / 3600000;
const comPrazo = (p, s = 25) => Promise.race([p, new Promise((_, nao) => setTimeout(() => nao(new Error('demorou demais para responder')), s * 1000))]);
const TAREFAS = { 'coleta-manha': 'Busca das 6h nos Diários Oficiais', 'coleta-tarde': 'Busca das 18h no Diário dos Municípios', 'aniversarios-madrugada': 'Avisos de aniversário (madrugada)', 'aniversarios-manha': 'Avisos de aniversário (manhã)', 'diarios-limpeza': 'Limpeza dos Diários com mais de 1 ano' };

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
  { nome: 'Espaço do banco', manual: 'espaco', saude: true, f: async (s) => espaco(s.banco, LIMITE.banco, 'Limpar os Arquivos não ajuda aqui: peça ajuda ou passe o Supabase para o plano pago.') },
  { nome: 'Espaço dos arquivos', manual: 'espaco', saude: true, f: async (s) => espaco(s.arquivos, LIMITE.arquivos, 'Apague arquivos grandes que não usa mais em Arquivos e Legislação e confirme as exclusões na lixeira do topo.') },
  { nome: 'Backup', manual: 'backup', f: async () => {
    const marcados = pessoasVisiveis().filter((p) => p.backup && p.ativo);
    if (!marcados.length) return ['erro', 'Ninguém está marcado para fazer o backup.', 'Em Configurações, marque a caixa Backup em pelo menos uma pessoa.'];
    const r = await q(S.sb.from('backup_registros').select('perfil_id,quando,situacao').eq('situacao', 'ok').order('quando', { ascending: false }).limit(1));
    if (!r.length) return ['erro', 'Nenhum backup foi feito ainda.', 'Em Configurações, quem está marcado escolhe a pasta de destino.'];
    const d = horasDesde(r[0].quando) / 24, txt = 'Último backup ' + quandoBR(r[0].quando) + '.';
    return d > 7 ? ['erro', txt, 'Quem está marcado precisa abrir o Fiscaliza no Chrome ou no Edge e, se aparecer, clicar em "Permitir o backup".'] : d > 3 ? ['atencao', txt, 'O backup só sai com o Fiscaliza aberto. Peça para quem está marcado abrir o app.'] : ['ok', txt];
  } },
  { nome: 'Previsão do tempo', manual: 'tempo', f: async () => { const r = await fetch(URL_TEMPO); if (!r.ok) throw new Error('o site respondeu com erro ' + r.status); return ['ok', 'Respondendo normalmente.']; },
    falha: 'O site da previsão (Open-Meteo) está fora do ar ou bloqueado nesta rede. Só o quadro do tempo é afetado; costuma voltar sozinho.' },
  { nome: 'Tabelas de INSS e IRRF', manual: 'tabelas', f: async () => {
    const T = window.CA_FOLHA?.tabelas?.(); if (!T) throw new Error('a Folha não carregou');
    const hoje = hojeISO(), inss = T.inss.find((t) => t.from <= hoje.slice(0, 7)), ir = T.ir.find((t) => t.from <= hoje.slice(0, 7));
    const txt = `Em uso: INSS de ${mesAno(inss.from)} e IRRF de ${mesAno(ir.from)}.`;
    return inss.from.slice(0, 4) < hoje.slice(0, 4) ? ['atencao', txt, 'O INSS costuma mudar todo janeiro. Confira os valores novos e inclua em Tabelas da Folha.'] : ['ok', txt];
  } },
];
function espaco(usado, limite, fazer) {
  if (usado == null) return ['atencao', 'Não deu para medir.', ''];
  const p = Math.round((usado / limite) * 100), txt = `${mb(usado)} de ${mb(limite)} (${p}%).`;
  return p >= 90 ? ['erro', txt, fazer] : p >= 75 ? ['atencao', txt, fazer] : ['ok', txt];
}
const SITUACAO = { ok: 'Funcionando', atencao: 'Atenção', erro: 'Com problema' };

function Saude() {
  const [r, setR] = useState({}), [vez, setVez] = useState(0), [em, setEm] = useState(null);
  useEffect(() => {
    let vivo = true; setR({});
    const saude = comPrazo(q(S.sb.rpc('saude_do_app'))); saude.catch(() => {});
    Promise.all(CONFERENCIAS.map(async (c) => {
      let x;
      try { x = await comPrazo(c.saude ? saude.then(c.f) : c.f()); } catch (e) { x = ['erro', msgErro(e).replace(/\.?$/, '.'), c.falha || 'Tente de novo em alguns minutos.']; }
      if (vivo) setR((y) => ({ ...y, [c.nome]: x }));
    })).then(() => vivo && setEm(new Date().toISOString()));
    return () => { vivo = false; };
  }, [vez]);
  const prontas = Object.values(r), acabou = prontas.length === CONFERENCIAS.length, conta = (s) => prontas.filter((x) => x[0] === s).length;
  return html`<section class="panel">
    <div class="vs-cab"><div><h2>${!acabou ? 'Conferindo…' : conta('erro') ? `${conta('erro')} com problema` : conta('atencao') ? 'Funcionando, com um ponto de atenção' + (conta('atencao') > 1 ? ' ou mais' : '') : 'Está tudo funcionando'}</h2>
      <p class="note">${acabou && em ? 'Conferido ' + quandoBR(em) + '. ' : ''}O que estiver com problema diz o que fazer.</p></div>
      <button type="button" disabled=${!acabou} onClick=${() => setVez(vez + 1)}>Conferir de novo</button></div>
    <ul class="vs-saude">${CONFERENCIAS.map((c) => { const x = r[c.nome]; return html`<li key=${c.nome} class=${x?.[0] || 'espera'}>
      <span class="vs-saude-sit">${x ? SITUACAO[x[0]] : 'Conferindo…'}</span>
      <div><b>${c.nome}</b><p>${x?.[1] || ''}</p>${x?.[2] ? html`<p>${x[2]} <a href=${'/manual/#' + c.manual} target="_blank" rel="noopener">Ver no manual</a></p>` : ''}</div></li>`; })}</ul>
  </section>`;
}

/* ---------------------------------------------------------------- manual */
const CAPITULOS = [['abrir', 'O site não abre'], ['supabase', 'O Supabase pausou o projeto'], ['voltar', 'Voltar à versão anterior do site'], ['funcao', 'Não cria contas ou não reseta senhas'], ['diario', 'O Diário Oficial não atualizou'],
  ['backup', 'O backup parou'], ['espaco', 'O espaço está acabando'], ['tempo', 'A previsão do tempo sumiu'], ['ajustes', 'Mudar abas, horários, cor e campos'], ['tabelas', 'Atualizar INSS e IRRF'], ['modelos', 'Mudar o texto de um documento'], ['pessoas', 'Pessoas, senhas e equipes'], ['ajuda', 'Quando chamar alguém que programa']];
const Manual = () => html`<section class="panel"><div class="vs-cab"><div><h2>Manual do dono</h2>
    <p class="note">Passo a passo, com imagens. <b>Baixe o PDF e guarde no computador:</b> se o site sair do ar, o manual daqui também sai.</p></div>
    <div class="vs-linha"><a class="vs-btn" href="/manual/" target="_blank" rel="noopener">Abrir o manual</a><a class="vs-btn vs-btn-forte" href="/manual/manual-do-dono.pdf" download="Manual do dono - Fiscaliza.pdf"><${IconeBaixar} />Baixar em PDF</a></div></div>
  <ul class="vs-mn-cap">${CAPITULOS.map(([k, t]) => html`<li><a href=${'/manual/#' + k} target="_blank" rel="noopener">${t}</a></li>`)}</ul></section>`;

export function Manutencao() {
  const ler = () => { const p = location.hash.split('/')[2]; return PARTES.some(([k]) => k === p) ? p : 'ajustes'; };
  const [parte, set] = useState(ler());
  useEffect(() => { const f = () => set(ler()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return html`<div class="vs-mn">
    <nav class="vs-mn-partes" aria-label="Partes da Manutenção">${PARTES.map(([k, t]) => html`<a href=${'#/manutencao/' + k} class=${k === parte ? 'ativo' : ''} aria-current=${k === parte ? 'page' : null}>${t}</a>`)}</nav>
    ${parte === 'ajustes' ? html`<div class="vs-mn-ajustes"><${AjusteAbas} /><div><${AjusteAgenda} /><${AjusteCor} /><${AjusteTipos} /></div><${AjusteCampos} /></div>`
      : parte === 'tabelas' ? html`<${Tabelas} />` : parte === 'saude' ? html`<${Saude} />` : parte === 'organizacao' ? html`<${Organizacao} />` : html`<${Manual} />`}
  </div>`;
}
