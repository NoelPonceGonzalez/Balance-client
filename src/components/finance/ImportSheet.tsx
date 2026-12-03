/**
 * 5.E — Importar extractos (CSV, Excel, PDF con texto). Todo se lee en el dispositivo; al servidor solo van las filas
 * que el usuario revisó, con su tipo elegido. Pasos: archivo → hoja y columnas → vista previa (duplicados) →
 * confirmar → resultado. Historial con «Deshacer» (o el motivo por el que no se puede).
 */
import { useEffect, useMemo, useState } from 'react';
import { Modal } from '@/components/Modal';
import { FormGroup, Notice, VerbChips } from '@/components/finance/FormKit';
import { Line, Section, money } from '@/components/finance/Figures';
import { api, ApiError } from '@/lib/api';
import { suggestCategories } from '@/lib/category-suggest';
import { createIntent } from '@/lib/idempotency';
import { readCsv } from '@/lib/csv-read';
import { readXlsx } from '@/lib/xlsx-read';
import { readPdf } from '@/lib/pdf-read';
import { detectDateOrder, detectDecimal, guessColumns, guessHeaderRow, mapRows, rowsFromText, type ColumnMap, type DateOrder, type DecimalMark, type ImportField } from '@/lib/import-map';
import { IMPORT_BATCH_MAX, candidatesOf, decodeText, fileHash, fileKindOf, partition, totals, typesFromSign, type FileKind, type RowChoice } from '@/lib/import-flow';
import { formatDay } from '@/lib/format';
import { saveErrorText } from '@/lib/save-feedback';
import type { AccountRow } from '@/lib/types';
import { cn } from '@/lib/utils';

const MAX_FILE = 10 * 1024 * 1024;
type Verdict = { row: number; kind: 'new' | 'external_id' | 'same_file' | 'exact' | 'grouped_overlap' | 'possible' | 'repeated'; blocked: boolean; needsConfirm: boolean };
type History = { id: string; createdAt: string; fileName: string; fileKind: string; part: number; parts: number; rowCount: number; imported: number; status: 'applied' | 'undone' | 'failed'; failure: string };

const VERDICT_TEXT: Record<Verdict['kind'], string> = {
  new: '',
  external_id: 'Ya importada (mismo id del banco)',
  same_file: 'Ya importada (mismo archivo)',
  exact: 'Igual a un movimiento apuntado: confirma',
  grouped_overlap: 'La cubre un gasto agrupado: confirma',
  possible: 'Mismo importe en fechas cercanas',
  repeated: 'Repetida en el archivo',
};
const FIELDS: { id: ImportField; label: string }[] = [
  { id: 'date', label: 'Fecha' }, { id: 'description', label: 'Concepto' }, { id: 'amount', label: 'Importe' }, { id: 'debit', label: 'Cargo' },
  { id: 'credit', label: 'Abono' }, { id: 'externalId', label: 'Id del banco' }, { id: 'currency', label: 'Divisa' }, { id: 'category', label: 'Categoría' },
];
const selectClass = 'min-w-0 max-w-[60%] truncate rounded-xl bg-slate-100/80 px-2 py-1.5 text-right text-[14px] font-semibold outline-none dark:bg-white/[0.08]';

export function ImportSheet({ hidden = false, onClose }: { hidden?: boolean; onClose: () => void }) {
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [accountId, setAccountId] = useState('');
  const [file, setFile] = useState<{ name: string; kind: FileKind; hash: string } | null>(null);
  const [sheets, setSheets] = useState<{ name: string; rows: string[][] }[]>([]);
  const [sheet, setSheet] = useState(0);
  const [header, setHeader] = useState(0);
  const [columns, setColumns] = useState<ColumnMap>({});
  const [decimal, setDecimal] = useState<DecimalMark>(',');
  const [dateOrder, setDateOrder] = useState<DateOrder>('dmy');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [choices, setChoices] = useState<Record<number, RowChoice>>({});
  const [verdicts, setVerdicts] = useState<Record<number, Verdict>>({});
  const [checked, setChecked] = useState(false);
  const [splitOk, setSplitOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ saved: number; parts: number; failedPart: number | null; message: string } | null>(null);
  const [history, setHistory] = useState<History[]>([]);
  const [intent] = useState(() => createIntent('imports'));
  // MACROFASE 05: categorías sugeridas para las filas sin categoría; solo se usan si el usuario lo marca.
  const [catHints, setCatHints] = useState<Record<number, string>>({});
  const [useHints, setUseHints] = useState(false);

  const loadHistory = async () => {
    try {
      setHistory((await api<{ imports: History[] }>('/api/imports')).imports);
    } catch {
      /* el historial es secundario */
    }
  };
  useEffect(() => {
    void (async () => {
      try {
        const data = await api<{ accounts: AccountRow[] }>('/api/accounts');
        const usable = data.accounts.filter((account) => !account.archived && account.tracking === 'balance');
        setAccounts(usable);
        setAccountId((current) => current || usable[0]?._id || '');
      } catch (err) {
        setError(saveErrorText(err));
      }
    })();
    void loadHistory();
  }, []);

  const account = accounts.find((item) => item._id === accountId) || null;
  const rows = sheets[sheet]?.rows || [];
  const mapped = useMemo(() => (rows.length ? mapRows(rows, { header, columns, decimal, dateOrder, currency: account?.currency || 'EUR' }) : []), [rows, header, columns, decimal, dateOrder, account?.currency]);
  const ready = useMemo(() => candidatesOf(mapped, choices, account?.currency || 'EUR'), [mapped, choices, account?.currency]);
  const parts = partition(ready.candidates);
  const blockedIncluded = ready.candidates.filter((item) => verdicts[item.row]?.blocked);
  const unconfirmed = ready.candidates.filter((item) => verdicts[item.row]?.needsConfirm && !choices[item.row]?.confirm);

  const resetMapping = (nextRows: string[][]) => {
    const head = guessHeaderRow(nextRows);
    const guessed = guessColumns(nextRows[head] || []);
    setHeader(head);
    setColumns(guessed);
    const body = nextRows.slice(head + 1, head + 40);
    const amountCol = guessed.amount ?? guessed.debit ?? guessed.credit;
    setDecimal(detectDecimal(amountCol == null ? [] : body.map((row) => row[amountCol] || '')));
    setDateOrder(detectDateOrder(guessed.date == null ? [] : body.map((row) => row[guessed.date as number] || '')));
    const next: Record<number, RowChoice> = {};
    for (let index = 1; index < nextRows.length - head; index += 1) next[index] = { include: true, type: null, confirm: false };
    setChoices(next);
    setVerdicts({});
    setChecked(false);
  };

  const pick = async (input: File | undefined) => {
    setError('');
    setResult(null);
    setWarnings([]);
    setSheets([]);
    setFile(null);
    if (!input) return;
    if (input.size > MAX_FILE) { setError('El archivo es demasiado grande (máximo 10 MB).'); return; }
    setBusy(true);
    try {
      const bytes = new Uint8Array(await input.arrayBuffer());
      const kind = fileKindOf(input.name, bytes.subarray(0, 8));
      const hash = await fileHash(bytes);
      let found: { name: string; rows: string[][] }[] = [];
      let notes: string[] = [];
      if (kind === 'csv') {
        const read = readCsv(decodeText(bytes));
        found = [{ name: input.name, rows: read.rows }];
        notes = read.warnings;
      } else if (kind === 'xlsx') {
        const read = await readXlsx(bytes);
        found = read.sheets.filter((item) => item.rows.length);
        notes = read.warnings;
      } else if (kind === 'pdf') {
        const read = await readPdf(bytes);
        notes = read.warnings;
        if (read.kind !== 'text') { setWarnings(notes); setError(read.kind === 'protected' ? 'El PDF está protegido.' : read.kind === 'scanned' ? 'Es un PDF escaneado: no tiene texto que leer.' : 'Este PDF no se puede leer aquí.'); return; }
        const table = rowsFromText(read.lines);
        if (table.length < 2) { setWarnings(notes); setError('No se han encontrado líneas con fecha, concepto e importe en el PDF.'); return; }
        found = [{ name: input.name, rows: table }];
      } else {
        setError('Usa un CSV, un Excel (.xlsx) o un PDF con texto.');
        return;
      }
      if (!found.length || !found[0].rows.length) { setError('El archivo no tiene filas.'); return; }
      setFile({ name: input.name.slice(0, 120), kind, hash });
      setSheets(found);
      setSheet(0);
      setWarnings(notes);
      resetMapping(found[0].rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se ha podido leer el archivo.');
    } finally {
      setBusy(false);
    }
  };

  const suggestFor = async (items: { row: number; description: string; amount: number; type: 'income' | 'expense'; category: string }[]) => {
    try {
      const need = items.filter((item) => !item.category && item.description).slice(0, 300);
      const found: Record<number, string> = {};
      for (let start = 0; start < need.length; start += 100) {
        const part = need.slice(start, start + 100);
        const out = await suggestCategories(part.map((item) => ({ description: item.description, amount: item.amount, direction: item.type === 'income' ? 'in' : 'out' })));
        part.forEach((item, index) => { const name = out[index]?.category; if (name) found[item.row] = name; });
      }
      setCatHints(found);
    } catch {
      setCatHints({});
    }
  };

  const choose = (row: number, patch: Partial<RowChoice>) => {
    setChoices((current) => ({ ...current, [row]: { ...(current[row] || { include: true, type: null, confirm: false }), ...patch } }));
    setChecked(false);
  };

  const check = async () => {
    if (!file || !accountId || !ready.candidates.length) return;
    setBusy(true);
    setError('');
    try {
      const found: Record<number, Verdict> = {};
      for (const part of parts) {
        const data = await api<{ verdicts: Verdict[] }>('/api/imports/preview', { method: 'POST', body: JSON.stringify({ accountId, fileHash: file.hash, rows: part }) });
        for (const verdict of data.verdicts) found[verdict.row] = verdict;
      }
      setVerdicts(found);
      setChecked(true);
      void suggestFor(ready.candidates);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!file || !checked || blockedIncluded.length || unconfirmed.length || ready.missingType.length || (parts.length > 1 && !splitOk)) return;
    setBusy(true);
    setError('');
    let saved = 0;
    for (let index = 0; index < parts.length; index += 1) {
      const rowsOut = parts[index].map((item) => (useHints && !item.category && catHints[item.row] ? { ...item, category: catHints[item.row] } : item));
      const body = { accountId, fileName: file.name, fileKind: file.kind, fileHash: file.hash, part: index + 1, parts: parts.length, rows: rowsOut, confirmed: parts[index].filter((item) => choices[item.row]?.confirm).map((item) => item.row) };
      try {
        const data = await api<{ imported: number }>('/api/imports', { method: 'POST', body: JSON.stringify(body), idempotencyKey: intent.keyFor([file.hash, accountId, index, body.rows.map((item) => [item.row, item.type, item.amount])]) });
        intent.settle();
        saved += data.imported;
      } catch (err) {
        // Los lotes anteriores ya están guardados (y se ven en el historial); este y los siguientes, no.
        setResult({ saved, parts: parts.length, failedPart: index + 1, message: err instanceof ApiError ? err.message : saveErrorText(err) });
        setBusy(false);
        void loadHistory();
        return;
      }
    }
    setResult({ saved, parts: parts.length, failedPart: null, message: '' });
    setBusy(false);
    void loadHistory();
  };

  const undo = async (item: History) => {
    setBusy(true);
    setError('');
    try {
      await api(`/api/imports/${item.id}`, { method: 'DELETE', idempotencyKey: intent.keyFor(['undo', item.id]) });
      intent.settle();
      await loadHistory();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : saveErrorText(err));
    } finally {
      setBusy(false);
    }
  };

  const sum = totals(ready.candidates);
  const preview = mapped.slice(0, 200);
  return (
    <Modal title="Importar extracto" onClose={onClose} busy={busy} dirty={Boolean(file) && !result}>
      <div className="space-y-5">
        <Notice>El archivo se lee en este dispositivo y no se sube. Solo se guardan las filas que confirmes, en lotes que entran enteros o no entran.</Notice>
        <FormGroup title="Archivo">
          <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2">
            <label htmlFor="import-account" className="text-[15px] font-medium text-slate-600 dark:text-slate-300">Cuenta</label>
            <select id="import-account" value={accountId} onChange={(event) => { setAccountId(event.target.value); setChecked(false); }} className={selectClass}>
              {accounts.map((item) => <option key={item._id} value={item._id}>{item.name} · {item.currency}</option>)}
            </select>
          </div>
          <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2">
            <span className="min-w-0 truncate text-[15px] font-medium text-slate-600 dark:text-slate-300">{file ? file.name : 'CSV, Excel (.xlsx) o PDF'}</span>
            <label className="shrink-0 cursor-pointer rounded-full bg-slate-950 px-3 py-1.5 text-[13px] font-semibold text-white dark:bg-white dark:text-slate-950">
              Elegir
              <input type="file" accept=".csv,.txt,.tsv,.xlsx,.pdf,text/csv,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" onChange={(event) => { void pick(event.target.files?.[0]); event.target.value = ''; }} />
            </label>
          </div>
        </FormGroup>
        {warnings.map((text) => <Notice key={text} tone="warn">{text}</Notice>)}
        {error && <Notice tone="error">{error}</Notice>}

        {rows.length > 0 && !result && (
          <>
            <FormGroup title="Columnas">
              {sheets.length > 1 && (
                <div className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2">
                  <label htmlFor="import-sheet" className="text-[15px] font-medium text-slate-600 dark:text-slate-300">Hoja</label>
                  <select id="import-sheet" value={sheet} onChange={(event) => { const next = Number(event.target.value); setSheet(next); resetMapping(sheets[next].rows); }} className={selectClass}>
                    {sheets.map((item, index) => <option key={item.name} value={index}>{item.name}</option>)}
                  </select>
                </div>
              )}
              <div className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2">
                <label htmlFor="import-header" className="text-[15px] font-medium text-slate-600 dark:text-slate-300">Cabecera en la fila</label>
                <select id="import-header" value={header} onChange={(event) => { const next = Number(event.target.value); setHeader(next); setColumns(guessColumns(rows[next] || [])); setChecked(false); }} className={selectClass}>
                  {rows.slice(0, 15).map((row, index) => <option key={index} value={index}>{index + 1}: {row.filter(Boolean).slice(0, 3).join(' · ').slice(0, 40)}</option>)}
                </select>
              </div>
              {FIELDS.map((field) => (
                <div key={field.id} className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2">
                  <label htmlFor={`import-col-${field.id}`} className="text-[15px] font-medium text-slate-600 dark:text-slate-300">{field.label}</label>
                  <select id={`import-col-${field.id}`} value={columns[field.id] ?? ''} onChange={(event) => { setColumns((current) => ({ ...current, [field.id]: event.target.value === '' ? undefined : Number(event.target.value) })); setChecked(false); }} className={selectClass}>
                    <option value="">—</option>
                    {(rows[header] || []).map((name, index) => <option key={index} value={index}>{name || `Columna ${index + 1}`}</option>)}
                  </select>
                </div>
              ))}
              <div className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2">
                <span className="text-[15px] font-medium text-slate-600 dark:text-slate-300">Decimales</span>
                <VerbChips id="import-decimal" label="Decimales" value={decimal} options={[{ id: ',', label: '1.234,56' }, { id: '.', label: '1,234.56' }]} onChange={(next) => { setDecimal(next as DecimalMark); setChecked(false); }} />
              </div>
              <div className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2">
                <span className="text-[15px] font-medium text-slate-600 dark:text-slate-300">Fechas</span>
                <VerbChips id="import-dates" label="Formato de fecha" value={dateOrder} options={[{ id: 'dmy', label: 'día/mes' }, { id: 'mdy', label: 'mes/día' }, { id: 'ymd', label: 'año-mes' }]} onChange={(next) => { setDateOrder(next as DateOrder); setChecked(false); }} />
              </div>
            </FormGroup>

            <Section title={`Vista previa · ${mapped.length} filas`} aside={<button type="button" onClick={() => { setChoices(typesFromSign(mapped, choices)); setChecked(false); }} className="text-[13px] font-semibold text-slate-900 underline-offset-2 hover:underline dark:text-white">Tipo según el signo</button>}>
              <p className="mb-2 text-[12px] font-medium text-slate-500">El signo no decide solo: elige ingreso o gasto en cada fila, o pulsa «Tipo según el signo» para aplicarlo a todas y revisa.</p>
              {Object.keys(catHints).length > 0 && (
                <label className="mb-2 flex items-center gap-2 text-[13px] font-medium text-slate-600 dark:text-slate-300">
                  <input type="checkbox" checked={useHints} onChange={(event) => setUseHints(event.target.checked)} />
                  Usar las {Object.keys(catHints).length} categorías sugeridas en las filas sin categoría (solo categoría; el tipo no cambia)
                </label>
              )}
              <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
                {preview.map((row) => {
                  const choice = choices[row.row] || { include: true, type: null, confirm: false };
                  const verdict = verdicts[row.row];
                  return (
                    <li key={row.row} className={cn('py-2.5', !choice.include && 'opacity-50')}>
                      <div className="flex items-start gap-2">
                        <input type="checkbox" checked={choice.include} onChange={(event) => choose(row.row, { include: event.target.checked })} aria-label={`Incluir fila ${row.row}`} className="mt-1" />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <span className="truncate text-[14px] font-semibold">{row.description || '—'}</span>
                            <span className="shrink-0 text-[14px] font-semibold tabular-nums">{row.amount == null ? '—' : money(row.amount, hidden)}</span>
                          </div>
                          <p className="text-[12px] font-medium text-slate-500">{row.date ? formatDay(row.date) : 'Sin fecha'} · fila {row.row}{row.externalId ? ` · ${row.externalId}` : ''}</p>
                          {row.problems.length > 0 && <p className="text-[12px] font-semibold text-[#ea3943]">{row.problems.join(' · ')}</p>}
                          {!row.category && catHints[row.row] && <p className="text-[12px] font-medium text-slate-500">Categoría sugerida: {catHints[row.row]}{useHints ? '' : ' (sin aplicar)'}</p>}
                          {verdict && verdict.kind !== 'new' && (
                            <p className={cn('text-[12px] font-semibold', verdict.blocked || verdict.needsConfirm ? 'text-amber-600 dark:text-amber-300' : 'text-slate-500')}>
                              {VERDICT_TEXT[verdict.kind]}
                              {verdict.needsConfirm && choice.include && (
                                <label className="ml-2 inline-flex items-center gap-1"><input type="checkbox" checked={choice.confirm} onChange={(event) => choose(row.row, { confirm: event.target.checked })} />Es otro movimiento</label>
                              )}
                            </p>
                          )}
                          {choice.include && row.problems.length === 0 && (
                            <div role="radiogroup" aria-label={`Tipo de la fila ${row.row}`} className="mt-1.5 flex gap-1">
                              {([['expense', 'Gasto'], ['income', 'Ingreso']] as const).map(([id, label]) => (
                                <button key={id} type="button" role="radio" aria-checked={choice.type === id} onClick={() => choose(row.row, { type: id })} className={cn('h-8 rounded-full px-3 text-[13px] font-semibold', choice.type === id ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950' : 'ring-1 ring-inset ring-slate-200 text-slate-600 dark:ring-white/15 dark:text-slate-300')}>{label}</button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
              {mapped.length > preview.length && <p className="mt-2 text-[12px] font-medium text-slate-500">Se muestran 200 de {mapped.length} filas; las demás siguen el mismo tipo que elijas con «Tipo según el signo» y se comprueban igual.</p>}
            </Section>

            <Section title="Resumen">
              <div className="divide-y divide-slate-100 text-[14px] dark:divide-white/[0.08]">
                <Line label="Filas a guardar" value={String(ready.candidates.length)} />
                <Line label="Ingresos" value={money(sum.income, hidden)} />
                <Line label="Gastos" value={money(sum.expense, hidden)} />
                <Line label="No incluidas" detail="Quitadas por ti" value={String(ready.excluded)} muted />
                {ready.withProblems.length > 0 && <Line label="Con errores" detail="No se guardan: corrige las columnas o quítalas" value={String(ready.withProblems.length)} valueClass="text-[#ea3943]" />}
                {ready.missingType.length > 0 && <Line label="Sin tipo elegido" value={String(ready.missingType.length)} valueClass="text-amber-600" />}
              </div>
              {checked && blockedIncluded.length > 0 && (
                <Notice tone="warn" action={<button type="button" className="rounded-full bg-white px-3 py-1 text-[13px] font-semibold text-slate-900" onClick={() => { for (const item of blockedIncluded) choose(item.row, { include: false }); }}>Quitar las ya importadas</button>}>
                  {blockedIncluded.length} fila{blockedIncluded.length === 1 ? '' : 's'} ya se importaron antes.
                </Notice>
              )}
              {checked && unconfirmed.length > 0 && <Notice tone="warn">{unconfirmed.length} fila{unconfirmed.length === 1 ? '' : 's'} parecen movimientos ya apuntados: confírmalas o quítalas.</Notice>}
              {parts.length > 1 && (
                <label className="mt-3 flex items-start gap-2 text-[13px] font-medium">
                  <input type="checkbox" checked={splitOk} onChange={(event) => setSplitOk(event.target.checked)} className="mt-0.5" />
                  Son más de {IMPORT_BATCH_MAX} filas: se guardarán en {parts.length} lotes. Cada lote entra entero o no entra; si uno falla, los anteriores quedan guardados y se pueden deshacer desde el historial.
                </label>
              )}
              {ready.withProblems.length > 0 && <Notice tone="warn">Las filas con errores no se guardarán. Quítalas para continuar sabiendo qué queda fuera.</Notice>}
            </Section>

            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" disabled={busy || !ready.candidates.length} onClick={() => void check()} className="rounded-full border border-slate-200 px-4 py-2 text-[14px] font-semibold disabled:opacity-45 dark:border-white/15">Comprobar duplicados</button>
              <button
                type="button"
                disabled={busy || !checked || !ready.candidates.length || blockedIncluded.length > 0 || unconfirmed.length > 0 || ready.missingType.length > 0 || ready.withProblems.length > 0 || (parts.length > 1 && !splitOk)}
                onClick={() => void save()}
                className="rounded-full bg-slate-950 px-4 py-2 text-[14px] font-semibold text-white disabled:opacity-45 dark:bg-white dark:text-slate-950"
              >
                Importar {ready.candidates.length}
              </button>
            </div>
          </>
        )}

        {result && (
          <Notice tone={result.failedPart ? 'error' : 'info'}>
            {result.failedPart
              ? `Se guardaron ${result.saved} filas (${result.failedPart - 1} de ${result.parts} lotes). El lote ${result.failedPart} no se guardó: ${result.message}`
              : `Importadas ${result.saved} filas${result.parts > 1 ? ` en ${result.parts} lotes` : ''}.`}
          </Notice>
        )}

        {history.length > 0 && (
          <Section title="Historial">
            <ul className="divide-y divide-slate-100 dark:divide-white/[0.08]">
              {history.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-[14px] font-semibold">{item.fileName || 'Archivo'}{item.parts > 1 ? ` · lote ${item.part}/${item.parts}` : ''}</span>
                    <span className="block text-[12px] font-medium text-slate-500">
                      {formatDay(item.createdAt.slice(0, 10))} · {item.status === 'applied' ? `${item.imported} filas` : item.status === 'undone' ? 'Deshecho' : `No se guardó (${item.failure || 'error'})`}
                    </span>
                  </span>
                  {item.status === 'applied' && <button type="button" disabled={busy} onClick={() => void undo(item)} className="shrink-0 rounded-full border border-slate-200 px-3 py-1 text-[13px] font-semibold disabled:opacity-45 dark:border-white/15">Deshacer</button>}
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </Modal>
  );
}
