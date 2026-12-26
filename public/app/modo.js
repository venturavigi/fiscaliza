/* Modo administrador numa conta comum (supabase/modo-administrador.sql). Quem confere tudo é o banco: aqui ficam só o botão no menu do nome,
   o desligar sozinho após 30 minutos sem uso, o aviso antes de gravar com o nome à vista e o quadro do Administrador em Configurações. */
import { html, useState, useEffect, S, q, tentar, confirmar, useDados, Janela, Campo, quandoBR, primeiroNome, toast, msgErro } from './base.js?v=10';

const PARADO_MS = 30 * 60000, RENOVAR_MS = 5 * 60000, SINAL = 'vs_modo';
/* As outras abas do navegador usam o mesmo login: recarregam junto. */
const recarregar = (inicio) => {
  try { localStorage.setItem(SINAL, String(Date.now())); } catch (e) { /* só esta aba */ }
  if (inicio) history.replaceState(null, '', '#/visao');
  location.reload();
};
const desligar = async (sozinho) => {
  try { await q(S.sb.rpc('modo_desligar', { p_sozinho: !!sozinho })); recarregar(true); } catch (e) { toast(msgErro(e)); }
};
/* Ao sair da conta (shell.js), fecha antes de perder o login. */
window.APP_FECHAR_MODO = () => (S.modo?.ativo ? Promise.race([Promise.resolve(S.sb.rpc('modo_desligar')), new Promise((ok) => setTimeout(ok, 3000))]).catch(() => {}) : null);

/* No menu do nome, só para quem o banco disser que pode. */
export function BotaoModo({ aoAbrir }) {
  if (!S.modo?.pode) return '';
  return S.modo.ativo ? html`<button type="button" onClick=${() => desligar(false)}>Voltar ao normal</button>`
    : html`<button type="button" onClick=${aoAbrir}>Mais recursos</button>`;
}

export function LigarModo({ onFechar }) {
  const [codigo, setCodigo] = useState(''), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false);
  const ligar = async (e) => {
    e.preventDefault(); setErro(''); setOcupado(true);
    try {
      const r = await q(S.sb.rpc('modo_ligar', { p_codigo: codigo }));
      if (r?.ok) return recarregar(false);
      setErro(r?.motivo || 'Não deu certo.'); setCodigo('');
    } catch (x) { setErro(msgErro(x)); }
    setOcupado(false);
  };
  return html`<${Janela} titulo="Mais recursos" onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${ligar} autocomplete="off">
      <${Campo} rotulo="Código"><input class="vs-codigo" type="text" required maxlength="60" autocomplete="off" autocapitalize="none" spellcheck=${false} autofocus value=${codigo} onInput=${(e) => setCodigo(e.target.value)} /><//>
      ${erro ? html`<p class="red" role="alert">${erro}</p>` : ''}
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary" disabled=${ocupado}>Abrir</button></div>
    </form>
  <//>`;
}

/* Sem tela: renova enquanto há uso e desliga sozinho. A hora do último uso é a mesma que o shell.js guarda para sair da conta. */
export function VigiaModo() {
  const ativo = !!S.modo?.ativo;
  useEffect(() => {
    const f = (e) => { if (e.key === SINAL && S.modo?.pode) location.reload(); };
    addEventListener('storage', f); return () => removeEventListener('storage', f);
  }, []);
  useEffect(() => {
    if (!ativo) return;
    const abriu = Date.now(); let renovado = 0, ocupado = false;
    const ultimoUso = () => { let n = 0; try { n = Number(localStorage.getItem('vs_ultima_atividade')) || 0; } catch (e) { /* sem armazenamento */ } return Math.max(n, abriu); };
    const conferir = async () => {
      if (ocupado) return; ocupado = true;
      const uso = ultimoUso();
      if (Date.now() - uso >= PARADO_MS) await desligar(true);
      else if (uso > renovado && Date.now() - renovado >= RENOVAR_MS) {
        const { data, error } = await S.sb.rpc('modo_renovar');
        if (!error && data === false) recarregar(true); // o banco já tinha desligado
        else if (!error) renovado = Date.now();
      }
      ocupado = false;
    };
    conferir(); const t = setInterval(conferir, 60000), v = () => { if (document.visibilityState === 'visible') conferir(); };
    document.addEventListener('visibilitychange', v);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', v); };
  }, [ativo]);
  return '';
}

/* ---------------- Configurações: só o Administrador ---------------- */
function LiberarModo({ p, onFechar, onFeito }) {
  const possiveis = S.pessoas.filter((x) => x.ativo && !['pendente', 'administrador'].includes(x.nivel));
  const [quem, setQuem] = useState(p?.id || ''), [codigo, setCodigo] = useState('');
  const salvar = async (e) => {
    e.preventDefault();
    try { await tentar(() => q(S.sb.rpc('modo_marcar', { quem, p_codigo: codigo })), 'Acesso liberado.'); } catch (x) { return; }
    onFeito(); onFechar();
  };
  return html`<${Janela} titulo=${p ? 'Novo código' : 'Liberar o modo administrador'} onFechar=${onFechar}>
    <form class="vs-form" onSubmit=${salvar} autocomplete="off">
      <${Campo} rotulo="Pessoa"><select required disabled=${!!p} value=${quem} onChange=${(e) => setQuem(e.target.value)}><option value="">— escolha —</option>
        ${possiveis.map((x) => html`<option value=${x.id} selected=${x.id === quem}>${x.nome || x.usuario}</option>`)}</select><//>
      <${Campo} rotulo="Código" dica="Pelo menos 6 caracteres, diferente da senha da conta. Guarde: o app não mostra de novo."><input class="vs-codigo" type="text" required minlength="6" maxlength="60" autocomplete="off" autocapitalize="none" spellcheck=${false} value=${codigo} onInput=${(e) => setCodigo(e.target.value)} /><//>
      <div class="vs-acoes"><button type="button" onClick=${onFechar}>Cancelar</button><button class="primary">Salvar</button></div>
    </form>
  <//>`;
}
export function QuadroModo() {
  const { dados, erro, recarregar: ler } = useDados(() => q(S.sb.rpc('modo_lista')), ['perfis']);
  const [janela, setJanela] = useState(null);
  const nome = (id) => S.pessoas.find((p) => p.id === id)?.nome || 'Conta';
  const tirar = async (id) => {
    if (!(await confirmar(`Tirar o modo administrador de ${nome(id)}?`, { ok: 'Tirar', danger: true }))) return;
    await tentar(() => q(S.sb.rpc('modo_tirar', { quem: id })), 'Acesso tirado.').catch(() => {}); ler();
  };
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Modo administrador</h2><p class="note">Uma conta comum que também abre o app como Administrador, com um código. Só o Administrador vê este quadro. Para os outros, a conta continua com o nível dela, e o que ela publicar sai com o nome dela.
      O botão "Mais recursos" fica no menu do nome. Desliga sozinho após 30 minutos sem uso. Se alguém resetar a senha da conta, o acesso é desligado até você pôr um código novo.</p></div>
      <button type="button" class="primary" onClick=${() => setJanela({})}>+ Liberar</button></div>
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    ${(dados || []).map((a) => html`<div class="vs-dia" key=${a.perfil_id}><span style="flex:1"><b>${nome(a.perfil_id)}</b> · ${a.ligado ? 'liberado' : html`<span class="red">desligado: a senha foi resetada (${quandoBR(a.desligado_em)})</span>`}</span>
      <button type="button" class="link-btn" onClick=${() => setJanela({ id: a.perfil_id })}>Novo código</button>
      <button type="button" class="link-btn danger-btn" onClick=${() => tirar(a.perfil_id)}>Tirar</button></div>`)}
    ${dados && !dados.length ? html`<p class="vs-vazio">Nenhuma conta liberada.</p>` : ''}
    ${janela ? html`<${LiberarModo} p=${janela.id ? janela : null} onFechar=${() => setJanela(null)} onFeito=${ler} />` : ''}
  </div>`;
}
