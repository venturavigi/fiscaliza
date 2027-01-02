/* Aba Sobreaviso: escala do mês numa grade, uma linha por fiscal e uma coluna por dia. A Coordenação e o Administrador montam
   (clicar ou arrastar marca os dias); quem tem acesso consulta o mês atual e os outros. No celular, cada fiscal vira um cartão
   com o mês em forma de calendário. As contas ficam em sobreaviso-regras.js. */
import { html, useState, useEffect, useRef, S, q, tentar, confirmar, podeModerar, toast, msgErro, Etiqueta, pessoa, quandoBR, nomePessoa, hojeISO, useNaoSalvo, Falha, lembrado, lembrar, adiantarLeitura } from './base.js?v=1b00bd99';
import { feriadosDoPeriodo, adiantarFeriados, useFeriados } from './feriados.js?v=c6c65688';
import { inicioMes, moverMes, diasNoMes, diaSemana, fimDeSemana, horasDia, horasDe, limparDias, diasEmTexto, escalados, pintar, sobreavisoAgora } from './sobreaviso-regras.js?v=dc6dec99';
import { ValorSobreaviso } from './folha-escala.js?v=194d23c9';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';

const LETRAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const nomeMes = (mes) => { const [a, m] = mes.split('-').map(Number); const t = new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
const dois = (n) => String(n).padStart(2, '0');
const nomeDe = (i) => i.servidor || pessoa(i.servidor_id)?.nome || 'Fiscal sem cadastro';
/* Só entram na tabela as pessoas com a caixa "Sobreaviso" marcada em Configurações. */
const marcado = (id) => !!pessoa(id)?.sobreaviso_acesso;
const fiscaisAtivos = () => S.pessoas.filter((p) => p.ativo && p.nivel === 'fiscal' && p.sobreaviso_acesso).sort((a, b) => (a.nome || a.email).localeCompare(b.nome || b.email, 'pt-BR'));

/* A grade serve para ver e para editar. Editando: onPintar(id, dias) e onFeriado(dia). */
function Grade({ mes, linhas, feriados, nomesFeriados, hoje, editando, onPintar, onFeriado }) {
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
      <div class="vs-sob-nome" role="columnheader">${editando ? html`<span>Feriados</span><small>Clique num dia para marcar ou tirar</small>` : 'Fiscal'}</div>
      <div class="vs-sob-dias">${dias.map((d) => editando
        ? html`<button type="button" class=${'vs-sob-dia' + classe(d)} aria-pressed=${feriados.includes(d)} title=${dica(d) + '. Clique para ' + (feriados.includes(d) ? 'tirar' : 'marcar') + ' o feriado'} onClick=${() => onFeriado(d)}><small>${LETRAS[diaSemana(mes, d)]}</small>${d}</button>`
        : html`<div class=${'vs-sob-dia' + classe(d)} role="columnheader" title=${dica(d)}><small>${LETRAS[diaSemana(mes, d)]}</small>${d}</div>`)}</div>
      <div class="vs-sob-horas" role="columnheader">Horas</div>
    </div>
    ${linhas.map((i) => html`<div class="vs-sob-linha" role="row" key=${i.servidor_id || i.servidor}>
      <div class="vs-sob-nome" role="rowheader"><b>${nomeDe(i)}</b>
        <${Etiqueta} equipeId=${pessoa(i.servidor_id)?.equipe_id} /></div>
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
  const { montarXLSX } = await import('./planilha.js?v=74e0d585');
  const bytes = montarXLSX([{ nome: 'Sobreaviso ' + mes.slice(5, 7) + '-' + mes.slice(0, 4),
    colunas: [{ t: 'Servidor', l: 28 }, { t: 'Dias de sobreaviso', l: 50 }, { t: 'Horas no mês', l: 16 }],
    linhas: linhas.map((i) => [nomeDe(i), i.dias.map(dois).join(', '), horasDe(i.dias, mes, feriados) + ' h']) }]);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `Sobreaviso ${mes.slice(0, 7)}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* A escala e os feriados do mês, lidos antes de a aba abrir e lembrados ao voltar. */
const escalaDe = (mes) => ['sobreaviso:' + mes, () => q(S.sb.from('sobreaviso').select('*').eq('mes', mes).maybeSingle())];
const fimDoMes = (mes) => mes.slice(0, 8) + dois(diasNoMes(mes));
Sobreaviso.adiantar = () => { const mes = inicioMes(); return Promise.all([adiantarLeitura(escalaDe(mes)), adiantarFeriados(mes, fimDoMes(mes))]); };
export function Sobreaviso() {
  const atual = inicioMes();
  const [mes, setMes] = useState(atual), [vez, setVez] = useState(0);
  const [chave, lerEscala] = escalaDe(mes);
  const [st, setSt] = useState(() => { const e = lembrado(chave); return { mes: e === undefined ? '' : mes, escala: e ?? null, erro: '' }; }); // lida: veio do banco agora; só então dá para editar
  const { feriados: doMes } = useFeriados(mes, fimDoMes(mes)), calendario = doMes.filter((f) => f.ativo);
  const [ed, setEd] = useState(null), [ocupado, setOcupado] = useState(false); // ed: { linhas, feriados, mudou }
  const podeEditar = podeModerar() && mes >= atual;

  useEffect(() => {
    let vivo = true;
    lerEscala().then((escala) => { lembrar(chave, escala); if (vivo) setSt({ mes, escala, erro: '', lida: true }); }, (e) => vivo && setSt({ mes, escala: null, erro: msgErro(e) }));
    return () => { vivo = false; };
  }, [mes, vez]);
  useNaoSalvo(ed?.mudou); // pergunta antes de trocar de aba ou fechar a página

  const pronto = st.mes === mes, escala = pronto ? st.escala : null;
  const todas = (escala?.itens || []).map((i) => ({ ...i, dias: limparDias(i.dias, mes) }));
  const linhas = todas.filter((i) => marcado(i.servidor_id)), escondidas = todas.filter((i) => !marcado(i.servidor_id) && i.dias.length);
  const comDias = linhas.filter((i) => i.dias.length), semDias = linhas.filter((i) => !i.dias.length);
  const nomesFeriados = Object.fromEntries(calendario.map((f) => [Number(f.dia.slice(8, 10)), f.nome]));
  const feriados = [...new Set([...(escala?.feriados || []), ...Object.keys(nomesFeriados).map(Number)])];
  const hoje = mes === atual ? new Date().getDate() : 0, deHoje = hoje ? escalados(linhas, hoje) : [];

  const podeSair = async () => !ed?.mudou || confirmar('Sair sem salvar as mudanças da escala?', { ok: 'Sair sem salvar', cancel: 'Continuar editando', danger: true });
  const irPara = async (m) => { if (!(await podeSair())) return; setEd(null); setMes(m); };
  const cancelar = async () => { if (await podeSair()) setEd(null); };
  const editar = () => {
    const guardado = new Map(linhas.map((i) => [i.servidor_id, i]));
    const ativos = fiscaisAtivos().map((p) => { const g = guardado.get(p.id); return { ...g, servidor_id: p.id, servidor: p.nome || p.email, dias: g?.dias || [] }; });
    const outros = linhas.filter((i) => i.dias.length && !ativos.some((a) => a.servidor_id === i.servidor_id));
    setEd({ linhas: [...ativos, ...outros], feriados: escala?.feriados || [], mudou: false });
  };
  const mudarDias = (id, dias) => setEd((e) => e && ({ ...e, mudou: true, linhas: e.linhas.map((x) => (x.servidor_id === id ? { ...x, dias } : x)) }));
  const trocarFeriado = (d) => setEd((e) => ({ ...e, mudou: true, feriados: pintar(e.feriados, d, d, !e.feriados.includes(d)) }));
  const salvar = async () => {
    setOcupado(true);
    try {
      // Quem não aparece (caixa desmarcada) continua guardado na escala: volta a aparecer se for marcado de novo.
      const itens = [...ed.linhas.map((x) => ({ ...x, dias: limparDias(x.dias, mes) })), ...escondidas];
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
        ${comDias.length ? html`<button type="button" onClick=${() => baixarExcel(mes, linhas, feriados).catch((e) => toast(msgErro(e)))}><${IconeBaixar} />Baixar em Excel</button>` : ''}
        ${podeEditar && pronto && !st.erro ? html`<button type="button" class="primary" disabled=${!st.lida} onClick=${editar}>${escala ? 'Editar escala' : 'Montar escala'}</button>` : ''}</div>` : ''}
    </div>
    ${!pronto ? html`<p class="vs-vazio">Carregando…</p>` : st.erro ? html`<${Falha} erro=${st.erro} tentar=${() => setVez(vez + 1)} />`
      : ed ? html`
        ${ed.linhas.length ? html`<${Grade} mes=${mes} linhas=${ed.linhas} feriados=${ed.feriados} nomesFeriados=${nomesFeriados} hoje=${hoje} editando
            onPintar=${mudarDias} onFeriado=${trocarFeriado} />`
          : html`<p class="vs-vazio">Nenhum fiscal está marcado para o sobreaviso. Marque a caixa "Sobreaviso" de cada um em <a href="#/usuarios">Configurações</a>.</p>`}
        <${Legenda} editando />
        <div class="vs-sob-salvar"><span class="muted">${ed.mudou ? 'Há mudanças ainda não salvas.' : 'Nada mudou ainda.'}</span>
          <button type="button" disabled=${ocupado} onClick=${cancelar}>Cancelar</button>
          <button type="button" class="primary" disabled=${ocupado || !ed.linhas.length} onClick=${salvar}>${ocupado ? 'Salvando…' : 'Salvar escala'}</button></div>`
      : !comDias.length ? html`<div class="vs-sob-nada"><b>${escondidas.length && !podeModerar() ? 'Ninguém para mostrar neste mês.' : escondidas.length ? 'Ninguém marcado para o sobreaviso tem dias neste mês.' : escala ? 'A escala deste mês está sem dias marcados.' : 'Ainda não há escala para este mês.'}</b>
          <p class="muted">${podeEditar && escondidas.length && !fiscaisAtivos().length ? 'Marque os fiscais em Configurações e eles voltam a aparecer aqui.' : podeEditar ? 'Use o botão no alto para marcar os dias de cada fiscal.' : mes < atual ? 'Nada foi guardado neste mês.' : 'Ela aparece aqui quando a Coordenação montar.'}</p></div>`
      : html`
        <${Grade} mes=${mes} linhas=${comDias} feriados=${feriados} nomesFeriados=${nomesFeriados} hoje=${hoje} />
        ${hoje ? html`<div class="vs-sob-hoje"><span>Hoje, dia ${dois(hoje)}</span>${deHoje.length
          ? deHoje.map((i) => html`<b>${nomeDe(i)}</b>`) : html`<span class="muted">ninguém na escala</span>`}</div>` : ''}
        <${ValorSobreaviso} mes=${mes} vez=${vez} />
        <${Legenda} />
        <p class="note">${feriados.length ? `Feriados considerados: ${diasEmTexto(feriados)}. ` : ''}${semDias.length ? `Sem dias neste mês: ${semDias.map(nomeDe).join(', ')}. ` : ''}${mes < atual ? 'Mês encerrado, só para consulta. ' : ''}Atualizada por ${nomePessoa(escala.atualizado_por || escala.criado_por)}, ${quandoBR(escala.atualizado_em)}.</p>`}
  </section>`;
}

/* Aviso no cabeçalho para a própria pessoa, no dia em que ela está escalada (e de madrugada, até o plantão de ontem acabar). */
export function AvisoSobreaviso() {
  const [st, set] = useState(null);
  const id = S.user?.id, ver = !!S.perfil?.sobreaviso_acesso;
  useEffect(() => {
    if (!ver) { set(null); return; }
    let vivo = true;
    const conferir = async () => {
      const agora = new Date(), mes = inicioMes(agora), prox = moverMes(mes, 1);
      const { data, error } = await S.sb.from('sobreaviso').select('mes,itens,feriados').in('mes', [moverMes(mes, -1), mes, moverMes(mes, 1)]);
      if (error || !vivo) return; // sem conexão: fica o que já estava na tela
      const cal = await feriadosDoPeriodo(moverMes(mes, -1), prox.slice(0, 8) + dois(diasNoMes(prox))).catch(() => []);
      if (vivo) set(sobreavisoAgora(data, id, agora, (m) => cal.filter((f) => f.ativo && f.dia.startsWith(m.slice(0, 7))).map((f) => Number(f.dia.slice(8, 10)))));
    };
    const volta = () => { if (document.visibilityState === 'visible') conferir(); };
    conferir(); const t = setInterval(conferir, 300000);
    addEventListener('vs-mudou', conferir); document.addEventListener('visibilitychange', volta);
    return () => { vivo = false; clearInterval(t); removeEventListener('vs-mudou', conferir); document.removeEventListener('visibilitychange', volta); };
  }, [id, ver]);
  if (!st) return null;
  const [, m, d] = st.dia.split('-'), quando = `termina ${st.dia === hojeISO() ? 'hoje' : `${NOMES[diaSemana(st.dia, Number(d))]}, ${d}/${m}`}, às ${st.hora}h`;
  return html`<a class="vs-sob-chip" href="#/sobreaviso" title=${'Você está de sobreaviso: ' + quando + '. Clique para ver a escala.'}><b><i>Você está </i>de sobreaviso</b><span>${quando}</span></a>`;
}
