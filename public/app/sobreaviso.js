/* Aba Sobreaviso: escala do mês numa grade, uma linha por fiscal e uma coluna por dia. A Coordenação e o Administrador montam
   (clicar ou arrastar marca os dias; arrastar pelo nome muda a ordem das linhas); quem tem acesso consulta o mês atual e os outros. No celular, cada fiscal vira um cartão
   com o mês em forma de calendário. As contas ficam em sobreaviso-regras.js. */
import { html, useState, useEffect, useRef, S, q, tentar, confirmar, podeModerar, toast, msgErro, Etiqueta, pessoa, quandoBR, nomePessoa, hojeISO, useNaoSalvo, Falha, lembrado, lembrar, adiantarLeitura } from './base.js?v=4dce7c72';
import { feriadosDoPeriodo, adiantarFeriados, useFeriados } from './feriados.js?v=7fa50eb1';
import { inicioMes, moverMes, diasNoMes, diaSemana, fimDeSemana, horasDia, horasDe, limparDias, diasEmTexto, escalados, pintar, sobreavisoAgora, moverLinha, naOrdem, nomeQueCabe } from './sobreaviso-regras.js?v=ac533512';
import { useLayoutEffect } from '../vendor/preact-htm.mjs?v=9ba34bb6';
import { IconeBaixar } from './icone-baixar.js?v=80e004cb';

const LETRAS = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];
const NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const nomeMes = (mes) => { const [a, m] = mes.split('-').map(Number); const t = new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); return t[0].toUpperCase() + t.slice(1); };
const dois = (n) => String(n).padStart(2, '0');
const nomeDe = (i) => i.servidor || pessoa(i.servidor_id)?.nome || 'Fiscal sem cadastro';
/* Só entram na tabela as pessoas com a caixa "Sobreaviso" marcada em Configurações. */
const marcado = (id) => !!pessoa(id)?.sobreaviso_acesso;
const fiscaisAtivos = () => S.pessoas.filter((p) => p.ativo && p.nivel === 'fiscal' && p.sobreaviso_acesso).sort((a, b) => (a.nome || a.email).localeCompare(b.nome || b.email, 'pt-BR'));

/* O nome do fiscal sempre numa linha só: o que não cabe tem os nomes do meio abreviados (o nome inteiro aparece ao parar o mouse). */
let tela = null;
function NomeNaLinha({ nome }) {
  const caixa = useRef(null), [texto, setTexto] = useState(nome);
  useLayoutEffect(() => {
    const ajustar = () => {
      const el = caixa.current; if (!el?.clientWidth) return;
      tela ??= document.createElement('canvas').getContext('2d');
      const c = getComputedStyle(el); tela.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
      setTexto(nomeQueCabe(nome, (t) => Math.ceil(tela.measureText(t).width) <= el.clientWidth));
    };
    ajustar();
    const r = new ResizeObserver(ajustar); r.observe(caixa.current);
    return () => r.disconnect();
  }, [nome]);
  return html`<b ref=${caixa} title=${texto === nome ? null : nome}>${texto}</b>`;
}

/* Arrastar uma linha pelo nome para mudar a ordem: ela acompanha o mouse e as outras abrem espaço; Esc cancela. */
function useArrastarLinha(onMover) {
  const g = useRef(null), mover = useRef(onMover), [arr, setArr] = useState(null); // arr: { de, para, dy, alt }
  mover.current = onMover;
  useEffect(() => {
    const fim = () => { g.current = null; document.body.classList.remove('vs-arrastando'); setArr(null); };
    const anda = (e) => {
      const d = g.current; if (!d || e.pointerId !== d.id) return;
      const ult = d.meios.length - 1, dy = Math.max(d.meios[0] - d.meios[d.de], Math.min(d.meios[ult] - d.meios[d.de], e.pageY - d.y0));
      if (!d.ativo) { if (Math.abs(e.pageY - d.y0) < 4) return; d.ativo = true; document.body.classList.add('vs-arrastando'); }
      const meio = d.meios[d.de] + dy;
      d.para = d.meios.reduce((n, m, i) => n + (i < d.de ? m + d.alt / 2 < meio : i > d.de ? m - d.alt / 2 <= meio : 0), 0);
      setArr({ de: d.de, para: d.para, dy, alt: d.alt });
    };
    const solta = (e) => { const d = g.current; if (!d || e.pointerId !== d.id) return; fim(); if (d.ativo && d.para !== d.de) mover.current(d.de, d.para); };
    const cancela = (e) => { if (e.pointerId === g.current?.id) fim(); };
    const tecla = (e) => { if (e.key === 'Escape' && g.current) fim(); };
    addEventListener('pointermove', anda); addEventListener('pointerup', solta); addEventListener('pointercancel', cancela); addEventListener('keydown', tecla);
    return () => {
      removeEventListener('pointermove', anda); removeEventListener('pointerup', solta); removeEventListener('pointercancel', cancela); removeEventListener('keydown', tecla);
      document.body.classList.remove('vs-arrastando');
    };
  }, []);
  const pegar = (e, de) => {
    if (e.button !== 0 || (e.pointerType !== 'mouse' && !e.target.closest('.vs-sob-pega'))) return; // com o dedo, só pelos pontinhos: o resto rola a tela
    const linha = e.currentTarget.parentElement, r = [...linha.parentElement.children].slice(1).map((x) => x.getBoundingClientRect());
    g.current = { id: e.pointerId, de, para: de, y0: e.pageY, meios: r.map((x) => x.top + x.height / 2 + scrollY), alt: r.length > 1 ? r[1].top - r[0].top : r[0].height };
  };
  const estilo = (i) => {
    if (!arr) return null;
    if (i === arr.de) return `transform:translateY(${arr.dy}px)`;
    const passo = i > arr.de && i <= arr.para ? -arr.alt : i < arr.de && i >= arr.para ? arr.alt : 0;
    return `transform:translateY(${passo}px)`;
  };
  return { arr, pegar, estilo };
}

/* A grade serve para ver e para editar. Editando: onPintar(id, dias), onFeriado(dia) e onMover(de, para), a posição da linha. */
function Grade({ mes, linhas, feriados, nomesFeriados, hoje, editando, onPintar, onFeriado, onMover }) {
  const { arr, pegar, estilo } = useArrastarLinha(onMover), ordena = editando && linhas.length > 1;
  const tecla = (e, n) => {
    const para = n + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] || 0); if (para === n) return;
    e.preventDefault(); if (para < 0 || para >= linhas.length) return;
    const b = e.currentTarget; onMover(n, para); setTimeout(() => b.focus()); // mudar de lugar na página tira o foco
  };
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
  return html`<div class=${'vs-sob-rolagem' + (editando ? ' editando' : '') + (arr ? ' movendo' : '')}><div class="vs-sob-grade" role="table" aria-label=${'Escala de ' + nomeMes(mes)} style=${'--dias:' + n + ';--vazios:' + diaSemana(mes, 1)}>
    <div class="vs-sob-linha vs-sob-topo" role="row">
      <div class="vs-sob-nome" role="columnheader">${editando ? html`<span>Feriados</span><small>Clique num dia para marcar ou tirar</small>` : 'Fiscal'}</div>
      <div class="vs-sob-dias">${dias.map((d) => editando
        ? html`<button type="button" class=${'vs-sob-dia' + classe(d)} aria-pressed=${feriados.includes(d)} title=${dica(d) + '. Clique para ' + (feriados.includes(d) ? 'tirar' : 'marcar') + ' o feriado'} onClick=${() => onFeriado(d)}><small>${LETRAS[diaSemana(mes, d)]}</small>${d}</button>`
        : html`<div class=${'vs-sob-dia' + classe(d)} role="columnheader" title=${dica(d)}><small>${LETRAS[diaSemana(mes, d)]}</small>${d}</div>`)}</div>
      <div class="vs-sob-horas" role="columnheader">Horas</div>
    </div>
    ${linhas.map((i, n) => html`<div class=${'vs-sob-linha' + (arr?.de === n ? ' solta' : '')} role="row" key=${i.servidor_id || i.servidor} style=${estilo(n)}>
      <div class=${'vs-sob-nome' + (ordena ? ' movel' : '')} role="rowheader" onPointerDown=${ordena ? (e) => pegar(e, n) : null}>
        ${ordena ? html`<button type="button" class="vs-sob-pega" title="Arraste para mudar a ordem" aria-label=${`Mudar a ordem de ${nomeDe(i)}: use as setas para cima e para baixo`} onKeyDown=${(e) => tecla(e, n)}>
          <svg viewBox="0 0 10 16" width="8" height="13" aria-hidden="true"><path d="M2 2h.01M8 2h.01M2 8h.01M8 8h.01M2 14h.01M8 14h.01" /></svg></button>` : ''}
        <${NomeNaLinha} nome=${nomeDe(i)} />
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
  ${editando ? html`<span class="muted">Clique num dia ou arraste para marcar vários. Para mudar a ordem, arraste a linha pelo nome.</span>` : ''}</div>`;

async function baixarExcel(mes, linhas, feriados) {
  const { montarXLSX } = await import('./planilha.js?v=74e0d585');
  const bytes = montarXLSX([{ nome: 'Sobreaviso ' + mes.slice(5, 7) + '-' + mes.slice(0, 4),
    colunas: [{ t: 'Servidor', l: 28 }, { t: 'Dias de sobreaviso', l: 50 }, { t: 'Horas no mês', l: 16 }],
    linhas: linhas.map((i) => [nomeDe(i), i.dias.map(dois).join(', '), horasDe(i.dias, mes, feriados) + ' h']) }]);
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  a.download = `Sobreaviso ${mes.slice(0, 7)}.xlsx`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

/* A escala e os feriados do mês, lidos antes de a aba abrir e lembrados ao voltar. */
const escalaDe = (mes) => ['sobreaviso:' + mes, async () => {
  const escala = await q(S.sb.from('sobreaviso').select('*').eq('mes', mes).maybeSingle());
  // Mês ainda sem escala: ao montar, as linhas começam na ordem da última escala guardada antes dele.
  const antes = !escala && podeModerar() && mes >= inicioMes()
    ? (await S.sb.from('sobreaviso').select('itens').lt('mes', mes).order('mes', { ascending: false }).limit(1)).data : null;
  return { escala, ordem: antes?.[0]?.itens };
}];
const fimDoMes = (mes) => mes.slice(0, 8) + dois(diasNoMes(mes));
Sobreaviso.adiantar = () => { const mes = inicioMes(); return Promise.all([adiantarLeitura(escalaDe(mes)), adiantarFeriados(mes, fimDoMes(mes))]); };
export function Sobreaviso() {
  const atual = inicioMes();
  const [mes, setMes] = useState(atual), [vez, setVez] = useState(0);
  const [chave, lerEscala] = escalaDe(mes);
  const [st, setSt] = useState(() => { const e = lembrado(chave); return { mes: e ? mes : '', escala: null, ...e, erro: '' }; }); // lida: veio do banco agora; só então dá para editar
  const { feriados: doMes } = useFeriados(mes, fimDoMes(mes)), calendario = doMes.filter((f) => f.ativo);
  const [ed, setEd] = useState(null), [ocupado, setOcupado] = useState(false); // ed: { linhas, feriados, mudou }
  const podeEditar = podeModerar() && mes >= atual;

  useEffect(() => {
    let vivo = true;
    lerEscala().then((lido) => { lembrar(chave, lido); if (vivo) setSt({ mes, ...lido, erro: '', lida: true }); }, (e) => vivo && setSt({ mes, escala: null, erro: msgErro(e) }));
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
    setEd({ linhas: naOrdem([...ativos, ...outros], escala?.itens || st.ordem), feriados: escala?.feriados || [], mudou: false });
  };
  const mudarDias = (id, dias) => setEd((e) => e && ({ ...e, mudou: true, linhas: e.linhas.map((x) => (x.servidor_id === id ? { ...x, dias } : x)) }));
  const mudarOrdem = (de, para) => setEd((e) => e && ({ ...e, mudou: true, linhas: moverLinha(e.linhas, de, para) }));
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
            onPintar=${mudarDias} onFeriado=${trocarFeriado} onMover=${mudarOrdem} />`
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
