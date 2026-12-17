/* Aba Ruas (só Administrador): lista das ruas de Indaial guardadas no banco, usadas nas sugestões de endereço.
   A lista é sempre lida do banco. Buscar as ruas de novo no OpenStreetMap só acontece no botão "Atualizar o site", no topo. */
import { html, useState, S, useDados, carregarRuas, semAcento } from './base.js?v=5';

export function Ruas() {
  const { dados, erro } = useDados(() => carregarRuas(true), ['enderecos']);
  const [busca, setBusca] = useState(''), [limite, setLimite] = useState(200);
  const t = semAcento(busca.trim());
  const lista = (dados || []).filter((r) => !t || semAcento(r.logradouro + ' ' + (r.bairro || '')).includes(t));
  const bairros = new Set((dados || []).map((r) => r.bairro).filter(Boolean)).size;
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Ruas de Indaial</h2>
      <p class="note">${dados == null ? 'Carregando…' : dados.length ? `${dados.length} ruas guardadas no banco${bairros ? ', em ' + bairros + ' bairros' : ''}.` : 'Nenhuma rua guardada ainda.'}
        Elas aparecem como sugestão nos campos de endereço da Agenda e dos Retornos. Para buscar as ruas de novo (fonte: OpenStreetMap), clique em <b>Atualizar o site</b>, no canto superior direito.</p></div></div>
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    <div class="vs-ruas-busca"><input type="search" placeholder="Procurar rua ou bairro…" value=${busca} onInput=${(e) => { setBusca(e.target.value); setLimite(200); }} />
      ${dados ? html`<small class="muted">${lista.length} encontrada(s)</small>` : ''}</div>
    ${dados && !lista.length ? html`<p class="vs-vazio">${dados.length ? 'Nenhuma rua com esse nome.' : 'A lista está vazia. Clique em Atualizar o site para buscar as ruas.'}</p>` : ''}
    ${lista.length ? html`<table class="vs-tab"><thead><tr><th>Rua</th><th>Bairro</th></tr></thead>
      <tbody>${lista.slice(0, limite).map((r) => html`<tr><td>${r.logradouro}</td><td>${r.bairro || '—'}</td></tr>`)}</tbody></table>
      ${lista.length > limite ? html`<p><button type="button" onClick=${() => setLimite(limite + 500)}>Mostrar mais (${lista.length - limite} restantes)</button></p>` : ''}` : ''}
  </div>`;
}

export const ehAdministrador = () => S.perfil?.nivel === 'administrador';
