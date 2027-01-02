/* Planilha do Excel (.xlsx) sem biblioteca, para o backup: um zip (sem compressão) com alguns arquivos XML.
   montarXLSX([{ nome: 'Abertos', colunas: [{ t: 'Estabelecimento', l: 30 }], linhas: [['Padaria', ...]] }]) → Uint8Array.
   Tudo entra como texto (datas já em dd/mm/aaaa), com a primeira linha em negrito, fixa e com filtro. */
import { zip } from './rh-docx.js?v=209f30cd';

const esc = (t) => String(t ?? '').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const coluna = (i) => { let s = ''; for (i += 1; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
/* O Excel recusa nome de aba com : \ / ? * [ ] e com mais de 31 letras. */
export const nomeAba = (n, usados = new Set()) => {
  const base = (String(n || 'Planilha').replace(/[:\\/?*[\]]/g, ' ').trim() || 'Planilha').slice(0, 31);
  let nome = base;
  for (let k = 2; usados.has(nome.toLowerCase()); k++) nome = base.slice(0, 31 - String(k).length - 1) + ' ' + k;
  usados.add(nome.toLowerCase());
  return nome;
};

function folha({ colunas, linhas }) {
  const ult = coluna(Math.max(0, colunas.length - 1)) + Math.max(1, linhas.length + 1);
  const cel = (v, r, c, s) => `<c r="${coluna(c)}${r}" t="inlineStr"${s ? ` s="${s}"` : ''}><is><t xml:space="preserve">${esc(String(v ?? '').slice(0, 32000))}</t></is></c>`;
  const rows = [`<row r="1">${colunas.map((c, i) => cel(c.t, 1, i, 1)).join('')}</row>`];
  linhas.forEach((l, j) => rows.push(`<row r="${j + 2}">${colunas.map((_, i) => cel(l[i], j + 2, i, 2)).join('')}</row>`));
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `<cols>${colunas.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.l || 16}" customWidth="1"/>`).join('')}</cols>`
    + `<sheetData>${rows.join('')}</sheetData>`
    + (colunas.length ? `<autoFilter ref="A1:${ult}"/>` : '')
    + '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>'
    + '<pageSetup orientation="landscape" paperSize="9"/></worksheet>';
}

export function montarXLSX(abas) {
  const usados = new Set();
  const lista = (abas.length ? abas : [{ nome: 'Planilha', colunas: [], linhas: [] }]).map((a) => ({ ...a, nome: nomeAba(a.nome, usados) }));
  const xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const arquivos = [
    ['[Content_Types].xml', xml + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + lista.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
      + '</Types>'],
    ['_rels/.rels', xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', xml + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'
      + lista.map((a, i) => `<sheet name="${esc(a.nome)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')
      + '</sheets>'
      + (lista.some((a) => a.colunas.length) ? '<definedNames>' + lista.map((a, i) => (a.colunas.length
        ? `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">'${esc(a.nome.replace(/'/g, "''"))}'!$A$1:$${coluna(a.colunas.length - 1)}$${Math.max(1, a.linhas.length + 1)}</definedName>` : '')).join('') + '</definedNames>' : '')
      + '</workbook>'],
    ['xl/_rels/workbook.xml.rels', xml + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
      + lista.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
      + `<Relationship Id="rId${lista.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', xml + '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
      + '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
      + '<fill><patternFill patternType="solid"><fgColor rgb="FFDDEBF7"/><bgColor indexed="64"/></patternFill></fill></fills>'
      + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + '<cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'
      + '<xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>'
      + '<xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs>'
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'],
    ...lista.map((a, i) => [`xl/worksheets/sheet${i + 1}.xml`, folha(a)]),
  ];
  return zip(arquivos);
}
