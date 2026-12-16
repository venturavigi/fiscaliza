/* Aba Visão geral: informes gerais, o resumo do dia e os post-its (meus e da equipe). */
import { html, useState, S, q, tentar, confirmar, useDados, Autor, Janela, Campo, Etiqueta, equipesGravaveis, souAutor, podeModerar,
  hojeISO, dataBR, nomePessoa, nomeEquipe } from './base.js?v=3';

const CORES = { amarelo: '#fde68a', verde: '#bbf7d0', azul: '#bfdbfe', rosa: '#fbcfe8', laranja: '#fed7aa' };
const podeMexer = (r) => souAutor(r) || podeModerar();

function Informes() {
  const [texto, setTexto] = useState(''), [editando, setEditando] = useState(null);
  const { dados } = useDados(() => q(S.sb.from('informes').select('*').order('criado_em', { ascending: false }).limit(40)), ['informes']);
  const publicar = async (e) => {
    e.preventDefault(); if (!texto.trim()) return;
    await tentar(() => q(S.sb.from('informes').insert({ texto: texto.trim() })), 'Informe publicado.'); setTexto('');
  };
  const salvar = async () => { await tentar(() => q(S.sb.from('informes').update({ texto: editando.texto.trim() }).eq('id', editando.id)), 'Informe salvo.'); setEditando(null); };
  const apagar = async (i) => { if (await confirmar('Apagar este informe?', { ok: 'Apagar', danger: true })) await tentar(() => q(S.sb.from('informes').delete().eq('id', i.id)), 'Informe apagado.'); };
  return html`<div class="panel vs-informes">
    <h2>Informes gerais</h2><p class="note">Qualquer pessoa da equipe pode postar. Todos veem. Avisos da coleta automática também aparecem aqui.</p>
    <form class="vs-form" onSubmit=${publicar} style="margin:10px 0 6px">
      <textarea rows="4" maxlength="4000" placeholder="Escreva um informe para todos…" value=${texto} onInput=${(e) => setTexto(e.target.value)}></textarea>
      <div class="vs-acoes"><button class="primary" disabled=${!texto.trim()}>Publicar</button></div>
    </form>
    <div class="vs-informes-lista">
    ${!dados ? html`<p class="vs-vazio">Carregando…</p>` : !dados.length ? html`<p class="vs-vazio">Nenhum informe ainda.</p>`
      : dados.map((i) => html`<div class="vs-informe">
        ${editando?.id === i.id ? html`<textarea rows="3" value=${editando.texto} onInput=${(e) => setEditando({ ...editando, texto: e.target.value })}></textarea>
          <div class="vs-acoes"><button onClick=${() => setEditando(null)}>Cancelar</button><button class="primary" onClick=${salvar}>Salvar</button></div>`
        : html`<p>${i.texto}</p>`}
        <div class="vs-linha"><${Autor} r=${i} />
          ${podeMexer(i) && editando?.id !== i.id ? html`<span style="margin-left:auto"><button class="link-btn" onClick=${() => setEditando({ id: i.id, texto: i.texto })}>Editar</button><button class="link-btn danger-btn" onClick=${() => apagar(i)}>Apagar</button></span>` : ''}</div>
      </div>`)}
    </div>
  </div>`;
}

function FormPostit({ postit, equipePadrao, onFechar }) {
  const minhas = equipesGravaveis();
  const [f, set] = useState({ texto: postit?.texto || '', cor: postit?.cor || 'amarelo', equipe_id: postit?.id ? postit.equipe_id : (equipePadrao ?? null) });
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

function Postit({ p, onEditar }) {
  const arquivar = async () => { if (await confirmar('Arquivar este post-it? Ele some da lista.', { ok: 'Arquivar' })) await tentar(() => q(S.sb.from('postits').update({ arquivado: true }).eq('id', p.id)), 'Post-it arquivado.'); };
  let h = 0; for (const c of p.id) h = (h * 31 + c.charCodeAt(0)) | 0;
  return html`<div class="vs-postit" style=${'--pc:' + CORES[p.cor] + ';--rot:' + ((h % 5) - 2) * 0.6 + 'deg'}>
    ${p.equipe_id ? html`<span class="vs-pi-eq">${nomeEquipe(p.equipe_id)}</span>` : ''}
    <p onClick=${() => onEditar(p)} style="cursor:pointer;padding-top:8px">${p.texto}</p>
    <div class="vs-pi-rod"><span>${nomePessoa(p.criado_por)}${p.atualizado_por && p.atualizado_por !== p.criado_por ? ' · mudado por ' + nomePessoa(p.atualizado_por) : ''}</span>
      <button onClick=${arquivar} title="Arquivar">✓</button></div>
  </div>`;
}

/* Post-its em duas colunas: os meus (só eu vejo) e os da equipe (todos da equipe veem). */
function Postits() {
  const [form, setForm] = useState(null), [filtro, setFiltro] = useState('');
  const { dados } = useDados(() => q(S.sb.from('postits').select('*').eq('arquivado', false).order('criado_em', { ascending: false })), ['postits']);
  const meus = (dados || []).filter((p) => !p.equipe_id && p.criado_por === S.user.id);
  const daEquipe = (dados || []).filter((p) => p.equipe_id && (!filtro || p.equipe_id === filtro));
  const equipesVistas = [...new Set((dados || []).map((p) => p.equipe_id).filter(Boolean))];
  const minhaEquipe = S.perfil?.equipe_id || equipesGravaveis()[0]?.id || null;
  const novo = (equipe) => html`<div class="vs-postit novo" role="button" tabindex="0" onClick=${() => setForm({ equipePadrao: equipe })}
    onKeyDown=${(e) => e.key === 'Enter' && setForm({ equipePadrao: equipe })}>+ Novo post-it</div>`;
  return html`<div class="vs-grade vs-2 vs-postits-col">
    <div class="panel">
      <h2>Meus post-its</h2><p class="note">Privados: só você vê. Clique num post-it para editar.</p>
      <div class="vs-postits">${novo(null)}${meus.map((p) => html`<${Postit} key=${p.id} p=${p} onEditar=${setForm} />`)}</div>
    </div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Post-its da equipe</h2><p class="note">${S.perfil?.equipe_id ? 'Compartilhados com a equipe ' + nomeEquipe(S.perfil.equipe_id) + '.' : 'Compartilhados com cada equipe.'}</p></div>
        ${equipesVistas.length > 1 ? html`<select value=${filtro} onChange=${(e) => setFiltro(e.target.value)} style="width:auto">
          <option value="">Todas as equipes</option>${equipesVistas.map((id) => html`<option value=${id}>${nomeEquipe(id)}</option>`)}</select>` : ''}</div>
      <div class="vs-postits">${minhaEquipe ? novo(minhaEquipe) : ''}${daEquipe.map((p) => html`<${Postit} key=${p.id} p=${p} onEditar=${setForm} />`)}</div>
    </div>
    ${form ? html`<${FormPostit} postit=${form.id ? form : null} equipePadrao=${form.equipePadrao} onFechar=${() => setForm(null)} />` : ''}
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
  return html`<div class="vs-grade vs-visao"><${Informes} /><${ResumoDia} /></div><${Postits} />`;
}
