/* Tela Meu perfil (#/perfil, no menu do nome, no topo): nome que aparece para a equipe, troca de senha e os dados pessoais,
   todos opcionais, usados para preencher os Documentos. Os dados pessoais ficam na tabela dados_pessoais, que só a própria
   pessoa vê. A data de nascimento também serve ao aviso de aniversário (perfis.aniversario, marcado em Configurações):
   no dia, o banco posta um informe com o dia e o mês (supabase/aniversarios.sql). */
import { html, useState, useEffect, S, q, tentar, Campo, useDados, carregarBase, NIVEIS, CampoData } from './base.js?v=33191a70';
import { CAMPOS_PERFIL } from './rh-modelos.js?v=89a37f26';

const mascaraCPF = (v) => v.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
const mascaraTel = (v) => { const d = v.replace(/\D/g, '').slice(0, 11); return d.length <= 2 ? d : d.length <= 6 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d.length <= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; };
const mascaraCEP = (v) => v.replace(/\D/g, '').slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');
export const mascara = (k, v) => (k === 'cpf' ? mascaraCPF(v) : k === 'telefone' ? mascaraTel(v) : k === 'cep' ? mascaraCEP(v) : v);

export function useMeusDados() {
  return useDados(async () => {
    const r = await q(S.sb.from('dados_pessoais').select('dados').eq('id', S.user.id).maybeSingle());
    return { nome_completo: S.perfil?.nome || '', ...(r?.dados || {}) };
  }, []);
}
export async function guardarDados(novos) {
  const limpo = Object.fromEntries(Object.entries(novos).map(([k, v]) => [k, String(v ?? '').trim().slice(0, 200)]).filter(([, v]) => v));
  const { error } = await S.sb.from('dados_pessoais').upsert({ id: S.user.id, dados: limpo });
  if (error) throw error;
}

const GRUPOS = [
  ['Identificação', ['nome_completo', 'cpf', 'rg', 'rg_orgao', 'nascimento', 'estado_civil', 'nacionalidade', 'naturalidade']],
  ['Endereço e contato', ['endereco', 'bairro', 'cidade', 'cep', 'telefone', 'email_pessoal']],
  ['Trabalho', ['matricula', 'cargo', 'lotacao', 'admissao', 'pis']],
];

export function MeusDados({ dados, onSalvo }) {
  const [f, set] = useState(dados);
  const [mexeu, setMexeu] = useState(false);
  useEffect(() => { set(dados); setMexeu(false); }, [dados]);
  const troca = (k, v) => { set({ ...f, [k]: v }); setMexeu(true); };
  const salvar = async (e) => { e.preventDefault(); await tentar(() => guardarDados(f), 'Seus dados foram salvos.'); setMexeu(false); onSalvo?.(); };
  const campo = ([k, rotulo, tipo]) => html`<${Campo} rotulo=${rotulo}>${Array.isArray(tipo)
    ? html`<select value=${f[k] || ''} onChange=${(e) => troca(k, e.target.value)}><option value="">—</option>${tipo.map((o) => html`<option value=${o} selected=${f[k] === o}>${o}</option>`)}</select>`
    : tipo === 'date' ? html`<${CampoData} valor=${f[k] || ''} aria=${rotulo} onTroca=${(v) => troca(k, v)} />`
    : html`<input type=${tipo || 'text'} value=${f[k] || ''} maxlength="200" onInput=${(e) => troca(k, mascara(k, e.target.value))} />`}<//>`;
  const usados = new Set(GRUPOS.flatMap(([, ks]) => ks));
  const grupos = [...GRUPOS, ['Outros', CAMPOS_PERFIL.map(([k]) => k).filter((k) => !usados.has(k))]].filter(([, ks]) => ks.length);
  return html`<form class="vs-form" onSubmit=${salvar}>
    ${grupos.map(([titulo, ks]) => html`<fieldset class="vs-perfil-grupo"><legend>${titulo}</legend>
      <div class="vs-3c">${ks.map((k) => CAMPOS_PERFIL.find((c) => c[0] === k)).filter(Boolean).map(campo)}</div></fieldset>`)}
    <div class="vs-acoes">${mexeu ? html`<span class="muted esq">Há mudanças ainda não salvas.</span>` : ''}<button class="primary">Salvar meus dados</button></div>
  </form>`;
}

function MinhaConta({ onTrocarSenha }) {
  const [nome, setNome] = useState(S.perfil?.nome || '');
  const salvar = async (e) => {
    e.preventDefault();
    await tentar(() => q(S.sb.from('perfis').update({ nome: nome.trim() }).eq('id', S.user.id)), 'Nome salvo.');
    await carregarBase();
  };
  const equipe = S.equipes.find((x) => x.id === S.perfil?.equipe_id)?.nome || 'nenhuma';
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Minha conta</h2>
      <p class="note">Usuário: <b>${S.perfil?.usuario || S.user?.email}</b> · Nível: <b>${NIVEIS[S.nivelReal] || ''}</b> · Equipe: <b>${equipe}</b></p></div>
      <button type="button" onClick=${onTrocarSenha}>Trocar minha senha</button></div>
    <form class="vs-form vs-perfil-nome" onSubmit=${salvar}>
      <${Campo} rotulo="Nome que aparece para a equipe"><input value=${nome} maxlength="80" required onInput=${(e) => setNome(e.target.value)} /><//>
      <button class="primary" disabled=${nome.trim() === (S.perfil?.nome || '')}>Salvar nome</button>
    </form>
  </div>`;
}

export function Perfil({ onTrocarSenha }) {
  const { dados, recarregar } = useMeusDados();
  const preenchidos = dados ? CAMPOS_PERFIL.filter(([k]) => dados[k]).length : 0;
  const aniv = S.perfil?.aniversario;
  return html`<div class="vs-perfil">
    <${MinhaConta} onTrocarSenha=${onTrocarSenha} />
    <div class="panel">
      <div class="vs-cab"><div><h2>Meus dados pessoais</h2>
        <p class="note">🔒 Só você vê estes dados. Preencher é opcional: o que estiver aqui entra sozinho nos Documentos, e o que ficar em branco você escreve na hora, no próprio documento. ${dados ? `${preenchidos} de ${CAMPOS_PERFIL.length} campos preenchidos.` : ''}</p>
        ${aniv ? html`<p class="note">🎂 O aviso de aniversário está ligado para você: no dia do seu aniversário aparece um informe para todos na Visão Geral (só o dia e o mês, nunca o ano). ${dados && !dados.nascimento ? html`<b>Preencha a data de nascimento para o aviso funcionar.</b>` : ''}</p>` : ''}</div></div>
      ${dados ? html`<${MeusDados} dados=${dados} onSalvo=${recarregar} />` : html`<p class="vs-vazio">Carregando…</p>`}
    </div>
  </div>`;
}
