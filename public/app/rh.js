/* Aba Documentos RH: a pessoa escolhe o documento, confere os campos (já preenchidos com os dados dela) e baixa o PDF pronto.
   Os dados pessoais (CPF, endereço, cargo…) ficam na tabela dados_pessoais, que só a própria pessoa vê.
   O que a pessoa escrever num documento e ainda não estava nos dados dela é guardado para os próximos. */
import { html, useState, useEffect, S, q, tentar, Campo, hojeISO, useDados, toast, msgErro } from './base.js?v=5';
import { MODELOS, CAMPOS_PERFIL, valoresIniciais, partes } from './rh-modelos.js?v=2';
import { IMAGENS, baixarPDF } from './rh-pdf.js?v=1';

const mascaraCPF = (v) => v.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
const mascaraTel = (v) => { const d = v.replace(/\D/g, '').slice(0, 11); return d.length <= 2 ? d : d.length <= 6 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d.length <= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; };
const mascara = (k, v) => (k === 'cpf' ? mascaraCPF(v) : k === 'telefone' ? mascaraTel(v) : v);
const tipoInput = (c) => (c.tipo === 'data' ? 'date' : c.tipo === 'hora' ? 'time' : c.tipo === 'numero' ? 'number' : 'text');

function useMeusDados() {
  return useDados(async () => {
    const r = await q(S.sb.from('dados_pessoais').select('dados').eq('id', S.user.id).maybeSingle());
    return { nome_completo: S.perfil?.nome || '', ...(r?.dados || {}) };
  }, []);
}
async function guardarDados(novos) {
  const limpo = Object.fromEntries(Object.entries(novos).map(([k, v]) => [k, String(v ?? '').trim().slice(0, 200)]).filter(([, v]) => v));
  const { error } = await S.sb.from('dados_pessoais').upsert({ id: S.user.id, dados: limpo });
  if (error) throw error;
}

function MeusDados({ dados, onSalvo }) {
  const [f, set] = useState(dados);
  useEffect(() => set(dados), [dados]);
  const salvar = async (e) => { e.preventDefault(); await tentar(() => guardarDados(f), 'Seus dados foram salvos.'); onSalvo?.(); };
  return html`<form class="vs-form" onSubmit=${salvar}>
    <div class="vs-3c">
      ${CAMPOS_PERFIL.map(([k, rotulo, tipo]) => html`<${Campo} rotulo=${rotulo}>${Array.isArray(tipo)
        ? html`<select value=${f[k] || ''} onChange=${(e) => set({ ...f, [k]: e.target.value })}><option value="">—</option>${tipo.map((o) => html`<option value=${o} selected=${f[k] === o}>${o}</option>`)}</select>`
        : html`<input type=${tipo || 'text'} value=${f[k] || ''} maxlength="200" onInput=${(e) => set({ ...f, [k]: mascara(k, e.target.value) })} />`}<//>`)}
    </div>
    <div class="vs-acoes"><button class="primary">Salvar meus dados</button></div>
  </form>`;
}

/* Tabela editável (horas extras, dias de folga, horários). */
function Linhas({ campo, valor, onTroca }) {
  const vazia = () => Object.fromEntries(campo.colunas.map((c) => [c.k, c.padrao || '']));
  const mudar = (i, k, x) => onTroca(valor.map((l, j) => (j === i ? { ...l, [k]: x } : l)));
  return html`<div class="vs-campo"><span>${campo.rotulo}</span>
    <div class="vs-rh-linhas">
      ${valor.map((l, i) => html`<div class="vs-rh-linha">
        ${campo.colunas.map((c) => html`<label class="vs-campo"><small>${c.rotulo}</small>${c.opcoes
          ? html`<select value=${l[c.k] || ''} onChange=${(e) => mudar(i, c.k, e.target.value)}>${c.opcoes.map((o) => html`<option value=${o} selected=${l[c.k] === o}>${o}</option>`)}</select>`
          : html`<input type=${tipoInput(c)} value=${l[c.k] || ''} placeholder=${c.dica || ''} onInput=${(e) => mudar(i, c.k, e.target.value)} />`}</label>`)}
        <button type="button" class="link-btn danger-btn" title="Tirar esta linha" disabled=${valor.length < 2} onClick=${() => onTroca(valor.filter((_, j) => j !== i))}>✕</button>
      </div>`)}
      <button type="button" class="vs-rh-mais" onClick=${() => onTroca([...valor, vazia()])}>+ Mais uma linha</button>
    </div></div>`;
}

/* Prévia na tela, com os mesmos blocos do PDF. */
const Rico = ({ texto }) => partes(texto).map((p) => (p.negrito ? html`<b>${p.texto}</b>` : p.texto));
function Previa({ modelo, blocos }) {
  const img = IMAGENS[modelo.cabecalho] || IMAGENS.saude;
  return html`<div class="vs-doc-folha" aria-label="Prévia do documento">
    ${img.topo ? html`<img class=${'vs-doc-topo ' + modelo.cabecalho} src=${img.topo} alt="" />` : ''}
    ${blocos.map((b) => {
      if (b.t === 'espaco') return html`<div style=${'height:' + b.h + 'px'}></div>`;
      if (b.t === 'esq') return html`<div class="vs-doc-esq">${b.linhas.map((l) => html`<div><${Rico} texto=${l} /></div>`)}</div>`;
      if (b.t === 'titulo') return html`<h3 class=${'vs-doc-tit' + (b.centro ? ' centro' : '') + (b.sublinhado ? ' sub' : '')}>${b.texto}</h3>`;
      if (b.t === 'p') return html`<p class=${(b.recuo ? 'recuo ' : '') + (b.italico ? 'ital' : '')}><${Rico} texto=${b.texto} /></p>`;
      if (b.t === 'direita') return html`<p style="text-align:right">${b.texto}</p>`;
      if (b.t === 'opcoes') return html`<p style="text-align:center;white-space:pre">${b.texto}</p>`;
      if (b.t === 'nota') return html`<p class="vs-doc-nota">${b.texto}</p>`;
      if (b.t === 'assinatura') return html`<div class="vs-doc-ass"><span></span>${b.texto}</div>`;
      if (b.t === 'tabela') return html`<table class="vs-doc-tab"><thead><tr>${b.colunas.map((c) => html`<th>${c}</th>`)}</tr></thead>
        <tbody>${b.linhas.map((l) => html`<tr>${l.map((c) => html`<td>${c}</td>`)}</tr>`)}</tbody></table>`;
      return null;
    })}
    ${img.rodape ? html`<img class="vs-doc-rodape" src=${img.rodape} alt="" />` : ''}
  </div>`;
}

function Documento({ modelo, dados, onVoltar, onDadosMudaram }) {
  const [v, set] = useState(() => valoresIniciais(modelo, dados, hojeISO()));
  const [ocupado, setOcupado] = useState(false);
  const blocos = modelo.montar(v);
  const campos = modelo.campos.filter((c) => !c.se || c.se(v));
  const gerar = async () => {
    setOcupado(true);
    try {
      const nome = (modelo.nome + ' - ' + (v.nome_completo || 'documento')).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w -]+/g, '').replace(/\s+/g, ' ').trim() + '.pdf';
      await baixarPDF(modelo, blocos, nome);
      // Guarda nos dados da pessoa o que foi escrito e ainda não estava lá (CPF, cargo, telefone…).
      const novos = {};
      for (const c of modelo.campos) if (c.perfil && String(v[c.k] || '').trim() && !String(dados[c.k] || '').trim()) novos[c.k] = v[c.k];
      if (Object.keys(novos).length) { await guardarDados({ ...dados, ...novos }); onDadosMudaram?.(); toast('PDF gerado. Os dados novos foram guardados para os próximos documentos.'); }
      else toast('PDF gerado.');
    } catch (e) { toast(msgErro(e)); } finally { setOcupado(false); }
  };
  return html`<div class="vs-grade vs-rh-doc">
    <div class="panel">
      <div class="vs-cab"><h2>${modelo.icone} ${modelo.nome}</h2><button class="link-btn" onClick=${onVoltar}>← Outros documentos</button></div>
      <p class="note">Os campos com 👤 vêm dos seus dados. Confira, complete e clique em Gerar PDF.</p>
      <div class="vs-form">
        ${campos.map((c) => c.tipo === 'linhas' ? html`<${Linhas} campo=${c} valor=${v[c.k]} onTroca=${(x) => set({ ...v, [c.k]: x })} />`
          : html`<${Campo} rotulo=${(c.perfil ? '👤 ' : '') + c.rotulo} dica=${c.dica}>${c.opcoes
            ? html`<select value=${v[c.k] || ''} onChange=${(e) => set({ ...v, [c.k]: e.target.value })}>${c.opcoes.map((o) => html`<option value=${o} selected=${v[c.k] === o}>${o}</option>`)}</select>`
            : html`<input type=${tipoInput(c)} min=${c.tipo === 'numero' ? 1 : undefined} value=${v[c.k] || ''} onInput=${(e) => set({ ...v, [c.k]: mascara(c.k, e.target.value) })} />`}<//>`)}
      </div>
      <div class="vs-acoes"><button class="primary" disabled=${ocupado} onClick=${gerar}>${ocupado ? 'Gerando…' : '📄 Gerar PDF'}</button></div>
    </div>
    <${Previa} modelo=${modelo} blocos=${blocos} />
  </div>`;
}

export function DocumentosRH() {
  const { dados, recarregar } = useMeusDados();
  const [modelo, setModelo] = useState(null), [editar, setEditar] = useState(false);
  if (!dados) return html`<div class="panel"><p class="vs-vazio">Carregando…</p></div>`;
  if (modelo) return html`<${Documento} modelo=${modelo} dados=${dados} onVoltar=${() => setModelo(null)} onDadosMudaram=${recarregar} />`;
  const faltam = CAMPOS_PERFIL.filter(([k]) => !dados[k]).length;
  return html`<div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Documentos RH</h2><p class="note">Escolha o documento. O app preenche com os seus dados e gera o PDF com o cabeçalho oficial, pronto para assinar.</p></div></div>
      <div class="vs-rh-lista">${MODELOS.map((m) => html`<button type="button" class="vs-rh-card" onClick=${() => setModelo(m)}>
        <span class="vs-rh-ic">${m.icone}</span><b>${m.nome}</b><small class="muted">${m.descricao}</small></button>`)}</div>
    </div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Meus dados para documentos</h2>
        <p class="note">🔒 Só você vê estes dados. ${faltam ? faltam + ' campo(s) em branco.' : 'Tudo preenchido.'} O que você escrever num documento também fica guardado aqui.</p></div>
        <button onClick=${() => setEditar(!editar)}>${editar ? 'Fechar' : 'Preencher meus dados'}</button></div>
      ${editar ? html`<${MeusDados} dados=${dados} onSalvo=${() => { recarregar(); setEditar(false); }} />` : ''}
    </div>
  </div>`;
}
