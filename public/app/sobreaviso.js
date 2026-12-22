/* Aba Sobreaviso: escala do mês numa grade, uma linha por fiscal e uma coluna por dia. A Coordenação e o Administrador montam
   (clicar ou arrastar marca os dias); quem tem acesso consulta o mês atual e os outros. No celular, cada fiscal vira um cartão
   com o mês em forma de calendário. As contas ficam em sobreaviso-regras.js. */
import { html, useState, useEffect, useRef, S, q, tentar, confirmar, podeModerar, toast, msgErro, Etiqueta, pessoa, quandoBR, nomePessoa } from './base.js?v=8';
import { feriadosDoPeriodo } from './feriados.js?v=2';
import { inicioMes, moverMes, diasNoMes, diaSemana, fimDeSemana, horasDia, horasDe, limparDias, diasEmTexto, escalados, pintar } from './sobreaviso-regras.js?v=1';

const LETRAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const nomeMes = (mes) => { const [a, m] = mes.split('-').map(Number); const t = new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
const dois = (n) => String(n).padStart(2, '0');
const nomeDe = (i) => i.servidor || pessoa(i.servidor_id)?.nome || 'Fiscal sem cadastro';
const fiscaisAtivos = () => S.pessoas.filter((p) => p.ativo && p.nivel === 'fiscal').sort((a, b) => (a.nome || a.email).localeCompare(b.nome || b.email, 'pt-BR'));

/* A grade serve para ver e para editar. Editando: onPintar(id, dias) e onFeriado(dia). */
function Grade({ mes, linhas, feriados, nomesFeriados, hoje, editando, onPintar, onFeriado, onContato }) {
  const n = diasNoMes(mes), dias = Array.from({ length: n }, (_, i) => i + 1);
  const arrasto = useRef(null), toque = useRef(false);
  useEffect(() => {
    const parar = () => { arrasto.current = null; };
    addEventListener('pointerup', parar); addEventListener('pointercancel', parar);
    return () => { removeEventListener('pointerup', parar); removeEventListener('pointercancel', parar); };
  }, []);
  const classe = (d) => (feriados.includes(d) ? ' feriado' : fimDeSemana(mes, d) ? ' fds' : '') + (d === hoje ? ' hoje' : '');
  const dica = (d) => `${dois(d)}, ${NOMES[diaSemana(mes, d)]}${feriados.includes(d) ? ', ' + (nomesFeriados[d] || 'feriado') : ''}: ${horasDia(mes, d, feriados)} horas`;
  const troca = (i, d) => onPintar(i.servidor_id, pintar(i.dias, d, d, !i.dias.includes(d)));
  const aperta = (e, i, d) => {
    toque.current = e.pointerType !== 'mouse';
    if (toque.current || e.button !== 0) return; // no celular, o toque marca no clique e o dedo continua rolando a tela
    arrasto.current = { id: i.servidor_id, de: d, dias: i.dias, marcar: !i.dias.includes(d) };
    troca(i, d);
  };
  const passa = (i, d) => { const a = arrasto.current; if (a && a.id === i.servidor_id) onPintar(a.id, pintar(a.dias, a.de, d, a.marcar)); };
  return html`<div class=${'vs-sob-rolagem' + (editando ? ' editando' : '')}><div class="vs-sob-grade" role="table" aria-label=${'Escala de ' + nomeMes(mes)} style=${'--dias:' + n + ';--vazios:' + diaSemana(mes, 1)}>
    <div class="vs-sob-linha vs-sob-topo" role="row">
      <div class="vs-sob-nome" role="columnheader">${editando ? html`<span>Fiscal</span><small>Clique no dia, ao lado, para marcar feriado</small>` : 'Fiscal'}</div>
      <div class="vs-sob-dias">${dias.map((d) => editando
        ? html`<button type="button" class=${'vs-sob-dia' + classe(d)} aria-pressed=${feriados.includes(d)} title=${dica(d) + '. Clique para ' + (feriados.includes(d) ? 'tirar' : 'marcar') + ' o feriado'} onClick=${() => onFeriado(d)}><small>${LETRAS[diaSemana(mes, d)]}</small>${d}</button>`
        : html`<div class=${'vs-sob-dia' + classe(d)} role="columnheader" title=${dica(d)}><small>${LETRAS[diaSemana(mes, d)]}</small>${d}</div>`)}</div>
      <div class="vs-sob-horas" role="columnheader">Horas</div>
    </div>
    ${linhas.map((i) => html`<div class="vs-sob-linha" role="row" key=${i.servidor_id || i.servidor}>
      <div class="vs-sob-nome" role="rowheader"><b>${nomeDe(i)}</b>
        ${editando ? html`<input type="text" maxlength="40" autocomplete="off" placeholder="Telefone" aria-label=${'Contato de ' + nomeDe(i)} value=${i.contato} onInput=${(e) => onContato(i.servidor_id, e.target.value)} />`
          : html`<span class="vs-sob-sub">${i.contato ? html`<span>${i.contato}</span>` : ''}<${Etiqueta} equipeId=${pessoa(i.servidor_id)?.equipe_id} /></span>`}</div>
      <div class="vs-sob-dias">${dias.map((d) => {
        const sim = i.dias.includes(d), c = 'vs-sob-cel' + classe(d) + (sim ? ' sim' : '');
        return editando
          ? html`<button type="button" class=${c} aria-pressed=${sim} aria-label=${nomeDe(i) + ', dia ' + dica(d)} title=${dica(d)}
              onPointerDown=${(e) => aperta(e, i, d)} onPointerEnter=${() => passa(i, d)} onClick=${(e) => { if (e.detail === 0 || toque.current) troca(i, d); }}>${d}</button>`
          : html`<div class=${c} role="cell" title=${sim ? nomeDe(i) + ', dia ' + dica(d) : null}>${sim ? d : html`<span>${d}</span>`}</div>`;
      })}</div>
      <div class="vs-sob-horas" role="cell"><b>${horasDe(i.dias, mes, feriados)} h</b><small>${i.dias.length} ${i.dias.length === 1 ? 'dia' : 'dias'}</small></div>
    </div>`)}
  </div></div>`;
}

const Legenda = ({ editando }) => html`<div class="vs-sob-legenda">
  <span><i class="sim"></i>Dia útil, 18h às 6h: 12 horas</span><span><i class="sim especial"></i>Sábado, domingo ou feriado: 24 horas</span>
  ${editando ? html`<span class="muted">Clique num dia ou arraste para marcar vários.</span>` : ''}</div>`;

async function baixarExcel(mes, linhas, feriados) {
  const { montarXLSX } = await import('./planilha.js?v=1');
  const bytes = montarXLSX([{ nome: 'Sobreaviso ' + mes.slice(5, 7) + '-' + mes.slice(0, 4),
    colunas: [{ t: 'Servidor', l: 28 }, { t: 'Dias de sobreaviso', l: 50 }, { t: 'Contato', l: 22 }, { t: 'Horas no mês', l: 16 }],
    linhas: linhas.map((i) => [nomeDe(i), i.dias.map(dois).join(', '), i.contato || '', horasDe(i.dias, mes, feriados) + ' h']) }]);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `Sobreaviso ${mes.slice(0, 7)}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export function Sobreaviso() {
  const atual = inicioMes();
  const [mes, setMes] = useState(atual), [vez, setVez] = useState(0);
  const [st, setSt] = useState({ mes: '', escala: null, erro: '' }), [calendario, setCalendario] = useState([]);
  const [ed, setEd] = useState(null), [ocupado, setOcupado] = useState(false); // ed: { linhas, feriados, mudou }
  const podeEditar = podeModerar() && mes >= atual;

  useEffect(() => {
    let vivo = true;
    S.sb.from('sobreaviso').select('*').eq('mes', mes).maybeSingle()
      .then(({ data, error }) => { if (vivo) setSt({ mes, escala: error ? null : data, erro: error ? msgErro(error) : '' }); });
    feriadosDoPeriodo(mes, mes.slice(0, 8) + dois(diasNoMes(mes))).then((l) => vivo && setCalendario(l.filter((f) => f.ativo))).catch(() => {});
    return () => { vivo = false; };
  }, [mes, vez]);
  useEffect(() => {
    if (!ed?.mudou) return;
    const f = (e) => { e.preventDefault(); e.returnValue = ''; };
    addEventListener('beforeunload', f); return () => removeEventListener('beforeunload', f);
  }, [ed?.mudou]);

  const pronto = st.mes === mes, escala = pronto ? st.escala : null;
  const linhas = (escala?.itens || []).map((i) => ({ ...i, dias: limparDias(i.dias, mes) }));
  const comDias = linhas.filter((i) => i.dias.length), semDias = linhas.filter((i) => !i.dias.length);
  const nomesFeriados = Object.fromEntries(calendario.map((f) => [Number(f.dia.slice(8, 10)), f.nome]));
  const feriados = [...new Set([...(escala?.feriados || []), ...Object.keys(nomesFeriados).map(Number)])];
  const hoje = mes === atual ? new Date().getDate() : 0, deHoje = hoje ? escalados(linhas, hoje) : [];

  const podeSair = async () => !ed?.mudou || confirmar('Sair sem salvar as mudanças da escala?', { ok: 'Sair sem salvar', cancel: 'Continuar editando', danger: true });
  const irPara = async (m) => { if (!(await podeSair())) return; setEd(null); setMes(m); };
  const cancelar = async () => { if (await podeSair()) setEd(null); };
  const editar = async () => {
    // Os telefones de quem ainda não está nesta escala vêm da escala anterior mais recente.
    let antes = [];
    try { antes = (await q(S.sb.from('sobreaviso').select('itens').lt('mes', mes).order('mes', { ascending: false }).limit(1)))?.[0]?.itens || []; } catch (e) { /* fica em branco */ }
    const guardado = new Map(linhas.map((i) => [i.servidor_id, i])), telefone = new Map(antes.map((i) => [i.servidor_id, i.contato]));
    const ativos = fiscaisAtivos().map((p) => { const g = guardado.get(p.id); return { servidor_id: p.id, servidor: p.nome || p.email, contato: (g ? g.contato : telefone.get(p.id)) || '', dias: g?.dias || [] }; });
    const outros = linhas.filter((i) => i.dias.length && !ativos.some((a) => a.servidor_id === i.servidor_id));
    setEd({ linhas: [...ativos, ...outros], feriados: escala?.feriados || [], mudou: false });
  };
  const mudarLinha = (id, d) => setEd((e) => e && ({ ...e, mudou: true, linhas: e.linhas.map((x) => (x.servidor_id === id ? { ...x, ...d } : x)) }));
  const trocarFeriado = (d) => setEd((e) => ({ ...e, mudou: true, feriados: pintar(e.feriados, d, d, !e.feriados.includes(d)) }));
  const salvar = async () => {
    setOcupado(true);
    try {
      const itens = ed.linhas.map((x) => ({ servidor_id: x.servidor_id, servidor: x.servidor, contato: String(x.contato || '').trim().slice(0, 40), dias: limparDias(x.dias, mes) }));
      await tentar(() => q(S.sb.from('sobreaviso').upsert({ mes, feriados: ed.feriados, itens }, { onConflict: 'mes' })), 'Escala salva.');
      setEd(null); setVez((v) => v + 1);
    } catch (e) { /* tentar já mostra a mensagem e a edição continua aberta */ } finally { setOcupado(false); }
  };

  return html`<section class="panel vs-sob">
    <div class="vs-cab vs-sob-cab">
      <div class="vs-linha vs-sob-mes">
        <button type="button" aria-label="Mês anterior" title="Mês anterior" onClick=${() => irPara(moverMes(mes, -1))}>◀</button>
        <h2>${nomeMes(mes)}</h2>
        <button type="button" aria-label="Próximo mês" title="Próximo mês" onClick=${() => irPara(moverMes(mes, 1))}>▶</button>
        ${mes !== atual ? html`<button type="button" onClick=${() => irPara(atual)}>Mês atual</button>` : ''}
      </div>
      ${!ed ? html`<div class="vs-linha">
        ${comDias.length ? html`<button type="button" onClick=${() => baixarExcel(mes, linhas, feriados).catch((e) => toast(msgErro(e)))}>Baixar em Excel</button>` : ''}
        ${podeEditar && pronto && !st.erro ? html`<button type="button" class="primary" onClick=${editar}>${escala ? 'Editar escala' : 'Montar escala'}</button>` : ''}</div>` : ''}
    </div>
    ${!pronto ? html`<p class="vs-vazio">Carregando…</p>` : st.erro ? html`<p class="red">${st.erro}</p>`
      : ed ? html`
        ${ed.linhas.length ? html`<${Grade} mes=${mes} linhas=${ed.linhas} feriados=${ed.feriados} nomesFeriados=${nomesFeriados} hoje=${hoje} editando
            onPintar=${(id, dias) => mudarLinha(id, { dias })} onContato=${(id, contato) => mudarLinha(id, { contato })} onFeriado=${trocarFeriado} />`
          : html`<p class="vs-vazio">Nenhum fiscal ativo cadastrado.</p>`}
        <${Legenda} editando />
        <div class="vs-sob-salvar"><span class="muted">${ed.mudou ? 'Há mudanças ainda não salvas.' : 'Nada mudou ainda.'}</span>
          <button type="button" disabled=${ocupado} onClick=${cancelar}>Cancelar</button>
          <button type="button" class="primary" disabled=${ocupado || !ed.linhas.length} onClick=${salvar}>${ocupado ? 'Salvando…' : 'Salvar escala'}</button></div>`
      : !comDias.length ? html`<div class="vs-sob-nada"><b>${escala ? 'A escala deste mês está sem dias marcados.' : 'Ainda não há escala para este mês.'}</b>
          <p class="muted">${podeEditar ? 'Use o botão no alto para marcar os dias de cada fiscal.' : mes < atual ? 'Nada foi guardado neste mês.' : 'Ela aparece aqui quando a Coordenação montar.'}</p></div>`
      : html`
        ${hoje ? html`<div class="vs-sob-hoje"><span>Hoje, dia ${dois(hoje)}</span>${deHoje.length
          ? deHoje.map((i) => html`<b>${nomeDe(i)}${i.contato ? html` <small>${i.contato}</small>` : ''}</b>`) : html`<span class="muted">ninguém na escala</span>`}</div>` : ''}
        <${Grade} mes=${mes} linhas=${comDias} feriados=${feriados} nomesFeriados=${nomesFeriados} hoje=${hoje} />
        <${Legenda} />
        <p class="note">${feriados.length ? `Feriados considerados: ${diasEmTexto(feriados)}. ` : ''}${semDias.length ? `Sem dias neste mês: ${semDias.map(nomeDe).join(', ')}. ` : ''}${mes < atual ? 'Mês encerrado, só para consulta. ' : ''}Atualizada por ${nomePessoa(escala.atualizado_por || escala.criado_por)}, ${quandoBR(escala.atualizado_em)}.</p>`}
  </section>`;
}
