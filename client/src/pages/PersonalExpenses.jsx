/**
 * FILE: client/src/pages/PersonalExpenses.jsx
 *
 * WHAT:  The Personal Expenses screen: add, edit and delete (with Undo) your own expenses,
 *        search by name, filter by month / category / date range, see the running total,
 *        load more, and export to CSV.
 *
 * HOW IT'S BUILT (the interesting parts):
 *   - FILTER STATE: search, month, category, from, to. The search text goes through
 *     useDebounced so we only query after you stop typing.
 *   - queryString(): turns the filters into "?q=...&month=...". The SAME string is used for
 *     the list request and the CSV download link, so the export always matches what you see.
 *     (An explicit from/to range wins over the month, like Settlr Desktop.)
 *   - load(page): fetches a page of results. latestRequest is a counter: if you change a
 *     filter while a slow request is still running, the old answer arrives late and is
 *     IGNORED (requestId no longer matches). Otherwise old results could overwrite new ones.
 *   - reloadKey: bumping this number re-runs the effect, so after add / edit / delete we
 *     simply reload from page 1.
 *   - DELETE WITH UNDO: we delete at once, then show a toast with an Undo button that
 *     re-creates the same expense.
 *   - "?new=1" in the URL (from the dashboard's Add expense button) opens the form directly.
 *
 * CONNECTS TO: api.js -> server/routes/personal.js, ExpenseForm, Modal, Toast, CategoryChip.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import CategoryChip from '../components/CategoryChip.jsx';
import ExpenseForm from '../components/ExpenseForm.jsx';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';
import { useDebounced } from '../hooks/useDebounced.js';
import { CATEGORIES } from '../lib/categories.js';
import { monthOptions, prettyDate } from '../lib/dates.js';
import { formatINR } from '../lib/money.js';

const MONTHS = monthOptions(24);
const PAGE_SIZE = 25;

export default function PersonalExpenses() {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [search, setSearch] = useState('');
  const [month, setMonth] = useState('');
  const [category, setCategory] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const debouncedSearch = useDebounced(search);

  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState({ count: 0, totalPaise: 0 });
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [editing, setEditing] = useState(null); // null | 'new' | an expense being edited
  const latestRequest = useRef(0);

  // Open the "Add expense" form when we arrive with ?new=1
  useEffect(() => {
    if (searchParams.get('new')) {
      setEditing('new');
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const queryString = useCallback(
    (extra = {}) => {
      const params = new URLSearchParams();
      if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
      if (category !== 'all') params.set('category', category);
      if (from || to) {
        if (from) params.set('from', from);
        if (to) params.set('to', to);
      } else if (month) {
        params.set('month', month);
      }
      Object.entries(extra).forEach(([k, v]) => params.set(k, v));
      return params.toString();
    },
    [debouncedSearch, category, from, to, month],
  );

  const load = useCallback(
    async (pageToLoad) => {
      const requestId = ++latestRequest.current;
      setLoading(true);
      setError('');
      try {
        const data = await api(`/personal-expenses?${queryString({ page: pageToLoad, limit: PAGE_SIZE })}`);
        if (requestId !== latestRequest.current) return; // a newer search already replaced this one
        setItems((current) => (pageToLoad === 1 ? data.items : [...current, ...data.items]));
        setSummary({ count: data.count, totalPaise: data.totalPaise });
        setHasMore(data.hasMore);
        setPage(pageToLoad);
      } catch (e) {
        if (requestId === latestRequest.current) setError(e.message);
      } finally {
        if (requestId === latestRequest.current) setLoading(false);
      }
    },
    [queryString],
  );

  useEffect(() => {
    load(1);
  }, [load, reloadKey]);

  const reload = () => setReloadKey((k) => k + 1);

  async function save(data) {
    if (editing === 'new') {
      await api('/personal-expenses', { method: 'POST', body: data });
      toast('Expense added', { kind: 'success' });
    } else {
      await api(`/personal-expenses/${editing.id}`, { method: 'PUT', body: data });
      toast('Changes saved', { kind: 'success' });
    }
    setEditing(null);
    reload();
  }

  async function remove(expense) {
    try {
      await api(`/personal-expenses/${expense.id}`, { method: 'DELETE' });
    } catch (e) {
      toast(e.message, { kind: 'error' });
      return;
    }
    reload();
    toast(`Deleted "${expense.name}"`, {
      actionLabel: 'Undo',
      onAction: async () => {
        const { name, amountPaise, category: cat, date } = expense;
        await api('/personal-expenses', { method: 'POST', body: { name, amountPaise, category: cat, date } }).catch((e) =>
          toast(e.message, { kind: 'error' }),
        );
        reload();
      },
    });
  }

  function clearFilters() {
    setSearch('');
    setMonth('');
    setCategory('all');
    setFrom('');
    setTo('');
  }

  const filtered = Boolean(search || month || category !== 'all' || from || to);

  return (
    <>
      <div className="page-head">
        <div>
          <h1 className="page-title">Personal Expenses</h1>
          <p className="muted">Track, search and manage everything you spend.</p>
        </div>
        <div className="head-actions">
          <a className="btn-secondary btn-link" href={`/api/personal-expenses/export.csv?${queryString()}`} download>
            ⇩ Export CSV
          </a>
          <button className="btn-primary" onClick={() => setEditing('new')}>＋ Add expense</button>
        </div>
      </div>

      <section className="card filters">
        <input className="grow" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name" aria-label="Search by name" />
        <select value={month} onChange={(e) => setMonth(e.target.value)} disabled={Boolean(from || to)} aria-label="Month">
          <option value="">All months</option>
          {MONTHS.map((m) => (
            <option key={m.value} value={m.value}>{m.label}</option>
          ))}
        </select>
        <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category">
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
        <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
        {filtered && <button className="btn-secondary" onClick={clearFilters}>Clear</button>}
      </section>

      <section className="card summary">
        <span className="stat-label">{filtered ? 'Filtered spending' : 'Total spending'}</span>
        <span className="stat-value">{formatINR(summary.totalPaise)}</span>
        <span className="muted small">{summary.count} expense{summary.count === 1 ? '' : 's'}</span>
      </section>

      {error && <p className="form-error" role="alert">{error}</p>}

      <section className="list">
        {!loading && items.length === 0 && !error && (
          <div className="empty-state">{filtered ? 'No expenses match these filters.' : 'No expenses yet. Add your first one!'}</div>
        )}

        {items.map((e) => (
          <article className="row-card" key={e.id}>
            <div className="row-main">
              <strong>{e.name}</strong>
              <div className="row-meta">
                <CategoryChip category={e.category} />
                <span className="muted small">{prettyDate(e.date)}</span>
                {e.recurring && <span className="chip" title="Added automatically by a recurring expense">↻ Recurring</span>}
              </div>
            </div>
            <span className="amount">{formatINR(e.amountPaise)}</span>
            <div className="row-actions">
              <button className="btn-secondary btn-small" onClick={() => setEditing(e)}>Edit</button>
              <button className="btn-danger btn-small" onClick={() => remove(e)}>Delete</button>
            </div>
          </article>
        ))}

        {loading && <p className="muted center">Loading…</p>}
        {hasMore && !loading && (
          <button className="btn-secondary center-btn" onClick={() => load(page + 1)}>Load more</button>
        )}
      </section>

      {editing && (
        <Modal title={editing === 'new' ? 'Add expense' : 'Edit expense'} onClose={() => setEditing(null)}>
          <ExpenseForm
            initial={editing === 'new' ? null : editing}
            submitLabel={editing === 'new' ? 'Save expense' : 'Save changes'}
            onSubmit={save}
            onCancel={() => setEditing(null)}
          />
        </Modal>
      )}
    </>
  );
}
