/* Aba Arquivos: arquivos compartilhados com todos do app (armazenamento privado "arquivos" do Supabase, até 25 MB cada).
   Arquivos de uso comum da equipe, em pastas. Os arquivos de legislação ficam na aba Legislação (aba = 'legislacao'). */
import { html, useState, useRef, S, q, tentar, confirmar, useDados, toast, msgErro, quandoBR, nomePessoa, souAutor, podeModerar } from './base.js?v=6';

const LIMITE = 25 * 1024 * 1024;
const tamanho = (b) => (b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1).replace('.', ',') + ' MB');
const icone = (nome, tipo) => {
  const ext = String(nome).split('.').pop().toLowerCase();
  if (ext === 'pdf') return '📕';
  if (['doc', 'docx', 'odt', 'rtf', 'txt'].includes(ext)) return '📘';
  if (['xls', 'xlsx', 'ods', 'csv'].includes(ext)) return '📗';
  if (['ppt', 'pptx', 'odp'].includes(ext)) return '📙';
  if (/^image\//.test(tipo)) return '🖼️';
  if (['zip', 'rar', '7z'].includes(ext)) return '🗜️';
  return '📄';
};
/* Nome guardado no armazenamento: sem acentos nem símbolos (o nome original fica na tabela). */
const nomeSeguro = (n) => String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '_').slice(-120) || 'arquivo';

export function Arquivos() {
  const [pasta, setPasta] = useState(''), [busca, setBusca] = useState(''), [novaPasta, setNovaPasta] = useState(''), [enviando, setEnviando] = useState('');
  const entrada = useRef(null);
  const { dados, erro } = useDados(() => q(S.sb.from('arquivos').select('id,nome,pasta,caminho,tamanho,tipo,criado_por,criado_em').eq('aba', 'arquivos').order('criado_em', { ascending: false }).limit(1000)), ['arquivos']);
  const pastas = [...new Set((dados || []).map((a) => a.pasta).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const t = busca.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const lista = (dados || []).filter((a) => (!pasta || a.pasta === pasta) && (!t || a.nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().includes(t)));
  const total = (dados || []).reduce((s, a) => s + Number(a.tamanho || 0), 0);

  const enviar = async (arquivos) => {
    const destino = (novaPasta.trim() || pasta).slice(0, 80);
    for (const f of arquivos) {
      if (f.size > LIMITE) { toast(`"${f.name}" passa de 25 MB e não foi enviado.`); continue; }
      setEnviando(f.name);
      const caminho = S.user.id + '/' + crypto.randomUUID() + '-' + nomeSeguro(f.name);
      try {
        const up = await S.sb.storage.from('arquivos').upload(caminho, f, { contentType: f.type || 'application/octet-stream', upsert: false });
        if (up.error) throw up.error;
        const r = await S.sb.from('arquivos').insert({ aba: 'arquivos', nome: f.name.slice(0, 200), pasta: destino, caminho, tamanho: f.size, tipo: f.type || '' });
        if (r.error) { await S.sb.storage.from('arquivos').remove([caminho]); throw r.error; }
        toast(`"${f.name}" enviado.`);
      } catch (e) { toast(`Não consegui enviar "${f.name}": ${msgErro(e)}`); }
    }
    setEnviando(''); setNovaPasta(''); dispatchEvent(new Event('vs-mudou'));
    if (entrada.current) entrada.current.value = '';
  };
  const baixar = async (a) => {
    const { data, error } = await S.sb.storage.from('arquivos').createSignedUrl(a.caminho, 120, { download: a.nome });
    if (error) { toast(msgErro(error)); return; }
    const l = document.createElement('a'); l.href = data.signedUrl; l.rel = 'noopener'; document.body.appendChild(l); l.click(); l.remove();
  };
  const abrir = async (a) => {
    const { data, error } = await S.sb.storage.from('arquivos').createSignedUrl(a.caminho, 300);
    if (error) { toast(msgErro(error)); return; }
    window.open(data.signedUrl, '_blank', 'noopener');
  };
  const apagar = async (a) => {
    if (!(await confirmar(`Apagar "${a.nome}"? Ele some para todos.`, { ok: 'Apagar', danger: true }))) return;
    await tentar(async () => {
      await q(S.sb.from('arquivos').delete().eq('id', a.id));
      await S.sb.storage.from('arquivos').remove([a.caminho]);
    }, 'Arquivo apagado.').catch(() => {});
  };
  const soltar = (e) => { e.preventDefault(); e.currentTarget.classList.remove('sobre'); if (e.dataTransfer?.files?.length) enviar([...e.dataTransfer.files]); };

  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Arquivos compartilhados</h2>
      <p class="note">Todos do app veem e baixam. Até 25 MB por arquivo. Em uso: ${tamanho(total)} de 1 GB do plano grátis (junto com os recibos da Folha).</p></div></div>
    <div class="vs-arq-envio" onDragOver=${(e) => { e.preventDefault(); e.currentTarget.classList.add('sobre'); }} onDragLeave=${(e) => e.currentTarget.classList.remove('sobre')} onDrop=${soltar}>
      <span>📤 Arraste arquivos para cá ou</span>
      <button class="primary" type="button" disabled=${!!enviando} onClick=${() => entrada.current?.click()}>${enviando ? 'Enviando ' + enviando + '…' : 'Escolher arquivos'}</button>
      <input ref=${entrada} type="file" multiple hidden onChange=${(e) => enviar([...e.target.files])} />
      <label class="vs-linha"><span class="muted">Pasta:</span>
        <input list="vs-pastas" placeholder=${pasta || 'Sem pasta'} value=${novaPasta} maxlength="80" onInput=${(e) => setNovaPasta(e.target.value)} style="width:180px" />
        <datalist id="vs-pastas">${pastas.map((p) => html`<option value=${p} />`)}</datalist></label>
    </div>
    <div class="vs-linha" style="margin:12px 0">
      <input type="search" placeholder="Procurar pelo nome" value=${busca} onInput=${(e) => setBusca(e.target.value)} style="width:240px" />
      <div class="vs-botoes-eq">
        <button type="button" class=${!pasta ? 'ativo' : ''} onClick=${() => setPasta('')}>Todas as pastas</button>
        ${pastas.map((p) => html`<button type="button" class=${pasta === p ? 'ativo' : ''} onClick=${() => setPasta(p)}>📁 ${p}</button>`)}
      </div>
    </div>
    ${erro ? html`<p class="red">${erro}</p>` : ''}
    <div class="scroll" style="max-height:none"><table class="vs-tab vs-arq">
      <thead><tr><th>Arquivo</th><th>Pasta</th><th>Tamanho</th><th>Enviado por</th><th></th></tr></thead>
      <tbody>
        ${!dados ? html`<tr><td colspan="5" class="vs-vazio">Carregando…</td></tr>` : !lista.length ? html`<tr><td colspan="5" class="vs-vazio">Nenhum arquivo${busca || pasta ? ' aqui' : ' ainda'}.</td></tr>` : ''}
        ${lista.map((a) => html`<tr>
          <td><button type="button" class="link-btn vs-arq-nome" onClick=${() => abrir(a)} title="Abrir">${icone(a.nome, a.tipo)} ${a.nome}</button></td>
          <td>${a.pasta || html`<span class="muted">—</span>`}</td><td>${tamanho(Number(a.tamanho || 0))}</td>
          <td>${nomePessoa(a.criado_por)}<br /><small class="muted">${quandoBR(a.criado_em)}</small></td>
          <td class="acoes"><button onClick=${() => baixar(a)}>⬇ Baixar</button>
            ${souAutor(a) || podeModerar() ? html`<button class="danger-btn" onClick=${() => apagar(a)}>Apagar</button>` : ''}</td>
        </tr>`)}
      </tbody></table></div>
  </div>`;
}
