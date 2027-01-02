/* Grava uma norma lida de um arquivo: os dados, o texto artigo por artigo e as alterações. */
import { S, q } from './base.js?v=33191a70';

export async function gravarNorma(meta, lido, extra = {}) {
  const n = await q(S.sb.from('normas').insert({ ...meta, texto_hash: lido.hash, texto_conferido_em: new Date().toISOString(), ...extra }).select('id').single());
  await gravarTexto(n.id, lido);
  return n.id;
}
async function gravarTexto(id, lido) {
  await q(S.sb.from('norma_dispositivos').delete().eq('norma_id', id));
  for (let i = 0; i < lido.dispositivos.length; i += 400) {
    await q(S.sb.from('norma_dispositivos').insert(lido.dispositivos.slice(i, i + 400).map((d) => ({ norma_id: id, ordem: d.ordem, tipo: d.tipo, rotulo: d.rotulo, texto: d.texto, revogado: d.revogado }))));
  }
  if (lido.eventos.length) await q(S.sb.from('norma_eventos').insert(lido.eventos.map((e) => ({ norma_id: id, ...e }))));
}
