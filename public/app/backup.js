/* Programa de backup do Windows: o app monta o "Instalar backup do Fiscaliza.cmd" com uma chave nova da pessoa
   (função do servidor "backup", ação "chave"), o backup.ps1 e o instalar.ps1 (public/backup/). Dois cliques instalam. */
import { html, useState, S, q, useDados, quandoBR, toast, msgErro, comProgresso } from './base.js?v=7';

const MARCA = '#FZ' + 'INICIO#';
const aspasSimples = (t) => String(t).replace(/'/g, "''");

/* Junta tudo num .cmd: o cmd só chama o PowerShell, que lê o próprio arquivo depois da marca. Linhas em CRLF. */
export function montarInstalador({ url, apikey, chave, backupPs1, instalarPs1 }) {
  if (/^'@/m.test(backupPs1)) throw new Error('backup.ps1 não pode ter uma linha começando com \'@');
  const cmd = [
    '@echo off',
    'title Instalar backup do Fiscaliza',
    'set "FZ_INSTALADOR=%~f0"',
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "$t=[IO.File]::ReadAllText($env:FZ_INSTALADOR,[Text.Encoding]::UTF8); $i=$t.IndexOf('#FZ'+'INICIO#'); iex $t.Substring($i)"`,
    'echo.',
    'pause',
    'exit /b',
    MARCA,
    `$FZ = [ordered]@{ url = '${aspasSimples(url)}'; apikey = '${aspasSimples(apikey)}'; chave = '${aspasSimples(chave)}' }`,
    "$FZ_BACKUP = @'",
    backupPs1.replace(/\r\n/g, '\n').replace(/\n+$/, ''),
    "'@",
    instalarPs1.replace(/\r\n/g, '\n'),
  ].join('\n');
  return cmd.replace(/\n/g, '\r\n');
}

async function texto(caminho) {
  const r = await fetch(caminho + '?v=1', { cache: 'no-store' });
  if (!r.ok) throw new Error('Não consegui baixar ' + caminho + ' do site.');
  return r.text();
}

export async function baixarInstalador() {
  return comProgresso(async () => {
    const { data, error } = await S.sb.functions.invoke('backup', { body: { acao: 'chave' } });
    if (data?.erro) throw new Error(data.erro);
    if (error || !data?.chave) {
      let m = ''; try { m = (await error?.context?.json?.())?.erro || ''; } catch (e) { /* sem corpo */ }
      throw new Error(m || 'A função do servidor "backup" não respondeu.');
    }
    const [backupPs1, instalarPs1] = await Promise.all([texto('/backup/backup.ps1'), texto('/backup/instalar.ps1')]);
    const cfg = window.APP_CONFIG || {};
    const cmd = montarInstalador({ url: cfg.supabaseUrl, apikey: cfg.supabaseKey, chave: data.chave, backupPs1, instalarPs1 });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([cmd], { type: 'application/octet-stream' }));
    a.download = 'Instalar backup do Fiscaliza.cmd';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }, 'Preparando o programa de backup…');
}

const SIT = { ok: 'salvo', erro: 'deu erro', instalado: 'programa instalado' };

/* Último resultado de cada pessoa (Configurações e Meu perfil). */
export function useRegistrosBackup() {
  const { dados } = useDados(async () => {
    const d = await q(S.sb.from('backup_registros').select('perfil_id,quando,situacao,pasta,detalhe').order('quando', { ascending: false }).limit(200));
    const ult = {};
    for (const r of d || []) if (!ult[r.perfil_id]) ult[r.perfil_id] = r;
    return ult;
  }, ['backup_registros']);
  return dados || {};
}
export const Situacao = ({ r }) => (r ? html`<span class=${r.situacao === 'erro' ? 'red' : ''} title=${r.detalhe}>${quandoBR(r.quando)}: ${SIT[r.situacao] || r.situacao}${r.situacao !== 'instalado' && r.pasta ? ' em ' + r.pasta : ''}</span>`
  : html`<span class="muted">programa ainda não instalado</span>`);

/* Quadro do Meu perfil para quem está marcado com "Backup". */
export function MeuBackup() {
  const ult = useRegistrosBackup();
  const [ocupado, setOcupado] = useState(false);
  if (!S.perfil?.backup) return null;
  const baixar = async () => {
    setOcupado(true);
    try { await baixarInstalador(); toast('Programa baixado. Abra o arquivo "Instalar backup do Fiscaliza" para instalar.'); }
    catch (e) { toast(msgErro(e)); } finally { setOcupado(false); }
  };
  return html`<div class="panel">
    <div class="vs-cab"><div><h2>Backup neste computador</h2>
      <p class="note">A Coordenação escolheu você para guardar a cópia de segurança do app. Instale o programa uma vez no computador do trabalho:
        ele roda escondido nos horários escolhidos em Configurações e grava tudo numa pasta nova com a data${S.perfil.backup_pasta ? ' em ' + S.perfil.backup_pasta : ' (em Documentos, pasta "Backup Fiscaliza")'}.</p>
      <ol class="note" style="margin:6px 0 0 18px;padding:0">
        <li>Clique em <b>Baixar o programa</b>.</li>
        <li>Se o navegador avisar que o arquivo pode ser perigoso, escolha <b>Manter</b>. É o programa do Fiscaliza, feito só para você.</li>
        <li>Abra o arquivo baixado <b>Instalar backup do Fiscaliza</b> (dois cliques). Se o Windows perguntar, clique em <b>Executar</b> (ou em <b>Mais informações</b> e depois <b>Executar assim mesmo</b>).</li>
        <li>Espere a mensagem "Pronto!" e aperte qualquer tecla. O primeiro backup já começa, e no fim aparece um aviso no canto da tela.</li>
      </ol>
      <p class="note">Situação: <${Situacao} r=${ult[S.user.id]} />. Baixar de novo troca a chave: o programa instalado antes deixa de funcionar.</p></div>
      <button type="button" class="primary" disabled=${ocupado} onClick=${baixar}>${ocupado ? 'Preparando…' : 'Baixar o programa'}</button></div>
  </div>`;
}
