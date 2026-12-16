/* Aba Visão geral: avisos com cor de importância, informes gerais, post-its e o resumo do dia. */
import { html, useState, S, q, tentar, confirmar, useDados, Autor, Janela, Campo, Etiqueta, equipesGravaveis, souAutor, podeModerar,
  hojeISO, dataBR, nomePessoa, nomeEquipe } from './base.js?v=1';

const IMP = {
  informativo: { nome: 'Informativo', cor: '#2563eb' },
  atencao: { nome: 'Atenção', cor: '#d97706' },
  urgente: { nome: 'Urgente', cor: '#dc2626' },
};
const CORES = { amarelo: '#fde68a', verde: '#bbf7d0', azul: '#bfdbfe', rosa: '#fbcfe8', laranja: '#fed7aa' };
const ORDEM_IMP = { urgente: 0, atencao: 1, informativo: 2 };
const podeMexer = (r) => souAutor(r) || podeModerar();

function FormAviso({ aviso, onFechar }) {
  const [f, set] = useState({ titulo: aviso?.titulo || '', texto: aviso?.texto || '', importancia: aviso?.importancia || 'informativo', validade: aviso?.validade || '' });
  const salvar = async (e) => {
    e.preventDefault();
    const dados = { titulo: f.titulo.trim(), texto: f.texto.trim(), importancia: f.importancia, validade: f.validade || null };
    await tentar(() => q(aviso ? S.sb.from('avisos').update(dados).eq('id', aviso.id) : S.sb.from('avisos').insert(dados)), aviso ? 'Aviso salvo.' : 'Aviso publicado.');
    onFechar();
  };
  return html`<${Janela} titulo=${aviso ? 'Editar aviso' : 'Novo aviso'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <${Campo} rotulo="Título"><input value=${f.titulo} maxlength="160" required onInput=${(e) => set({ ...f, titulo: e.target.value })} /><//>
      <${Campo} rotulo="Texto"><textarea rows="4" maxlength="4000" value=${f.texto} onInput=${(e) => set({ ...f, texto: e.target.value })}></textarea><//>
      <div class="vs-campo"><span>Importância</span><div class="vs-escolha">
        ${Object.entries(IMP).map(([k, v]) => html`<label style=${'color:' + v.cor}><input type="radio" name="imp" checked=${f.importancia === k} onChange=${() => set({ ...f, importancia: k })} /> ${v.nome}</label>`)}
      </div></div>
      <${Campo} rotulo="Mostrar até (opcional)" dica="Depois dessa data o aviso some da Visão geral."><input type="date" value=${f.validade} onInput=${(e) => set({ ...f, validade: e.target.value })} /><//>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">${aviso ? 'Salvar' : 'Publicar'}</button></div>
    </form>
  <//>`;
}

function Avisos() {
  const [form, setForm] = useState(null);
  const { dados } = useDados(async () => {
    const hoje = hojeISO();
    const r = await q(S.sb.from('avisos').select('*').or(`validade.is.null,validade.gte.${hoje}`).order('criado_em', { ascending: false }).limit(50));
    return r.sort((a, b) => ORDEM_IMP[a.importancia] - ORDEM_IMP[b.importancia]);
  }, ['avisos']);
  const apagar = async (a) => {
    if (!(await confirmar('Apagar o aviso "' + a.titulo + '"?', { ok: 'Apagar', danger: true }))) return;
    await tentar(() => q(S.sb.from('avisos').delete().eq('id', a.id)), 'Aviso apagado.');
  };
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Avisos</h2><p class="note">Vermelho: urgente · amarelo: atenção · azul: informativo.</p></div>
      <button class="primary" onClick=${() => setForm({})}>+ Novo aviso</button></div>
    ${!dados ? html`<p class="vs-vazio">Carregando…</p>` : !dados.length ? html`<p class="vs-vazio">Nenhum aviso no momento.</p>`
      : dados.map((a) => html`<div class="vs-aviso" style=${'--cor:' + IMP[a.importancia].cor}>
        <h4><span class="vs-imp">${IMP[a.importancia].nome}</span> ${a.titulo}</h4>
        ${a.texto ? html`<p>${a.texto}</p>` : ''}
        <div class="vs-linha"><${Autor} r=${a} />${a.validade ? html`<span class="vs-autor">· até ${dataBR(a.validade)}</span>` : ''}
          ${podeMexer(a) ? html`<span style="margin-left:auto"><button class="link-btn" onClick=${() => setForm(a)}>Editar</button><button class="link-btn danger-btn" onClick=${() => apagar(a)}>Apagar</button></span>` : ''}</div>
      </div>`)}
    ${form ? html`<${FormAviso} aviso=${form.id ? form : null} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

function Informes() {
  const [texto, setTexto] = useState(''), [editando, setEditando] = useState(null);
  const { dados } = useDados(() => q(S.sb.from('informes').select('*').order('criado_em', { ascending: false }).limit(40)), ['informes']);
  const publicar = async (e) => {
    e.preventDefault(); if (!texto.trim()) return;
    await tentar(() => q(S.sb.from('informes').insert({ texto: texto.trim() })), 'Informe publicado.'); setTexto('');
  };
  const salvar = async () => { await tentar(() => q(S.sb.from('informes').update({ texto: editando.texto.trim() }).eq('id', editando.id)), 'Informe salvo.'); setEditando(null); };
  const apagar = async (i) => { if (await confirmar('Apagar este informe?', { ok: 'Apagar', danger: true })) await tentar(() => q(S.sb.from('informes').delete().eq('id', i.id)), 'Informe apagado.'); };
  return html`<div class="panel">
    <h2>Informes gerais</h2><p class="note">Qualquer pessoa da equipe pode postar. Todos veem.</p>
    <form class="vs-form" onSubmit=${publicar} style="margin:10px 0 6px">
      <textarea rows="2" maxlength="4000" placeholder="Escreva um informe para todos…" value=${texto} onInput=${(e) => setTexto(e.target.value)}></textarea>
      <div class="vs-acoes"><button class="primary" disabled=${!texto.trim()}>Publicar</button></div>
    </form>
    ${!dados ? html`<p class="vs-vazio">Carregando…</p>` : !dados.length ? html`<p class="vs-vazio">Nenhum informe ainda.</p>`
      : dados.map((i) => html`<div class="vs-informe">
        ${editando?.id === i.id ? html`<textarea rows="3" value=${editando.texto} onInput=${(e) => setEditando({ ...editando, texto: e.target.value })}></textarea>
          <div class="vs-acoes"><button onClick=${() => setEditando(null)}>Cancelar</button><button class="primary" onClick=${salvar}>Salvar</button></div>`
        : html`<p>${i.texto}</p>`}
        <div class="vs-linha"><${Autor} r=${i} />
          ${podeMexer(i) && editando?.id !== i.id ? html`<span style="margin-left:auto"><button class="link-btn" onClick=${() => setEditando({ id: i.id, texto: i.texto })}>Editar</button><button class="link-btn danger-btn" onClick=${() => apagar(i)}>Apagar</button></span>` : ''}</div>
      </div>`)}
  </div>`;
}

function FormPostit({ postit, onFechar }) {
  const minhas = equipesGravaveis();
  const [f, set] = useState({ texto: postit?.texto || '', cor: postit?.cor || 'amarelo', equipe_id: postit ? postit.equipe_id : null });
  const salvar = async (e) => {
    e.preventDefault();
    const dados = { texto: f.texto.trim(), cor: f.cor, equipe_id: f.equipe_id || null };
    await tentar(() => q(postit ? S.sb.from('postits').update(dados).eq('id', postit.id) : S.sb.from('postits').insert(dados)), 'Post-it salvo.');
    onFechar();
  };
  return html`<${Janela} titulo=${postit ? 'Editar post-it' : 'Novo post-it'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar}>
      <textarea rows="5" maxlength="1000" required autofocus placeholder="Anotação…" value=${f.texto} onInput=${(e) => set({ ...f, texto: e.target.value })}
        style=${'background:' + CORES[f.cor] + ';color:#1f2937'}></textarea>
      <div class="vs-campo"><span>Cor</span><div class="vs-cores">
        ${Object.entries(CORES).map(([k, c]) => html`<label style=${'--pc:' + c} title=${k}><input type="radio" name="cor" checked=${f.cor === k} onChange=${() => set({ ...f, cor: k })} /></label>`)}
      </div></div>
      <div class="vs-campo"><span>Quem vê</span><div class="vs-escolha">
        <label><input type="radio" name="vis" checked=${!f.equipe_id} onChange=${() => set({ ...f, equipe_id: null })} /> Só eu</label>
        ${minhas.map((e) => html`<label><input type="radio" name="vis" checked=${f.equipe_id === e.id} onChange=${() => set({ ...f, equipe_id: e.id })} /> Equipe ${e.nome}</label>`)}
      </div></div>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">Salvar</button></div>
    </form>
  <//>`;
}

function Postits() {
  const [filtro, setFiltro] = useState('todos'), [form, setForm] = useState(null);
  const { dados } = useDados(() => q(S.sb.from('postits').select('*').eq('arquivado', false).order('criado_em', { ascending: false })), ['postits']);
  const lista = (dados || []).filter((p) => filtro === 'todos' || (filtro === 'meus' ? !p.equipe_id && p.criado_por === S.user.id : p.equipe_id === filtro));
  const equipesVistas = [...new Set((dados || []).map((p) => p.equipe_id).filter(Boolean))];
  const arquivar = async (p) => { if (await confirmar('Arquivar este post-it? Ele some da lista.', { ok: 'Arquivar' })) await tentar(() => q(S.sb.from('postits').update({ arquivado: true }).eq('id', p.id)), 'Post-it arquivado.'); };
  const rot = (id) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) | 0; return ((h % 5) - 2) * 0.6 + 'deg'; };
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Post-its</h2><p class="note">Só seus ou da equipe. Clique num post-it para editar.</p></div>
      <div class="vs-linha"><select value=${filtro} onChange=${(e) => setFiltro(e.target.value)}>
        <option value="todos">Todos que vejo</option><option value="meus">Só os meus (pessoais)</option>
        ${equipesVistas.map((id) => html`<option value=${id}>Equipe ${nomeEquipe(id)}</option>`)}
      </select></div></div>
    <div class="vs-postits">
      <div class="vs-postit novo" role="button" tabindex="0" onClick=${() => setForm({})} onKeyDown=${(e) => e.key === 'Enter' && setForm({})}>+ Novo post-it</div>
      ${lista.map((p) => html`<div class="vs-postit" style=${'--pc:' + CORES[p.cor] + ';--rot:' + rot(p.id)}>
        <span class="vs-pi-eq">${p.equipe_id ? nomeEquipe(p.equipe_id) : 'Só eu'}</span>
        <p onClick=${() => setForm(p)} style="cursor:pointer;padding-top:8px">${p.texto}</p>
        <div class="vs-pi-rod"><span>${nomePessoa(p.criado_por)}${p.atualizado_por && p.atualizado_por !== p.criado_por ? ' · mudado por ' + nomePessoa(p.atualizado_por) : ''}</span>
          <button onClick=${() => arquivar(p)} title="Arquivar">✓</button></div>
      </div>`)}
    </div>
    ${form ? html`<${FormPostit} postit=${form.id ? form : null} onFechar=${() => setForm(null)} />` : ''}
  </div>`;
}

function ResumoDia() {
  const hoje = hojeISO();
  const { dados } = useDados(async () => {
    const [ag, at] = await Promise.all([
      q(S.sb.from('agendamentos').select('*').eq('dia', hoje).order('hora')),
      q(S.sb.from('retornos').select('id,estabelecimento,data_retorno,equipe_id').is('concluido_em', null).lt('data_retorno', hoje).order('data_retorno').limit(8)),
    ]);
    return { ag, at };
  }, ['agendamentos', 'retornos']);
  return html`<div class="panel">
    <div class="vs-cab"><h2>Hoje, ${dataBR(hoje)}</h2><a href="#/agenda" class="link-btn">Abrir agenda</a></div>
    ${!dados ? html`<p class="vs-vazio">Carregando…</p>` : html`
      ${dados.ag.length ? dados.ag.map((a) => html`<div class="vs-dia"><b>${a.hora.slice(0, 5)}</b><span style="flex:1">${a.titulo}</span><${Etiqueta} equipeId=${a.equipe_id} /></div>`)
        : html`<p class="vs-vazio">Nada na agenda hoje.</p>`}
      <h3 style="margin-top:16px">Retornos em atraso</h3>
      ${dados.at.length ? dados.at.map((r) => html`<div class="vs-dia"><b class="red">${dataBR(r.data_retorno).slice(0, 5)}</b><span style="flex:1">${r.estabelecimento}</span><${Etiqueta} equipeId=${r.equipe_id} /></div>`)
        : html`<p class="vs-vazio">Nenhum retorno atrasado.</p>`}
      ${dados.at.length ? html`<p><a href="#/retornos" class="link-btn">Ver todos os retornos</a></p>` : ''}`}
  </div>`;
}

export function VisaoGeral() {
  return html`<div class="vs-grade vs-2"><div><${Avisos} /><${Informes} /></div><div><${ResumoDia} /></div></div><${Postits} />`;
}
