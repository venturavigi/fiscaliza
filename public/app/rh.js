/* Aba Documentos RH: a pessoa escolhe o documento, confere os campos (já preenchidos com os dados dela) e imprime ou salva em PDF.
   Os dados pessoais (CPF, RG, endereço, matrícula…) ficam na tabela dados_pessoais, que só a própria pessoa vê. */
import { html, useState, useEffect, S, q, tentar, Campo, dataBR, hojeISO, useDados } from './base.js?v=4';
import { MODELOS } from './rh-modelos.js?v=1';

/* Campos do perfil usados nos documentos. */
export const CAMPOS = [
  ['nome_completo', 'Nome completo'], ['cpf', 'CPF'], ['rg', 'RG'], ['rg_orgao', 'Órgão emissor do RG'], ['nascimento', 'Data de nascimento', 'date'],
  ['estado_civil', 'Estado civil', ['Solteiro(a)', 'Casado(a)', 'União estável', 'Divorciado(a)', 'Viúvo(a)']], ['nacionalidade', 'Nacionalidade'],
  ['naturalidade', 'Naturalidade (cidade/UF)'], ['endereco', 'Endereço (rua e número)'], ['bairro', 'Bairro'], ['cidade', 'Cidade/UF'], ['cep', 'CEP'],
  ['telefone', 'Telefone'], ['email_pessoal', 'E-mail pessoal'], ['matricula', 'Matrícula'], ['cargo', 'Cargo'], ['lotacao', 'Lotação / setor'],
  ['admissao', 'Data de admissão', 'date'], ['pis', 'PIS/PASEP'],
];
const ROTULO = Object.fromEntries(CAMPOS.map(([k, r]) => [k, r]));
const mascaraCPF = (v) => v.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');

function useMeusDados() {
  return useDados(async () => {
    const r = await q(S.sb.from('dados_pessoais').select('dados').eq('id', S.user.id).maybeSingle());
    return { nome_completo: S.perfil?.nome || '', nacionalidade: 'Brasileira', cidade: 'Indaial/SC', ...(r?.dados || {}) };
  }, []);
}

function MeusDados({ dados, onSalvo }) {
  const [f, set] = useState(dados);
  useEffect(() => set(dados), [dados]);
  const salvar = async (e) => {
    e.preventDefault();
    const limpo = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v ?? '').trim().slice(0, 200)]).filter(([, v]) => v));
    await tentar(() => q(S.sb.from('dados_pessoais').upsert({ id: S.user.id, dados: limpo })), 'Seus dados foram salvos.');
    onSalvo?.();
  };
  return html`<form class="vs-form" onSubmit=${salvar}>
    <div class="vs-3c">
      ${CAMPOS.map(([k, rotulo, tipo]) => html`<${Campo} rotulo=${rotulo}>${Array.isArray(tipo)
        ? html`<select value=${f[k] || ''} onChange=${(e) => set({ ...f, [k]: e.target.value })}><option value="">—</option>${tipo.map((o) => html`<option value=${o}>${o}</option>`)}</select>`
        : html`<input type=${tipo || 'text'} value=${f[k] || ''} maxlength="200"
            onInput=${(e) => set({ ...f, [k]: k === 'cpf' ? mascaraCPF(e.target.value) : e.target.value })} />`}<//>`)}
    </div>
    <div class="vs-acoes"><button class="primary">Salvar meus dados</button></div>
  </form>`;
}

/* Troca {{campo}} pelo valor; datas no formato brasileiro. */
export function preencher(texto, valores) {
  return String(texto).replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (_, k) => {
    const v = valores[k];
    if (!v) return '______________________';
    return /^\d{4}-\d{2}-\d{2}$/.test(v) ? dataBR(v) : v;
  });
}

function Documento({ modelo, dados, onVoltar }) {
  const inicial = { data_hoje: hojeISO(), ...dados };
  const [v, set] = useState(inicial);
  const campos = [...new Set([...String(modelo.texto).matchAll(/\{\{\s*([a-z_]+)\s*\}\}/g)].map((m) => m[1]))];
  const extras = modelo.campos || {};
  return html`<div class="vs-grade vs-rh-doc">
    <div class="panel">
      <div class="vs-cab"><h2>${modelo.nome}</h2><button class="link-btn" onClick=${onVoltar}>← Outros documentos</button></div>
      <p class="note">Os campos já vêm com os seus dados. Mudar aqui vale só para este documento.</p>
      <div class="vs-form">${campos.map((k) => html`<${Campo} rotulo=${extras[k]?.rotulo || ROTULO[k] || (k === 'data_hoje' ? 'Data do documento' : k)}>
        ${extras[k]?.opcoes ? html`<select value=${v[k] || ''} onChange=${(e) => set({ ...v, [k]: e.target.value })}><option value="">—</option>${extras[k].opcoes.map((o) => html`<option value=${o}>${o}</option>`)}</select>`
          : extras[k]?.longo ? html`<textarea rows="3" value=${v[k] || ''} onInput=${(e) => set({ ...v, [k]: e.target.value })}></textarea>`
          : html`<input type=${extras[k]?.tipo || (/data|nascimento|admissao|inicio|fim/.test(k) ? 'date' : 'text')} value=${v[k] || ''} onInput=${(e) => set({ ...v, [k]: e.target.value })} />`}<//>`)}</div>
      <div class="vs-acoes"><button class="primary" onClick=${() => window.print()}>🖨️ Imprimir ou salvar em PDF</button></div>
    </div>
    <div class="vs-doc-folha" aria-label="Prévia do documento">
      ${modelo.titulo ? html`<h2 class="vs-doc-titulo">${preencher(modelo.titulo, v)}</h2>` : ''}
      ${preencher(modelo.texto, v).split(/\n{2,}/).map((p) => html`<p>${p}</p>`)}
    </div>
  </div>`;
}

export function DocumentosRH() {
  const { dados, recarregar } = useMeusDados();
  const [modelo, setModelo] = useState(null), [editar, setEditar] = useState(false);
  if (!dados) return html`<div class="panel"><p class="vs-vazio">Carregando…</p></div>`;
  if (modelo) return html`<${Documento} modelo=${modelo} dados=${dados} onVoltar=${() => setModelo(null)} />`;
  const faltam = CAMPOS.filter(([k]) => !dados[k]).length;
  return html`<div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Documentos RH</h2><p class="note">Escolha o documento. O app preenche com os seus dados e você confere antes de imprimir.</p></div></div>
      ${MODELOS.length ? html`<div class="vs-rh-lista">${MODELOS.map((m) => html`<button type="button" class="vs-rh-card" onClick=${() => setModelo(m)}>
          <span class="vs-rh-ic">${m.icone || '📄'}</span><b>${m.nome}</b><small class="muted">${m.descricao || ''}</small></button>`)}</div>`
        : html`<p class="vs-vazio">Os modelos de documento ainda não foram cadastrados.</p>`}
    </div>
    <div class="panel">
      <div class="vs-cab"><div><h2>Meus dados para documentos</h2>
        <p class="note">🔒 Só você vê estes dados. ${faltam ? faltam + ' campo(s) em branco.' : 'Tudo preenchido.'}</p></div>
        <button onClick=${() => setEditar(!editar)}>${editar ? 'Fechar' : 'Preencher meus dados'}</button></div>
      ${editar ? html`<${MeusDados} dados=${dados} onSalvo=${() => { recarregar(); setEditar(false); }} />` : ''}
    </div>
  </div>`;
}
