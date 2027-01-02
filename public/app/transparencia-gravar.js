/* Grava no banco o que veio do Portal da Transparência: os pagamentos (transp_envios) e as outras consultas (transp_tabelas). Só o Administrador, conferido pelo banco. */
import { S, q } from './base.js?v=1b00bd99';
import { nomeIgual } from './transparencia-regras.js?v=1bb4eb46';

export const chaveEnvio = (e) => [e.tipo, nomeIgual(e.entidade), Number(e.ano), e.categoria || ''].join('|');
export const chaveTabela = (t) => [t.consulta, nomeIgual(t.entidade), Number(t.ano)].join('|');

/* andou(porcentagem) é chamada a cada pedaço e pode interromper com um erro. */
export async function gravarEnvio({ tipo, entidade, ano, categoria, arquivo, r, marca }, andou = () => {}) {
  const id = await q(S.sb.rpc('transp_comecar', { p_tipo: tipo, p_entidade: entidade, p_ano: Number(ano), p_categoria: categoria, p_arquivo: arquivo }));
  for (let i = 0; i < r.itens.length; i += 2000) { andou(Math.round((i / r.itens.length) * 100)); await q(S.sb.rpc('transp_gravar', { p_envio: id, p_itens: r.itens.slice(i, i + 2000) })); }
  if (marca) await q(S.sb.rpc('transp_marcar', { p_id: id, p_marca: marca }));
  await q(S.sb.rpc('transp_publicar', { p_envio: id, p_linhas: r.itens.length }));
}
export async function gravarTabela({ consulta, entidade, ano, arquivo, r, marca }, andou = () => {}) {
  const id = await q(S.sb.rpc('transp_tabela_comecar', { p_consulta: consulta, p_entidade: entidade, p_ano: Number(ano), p_arquivo: arquivo, p_colunas: r.colunas }));
  for (let i = 0; i < r.linhas.length; i += 1000) { andou(Math.round((i / r.linhas.length) * 100)); await q(S.sb.rpc('transp_tabela_gravar', { p_tabela: id, p_n: i / 1000, p_linhas: r.linhas.slice(i, i + 1000) })); }
  if (marca) await q(S.sb.rpc('transp_marcar', { p_id: id, p_marca: marca }));
  await q(S.sb.rpc('transp_tabela_publicar', { p_tabela: id, p_linhas: r.linhas.length }));
}
