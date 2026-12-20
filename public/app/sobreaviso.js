/* Escala mensal de sobreaviso. A Coordenação monta o mês; a equipe consulta o atual e o histórico. */
import { html, useState, useEffect, useRef, S, q, tentar, podeModerar, toast } from './base.js?v=8';
import { feriadosDoPeriodo, alternarFeriado } from './feriados.js?v=1';

const inicioMes = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
function moverMes(mes, passo) {
  const [ano, numero] = mes.split('-').map(Number), d = new Date(ano, numero - 1 + passo, 1);
  return inicioMes(d);
}
const diasNoMes = (mes) => { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); };
const nomeMes = (mes) => { const [a, m] = mes.split('-').map(Number); return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); };
const diaSemana = (mes, dia) => { const [a, m] = mes.split('-').map(Number); return new Date(a, m - 1, dia).getDay(); };
const horasDia = (mes, dia, feriados) => diaSemana(mes, dia) === 0 || diaSemana(mes, dia) === 6 || feriados.includes(dia) ? 24 : 12;
const formatarDias = (dias) => [...new Set((dias || []).map(Number))].sort((a, b) => a - b).map((d) => String(d).padStart(2, '0')).join(', ') || '—';
const horasFiscal = (item, mes, feriados) => (item.dias || []).reduce((s, dia) => s + horasDia(mes, Number(dia), feriados), 0);
const nomeFiscal = (id) => { const p = S.pessoas.find((x) => x.id === id); return p?.nome || p?.email || ''; };
const fiscaisAtivos = () => S.pessoas.filter((p) => p.ativo && p.nivel === 'fiscal').sort((a, b) => (a.nome || a.email).localeCompare(b.nome || b.email, 'pt-BR'));

function Sobreaviso() {
  const [mes, setMes] = useState(inicioMes());
  const [escala, setEscala] = useState(null), [carregando, setCarregando] = useState(true), [erro, setErro] = useState('');
  const [editando, setEditando] = useState(false), [feriados, setFeriados] = useState([]), [linhas, setLinhas] = useState([]), [ocupado, setOcupado] = useState(false);
  const [feriadosNacionais, setFeriadosNacionais] = useState([]);
  const arrasto = useRef(null);
  const atual = inicioMes();
  const podeEditar = podeModerar() && mes >= atual;

  const carregar = async () => {
    setCarregando(true); setErro('');
    try {
      const { data, error } = await S.sb.from('sobreaviso').select('mes,feriados,itens,atualizado_em').eq('mes', mes).maybeSingle();
      if (error) throw error;
      setEscala(data || null);
    } catch (e) { setErro(e.message || 'Não foi possível carregar a escala.'); }
    finally { setCarregando(false); }
  };
  useEffect(() => { setEditando(false); carregar(); }, [mes]);
  useEffect(() => { const [a] = mes.split('-').map(Number); feriadosDoPeriodo(`${a}-01-01`, `${a}-12-31`).then(setFeriadosNacionais); }, [mes]);
  useEffect(() => {
    const parar = () => { arrasto.current = null; };
    window.addEventListener('pointerup', parar); window.addEventListener('pointercancel', parar);
    return () => { window.removeEventListener('pointerup', parar); window.removeEventListener('pointercancel', parar); };
  }, []);

  const abrirEdicao = () => {
    const guardadas = escala?.itens || [], porId = new Map(guardadas.map((i) => [i.servidor_id, i]));
    const ativas = fiscaisAtivos().map((p) => ({ servidor_id: p.id, servidor: p.nome || p.email, contato: porId.get(p.id)?.contato || '', dias: porId.get(p.id)?.dias || [] }));
    const existentes = guardadas.filter((i) => !ativas.some((a) => a.servidor_id === i.servidor_id));
    setLinhas([...ativas, ...existentes]); setFeriados(escala?.feriados || []); setEditando(true);
  };
  const trocarLinha = (id, campo, valor) => setLinhas((xs) => xs.map((x) => x.servidor_id === id ? { ...x, [campo]: valor } : x));
  const definirDia = (id, dia, selecionar) => setLinhas((xs) => xs.map((x) => {
    if (x.servidor_id !== id) return x;
    const tem = x.dias.includes(dia);
    return selecionar === tem ? x : { ...x, dias: selecionar ? [...x.dias, dia].sort((a, b) => a - b) : x.dias.filter((d) => d !== dia) };
  }));
  const iniciarArrasto = (e, id, dia, selecionado) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault(); arrasto.current = { servidor_id: id, selecionar: !selecionado };
    definirDia(id, dia, !selecionado);
  };
  const passarDia = (id, dia) => { if (arrasto.current?.servidor_id === id) definirDia(id, dia, arrasto.current.selecionar); };
  const salvar = async () => {
    setOcupado(true);
    try {
      const dados = { mes, feriados: [...new Set(feriados)].sort((a, b) => a - b), itens: linhas.map((x) => ({
        servidor_id: x.servidor_id, servidor: x.servidor, contato: String(x.contato || '').trim().slice(0, 40),
        dias: [...new Set(x.dias.map(Number))].filter((d) => d >= 1 && d <= diasNoMes(mes)).sort((a, b) => a - b),
      })) };
      await tentar(() => q(S.sb.from('sobreaviso').upsert(dados, { onConflict: 'mes' })), 'Escala salva.');
      setEditando(false); await carregar();
    } catch (e) { /* tentar já mostra a mensagem */ }
    finally { setOcupado(false); }
  };
  const dataEscala = escala?.itens || [];
  const linhasVisiveis = dataEscala.map((i) => ({ ...i, servidor: i.servidor || nomeFiscal(i.servidor_id) || 'Fiscal sem cadastro' }));
  const diasFeriadosNacionais = feriadosNacionais.filter((f) => f.ativo && f.dia.startsWith(mes.slice(0, 7))).map((f) => Number(f.dia.slice(8, 10)));
  const feriadosAtivos = [...new Set([...(escala?.feriados || []), ...diasFeriadosNacionais])];
  const total = linhasVisiveis.reduce((n, i) => n + horasFiscal(i, mes, feriadosAtivos), 0);
  const numeros = Array.from({ length: diasNoMes(mes) }, (_, i) => i + 1);

  return html`<section class="panel vs-sobreaviso">
    <div class="vs-cab"><div><h2>Sobreaviso</h2><p class="note">Dias atribuídos por fiscal · dias úteis: 18h–06h (12 horas); sábados, domingos e feriados: 24 horas.</p></div>
      ${podeEditar && !editando ? html`<button class="primary" type="button" onClick=${abrirEdicao}>${escala ? 'Editar escala' : 'Montar escala'}</button>` : ''}</div>
    <div class="vs-sobreaviso-mes"><button type="button" aria-label="Mês anterior" title="Mês anterior" onClick=${() => setMes(moverMes(mes, -1))}>‹</button>
      <h3>${nomeMes(mes)}</h3><button type="button" aria-label="Próximo mês" title="Próximo mês" onClick=${() => setMes(moverMes(mes, 1))}>›</button>
      ${mes !== atual ? html`<button type="button" onClick=${() => setMes(atual)}>Mês atual</button>` : ''}</div>
    ${carregando ? html`<p class="vs-vazio">Carregando…</p>` : erro ? html`<p class="red">${erro}</p>` : ''}
    ${!carregando && !erro && !escala ? html`<p class="vs-vazio">Nenhuma escala cadastrada para este mês.${podeEditar ? ' Clique em “Montar escala” para preparar os dias.' : ' A Coordenação ainda não publicou os dias.'}</p>` : ''}
    ${!carregando && !erro && escala && !editando ? html`<div class="scroll"><table class="vs-tab vs-sobreaviso-tab"><thead><tr><th>Servidor</th><th>Dias de sobreaviso</th><th>Contato</th><th class="c">Horas no mês</th></tr></thead><tbody>
      ${linhasVisiveis.map((i) => html`<tr><td>${i.servidor}</td><td>${formatarDias(i.dias)}</td><td>${i.contato || '—'}</td><td class="c"><b>${horasFiscal(i, mes, feriadosAtivos)} h</b></td></tr>`)}
      ${!linhasVisiveis.length ? html`<tr><td colspan="4" class="vs-vazio">Ainda não há fiscais cadastrados nesta escala.</td></tr>` : ''}
      </tbody>${linhasVisiveis.length ? html`<tfoot><tr><th colspan="3">Total de horas atribuídas</th><th class="c">${total} h</th></tr></tfoot>` : ''}</table></div>
      ${escala.feriados?.length ? html`<p class="note">Feriados considerados: ${escala.feriados.map((d) => String(d).padStart(2, '0')).join(', ')}.</p>` : ''}
      <p class="note">${mes < atual ? 'Histórico da escala.' : 'A escala é compartilhada com os fiscais.'}${escala.atualizado_em ? ' Atualizada em ' + new Date(escala.atualizado_em).toLocaleDateString('pt-BR') + '.' : ''}</p>` : ''}
    ${!editando && linhasVisiveis.length ? html`<div class="vs-linha vs-sobreaviso-export"><button type="button" onClick=${async () => { const { montarXLSX } = await import('./planilha.js?v=1'); const bytes = montarXLSX([{ nome: 'Sobreaviso', colunas: [{ t: 'Servidor', l: 28 }, { t: 'Dias de sobreaviso', l: 50 }, { t: 'Contato', l: 22 }, { t: 'Horas no mês', l: 16 }], linhas: linhasVisiveis.map((i) => [i.servidor, formatarDias(i.dias), i.contato || '', horasFiscal(i, mes, feriadosAtivos) + ' h']) }]); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes])); a.download = `sobreaviso-${mes}.xlsx`; a.click(); URL.revokeObjectURL(a.href); }}>Exportar Excel</button><button type="button" onClick=${async () => { const { baixarPDF } = await import('./rh-pdf.js?v=1'); await baixarPDF({ nome: `Sobreaviso ${nomeMes(mes)}`, cabecalho: 'nenhum' }, [{ t: 'titulo', texto: `Sobreaviso · ${nomeMes(mes)}`, centro: true }, { t: 'tabela', colunas: ['Servidor', 'Dias de sobreaviso', 'Contato', 'Horas no mês'], linhas: linhasVisiveis.map((i) => [i.servidor, formatarDias(i.dias), i.contato || '—', horasFiscal(i, mes, feriadosAtivos) + ' h']), larguras: [0.22, 0.42, 0.20, 0.16] }], `sobreaviso-${mes}.pdf`); }}>Exportar PDF</button></div>` : ''}
    ${editando ? html`<div class="vs-sobreaviso-edicao">
      <p class="note">Marque os dias de cada fiscal. Para feriados locais, marque a data na faixa “Feriados”; ela contará 24 horas. Os dias especiais também contam 24 horas quando atribuídos.</p>
      <div class="vs-sobreaviso-feriados"><b>Feriados</b>${numeros.map((dia) => html`<button type="button" class=${feriados.includes(dia) ? 'feriado ativo' : 'feriado'} aria-pressed=${feriados.includes(dia)} title=${'Marcar dia ' + dia + ' como feriado (24 horas)'} onClick=${() => setFeriados((xs) => xs.includes(dia) ? xs.filter((d) => d !== dia) : [...xs, dia].sort((a, b) => a - b))}>${dia}</button>`)}</div>
      <div class="vs-sobreaviso-edicao-linhas">${linhas.map((i) => html`<article class="vs-sobreaviso-fiscal">
        <div class="vs-sobreaviso-fiscal-top"><b>${i.servidor}</b><label>Contato<input type="text" maxlength="40" autocomplete="tel" placeholder="Telefone" value=${i.contato} onInput=${(e) => trocarLinha(i.servidor_id, 'contato', e.target.value)} /></label><strong>${horasFiscal(i, mes, feriados)} h</strong></div>
        <div class="vs-sobreaviso-dias" aria-label=${'Dias de sobreaviso de ' + i.servidor}>${numeros.map((dia) => {
          const selecionado = i.dias.includes(dia), feriado = feriados.includes(dia), especial = diaSemana(mes, dia) === 0 || diaSemana(mes, dia) === 6 || feriado;
          return html`<button type="button" class=${'dia' + (selecionado ? ' selecionado' : '') + (especial ? ' especial' : '')} aria-pressed=${selecionado}
            title=${`Dia ${dia}: ${especial ? '24 horas' : '12 horas'}${feriado ? ', feriado' : diaSemana(mes, dia) === 0 || diaSemana(mes, dia) === 6 ? ', fim de semana' : ''}`}
            onPointerDown=${(e) => iniciarArrasto(e, i.servidor_id, dia, selecionado)} onPointerEnter=${() => passarDia(i.servidor_id, dia)}
            onClick=${(e) => { if (e.detail === 0) definirDia(i.servidor_id, dia, !selecionado); }}>${String(dia).padStart(2, '0')}</button>`;
        })}</div></article>`)}</div>
      ${!linhas.length ? html`<p class="vs-vazio">Nenhum fiscal ativo cadastrado.</p>` : ''}
      <div class="vs-acoes"><button type="button" onClick=${() => setEditando(false)}>Cancelar</button><button type="button" class="primary" disabled=${ocupado} onClick=${salvar}>${ocupado ? 'Salvando…' : 'Salvar escala'}</button></div>
    </div>` : ''}
  </section>`;
}

export { Sobreaviso };

