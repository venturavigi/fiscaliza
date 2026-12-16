/* Peças comuns das abas: componentes (Preact + htm), acesso ao Supabase, datas e nomes. */
import { html, render, useState, useEffect, useRef, useMemo, useCallback } from '../vendor/preact-htm.mjs?v=1';
export { html, render, useState, useEffect, useRef, useMemo, useCallback };

export const NIVEIS = { pendente: 'Aguardando liberação', fiscal: 'Fiscal', administrativo: 'Administrativo', coordenacao: 'Coordenação', administrador: 'Administrador' };

/* Estado da sessão: quem está logado, o perfil dele, equipes e pessoas. */
export const S = { sb: null, user: null, perfil: null, equipes: [], pessoas: [], diasExtra: 1, ouvintes: new Set() };
export const avisar = () => { for (const f of S.ouvintes) f(); };
export function useSessao() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); S.ouvintes.add(f); return () => S.ouvintes.delete(f); }, []);
  return S;
}
export const veTudo = () => ['administrativo', 'coordenacao', 'administrador'].includes(S.perfil?.nivel);
export const podeModerar = () => ['coordenacao', 'administrador'].includes(S.perfil?.nivel);
export const souAutor = (r) => r?.criado_por && r.criado_por === S.user?.id;
export const equipe = (id) => S.equipes.find((e) => e.id === id);
export const nomeEquipe = (id) => equipe(id)?.nome || 'Sem equipe';
export const pessoa = (id) => S.pessoas.find((p) => p.id === id);
export const nomePessoa = (id) => { if (!id) return 'Coleta automática'; const p = pessoa(id); return p ? (p.nome || p.email) : 'Usuário removido'; };
/* Equipes em que a pessoa pode gravar: a própria (Fiscal) ou todas. */
export const equipesGravaveis = () => (veTudo() ? S.equipes : S.equipes.filter((e) => e.id === S.perfil?.equipe_id));

export async function carregarBase() {
  const sb = S.sb;
  const [p, e, ps, cfg] = await Promise.all([
    sb.from('perfis').select('*').eq('id', S.user.id).maybeSingle(),
    sb.from('equipes').select('*').order('nome'),
    sb.from('perfis').select('*').order('nome'),
    sb.from('configuracoes').select('chave,valor'),
  ]);
  const extra = (cfg.data || []).find((c) => c.chave === 'retorno_dias_extra');
  S.diasExtra = extra ? Number(extra.valor) : 1;
  if (p.error) throw p.error;
  S.perfil = p.data; S.equipes = e.data || []; S.pessoas = ps.data || [];
  avisar();
}

/* Consulta ao banco com mensagem de erro em português. */
export async function q(promessa) {
  const { data, error } = await promessa;
  if (error) throw new Error(msgErro(error));
  return data;
}
export function msgErro(e) {
  const m = String(e?.message || e || '');
  if (/row-level security|permission denied|violates row-level/i.test(m)) return 'Sem permissão para isso.';
  if (/Failed to fetch|NetworkError|network/i.test(m)) return 'Sem conexão. Tente de novo.';
  if (/duplicate key|unique/i.test(m)) return 'Já existe um registro igual.';
  if (/check constraint|violates check/i.test(m)) return 'Algum campo está vazio ou grande demais.';
  return m || 'Algo deu errado.';
}
export const toast = (m) => window.CA_TOAST?.(m);
export const confirmar = (m, o) => window.caConfirm(m, o);
export async function tentar(f, ok) {
  try { const r = await f(); if (ok) toast(ok); dispatchEvent(new Event('vs-mudou')); return r; } catch (e) { toast(msgErro(e)); throw e; }
}

/* Datas (dia sem fuso: "2026-12-16"). */
export const hojeISO = () => { const d = new Date(); return iso(d); };
export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const deISO = (s) => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const somaDias = (s, n) => { const d = deISO(s); d.setDate(d.getDate() + n); return iso(d); };
export const difDias = (a, b) => Math.round((deISO(a) - deISO(b)) / 86400000);
export const dataBR = (s) => (s ? deISO(s).toLocaleDateString('pt-BR') : '');
export const quandoBR = (ts) => {
  if (!ts) return ''; const d = new Date(ts), hoje = hojeISO(), dia = iso(d);
  const h = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  if (dia === hoje) return 'hoje às ' + h;
  if (dia === somaDias(hoje, -1)) return 'ontem às ' + h;
  return d.toLocaleDateString('pt-BR') + ' às ' + h;
};
export const DIAS_SEMANA = ['DOMINGO', 'SEGUNDA', 'TERÇA', 'QUARTA', 'QUINTA', 'SEXTA', 'SÁBADO'];
/* Quem fez: "por Ana, hoje às 10:12" e, se mudou, "mudado por Bruno". */
export function Autor({ r, curto }) {
  if (!r) return null;
  const mudou = r.atualizado_por && r.atualizado_em && Math.abs(new Date(r.atualizado_em) - new Date(r.criado_em)) > 2000;
  return html`<span class="vs-autor">por <b>${nomePessoa(r.criado_por)}</b>${curto ? '' : ', ' + quandoBR(r.criado_em)}${mudou && !curto
    ? html` · mudado por <b>${nomePessoa(r.atualizado_por)}</b>, ${quandoBR(r.atualizado_em)}` : ''}</span>`;
}

/* Janela de formulário (dialog nativo). */
export function Janela({ titulo, onFechar, children, larga }) {
  const ref = useRef(null);
  useEffect(() => { const d = ref.current; if (d && !d.open) d.showModal(); }, []);
  return html`<dialog ref=${ref} class=${'vs-dlg' + (larga ? ' larga' : '')} onCancel=${(e) => { e.preventDefault(); onFechar(); }}
    onClick=${(e) => { if (e.target === ref.current) onFechar(); }}>
    <div class="vs-dlg-top"><h3>${titulo}</h3><button type="button" class="link-btn" aria-label="Fechar" onClick=${onFechar}>✕</button></div>
    ${children}
  </dialog>`;
}

/* Campo de formulário com rótulo. */
export const Campo = ({ rotulo, children, dica }) => html`<label class="vs-campo"><span>${rotulo}</span>${children}${dica ? html`<small class="muted">${dica}</small>` : ''}</label>`;

export function SeletorEquipe({ valor, onTroca, todas, vazio }) {
  const lista = todas ? S.equipes : equipesGravaveis();
  return html`<select value=${valor || ''} onChange=${(e) => onTroca(e.target.value || null)}>
    ${vazio ? html`<option value="">${vazio}</option>` : ''}
    ${lista.map((e) => html`<option value=${e.id}>${e.nome}</option>`)}
  </select>`;
}

export const Etiqueta = ({ equipeId }) => { const e = equipe(equipeId); return e ? html`<span class="vs-tag" style=${'--tag:' + e.cor}>${e.nome}</span>` : null; };

/* Carrega dados e recarrega quando algo muda no banco (tempo real do Supabase). */
export function useDados(carregar, tabelas, deps = []) {
  const [st, set] = useState({ dados: null, erro: '' });
  const rodar = useCallback(async () => {
    try { set({ dados: await carregar(), erro: '' }); } catch (e) { set((s) => ({ dados: s.dados, erro: msgErro(e) })); }
  }, deps);
  useEffect(() => {
    rodar();
    let canal = null, t = null;
    if (tabelas?.length && S.sb?.channel) {
      canal = S.sb.channel('vs-' + tabelas.join('-') + '-' + Math.random().toString(36).slice(2));
      for (const tb of tabelas) canal.on('postgres_changes', { event: '*', schema: 'public', table: tb }, () => { clearTimeout(t); t = setTimeout(rodar, 300); });
      canal.subscribe();
    }
    const local = () => { clearTimeout(t); t = setTimeout(rodar, 50); }; // gravação feita nesta tela
    addEventListener('vs-mudou', local);
    return () => { clearTimeout(t); removeEventListener('vs-mudou', local); if (canal) S.sb.removeChannel(canal); };
  }, [rodar]);
  return { ...st, recarregar: rodar };
}

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* Campo de endereço com o Google Maps: abre o mapa só quando a pessoa pede (o endereço vai para o Google nessa hora). */
export function CampoEndereco({ valor, onTroca, rotulo = 'Endereço (opcional)' }) {
  const [mapa, setMapa] = useState(false);
  const tem = String(valor || '').trim().length > 3;
  const busca = encodeURIComponent(String(valor || '').trim());
  return html`<div class="vs-campo"><span>${rotulo}</span>
    <div class="vs-linha"><input style="flex:1" value=${valor} maxlength="300" placeholder="Rua, número, bairro, cidade" onInput=${(e) => onTroca(e.target.value)} />
      <button type="button" disabled=${!tem} onClick=${() => setMapa(!mapa)}>${mapa ? 'Esconder mapa' : 'Ver no mapa'}</button>
      ${tem ? html`<a class="vs-btn" href=${'https://www.google.com/maps/search/?api=1&query=' + busca} target="_blank" rel="noopener noreferrer">Abrir no Google Maps</a>` : ''}</div>
    ${mapa && tem ? html`<iframe class="vs-mapa" title="Mapa" loading="lazy" referrerpolicy="no-referrer" src=${'https://www.google.com/maps?q=' + busca + '&output=embed'}></iframe>` : ''}
  </div>`;
}
export const LinkMapa = ({ endereco, children }) => String(endereco || '').trim()
  ? html`<a href=${'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(endereco.trim())} target="_blank" rel="noopener noreferrer" title="Abrir no Google Maps" onClick=${(e) => e.stopPropagation()}>${children || endereco}</a>` : null;
