/* Aba Retornos: a planilha de controle, com a Situação calculada todo dia. A linha fica vermelha só quando atrasa. */
import { html, useState, S, q, carregarBase, tentar, confirmar, useLeitura, adiantarLeitura, Autor, Janela, Campo, SeletorEquipe, Etiqueta, equipe, veTudo, equipesGravaveis,
  hojeISO, somaDias, dataBR, nomePessoa, CampoEndereco, LinkMapa, BotoesEquipe, CampoData, pessoasVisiveis, nomeAVista, useSalvar, BotaoSalvar, Falha, qtd, Ajuda, useAlvo, linkDoRegistro } from './base.js?v=4dce7c72';
import { Icone } from './icones.js?v=43575855';
import { NovaMensagem } from './mensagens.js?v=dd075a9e';
import { CampoEmpresa, EmpresaDoRetorno } from './empresas-dados.js?v=90a651d8';
import { Ordem } from './ordenar.js?v=1ef02d99';
import { enderecoDe, extrasDaEmpresa } from './empresas-regras.js?v=f8c70863';
import { camposExtras, CamposExtras } from './ajustes.js?v=d2b32751';
import { textoDosCampos } from './ajustes-regras.js?v=e35f7f6d';
import { situacao, ordenarRetornos, lerPlanilha, VISTORIA_MIN } from './regras.js?v=4475add1';

/* Observação da tabela, com os campos extras na frente; e o texto em que a busca procura. */
const comExtras = (r) => [textoDosCampos(camposExtras('retornos'), r.extras), r.observacao].filter(Boolean).join(' · ');
const textoBusca = (r) => [r.estabelecimento, r.endereco, comExtras(r)].join(' ');
const mudou = () => dispatchEvent(new Event('vs-retornos-mudou'));

/* Apaga um retorno, depois de confirmar. Devolve true quando apagou. */
async function apagarRetorno(r) {
  if (!(await confirmar('Apagar o retorno de "' + r.estabelecimento + '"? Ele some para todos; o Administrador ainda pode restaurar.', { ok: 'Apagar', danger: true }))) return false;
  await tentar(() => q(S.sb.from('retornos').delete().eq('id', r.id)), 'Retorno apagado.'); mudou(); return true;
}
/* Conteúdo de uma célula em até 2 linhas, para todas as linhas da tabela terem a mesma altura; parar o mouse mostra o texto inteiro. */
const Cel = ({ t, children }) => html`<div class="vs-ret-cel" title=${t || null}>${children ?? t}</div>`;

/* O nome abre a ficha da empresa (o resto da linha abre o retorno). */
const NomeEmpresa = ({ r, onVer }) => html`<${Cel} t=${r.estabelecimento}><button type="button" class="vs-ret-nome" title="Ver as informações da empresa" onClick=${() => onVer(r)}>${r.estabelecimento}</button><//>`;
const ligarEmpresa = (r) => async (cnpj) => { if (!(await nomeAVista(r.equipe_id))) return; await q(S.sb.from('retornos').update({ cnpj }).eq('id', r.id)); mudou(); };

/* X pequeno para apagar a linha: aparece ao passar o mouse nela; no celular, que não tem mouse, fica sempre visível. */
const BotaoX = ({ rotulo, onClick }) => html`<button type="button" class="vs-ret-x" title=${rotulo} aria-label=${rotulo} onClick=${onClick}>✕</button>`;

function Fiscais({ equipeId, valor, onTroca }) {
  const lista = pessoasVisiveis().filter((p) => p.ativo && p.nivel !== 'pendente' && (!equipeId || p.equipe_id === equipeId || p.nivel !== 'fiscal'));
  return html`<select value=${valor || ''} onChange=${(e) => onTroca(e.target.value || null)}>
    <option value="">— ninguém —</option>${lista.map((p) => html`<option value=${p.id}>${p.nome || p.email}</option>`)}</select>`;
}

function FormRetorno({ r, onFechar }) {
  const minhas = equipesGravaveis();
  const [f, set] = useState({
    estabelecimento: r.estabelecimento || '', endereco: r.endereco || '', data_vistoria: r.data_vistoria || hojeISO(), dias_retorno: r.dias_retorno ?? 30,
    observacao: r.observacao || '', extras: r.extras || {}, cnpj: r.cnpj || null, equipe_id: r.equipe_id || S.perfil?.equipe_id || minhas[0]?.id || '', fiscal_id: r.id ? r.fiscal_id : (r.fiscal_id ?? S.user.id),
  });
  const retorno = f.data_vistoria && f.dias_retorno !== '' ? somaDias(f.data_vistoria, Number(f.dias_retorno) + (r.id && r.dias_extra != null ? r.dias_extra : S.diasExtra)) : '';
  const [salvar, salvando] = useSalvar(async () => {
    if (f.data_vistoria > hojeISO() && f.data_vistoria !== r.data_vistoria && !(await confirmar('A vistoria está com a data de ' + dataBR(f.data_vistoria) + ', que ainda não chegou. Salvar assim mesmo?', { ok: 'Salvar' }))) return;
    if (!(await nomeAVista(f.equipe_id, ...(r.id ? [r.equipe_id] : [])))) return;
    const d = { ...f, estabelecimento: f.estabelecimento.trim(), endereco: f.endereco.trim(), dias_retorno: Number(f.dias_retorno) };
    if (!camposExtras('retornos').length) delete d.extras;
    if (r.anterior_id && !r.id) d.anterior_id = r.anterior_id;
    await tentar(() => q(r.id ? S.sb.from('retornos').update(d).eq('id', r.id) : S.sb.from('retornos').insert(d)), 'Retorno salvo.');
    mudou(); onFechar();
  });
  const apagar = async () => { if (await apagarRetorno(r)) onFechar(); };
  const [avisar, setAvisar] = useState(false);
  return html`<${Janela} titulo=${r.id ? 'Retorno' : 'Novo retorno'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${CampoEmpresa} rotulo="Estabelecimento" dica="Clique numa empresa sugerida para preencher o endereço." valor=${f.estabelecimento} cnpj=${f.cnpj} max=${200} onTroca=${(estabelecimento, cnpj) => set({ ...f, estabelecimento, cnpj })}
        onEscolher=${(x, estabelecimento) => set({ ...f, estabelecimento, cnpj: x.id, endereco: enderecoDe(x.item) || f.endereco, extras: extrasDaEmpresa(x, camposExtras('retornos'), f.extras) })} />
      <${CampoEndereco} rotulo="Endereço" valor=${f.endereco} onTroca=${(v) => set({ ...f, endereco: v })} />
      <div class="vs-2c">
        <${Campo} rotulo="Data da vistoria"><${CampoData} required min=${VISTORIA_MIN} max=${somaDias(hojeISO(), 366)} valor=${f.data_vistoria} onTroca=${(v) => set({ ...f, data_vistoria: v })} /><//>
        <${Campo} rotulo="Dias para retorno" dica=${retorno ? 'Retorno em ' + dataBR(retorno) : ''}><input type="number" min="0" max="3650" required value=${f.dias_retorno} onInput=${(e) => set({ ...f, dias_retorno: e.target.value })} /><//>
        <${Campo} rotulo="Equipe">${veTudo() ? html`<${SeletorEquipe} valor=${f.equipe_id} onTroca=${(v) => set({ ...f, equipe_id: v })} />` : html`<div><${Etiqueta} equipeId=${f.equipe_id} /></div>`}<//>
        <${Campo} rotulo="Fiscal responsável"><${Fiscais} equipeId=${f.equipe_id} valor=${f.fiscal_id} onTroca=${(v) => set({ ...f, fiscal_id: v })} /><//>
      </div>
      <${CamposExtras} tabela="retornos" valor=${f.extras} onTroca=${(v) => set({ ...f, extras: v })} />
      <${Campo} rotulo="Observação"><textarea rows="3" maxlength="2000" value=${f.observacao} onInput=${(e) => set({ ...f, observacao: e.target.value })}></textarea><//>
      ${r.id ? html`<p class="note"><${Autor} r=${r} /></p>` : ''}
      <div class="vs-acoes">${r.id ? html`<button type="button" class="danger-btn esq" onClick=${apagar}>Apagar</button><button type="button" onClick=${() => setAvisar(true)}><${Icone} n="mensagem" />Enviar mensagem</button>` : ''}
        <button type="button" onClick=${onFechar}>Cancelar</button><${BotaoSalvar} salvando=${salvando} disabled=${!minhas.length} /></div>
    </form>
  <//>${avisar ? html`<${NovaMensagem} assunto=${`${r.estabelecimento}, retorno em ${dataBR(r.data_retorno)}`} anexo=${{ link: linkDoRegistro('retornos', r.id), nome: 'o retorno', equipes: [r.equipe_id] }} onFechar=${() => setAvisar(false)} />` : ''}`;
}

function Concluir({ r, onFechar }) {
  const [data, setData] = useState(hojeISO()), [novo, setNovo] = useState(false), [dias, setDias] = useState(30), [obs, setObs] = useState('');
  const hoje = hojeISO(), semRede = window.VS_OFFLINE?.noApp && !window.VS_OFFLINE.rede();
  const [salvar, salvando] = useSalvar(async () => {
    if (!(await nomeAVista(r.equipe_id))) return;
    await tentar(async () => {
      // Uma função do banco conclui e lança o novo prazo de uma vez: ou grava os dois, ou nenhum.
      if (!semRede) return q(S.sb.rpc('concluir_retorno', { p_id: r.id, p_data: data, p_dias: novo ? Number(dias) : null, p_observacao: obs.trim() }));
      // Sem internet, no aplicativo: as duas entram na fila do aparelho e saem na ordem.
      await q(S.sb.from('retornos').update({ concluido_em: data }).eq('id', r.id));
      if (novo) await q(S.sb.from('retornos').insert({ estabelecimento: r.estabelecimento, endereco: r.endereco, cnpj: r.cnpj || null, data_vistoria: data, dias_retorno: Number(dias),
        observacao: obs.trim(), equipe_id: r.equipe_id, fiscal_id: r.fiscal_id, anterior_id: r.id, ...(camposExtras('retornos').length ? { extras: r.extras || {} } : {}) }));
      return null;
    }, novo ? 'Retorno concluído e novo prazo lançado.' : 'Retorno concluído.');
    mudou(); onFechar();
  });
  return html`<${Janela} titulo=${'Concluir: ' + r.estabelecimento} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Retorno feito em"><${CampoData} required min=${r.data_vistoria <= hoje ? r.data_vistoria : VISTORIA_MIN} max=${hoje} valor=${data} onTroca=${setData} /><//>
      <label class="vs-linha" style="font-weight:600"><input type="checkbox" checked=${novo} onChange=${(e) => setNovo(e.target.checked)} /> Dar um novo prazo (cria outro retorno ligado a este)</label>
      ${novo ? html`<div class="vs-2c">
        <${Campo} rotulo="Novo prazo (dias)" dica=${'Retorno em ' + dataBR(somaDias(data, (Number(dias) || 0) + S.diasExtra))}><input type="number" min="0" max="3650" required value=${dias} onInput=${(e) => setDias(e.target.value)} /><//>
        <${Campo} rotulo="Observação do novo prazo"><input value=${obs} maxlength="2000" onInput=${(e) => setObs(e.target.value)} /><//></div>` : ''}
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><${BotaoSalvar} salvando=${salvando} fazendo="Concluindo…">Concluir<//></div>
    </form>
  <//>`;
}

function Importar({ onFechar }) {
  const minhas = equipesGravaveis();
  const [txt, setTxt] = useState(''), [eq, setEq] = useState(S.perfil?.equipe_id || minhas[0]?.id || '');
  const lido = lerPlanilha(txt, S.diasExtra);
  const [importar, importando] = useSalvar(async () => {
    if (!(await nomeAVista(eq))) return;
    const linhas = lido.itens.map((i) => ({ ...i, equipe_id: eq, fiscal_id: S.user.id }));
    await tentar(() => q(S.sb.from('retornos').insert(linhas)), qtd(linhas.length, 'retorno importado.', 'retornos importados.'));
    mudou(); onFechar();
  });
  return html`<${Janela} larga titulo="Importar da planilha" onFechar=${onFechar}>
    <div class="vs-form">
      <p class="note">No Google Planilhas, selecione as linhas (pode incluir a linha do título), aperte Ctrl+C e cole aqui com Ctrl+V.
        Colunas esperadas, nesta ordem: Estabelecimento, Endereço, Data vistoria, Dias para retorno, Data retorno, Status, Dias em atraso, Observação.
        Status e Dias em atraso são recalculados pelo app.</p>
      <textarea rows="10" placeholder="Cole aqui…" value=${txt} onInput=${(e) => setTxt(e.target.value)}></textarea>
      <div class="vs-linha"><span>Equipe dos retornos:</span>${veTudo() ? html`<${SeletorEquipe} aria="Equipe dos retornos" valor=${eq} onTroca=${setEq} />` : html`<${Etiqueta} equipeId=${eq} />`}</div>
      ${txt.trim() ? html`<p class=${lido.itens.length ? 'green' : 'red'}>${qtd(lido.itens.length, 'linha pronta', 'linhas prontas')} para importar${lido.ignoradas ? `. ${qtd(lido.ignoradas, 'linha vai', 'linhas vão')} ficar de fora` : ''}.</p>` : ''}
      ${lido.motivos.length ? html`<ul class="note vs-imp-fora">${lido.motivos.slice(0, 20).map((m) => html`<li>${m}</li>`)}${lido.motivos.length > 20 ? html`<li>e mais ${lido.motivos.length - 20}</li>` : ''}</ul>` : ''}
      ${lido.itens.length ? html`<div class="scroll" style="max-height:220px"><${Ordem} itens=${lido.itens} por=${[(i) => i.estabelecimento, (i) => i.data_vistoria, (i) => i.dias_retorno, (i) => i.observacao]}>${(ord, clicar) => html`<table class="vs-tab"><thead onClick=${clicar}><tr><th>Estabelecimento</th><th>Vistoria</th><th>Dias</th><th>Observação</th></tr></thead>
        <tbody>${ord.slice(0, 50).map((i) => html`<tr><td>${i.estabelecimento}</td><td>${dataBR(i.data_vistoria)}</td><td>${i.dias_retorno}</td><td>${i.observacao}</td></tr>`)}</tbody></table>`}<//></div>` : ''}
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary" disabled=${importando || !lido.itens.length || !eq} onClick=${importar}>${importando ? 'Importando…' : 'Importar'}</button></div>
    </div>
  <//>`;
}

/* Número somado na conta da data de retorno. Ao confirmar, vale para os retornos incluídos daqui em diante; os já incluídos não mudam. */
function DiasExtra() {
  const [v, setV] = useState(String(S.diasExtra)), [ocupado, setOcupado] = useState(false);
  const alterado = Number(v) !== S.diasExtra;
  const salvar = async (e) => {
    e.preventDefault();
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 30) { window.CA_TOAST?.('Use um número inteiro de 0 a 30.'); return; }
    if (!(await confirmar(`Usar vistoria + dias + ${n} nos próximos retornos? Os retornos já incluídos continuam com a data que têm.`, { ok: 'Confirmar' }))) return;
    setOcupado(true);
    try { await tentar(() => q(S.sb.from('configuracoes').update({ valor: n }).eq('chave', 'retorno_dias_extra')), `Próximos retornos: vistoria + dias + ${n}.`); await carregarBase(); }
    finally { setOcupado(false); }
  };
  return html`<form class="vs-linha vs-extra" onSubmit=${salvar}>
    <span>Data de retorno = vistoria + dias +</span>
    ${veTudo() ? html`<input type="number" min="0" max="30" step="1" aria-label="Dias somados à data de retorno" value=${v} onInput=${(e) => setV(e.target.value)} style="width:70px" />
      <button class="primary" disabled=${ocupado || !alterado}>Confirmar</button>` : html`<b>${S.diasExtra}</b>`}
    <small class="muted">Vale para os próximos retornos incluídos. Os que já estão na tabela não mudam.</small>
  </form>`;
}

const nomeEquipeFiscal = (r) => `${equipe(r.equipe_id)?.nome || ''} ${r.fiscal_id ? nomePessoa(r.fiscal_id) : ''}`.trim();
const ABERTOS = ['retornos', () => q(S.sb.from('retornos').select('*').is('concluido_em', null).order('data_retorno').limit(2000))];
const CONCLUIDOS = ['retornos-concluidos', () => q(S.sb.from('retornos').select('*').not('concluido_em', 'is', null).order('concluido_em', { ascending: false }).limit(3000))];
Retornos.adiantar = () => Promise.all([ABERTOS, CONCLUIDOS].map(adiantarLeitura));
/* Histórico: retornos já concluídos, no fim da aba. Dá para abrir, reabrir e excluir (um ou vários). */
function Historico({ eq, busca, onAbrir, onVer: setVer }) {
  const [sel, setSel] = useState(new Set()), [limite, setLimite] = useState(100);
  const { dados, erro, recarregar } = useLeitura(CONCLUIDOS, ['retornos']);
  const casa = (r) => !busca || textoBusca(r).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(busca);
  const lista = (dados || []).filter((r) => (!eq || r.equipe_id === eq) && casa(r));
  const marcar = (id, v) => { const n = new Set(sel); v ? n.add(id) : n.delete(id); setSel(n); };
  const todos = lista.length > 0 && lista.every((r) => sel.has(r.id));
  const apagar = async (ids) => {
    if (!ids.length) return;
    const nome = ids.length === 1 ? '"' + (lista.find((r) => r.id === ids[0])?.estabelecimento || '') + '"' : ids.length + ' retornos';
    if (!(await confirmar('Excluir ' + nome + ' do histórico? O Administrador ainda pode restaurar.', { ok: 'Excluir', danger: true }))) return;
    await tentar(async () => { for (let i = 0; i < ids.length; i += 100) await q(S.sb.from('retornos').delete().in('id', ids.slice(i, i + 100))); },
      ids.length === 1 ? 'Retorno excluído.' : ids.length + ' retornos excluídos.').catch(() => {});
    setSel(new Set()); mudou();
  };
  const reabrir = async (r) => { if (!(await nomeAVista(r.equipe_id))) return; await tentar(() => q(S.sb.from('retornos').update({ concluido_em: null }).eq('id', r.id)), 'Retorno reaberto.'); mudou(); };
  return html`<div class="panel vs-ret-hist">
    <div class="vs-cab"><div><h2>Histórico de retornos</h2><p class="note">Retornos já concluídos${dados ? ' · ' + lista.length : ''}. Clique numa linha para abrir.</p></div>
      ${sel.size ? html`<button type="button" class="danger-btn" onClick=${() => apagar([...sel])}>Excluir ${qtd(sel.size, 'selecionado', 'selecionados')}</button>` : ''}</div>
    ${erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : ''}
    <div class="scroll" style="max-height:none"><${Ordem} itens=${lista} por=${[null, (r) => r.estabelecimento, (r) => r.endereco, (r) => r.data_vistoria, (r) => r.data_retorno, (r) => r.concluido_em, nomeEquipeFiscal, comExtras, null]}>${(ord, clicar) => html`<table class=${'vs-tab vs-ret' + (sel.size ? ' com-marcados' : '')}>
      <thead onClick=${clicar}><tr><th class="sel"><input type="checkbox" title="Marcar todos" aria-label="Marcar todos" checked=${todos} onChange=${(e) => setSel(e.target.checked ? new Set(lista.map((r) => r.id)) : new Set())} /></th>
        <th class="esq">Estabelecimento</th><th class="esq">Endereço</th><th>Data vistoria</th><th>Data retorno</th><th>Concluído em</th><th>Equipe · Fiscal</th><th class="esq">Observação</th><th aria-label="Ações"></th></tr></thead>
      <tbody>
        ${!dados ? html`<tr><td colspan="9" class="vs-vazio">${erro ? 'A lista não pôde ser lida.' : 'Carregando…'}</td></tr>` : !lista.length ? html`<tr><td colspan="9" class="vs-vazio">Nenhum retorno concluído${busca ? ' com essa busca' : ''}.</td></tr>` : ''}
        ${ord.slice(0, limite).map((r) => html`<tr key=${r.id} class=${'feito clicavel' + (sel.has(r.id) ? ' marcado' : '')} onClick=${(e) => { if (!e.target.closest('a,button,input')) onAbrir(r); }}>
          <td class="sel"><input type="checkbox" aria-label=${'Marcar ' + r.estabelecimento} checked=${sel.has(r.id)} onChange=${(e) => marcar(r.id, e.target.checked)} /></td>
          <td class="est"><button type="button" class="vs-abrir" onClick=${() => onAbrir(r)} aria-label=${'Abrir o retorno de ' + r.estabelecimento}>Abrir</button><${NomeEmpresa} r=${r} onVer=${setVer} /></td><td class="end"><${Cel} t=${r.endereco}><${LinkMapa} endereco=${r.endereco} /><//></td>
          <td class="c">${dataBR(r.data_vistoria)}</td><td class="c">${dataBR(r.data_retorno)}</td><td class="c">${dataBR(r.concluido_em)}</td>
          <td class="eq" title=${equipe(r.equipe_id)?.nome}><${Etiqueta} equipeId=${r.equipe_id} />${r.fiscal_id ? html`<br /><small>${nomePessoa(r.fiscal_id)}</small>` : ''}</td>
          <td class="obs"><${Cel} t=${comExtras(r)} /></td>
          <td class="acoes"><button onClick=${() => reabrir(r)}>Reabrir</button> <${BotaoX} rotulo=${'Excluir do histórico ' + r.estabelecimento} onClick=${() => apagar([r.id])} /></td>
        </tr>`)}
      </tbody></table>`}<//></div>
    ${lista.length > limite ? html`<p><button type="button" onClick=${() => setLimite(limite + 300)}>Mostrar mais (${lista.length - limite} restantes)</button></p>` : ''}
  </div>`;
}

export function Retornos() {
  const hoje = hojeISO();
  const [busca, setBusca] = useState(''), [eq, setEq] = useState('');
  const [form, setForm] = useState(null), [concluir, setConcluir] = useState(null), [imp, setImp] = useState(false), [ver, setVer] = useState(null);
  useAlvo('retornos', 'retornos', setForm); // link vindo de uma mensagem
  const { dados, erro, recarregar } = useLeitura(ABERTOS, ['retornos']);
  const t = busca.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const casa = (r) => !t || textoBusca(r).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(t);
  const lista = ordenarRetornos((dados || []).filter((r) => (!eq || r.equipe_id === eq) && casa(r)), hoje);
  const num = (n) => (dados ? n : '–'); // sem ler a lista, traço: um zero pareceria que não há atraso
  const atrasados = lista.filter((r) => situacao(r, hoje).atraso).length;
  const semana = lista.filter((r) => { const s = situacao(r, hoje); return !s.feito && !s.atraso && s.dias >= -7; }).length;
  const estado = async (r, contato) => {
    if (!(await nomeAVista(r.equipe_id))) return;
    await tentar(() => q(S.sb.from('retornos').update({ em_contato: contato }).eq('id', r.id)), contato ? 'Marcado como Em contato.' : 'Voltou para Atrasado.'); mudou();
  };
  const reabrir = async (r) => { if (!(await nomeAVista(r.equipe_id))) return; await tentar(() => q(S.sb.from('retornos').update({ concluido_em: null }).eq('id', r.id)), 'Retorno reaberto.'); mudou(); };

  return html`<div>
    <div class="vs-kpis discreto">
      <div class=${'vs-kpi' + (atrasados ? ' ruim' : '')} title="Passaram da data de retorno"><strong>${num(atrasados)}</strong><b>Em atraso</b><small>· passaram da data</small></div>
      <div class="vs-kpi" title=${'Vencem até ' + dataBR(somaDias(hoje, 7))}><strong>${num(semana)}</strong><b>Próximos 7 dias</b><small>· até ${dataBR(somaDias(hoje, 7))}</small></div>
      <div class="vs-kpi"><strong>${num(lista.filter((r) => !r.concluido_em).length)}</strong><b>Abertos</b><small>· ${veTudo() ? 'todas as equipes' : 'da sua equipe'}</small></div>
    </div>
    <div class="panel">
      <div class="vs-cab">
        <div><h2>Controle de retornos <${Ajuda} sobre="os Retornos"><ul><li>A situação se atualiza sozinha todo dia.</li><li>A linha fica vermelha quando o retorno atrasa e amarela quando está "Em contato".</li><li>Clique no nome para ver a empresa e no resto da linha para abrir o retorno.</li></ul><//></h2></div>
        <div class="vs-linha vs-ret-barra">
          <input type="search" placeholder="Buscar estabelecimento, endereço…" value=${busca} onInput=${(e) => setBusca(e.target.value)} />
          <button onClick=${() => setImp(true)}>Importar planilha</button>
          <button class="primary" onClick=${() => setForm({})}>+ Novo retorno</button>
        </div>
      </div>
      ${veTudo() ? html`<${BotoesEquipe} valor=${eq} onTroca=${setEq} />` : ''}
      ${erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : ''}
      <div class="scroll" style="max-height:none"><${Ordem} itens=${lista} por=${[(r) => r.estabelecimento, (r) => r.endereco, (r) => r.data_vistoria, (r) => r.dias_retorno, (r) => r.data_retorno, (r) => { const s = situacao(r, hoje); return s.feito ? null : s.dias; }, nomeEquipeFiscal, comExtras, null]}>${(ord, clicar) => html`<table class="vs-tab vs-ret">
        <thead onClick=${clicar}><tr><th class="esq">Estabelecimento</th><th class="esq">Endereço</th><th>Data vistoria</th><th>Dias p/ retorno</th><th>Data retorno</th><th>Situação</th><th>Equipe · Fiscal</th><th class="esq">Observação</th><th aria-label="Ações"></th></tr></thead>
        <tbody>
          ${!dados ? html`<tr><td colspan="9" class="vs-vazio">${erro ? 'A lista não pôde ser lida.' : 'Carregando…'}</td></tr>` : !lista.length ? html`<tr><td colspan="9" class="vs-vazio">Nenhum retorno${busca ? ' com essa busca' : ''}.</td></tr>` : ''}
          ${ord.map((r) => { const s = situacao(r, hoje); return html`<tr key=${r.id} class=${(s.contato ? 'contato' : s.atraso ? 'atraso' : s.feito ? 'feito' : '') + ' clicavel'}
            onClick=${(e) => { if (!e.target.closest('a,button,select')) setForm(r); }} title="Clique para abrir">
            <td class="est"><button type="button" class="vs-abrir" onClick=${() => setForm(r)} aria-label=${'Abrir o retorno de ' + r.estabelecimento}>Abrir</button><div class=${r.anterior_id ? 'com-prazo' : ''}><${NomeEmpresa} r=${r} onVer=${setVer} />${r.anterior_id ? html`<small class="muted">novo prazo</small>` : ''}</div></td>
            <td class="end"><${Cel} t=${r.endereco}><${LinkMapa} endereco=${r.endereco} /><//></td><td class="c">${dataBR(r.data_vistoria)}</td><td class="c">${r.dias_retorno}</td><td class="c quando">${dataBR(r.data_retorno)}</td>
            <td class="sit">${s.atraso ? html`<select class="vs-estado" value=${r.em_contato ? 'contato' : 'atrasado'} onChange=${(e) => estado(r, e.target.value === 'contato')} title="Mudar a situação" aria-label=${'Situação de ' + r.estabelecimento}>
              <option value="atrasado">${'Atrasado há ' + s.dias + (s.dias === 1 ? ' dia' : ' dias')}</option><option value="contato">Em contato</option></select>` : s.texto}</td>
            <td class="eq" title=${equipe(r.equipe_id)?.nome}><${Etiqueta} equipeId=${r.equipe_id} />${r.fiscal_id ? html`<br /><small>${nomePessoa(r.fiscal_id)}</small>` : ''}</td>
            <td class="obs"><${Cel} t=${comExtras(r)} /></td>
            <td class="acoes">${s.feito ? html`<button onClick=${() => reabrir(r)}>Reabrir</button>` : html`<button onClick=${() => setConcluir(r)}>Concluir</button>`} <${BotaoX} rotulo=${'Apagar o retorno de ' + r.estabelecimento} onClick=${() => apagarRetorno(r).catch(() => {})} /></td>
          </tr>`; })}
        </tbody></table>`}<//></div>
      <${DiasExtra} />
    </div>
    <${Historico} eq=${eq} busca=${t} onAbrir=${setForm} onVer=${setVer} />
    ${form ? html`<${FormRetorno} r=${form} onFechar=${() => setForm(null)} />` : ''}
    ${ver ? html`<${EmpresaDoRetorno} retorno=${ver} onLigar=${ligarEmpresa(ver)} onFechar=${() => setVer(null)} />` : ''}
    ${concluir ? html`<${Concluir} r=${concluir} onFechar=${() => setConcluir(null)} />` : ''}
    ${imp ? html`<${Importar} onFechar=${() => setImp(false)} />` : ''}
  </div>`;
}
