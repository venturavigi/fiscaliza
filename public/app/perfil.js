/* Tela Meu perfil (#/perfil, no menu do nome, no topo): nome que aparece para a equipe, troca de senha e os dados pessoais,
   todos opcionais, usados para preencher os Documentos. Os dados pessoais ficam na tabela dados_pessoais, que só a própria
   pessoa vê. A data de nascimento também serve ao aviso de aniversário (perfis.aniversario, marcado em Configurações):
   no dia, o banco posta um informe com o dia e o mês (supabase/aniversarios.sql). */
import { Icone } from './icones.js?v=43575855';
import { html, useState, useEffect, S, q, tentar, Campo, useDados, useLeitura, adiantarLeitura, lembrar, carregarBase, NIVEIS, CampoData, useSalvar, useNaoSalvo, BotaoSalvar, Falha, confirmar, toast, msgErro } from './base.js?v=4dce7c72';
import { CAMPOS_PERFIL } from './rh-modelos.js?v=730e0829';

const mascaraCPF = (v) => v.replace(/\D/g, '').slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
const mascaraTel = (v) => { const d = v.replace(/\D/g, '').slice(0, 11); return d.length <= 2 ? d : d.length <= 6 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d.length <= 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`; };
const mascaraCEP = (v) => v.replace(/\D/g, '').slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');
export const mascara = (k, v) => (k === 'cpf' ? mascaraCPF(v) : k === 'telefone' ? mascaraTel(v) : k === 'cep' ? mascaraCEP(v) : v);

const comNome = (dados) => ({ nome_completo: S.perfil?.nome || '', ...(dados || {}) });
const MEUS_DADOS = ['meus-dados', async () => comNome((await q(S.sb.from('dados_pessoais').select('dados').eq('id', S.user.id).maybeSingle()))?.dados)];
export const adiantarMeusDados = () => adiantarLeitura(MEUS_DADOS);
export function useMeusDados() {
  return useLeitura(MEUS_DADOS, []);
}
export async function guardarDados(novos) {
  const limpo = Object.fromEntries(Object.entries(novos).map(([k, v]) => [k, String(v ?? '').trim().slice(0, 200)]).filter(([, v]) => v));
  const { error } = await S.sb.from('dados_pessoais').upsert({ id: S.user.id, dados: limpo });
  if (error) throw error;
  lembrar(MEUS_DADOS[0], comNome(limpo));
}

const GRUPOS = [
  ['Identificação', ['nome_completo', 'cpf', 'rg', 'rg_orgao', 'nascimento', 'estado_civil', 'nacionalidade', 'naturalidade']],
  ['Endereço e contato', ['endereco', 'bairro', 'cidade', 'cep', 'telefone', 'email_pessoal']],
  ['Trabalho', ['matricula', 'cargo', 'lotacao', 'admissao', 'pis']],
];

export function MeusDados({ dados, onSalvo }) {
  const [f, set] = useState(dados);
  const [mexeu, setMexeu] = useState(false);
  useEffect(() => { if (!mexeu) set(dados); }, [dados]); // uma releitura não apaga o que a pessoa está escrevendo
  useNaoSalvo(mexeu);
  const troca = (k, v) => { set({ ...f, [k]: v }); setMexeu(true); };
  const [salvar, salvando] = useSalvar(async () => { await tentar(() => guardarDados(f), 'Seus dados foram salvos.'); setMexeu(false); onSalvo?.(); });
  const campo = ([k, rotulo, tipo]) => html`<${Campo} rotulo=${rotulo}>${Array.isArray(tipo)
    ? html`<select value=${f[k] || ''} onChange=${(e) => troca(k, e.target.value)}><option value="">—</option>${tipo.map((o) => html`<option value=${o} selected=${f[k] === o}>${o}</option>`)}</select>`
    : tipo === 'date' ? html`<${CampoData} valor=${f[k] || ''} aria=${rotulo} onTroca=${(v) => troca(k, v)} />`
    : html`<input type=${tipo || 'text'} value=${f[k] || ''} maxlength="200" onInput=${(e) => troca(k, mascara(k, e.target.value))} />`}<//>`;
  const usados = new Set(GRUPOS.flatMap(([, ks]) => ks));
  const grupos = [...GRUPOS, ['Outros', CAMPOS_PERFIL.map(([k]) => k).filter((k) => !usados.has(k))]].filter(([, ks]) => ks.length);
  return html`<form class="vs-form" onSubmit=${salvar}>
    ${grupos.map(([titulo, ks]) => html`<fieldset class="vs-perfil-grupo"><legend>${titulo}</legend>
      <div class="vs-3c">${ks.map((k) => CAMPOS_PERFIL.find((c) => c[0] === k)).filter(Boolean).map(campo)}</div></fieldset>`)}
    <div class="vs-acoes">${mexeu ? html`<span class="muted esq">Há mudanças ainda não salvas.</span>` : ''}<${BotaoSalvar} salvando=${salvando}>Salvar meus dados<//></div>
  </form>`;
}

function MinhaConta({ onTrocarSenha }) {
  const [nome, setNome] = useState(S.perfil?.nome || '');
  const [salvar, salvando] = useSalvar(async () => {
    await tentar(() => q(S.sb.from('perfis').update({ nome: nome.trim() }).eq('id', S.user.id)), 'Nome salvo.');
    await carregarBase();
  });
  const equipe = S.equipes.find((x) => x.id === S.perfil?.equipe_id)?.nome || 'nenhuma';
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Minha conta</h2>
      <p class="note">Usuário: <b>${S.perfil?.usuario || S.user?.email}</b> · Nível: <b>${NIVEIS[S.nivelReal] || ''}</b> · Equipe: <b>${equipe}</b></p></div>
      <button type="button" onClick=${onTrocarSenha}>Trocar minha senha</button></div>
    <form class="vs-form vs-perfil-nome" onSubmit=${salvar}>
      <${Campo} rotulo="Nome que aparece para a equipe"><input value=${nome} maxlength="80" required onInput=${(e) => setNome(e.target.value)} /><//>
      <button class="primary" disabled=${salvando || nome.trim() === (S.perfil?.nome || '')}>Salvar nome</button>
    </form>
  </div>`;
}

/* Verificação em duas etapas, só para o Administrador: além da senha, um código que muda a cada 30 segundos num aplicativo do celular. */
function DuasEtapas() {
  const mfa = S.sb.auth.mfa;
  const { dados, erro, recarregar } = useDados(() => q(mfa.listFactors()), []);
  const [novo, setNovo] = useState(null), [codigo, setCodigo] = useState('');
  const ligado = dados?.totp?.[0];
  const [comecar, abrindo] = useSalvar(async () => {
    for (const f of (dados?.all || []).filter((x) => x.status !== 'verified')) await mfa.unenroll({ factorId: f.id }); // tentativas que ficaram pela metade
    const d = await tentar(() => q(mfa.enroll({ factorType: 'totp', friendlyName: 'Celular', issuer: 'Fiscaliza' })));
    setCodigo(''); setNovo({ id: d.id, chave: d.totp.secret, qr: 'data:image/svg+xml,' + encodeURIComponent(d.totp.qr_code.replace(/^data:image\/svg\+xml;[^,]*,/, '')) });
  });
  const [conferir, conferindo] = useSalvar(async () => {
    const { error } = await mfa.challengeAndVerify({ factorId: novo.id, code: codigo.replace(/\D/g, '') });
    if (error) { setCodigo(''); return toast(/totp|mfa|code/i.test(error.message) ? 'Código errado ou vencido. Digite o que está aparecendo agora no celular.' : msgErro(error)); }
    setNovo(null); toast('Verificação em duas etapas ligada.'); recarregar();
  });
  const [desligar, desligando] = useSalvar(async () => {
    if (!(await confirmar('Desligar a verificação em duas etapas? Para entrar como Administrador vai bastar a senha.', { ok: 'Desligar', danger: true }))) return;
    await tentar(() => q(mfa.unenroll({ factorId: ligado.id })), 'Verificação em duas etapas desligada.');
    await window.APP_RENOVAR?.(); recarregar();
  });
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Verificação em duas etapas</h2>
      <p class="note">${ligado ? 'Ligada. Ao entrar, depois da senha, o Fiscaliza pede o código do aplicativo do seu celular.'
        : 'Desligada. Ligue para que só a senha não baste: ao entrar, o Fiscaliza também pede um código do seu celular. Você precisa de um aplicativo de códigos, como o Google Authenticator ou o Microsoft Authenticator.'}</p></div>
      ${dados && !novo ? (ligado ? html`<button type="button" disabled=${desligando} onClick=${desligar}>Desligar</button>` : html`<button type="button" class="primary" disabled=${abrindo} onClick=${comecar}>${abrindo ? 'Preparando…' : 'Ligar'}</button>`) : ''}</div>
    ${erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : ''}
    ${novo ? html`<form class="vs-form vs-duas-etapas" onSubmit=${conferir}>
      <img src=${novo.qr} width="180" height="180" alt="Código QR para o aplicativo do celular" />
      <div><p>1. No aplicativo de códigos do celular, toque em adicionar e aponte a câmera para este desenho.</p>
        <p class="note">Sem câmera, digite esta chave no aplicativo: <b class="vs-chave">${novo.chave}</b></p>
        <p class="note">Guarde a chave num lugar seguro, fora do computador: se você perder o celular, é com ela que o código volta a funcionar em outro aparelho.</p>
        <${Campo} rotulo="2. Digite o código de 6 números que apareceu"><input inputmode="numeric" autocomplete="one-time-code" maxlength="7" required value=${codigo} onInput=${(e) => setCodigo(e.target.value)} /><//>
        <div class="vs-acoes"><button type="button" onClick=${() => setNovo(null)}>Cancelar</button><button class="primary" disabled=${conferindo || codigo.replace(/\D/g, '').length !== 6}>${conferindo ? 'Conferindo…' : 'Conferir e ligar'}</button></div></div>
    </form>` : ''}
  </div>`;
}

export function Perfil({ onTrocarSenha }) {
  const { dados, erro, recarregar } = useMeusDados();
  const preenchidos = dados ? CAMPOS_PERFIL.filter(([k]) => dados[k]).length : 0;
  const aniv = S.perfil?.aniversario;
  return html`<div class="vs-perfil">
    <${MinhaConta} onTrocarSenha=${onTrocarSenha} />
    ${S.nivelReal === 'administrador' ? html`<${DuasEtapas} />` : ''}
    <div class="panel">
      <div class="vs-cab"><div><h2>Meus dados pessoais</h2>
        <p class="note"><${Icone} n="cadeado" />Só você vê estes dados. Preencher é opcional: o que estiver aqui entra sozinho nos Documentos, e o que ficar em branco você escreve na hora, no próprio documento. ${dados ? `${preenchidos} de ${CAMPOS_PERFIL.length} campos preenchidos.` : ''}</p>
        ${aniv ? html`<p class="note">O aviso de aniversário está ligado para você: no dia do seu aniversário aparece um informe para todos na Visão Geral (só o dia e o mês, nunca o ano). ${dados && !dados.nascimento ? html`<b>Preencha a data de nascimento para o aviso funcionar.</b>` : ''}</p>` : ''}</div></div>
      ${dados ? html`<${MeusDados} dados=${dados} onSalvo=${recarregar} />` : erro ? html`<${Falha} erro=${erro} tentar=${recarregar} />` : html`<p class="vs-vazio">Carregando…</p>`}
    </div>
  </div>`;
}
