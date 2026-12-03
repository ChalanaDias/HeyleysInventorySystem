import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import apiClient from '../api/apiClient';
import { Can, hasPermission } from '../utils/permissions';

const money = (n) =>
  `Rs. ${Number(n || 0).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const panel = 'rounded-[22px] border border-[#d5e8dd] bg-white p-5 shadow-sm';
const button =
  'rounded-xl bg-[#00643f] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#004e32] disabled:opacity-40 disabled:cursor-not-allowed';
const paleButton =
  'rounded-xl border border-[#c9efda] bg-[#effcf4] px-4 py-2.5 text-sm font-semibold text-[#075d40] hover:bg-[#e0f6e9]';
const field =
  'w-full rounded-xl border border-[#c9efda] bg-[#effcf4] px-3 py-2.5 text-sm text-[#0a3022] outline-none focus:border-[#00996a]';

function getOrderBadge(status) {
  const s = (status || '').toUpperCase();
  if (s === 'FULFILLED') return 'bg-emerald-100 text-emerald-800';
  if (s === 'APPROVED') return 'bg-sky-100 text-sky-800';
  if (s === 'REJECTED' || s === 'CANCELLED') return 'bg-red-100 text-red-700';
  return 'bg-amber-100 text-amber-800';
}

export default function POSOrderEntry() {
  const { user, activeHub } = useSelector((state) => state.auth);
  const canView = hasPermission(user, ['sales_order:view', 'sales_order:create']);
  const canApprove = hasPermission(user, 'sales_order:approve');

  const [tab, setTab] = useState('entry');
  const [customers, setCustomers] = useState([]);
  const [catalog, setCatalog] = useState([]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  const [customerId, setCustomerId] = useState('');
  const [category, setCategory] = useState('All');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);

  const [dispatchNow, setDispatchNow] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // Quick Add Customer Modal
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [newCustomer, setNewCustomer] = useState({
    customer_name: '',
    customer_type: 'Retailer',
    contact_person: '',
    phone: '',
    address: '',
  });

  async function loadAllData() {
    setLoading(true);
    setErrorMsg('');
    try {
      const [custRes, invRes, ordRes] = await Promise.all([
        apiClient.get('/api/v1/sales/customers'),
        apiClient.get('/api/v1/inventory'),
        apiClient.get('/api/v1/sales/orders'),
      ]);
      const custList = custRes.data || [];
      setCustomers(custList);
      if (custList.length > 0 && !customerId) {
        setCustomerId(String(custList[0].customer_id));
      }
      setCatalog(invRes.data || []);
      setOrders(ordRes.data || []);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to load POS catalog & orders.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (canView) loadAllData();
  }, [canView]);

  const customer = useMemo(
    () => customers.find((c) => String(c.customer_id) === String(customerId)) || customers[0] || null,
    [customers, customerId]
  );

  const categories = useMemo(
    () => ['All', ...new Set(catalog.map((p) => p.category_name).filter(Boolean))],
    [catalog]
  );

  const filteredCatalog = useMemo(
    () =>
      catalog.filter((p) => {
        const matchCat = category === 'All' || p.category_name === category;
        const q = search.toLowerCase().trim();
        const matchSearch =
          !q ||
          `${p.product_name} ${p.sku} ${p.category_name}`.toLowerCase().includes(q);
        return matchCat && matchSearch;
      }),
    [catalog, category, search]
  );

  const cartTotal = cart.reduce(
    (sum, item) => sum + Number(item.selling_price || 0) * Number(item.qty || 0),
    0
  );

  if (!canView) return null;

  const addToCart = (product) => {
    if (Number(product.quantity_on_hand) <= 0) {
      setErrorMsg(`${product.product_name} is currently out of stock.`);
      return;
    }
    setErrorMsg('');
    setCart((prev) => {
      const existing = prev.find((i) => i.product_id === product.product_id);
      if (existing) {
        const nextQty = Math.min(Number(product.quantity_on_hand), existing.qty + 1);
        return prev.map((i) =>
          i.product_id === product.product_id ? { ...i, qty: nextQty } : i
        );
      }
      return [...prev, { ...product, qty: 1 }];
    });
  };

  const updateCartQty = (productId, nextQty) => {
    const product = catalog.find((p) => p.product_id === productId);
    const maxStock = Number(product?.quantity_on_hand || 9999);
    const safeQty = Math.max(1, Math.min(maxStock, Number(nextQty) || 1));
    setCart((prev) =>
      prev.map((item) =>
        item.product_id === productId ? { ...item, qty: safeQty } : item
      )
    );
  };

  const handleCheckout = async () => {
    if (!customer) {
      setErrorMsg('Please select a customer account.');
      return;
    }
    if (cart.length === 0) {
      setErrorMsg('Add at least one SKU to the cart before placing an order.');
      return;
    }

    setSubmitting(true);
    setErrorMsg('');
    setNotice('');
    try {
      const res = await apiClient.post('/api/v1/sales/orders', {
        customer_id: customer.customer_id,
        warehouse_id: activeHub?.id || 1,
        dispatch_immediately: canApprove && dispatchNow,
        items: cart.map((item) => ({
          product_id: item.product_id,
          ordered_quantity: Number(item.qty),
          unit_price: Number(item.selling_price),
        })),
      });
      const created = res.data;
      setCart([]);
      setNotice(
        `Sales Order ${created.order_number} created (${created.status})${
          created.invoice_number ? ` • Invoice: ${created.invoice_number}` : ''
        }.`
      );
      setTab('history');
      await loadAllData();
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to place POS sales order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOrderStatus = async (orderId, nextStatus) => {
    setErrorMsg('');
    setNotice('');
    try {
      const res = await apiClient.patch(`/api/v1/sales/orders/${orderId}/status`, {
        status: nextStatus,
      });
      setNotice(`Order ${res.data.order_number} updated to ${res.data.status}.`);
      await loadAllData();
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || `Failed to update order to ${nextStatus}.`);
    }
  };

  const handleCreateCustomer = async (e) => {
    e.preventDefault();
    try {
      const res = await apiClient.post('/api/v1/sales/customers', newCustomer);
      setCustomers((prev) => [...prev, res.data]);
      setCustomerId(String(res.data.customer_id));
      setShowCustomerModal(false);
      setNewCustomer({
        customer_name: '',
        customer_type: 'Retailer',
        contact_person: '',
        phone: '',
        address: '',
      });
      setNotice(`Customer "${res.data.customer_name}" added.`);
    } catch (err) {
      setErrorMsg(err.response?.data?.detail || 'Failed to add customer.');
    }
  };

  const totalDispatchedSales = orders
    .filter((o) => o.status === 'FULFILLED')
    .reduce((sum, o) => sum + Number(o.total_amount || 0), 0);

  return (
    <div className="min-h-screen bg-[#f4faf7] px-4 pb-8 pt-[92px] text-[#09251b] sm:px-6 lg:px-7">
      {/* Top Banner */}
      <div className="mb-6 rounded-[22px] bg-[#052419] p-6 text-white shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            <div className="rounded-2xl border border-[#00734e] bg-[#005d3f] p-4 text-2xl">▣</div>
            <div>
              <p className="text-xs font-extrabold tracking-[.2em] text-emerald-400">
                HAYLEYS ADVANTIS • LIVE POSTGRESQL POS
              </p>
              <h1 className="mt-1 text-2xl font-extrabold">POS Order Entry &amp; Dispatch</h1>
              <p className="mt-1 text-sm text-emerald-200">
                Operator: <b>{user?.fullName || 'Authorized User'}</b> &nbsp;•&nbsp; Dispatched
                Sales: <b>{money(totalDispatchedSales)}</b>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 rounded-2xl border border-[#164534] bg-[#001d15] p-1">
              <button
                type="button"
                onClick={() => setTab('entry')}
                className={`rounded-xl px-4 py-2 text-sm font-semibold ${
                  tab === 'entry' ? 'bg-[#00643f] text-white' : 'text-[#a2d9c6] hover:bg-[#123c2c]'
                }`}
              >
                🛒 Order Entry
              </button>
              <button
                type="button"
                onClick={() => setTab('history')}
                className={`rounded-xl px-4 py-2 text-sm font-semibold ${
                  tab === 'history'
                    ? 'bg-[#00643f] text-white'
                    : 'text-[#a2d9c6] hover:bg-[#123c2c]'
                }`}
              >
                ◴ Order Ledger ({orders.length})
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Notifications */}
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

      {tab === 'entry' ? (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)]">
          <div className="space-y-5">
            {/* Customer Selection Card */}
            <section className={panel}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold text-[#071f16]">
                    {customer ? customer.customer_name : 'Select Customer Account'}
                    {customer && (
                      <span className="ml-2 rounded-lg bg-[#effcf4] px-2 py-0.5 text-xs font-semibold text-[#00643f]">
                        {customer.customer_type}
                      </span>
                    )}
                  </h2>
                  <p className="mt-1 text-xs text-[#608776]">
                    {customer?.address || 'No address recorded'} {customer?.phone ? `• ${customer.phone}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    className={`${field} max-w-[240px]`}
                    value={customerId}
                    onChange={(e) => setCustomerId(e.target.value)}
                  >
                    {customers.map((c) => (
                      <option key={c.customer_id} value={c.customer_id}>
                        {c.customer_name} ({c.customer_type})
                      </option>
                    ))}
                  </select>
                  <Can permission="sales_order:create">
                    <button
                      type="button"
                      className={paleButton}
                      onClick={() => setShowCustomerModal(true)}
                    >
                      + New Customer
                    </button>
                  </Can>
                </div>
              </div>
            </section>

            {/* Live Inventory SKU Catalog */}
            <section className={panel}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold">Live Warehouse SKU Catalog</h2>
                  <p className="text-xs text-[#668576]">
                    Real-time stock synced from Supabase inventory balances
                  </p>
                </div>
                <button type="button" className={paleButton} onClick={loadAllData}>
                  ⟳ Refresh Stock
                </button>
              </div>

              <input
                className={`${field} mt-4`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search SKU code, product name, or category..."
              />

              <div className="my-4 flex gap-2 overflow-x-auto pb-1">
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCategory(c)}
                    className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold ${
                      category === c
                        ? 'bg-[#00643f] text-white'
                        : 'border border-[#c9efda] bg-[#effcf4] text-[#00643f]'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>

              {loading ? (
                <p className="py-10 text-center text-sm text-gray-500">Loading catalog...</p>
              ) : filteredCatalog.length === 0 ? (
                <p className="py-10 text-center text-sm text-gray-500">
                  No SKUs available. Register products in the Inventory page first.
                </p>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {filteredCatalog.map((p) => {
                    const outOfStock = Number(p.quantity_on_hand) <= 0;
                    return (
                      <div key={p.product_id} className="rounded-2xl border border-[#d5e8dd] p-4">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="rounded bg-[#effcf4] px-2 py-0.5 font-mono font-bold text-[#00643f]">
                            {p.sku}
                          </span>
                          <span
                            className={`rounded px-2 py-0.5 font-semibold ${
                              outOfStock
                                ? 'bg-red-50 text-red-700'
                                : 'bg-[#e4f8ec] text-[#00643f]'
                            }`}
                          >
                            Stock: {p.quantity_on_hand} {p.unit_abbreviation}
                          </span>
                        </div>
                        <h3 className="mt-2.5 text-sm font-extrabold">{p.product_name}</h3>
                        <p className="mt-0.5 text-xs text-[#6c8c7e]">{p.category_name}</p>
                        <div className="mt-3 flex items-center justify-between gap-2">
                          <span className="text-sm font-bold">{money(p.selling_price)}</span>
                          <Can permission="sales_order:create">
                            <button
                              type="button"
                              disabled={outOfStock}
                              className={button}
                              onClick={() => addToCart(p)}
                            >
                              {outOfStock ? 'Out of Stock' : '+ Add'}
                            </button>
                          </Can>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Order Cart Sidebar */}
          <section className={`${panel} h-fit`}>
            <h2 className="border-b border-[#e1eee7] pb-3 text-lg font-extrabold">
              🛒 Current Order Cart ({cart.length})
            </h2>

            {cart.length === 0 ? (
              <div className="py-14 text-center text-sm text-slate-400">
                Select products from the catalog to build a sales order.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {cart.map((item) => (
                  <div key={item.product_id} className="rounded-xl border border-[#d5e8dd] p-3">
                    <div className="flex justify-between gap-2 text-sm font-bold">
                      <span>{item.product_name}</span>
                      <button
                        type="button"
                        className="text-rose-600"
                        onClick={() =>
                          setCart((prev) => prev.filter((x) => x.product_id !== item.product_id))
                        }
                      >
                        ✕
                      </button>
                    </div>
                    <p className="text-[11px] text-gray-500">
                      {item.sku} • Max: {item.quantity_on_hand}
                    </p>
                    <div className="mt-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          className="h-7 w-7 rounded border border-[#c9efda] bg-[#effcf4] font-bold"
                          onClick={() => updateCartQty(item.product_id, item.qty - 1)}
                        >
                          −
                        </button>
                        <input
                          type="number"
                          min="1"
                          max={item.quantity_on_hand}
                          value={item.qty}
                          onChange={(e) => updateCartQty(item.product_id, e.target.value)}
                          className="w-16 rounded border border-[#c9efda] py-1 text-center text-xs font-bold"
                        />
                        <button
                          type="button"
                          className="h-7 w-7 rounded border border-[#c9efda] bg-[#effcf4] font-bold"
                          onClick={() => updateCartQty(item.product_id, item.qty + 1)}
                        >
                          +
                        </button>
                      </div>
                      <b className="text-sm text-[#00643f]">
                        {money(item.qty * Number(item.selling_price))}
                      </b>
                    </div>
                  </div>
                ))}

                <div className="border-t border-[#e1eee7] pt-3 flex justify-between text-base font-extrabold">
                  <span>Order Total</span>
                  <span className="text-[#00643f]">{money(cartTotal)}</span>
                </div>

                {canApprove && (
                  <label className="flex items-center gap-2 rounded-xl bg-[#effcf4] p-3 text-xs font-semibold text-[#0d5236] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={dispatchNow}
                      onChange={(e) => setDispatchNow(e.target.checked)}
                      className="h-4 w-4 accent-[#00643f]"
                    />
                    Dispatch immediately (deduct stock &amp; issue sales invoice)
                  </label>
                )}

                <Can permission="sales_order:create">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleCheckout}
                    className={`${button} w-full`}
                  >
                    {submitting
                      ? 'Submitting Order...'
                      : canApprove && dispatchNow
                      ? '✓ Place & Dispatch Order'
                      : '➤ Submit Order for Approval'}
                  </button>
                </Can>
              </div>
            )}
          </section>
        </div>
      ) : (
        /* Order History Ledger */
        <section className={panel}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold">Sales Orders &amp; Dispatch Ledger</h2>
              <p className="text-xs text-[#668576]">
                All POS and distribution sales orders stored in PostgreSQL
              </p>
            </div>
            <button type="button" className={button} onClick={() => setTab('entry')}>
              + New POS Order
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-[#effcf4] text-xs uppercase text-[#0d5236]">
                <tr>
                  <th className="p-3">Order / Invoice</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Line Items</th>
                  <th className="p-3 text-right">Total (Rs.)</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e1eee7]">
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan="6" className="py-10 text-center text-gray-500">
                      No sales orders created yet.
                    </td>
                  </tr>
                ) : (
                  orders.map((o) => (
                    <tr key={o.sales_order_id} className="hover:bg-gray-50">
                      <td className="p-3">
                        <div className="font-mono font-bold text-[#00643f]">{o.order_number}</div>
                        <div className="text-xs text-gray-500">
                          {o.invoice_number ? `Invoice: ${o.invoice_number}` : `Date: ${String(o.order_date || '').slice(0, 10)}`}
                        </div>
                      </td>
                      <td className="p-3">
                        <div className="font-bold">{o.customer_name}</div>
                        <div className="text-xs text-gray-500">{o.customer_type}</div>
                      </td>
                      <td className="p-3 text-xs">
                        {o.items.map((it) => (
                          <div key={it.sales_order_item_id}>
                            <b>{it.sku}</b> × {it.ordered_quantity}
                          </div>
                        ))}
                      </td>
                      <td className="p-3 text-right font-extrabold">{money(o.total_amount)}</td>
                      <td className="p-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-bold ${getOrderBadge(
                            o.status
                          )}`}
                        >
                          {o.status}
                        </span>
                      </td>
                      <td className="p-3 text-right">
                        <Can permission="sales_order:approve">
                          <div className="flex justify-end gap-2">
                            {(o.status === 'SUBMITTED' || o.status === 'APPROVED') && (
                              <button
                                type="button"
                                onClick={() => handleOrderStatus(o.sales_order_id, 'FULFILLED')}
                                className="rounded-lg bg-[#00643f] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#004e32]"
                              >
                                ✓ Dispatch &amp; Invoice
                              </button>
                            )}
                            {o.status === 'SUBMITTED' && (
                              <button
                                type="button"
                                onClick={() => handleOrderStatus(o.sales_order_id, 'REJECTED')}
                                className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-bold text-red-700"
                              >
                                Reject
                              </button>
                            )}
                          </div>
                        </Can>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Add Customer Modal */}
      {showCustomerModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setShowCustomerModal(false);
          }}
        >
          <form
            onSubmit={handleCreateCustomer}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4"
          >
            <h3 className="text-lg font-extrabold text-[#10251d]">Add New Customer Account</h3>
            <input
              required
              placeholder="Customer / Pharmacy / Supermarket Name *"
              className={field}
              value={newCustomer.customer_name}
              onChange={(e) => setNewCustomer({ ...newCustomer, customer_name: e.target.value })}
            />
            <select
              className={field}
              value={newCustomer.customer_type}
              onChange={(e) => setNewCustomer({ ...newCustomer, customer_type: e.target.value })}
            >
              <option value="Retailer">Retailer</option>
              <option value="Supermarket">Supermarket</option>
              <option value="Pharmacy">Pharmacy</option>
              <option value="Distributor">Distributor</option>
              <option value="Clinic">Clinic</option>
            </select>
            <input
              placeholder="Contact Person"
              className={field}
              value={newCustomer.contact_person}
              onChange={(e) => setNewCustomer({ ...newCustomer, contact_person: e.target.value })}
            />
            <input
              placeholder="Phone Number"
              className={field}
              value={newCustomer.phone}
              onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
            />
            <input
              placeholder="Delivery Address"
              className={field}
              value={newCustomer.address}
              onChange={(e) => setNewCustomer({ ...newCustomer, address: e.target.value })}
            />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={paleButton} onClick={() => setShowCustomerModal(false)}>
                Cancel
              </button>
              <button type="submit" className={button}>
                Save Customer
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}