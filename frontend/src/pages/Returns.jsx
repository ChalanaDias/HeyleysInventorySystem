import { useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import apiClient from '../api/apiClient';
import { Can, hasPermission } from '../utils/permissions';
import RMATicket from '../components/forms/RMA_Ticket.jsx';
import './Returns.css';

function getStatusPill(status) {
  const s = (status || '').toUpperCase();
  if (s === 'COMPLETED') return 'bg-emerald-100 text-emerald-800';
  if (s === 'APPROVED') return 'bg-sky-100 text-sky-800';
  if (s === 'REJECTED') return 'bg-red-100 text-red-700';
  return 'bg-amber-100 text-amber-800';
}

export default function Returns() {
  const { user } = useSelector((state) => state.auth);
  const canView = hasPermission(user, ['returns:view', 'returns:create', 'returns:manage']);

  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isTicketOpen, setIsTicketOpen] = useState(false);
  const createTicketButtonRef = useRef(null);

  async function loadReturns() {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await apiClient.get('/api/v1/returns');
      setTickets(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to load RMA tickets.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (canView) loadReturns();
  }, [canView]);

  if (!canView) return null;

  const closeTicket = () => {
    setIsTicketOpen(false);
    window.requestAnimationFrame(() => createTicketButtonRef.current?.focus());
  };

  const handleTicketAction = async (ticket, nextStatus, disposition, restockInventory = false) => {
    setErrorMsg('');
    setNotice('');
    try {
      const res = await apiClient.patch(`/api/v1/returns/${ticket.return_id}/status`, {
        status: nextStatus,
        disposition,
        restock_inventory: restockInventory,
      });
      setNotice(
        `RMA ${res.data.return_number} marked ${res.data.status}${
          restockInventory ? ' and units restocked to Inventory!' : '.'
        }`
      );
      await loadReturns();
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to update RMA status.');
    }
  };

  const pendingCount = tickets.filter((t) => t.status === 'PENDING').length;
  const totalCredit = tickets.reduce((s, t) => s + Math.abs(Number(t.total_credit_impact || 0)), 0);

  return (
    <div className="returns-page" style={{ paddingTop: '96px' }}>
      <header className="returns-top">
        <div>
          <p className="returns-eyebrow">Reverse Logistics</p>
          <h1>Returns &amp; RMA Management</h1>
          <p className="returns-description">
            Track distributor returns, inbound inspections, quality quarantine, and inventory restocking.
          </p>
        </div>
        <Can permission="returns:create">
          <button
            ref={createTicketButtonRef}
            className="returns-create-button"
            type="button"
            onClick={() => setIsTicketOpen(true)}
          >
            <span aria-hidden="true">+</span>
            Create RMA Ticket
          </button>
        </Can>
      </header>

      {notice && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')}>✕</button>
        </div>
      )}
      {errorMsg && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">
          <span>{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')}>✕</button>
        </div>
      )}

      {/* Summary Strip */}
      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#e2ece6] bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase text-gray-500">Total RMA Tickets</p>
          <p className="mt-1 text-2xl font-extrabold text-[#10251d]">{tickets.length}</p>
        </div>
        <div className="rounded-xl border border-[#e2ece6] bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase text-gray-500">Pending QA Review</p>
          <p className="mt-1 text-2xl font-extrabold text-amber-600">{pendingCount}</p>
        </div>
        <div className="rounded-xl border border-[#e2ece6] bg-white p-4 shadow-xs">
          <p className="text-xs font-bold uppercase text-gray-500">Total Credit Impact</p>
          <p className="mt-1 text-2xl font-extrabold text-red-600">
            −Rs. {totalCredit.toLocaleString('en-US', { minimumFractionDigits: 2 })}
          </p>
        </div>
      </div>

      {/* RMA Ledger */}
      <section className="returns-card" aria-label="RMA inbound tickets">
        <div className="returns-card-heading">
          <div>
            <h2>Inbound RMA Tickets</h2>
            <p>Live return tickets linked to PostgreSQL sales orders and stock ledger</p>
          </div>
          <span className="returns-status-badge">{tickets.length} Records</span>
        </div>

        {loading ? (
          <div className="returns-empty-state">
            <p>Loading RMA tickets from backend...</p>
          </div>
        ) : tickets.length === 0 ? (
          <div className="returns-empty-state">
            <span className="returns-empty-icon" aria-hidden="true">↶</span>
            <h3>No RMA tickets to display</h3>
            <p>Create an inbound ticket against any completed POS sales order.</p>
            <Can permission="returns:create">
              <button type="button" onClick={() => setIsTicketOpen(true)}>
                Create an inbound ticket
              </button>
            </Can>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="bg-[#effbf4] text-xs uppercase text-[#0d5236]">
                <tr>
                  <th className="p-3.5">RMA / Order Ref</th>
                  <th className="p-3.5">Customer</th>
                  <th className="p-3.5">Returned SKU &amp; Qty</th>
                  <th className="p-3.5">Reason &amp; QA</th>
                  <th className="p-3.5 text-right">Credit Impact</th>
                  <th className="p-3.5">Status</th>
                  <th className="p-3.5 text-right">QA Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e9f0ec]">
                {tickets.map((t) => (
                  <tr key={t.return_id} className="hover:bg-gray-50">
                    <td className="p-3.5">
                      <div className="font-mono font-bold text-[#006241]">{t.return_number}</div>
                      <div className="text-xs text-gray-500">Order: {t.order_number}</div>
                    </td>
                    <td className="p-3.5 font-semibold">{t.customer_name}</td>
                    <td className="p-3.5 text-xs">
                      {(t.items || []).map((it) => (
                        <div key={it.return_item_id}>
                          <b>[{it.sku}]</b> {it.product_name} —{' '}
                          <span className="font-bold text-red-600">-{it.returned_quantity}</span>
                        </div>
                      ))}
                    </td>
                    <td className="p-3.5 text-xs">
                      <div>{t.reason}</div>
                      <div className="mt-0.5 text-gray-500">
                        Disposition: <b>{t.items?.[0]?.disposition || 'pending'}</b>
                      </div>
                    </td>
                    <td className="p-3.5 text-right font-bold text-red-600">
                      Rs. {Number(t.total_credit_impact || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="p-3.5">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${getStatusPill(t.status)}`}>
                        {t.status}
                      </span>
                    </td>
                    <td className="p-3.5 text-right">
                      <Can permission="returns:manage">
                        {(t.status === 'PENDING' || t.status === 'APPROVED') ? (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleTicketAction(t, 'COMPLETED', 'restocked', true)}
                              className="rounded-lg bg-[#006241] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[#004e34]"
                            >
                              ✓ Restock
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTicketAction(t, 'COMPLETED', 'quarantined', false)}
                              className="rounded-lg bg-amber-100 px-2.5 py-1.5 text-xs font-bold text-amber-900 hover:bg-amber-200"
                            >
                              Quarantine
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTicketAction(t, 'REJECTED', 'rejected', false)}
                              className="rounded-lg bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700 hover:bg-red-100"
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-xs text-gray-400">Finalized</span>
                        )}
                      </Can>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {isTicketOpen && (
        <RMATicket
          onClose={closeTicket}
          onCreated={(created) => {
            setNotice(`RMA Ticket ${created.return_number} logged successfully.`);
            loadReturns();
          }}
        />
      )}
    </div>
  );
}