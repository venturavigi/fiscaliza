/* Tamanho máximo de cada arquivo enviado (abas Arquivos e Legislação): 2 MB, e 25 MB só para o Administrador.
   O banco confere os mesmos números (supabase/arquivos-limite.sql); mudou aqui, mudar lá. Testado em tests/arquivos.test.mjs. */
const MB = 1024 * 1024;
export const LIMITE_GERAL = 2 * MB, LIMITE_ADMINISTRADOR = 25 * MB;
export const limiteDe = (nivel) => (nivel === 'administrador' ? LIMITE_ADMINISTRADOR : LIMITE_GERAL);
export const limiteTexto = (nivel) => limiteDe(nivel) / MB + ' MB';
/* Separa os arquivos que podem ser enviados e devolve o aviso dos que passam do limite ('' quando todos cabem). */
export function separarPorTamanho(arquivos, nivel) {
  const max = limiteDe(nivel), cabem = arquivos.filter((f) => f.size <= max), grandes = arquivos.filter((f) => f.size > max);
  if (!grandes.length) return { cabem, aviso: '' };
  // Arredonda para cima: um arquivo pouco maior que o limite não pode aparecer como "2,0 MB".
  const nomes = grandes.map((f) => `"${f.name}" (${(Math.ceil(f.size / MB * 10) / 10).toFixed(1).replace('.', ',')} MB)`).join(', ');
  const ajuda = nivel === 'administrador' ? '' : ' Diminua o arquivo ou peça ao Administrador para enviar.';
  return { cabem, aviso: `Não enviado, passa do limite de ${limiteTexto(nivel)} por arquivo: ${nomes}.${ajuda}` };
}
