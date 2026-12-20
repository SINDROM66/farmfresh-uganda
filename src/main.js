import './app.css';
import farmFreshLogo from '../farmfresh-uganda-logo.png';
import { backend, supabase } from './backend.js';
import { nextOrderStatus, productImageFor } from './data.js';

const root = document.getElementById('appWrapper');
const categories = [
  ['all', 'All products'],
  ['produce', 'Produce'],
  ['meat', 'Meat'],
  ['fish', 'Fish'],
  ['fruit', 'Fruit'],
  ['dairy', 'Dairy'],
];

const state = {
  user: null,
  view: 'shop',
  products: [],
  vendors: [],
  baskets: [],
  orders: [],
  notifications: [],
  subscriptions: [],
  adminProducts: [],
  cart: [],
  category: 'all',
  search: '',
  address: '',
  error: '',
  success: '',
  toast: '',
  authMode: 'signin',
  selectedBasket: '',
};

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char]);
}

function money(amount) {
  return `UGX ${Number(amount || 0).toLocaleString('en-UG')}`;
}

function niceStatus(status) {
  return String(status || '').replaceAll('_', ' ');
}

function vendorFor(product) {
  return product.vendor || state.vendors.find((vendor) => vendor.id === product.vendor_id) || {};
}

function productImageMarkup(product) {
  const alt = esc(product.name);
  return `<img class="product-image" src="${esc(productImageFor(product))}" alt="${alt}" loading="lazy" decoding="async"><span class="product-image-fallback" hidden>${alt}</span>`;
}

function currentVendor() {
  return state.vendors.find((vendor) => vendor.id === state.user?.vendor_id);
}

function setToast(message) {
  state.toast = message;
  render();
  window.setTimeout(() => {
    if (state.toast === message) {
      state.toast = '';
      render();
    }
  }, 2800);
}

async function loadData() {
  state.error = '';
  try {
    state.user = await backend.getSession();
    if (state.user?.id !== watchedUserId) {
      if (stopWatching) stopWatching();
      watchedUserId = state.user?.id || '';
      stopWatching = state.user ? backend.watch(state.user, () => { loadData(); }) : null;
    }
    if (state.user?.role === 'vendor' && !state.user.isDemo) await backend.completeVendorApplication();
    const [products, vendors, baskets] = await Promise.all([
      backend.listProducts(),
      backend.listVendors({
        includePending: state.user?.role === 'admin' || state.user?.role === 'vendor',
        includeOwner: state.user?.role === 'admin',
      }),
      backend.listBasketPlans(),
    ]);
    state.products = products;
    state.vendors = vendors;
    state.baskets = baskets;
    if (state.user) {
      const [orders, notifications, subscriptions] = await Promise.all([
        backend.listOrders(state.user),
        backend.listNotifications(state.user),
        backend.listSubscriptions(state.user),
      ]);
      state.orders = orders;
      state.notifications = notifications;
      state.subscriptions = subscriptions;
      state.adminProducts = state.user.role === 'admin' ? await backend.listAllProducts() : [];
    } else {
      state.orders = [];
      state.notifications = [];
      state.subscriptions = [];
    }
  } catch (error) {
    state.error = error.message || 'Unable to load marketplace data.';
  }
  render();
}

function header() {
  const nav = [
    ['shop', 'Shop'],
    ['baskets', 'Weekly baskets'],
    ...(state.user ? [['orders', 'Orders']] : []),
    ...(state.user?.role === 'vendor' ? [['supplier', 'Supplier portal']] : []),
    ...(state.user?.role === 'admin' ? [['admin', 'Admin']] : []),
  ];
  const unread = state.notifications.filter((notification) => !notification.read_at).length;
  return `
    <header class="market-header">
      <a class="brand-lockup" href="#" data-action="navigate" data-view="shop" aria-label="FarmFresh home">
        <img class="brand-logo" src="${farmFreshLogo}" alt="FarmFresh Uganda">
        <span><span class="brand-title">FarmFresh Uganda</span><br><span class="brand-subtitle">Fresh from the source</span></span>
      </a>
      <nav class="market-nav" aria-label="Main navigation">
        ${nav.map(([view, label]) => `<button class="${state.view === view ? 'active' : ''}" data-action="navigate" data-view="${view}">${label}</button>`).join('')}
        ${state.user ? `<button class="${state.view === 'inbox' ? 'active' : ''}" data-action="navigate" data-view="inbox">Inbox${unread ? ` (${unread})` : ''}</button>` : ''}
      </nav>
      <div class="header-actions">
        ${backend.isDemo ? '<span class="demo-tag">TEST MODE</span>' : ''}
        <button class="notice-button" data-action="navigate" data-view="inbox" title="Notifications" aria-label="Notifications">🔔${unread ? ` ${unread}` : ''}</button>
        <button class="account-button" data-action="navigate" data-view="account">${state.user ? esc(state.user.full_name.split(' ')[0]) : 'Sign in'}</button>
      </div>
    </header>`;
}

function footer() {
  return `<footer class="market-footer">
    <span>FarmFresh Uganda · Kampala pilot prototype</span>
    <span>Test catalog and demo payments only · No real payment is collected</span>
  </footer>`;
}

function bottomNavigation() {
  const cartCount = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  const items = [
    ['shop', 'Home', '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-6v-7h-4v7H4a1 1 0 0 1-1-1z"/>'],
    ['cart', 'Cart', '<circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/>'],
    ['orders', 'Orders', '<path d="M4 4h16v16H4z"/><path d="M8 8h8M8 12h8M8 16h5"/>'],
    ['baskets', 'Baskets', '<path d="M3 9h18l-2 12H5L3 9Z"/><path d="m8 9 4-6 4 6"/>'],
    ['account', 'Account', '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'],
  ];
  return `<nav class="bottom-nav" aria-label="Main navigation">
    ${items.map(([view, label, icon]) => {
      const active = state.view === view || (view === 'account' && ['supplier', 'admin', 'inbox'].includes(state.view));
      const badge = view === 'cart' ? cartCount : 0;
      return `<button class="nav-btn ${active ? 'active' : ''}" data-action="navigate" data-view="${view}" aria-current="${active ? 'page' : 'false'}">
        <span class="nav-icon-wrap"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icon}</svg>${badge ? `<span class="cart-badge">${badge}</span>` : ''}</span>
        <span>${label}</span>
      </button>`;
    }).join('')}
  </nav>`;
}

function pageTitle(title, subtitle, action = '') {
  return `<div class="screen-title-row"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div>${action}</div>`;
}

function renderShop() {
  const visible = state.products.filter((product) => {
    const vendor = vendorFor(product);
    const matchesCategory = state.category === 'all' || product.category === state.category;
    const query = state.search.trim().toLowerCase();
    const matchesSearch = !query || [product.name, product.category, product.description, product.origin, vendor.name]
      .some((value) => String(value || '').toLowerCase().includes(query));
    return matchesCategory && matchesSearch;
  });
  const cartCount = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  return `
    <section class="market-hero">
      <div class="hero-top">
        <span class="loc-pill">📍 Kampala, Uganda</span>
        <button class="hero-cart-btn" data-action="navigate" data-view="cart" aria-label="Open cart, ${cartCount} items">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/><path d="M1 1h4l2.7 13.4a2 2 0 0 0 2 1.6h9.7a2 2 0 0 0 2-1.6L23 6H6"/></svg>
          ${cartCount ? `<span class="hero-cart-count">${cartCount}</span>` : ''}
        </button>
      </div>
      <h1>Fresh from the source. 🌱</h1>
      <p>Verified farmers &amp; suppliers · Fresh Ugandan produce delivered to you.</p>
    </section>
    <div class="section-heading">
      <div><h2>Fresh picks</h2><p>${cartCount ? `${cartCount} item${cartCount === 1 ? '' : 's'} in your cart` : 'From our local farmers and suppliers'}</p></div>
    </div>
    <form class="search-controls" data-form="search">
      <label class="visually-hidden" for="catalog-search">Search products or suppliers</label>
      <input id="catalog-search" name="query" value="${esc(state.search)}" placeholder="Search products, suppliers, or origin">
      <button class="button button-secondary" type="submit">Search</button>
    </form>
    <div class="category-filters" aria-label="Product categories">
      ${categories.map(([id, label]) => `<button class="${state.category === id ? 'active' : ''}" data-action="category" data-category="${id}">${label}</button>`).join('')}
    </div>
    <div class="product-grid" style="margin-top:16px">
      ${visible.length ? visible.map((product) => {
        const vendor = vendorFor(product);
        const stock = Number(product.stock_quantity || 0);
        return `<article class="product-card">
          <div class="product-picture">${productImageMarkup(product)}</div>
          <div class="product-card-body">
            <h3>${esc(product.name)}</h3>
            <p class="product-description">${esc(product.description || 'Fresh item from a local supplier.')}</p>
            <p class="product-origin">${esc(vendor.name || 'FarmFresh supplier')} · ${esc(product.origin || vendor.location || 'Kampala')}</p>
            <div class="product-price-row"><span class="product-price">${money(product.price_ugx)}</span><span class="product-unit">/ ${esc(product.unit)}</span></div>
            <p class="stock-status ${stock > 0 && stock <= 5 ? 'low' : ''}">${stock > 0 ? `${stock} available` : 'Currently out of stock'}</p>
            <button class="button button-primary" data-action="add-cart" data-id="${esc(product.id)}" ${stock < 1 ? 'disabled' : ''}>Add to cart</button>
          </div>
        </article>`;
      }).join('') : '<div class="empty-state" style="grid-column:1/-1"><strong>No matching products</strong>Try another search or category.</div>'}
    </div>`;
}

function cartTotals() {
  const groups = new Map();
  let subtotal = 0;
  for (const item of state.cart) {
    const product = state.products.find((candidate) => candidate.id === item.id);
    if (!product) continue;
    const vendor = vendorFor(product);
    const key = product.vendor_id;
    const group = groups.get(key) || { name: vendor.name || 'Supplier', subtotal: 0 };
    const line = product.price_ugx * item.quantity;
    group.subtotal += line;
    subtotal += line;
    groups.set(key, group);
  }
  return { subtotal, delivery: groups.size * 5000, vendors: groups.size };
}

function renderCart() {
  const { subtotal, delivery, vendors } = cartTotals();
  const cartLines = state.cart.map((item) => {
    const product = state.products.find((candidate) => candidate.id === item.id);
    if (!product) return '';
    return `<div class="cart-line">
      <div class="cart-photo">${productImageMarkup(product)}</div>
      <div><div class="cart-line-title">${esc(product.name)}</div><div class="cart-line-sub">${money(product.price_ugx)} / ${esc(product.unit)}</div></div>
      <div class="quantity-control">
        <button data-action="quantity" data-id="${esc(product.id)}" data-delta="-1" aria-label="Decrease quantity">−</button>
        <strong>${item.quantity}</strong>
        <button data-action="quantity" data-id="${esc(product.id)}" data-delta="1" aria-label="Increase quantity">+</button>
      </div>
    </div>`;
  }).join('');
  return `${pageTitle('Your cart', 'Review the basket and provide a delivery address before checkout.')}
    ${state.cart.length ? `<div class="cart-layout">
      <section class="panel"><h2>Items (${state.cart.reduce((sum, item) => sum + item.quantity, 0)})</h2>${cartLines}</section>
      <section class="panel">
        <h2>Checkout summary</h2>
        <p class="panel-subtitle">Demo checkout creates one order per supplier and applies the test delivery fee.</p>
        <div class="summary-row"><span>Subtotal</span><strong>${money(subtotal)}</strong></div>
        <div class="summary-row"><span>Delivery (${vendors} supplier${vendors === 1 ? '' : 's'})</span><strong>${money(delivery)}</strong></div>
        <div class="summary-row total"><span>Total</span><strong>${money(subtotal + delivery)}</strong></div>
        <form data-form="checkout">
          <div class="field"><label for="delivery-address">Delivery address</label><textarea id="delivery-address" name="address" required placeholder="Area, street, landmark, Kampala">${esc(state.address)}</textarea></div>
          <div class="info-note">Payment is in test mode. Demo checkout does not charge money. A real account needs a configured payment provider before live payments can be enabled.</div>
          <button class="button button-primary full-width" type="submit" ${state.user?.role === 'customer' ? '' : 'disabled'}>${state.user?.role === 'customer' ? `Place test order · ${money(subtotal + delivery)}` : 'Sign in as a customer to place an order'}</button>
        </form>
        ${state.user?.role !== 'customer' ? '<button class="button button-secondary full-width" data-action="navigate" data-view="account">Sign in or use a demo customer</button>' : ''}
      </section>
    </div>` : '<div class="empty-state"><strong>Your cart is empty</strong>Browse the catalog and add a few test products.</div><button class="button button-primary" style="margin-top:14px" data-action="navigate" data-view="shop">Browse products</button>'}`;
}

function renderOrderCard(order, canManage = false) {
  const items = (order.order_items || []).map((item) =>
    `${esc(item.product_name || item.name)} × ${Number(item.quantity || 1)}`
  ).join('<br>') || 'No item details';
  const vendor = order.vendor?.name || order.vendor?.[0]?.name || state.vendors.find((entry) => entry.id === order.vendor_id)?.name || 'Supplier';
  const date = order.created_at ? new Date(order.created_at).toLocaleString() : 'Recently';
  const next = nextOrderStatus[order.status];
  return `<article class="order-card">
    <div class="order-card-header">
      <div><div class="order-id">${esc(order.id)}</div><div class="order-meta">${esc(vendor)} · ${esc(date)}</div></div>
      <span class="status-pill ${esc(order.status)}">${esc(niceStatus(order.status))}</span>
    </div>
    <div class="order-items">${items}</div>
    <div class="summary-row"><span>Payment</span><strong>${esc(niceStatus(order.payment_status || 'paid'))} · ${money(order.total_ugx)}</strong></div>
    ${order.status === 'awaiting_payment' ? `<div class="info-note">Payment is waiting for the configured provider.</div>${state.user?.role === 'customer' && !backend.isDemo ? `<div class="order-actions"><button class="button button-primary button-small" data-action="retry-payment" data-id="${esc(order.id)}">Continue payment</button></div>` : ''}` : ''}
    ${canManage && next ? `<div class="order-actions"><button class="button button-primary button-small" data-action="advance-order" data-id="${esc(order.id)}" data-next="${next}">Mark ${esc(niceStatus(next))}</button></div>` : ''}
  </article>`;
}

function renderOrders() {
  const title = state.user?.role === 'vendor' ? 'Supplier orders' : 'Your orders';
  const orders = state.orders.filter((order) => order.status !== 'awaiting_payment' || state.user?.role === 'customer');
  return `${pageTitle(title, 'Order records and fulfillment status from the marketplace backend.')}
    <div class="order-list">${orders.length ? orders.map((order) => renderOrderCard(order)).join('') : '<div class="empty-state"><strong>No orders yet</strong>Test an order from the catalog to see its full history here.</div>'}</div>`;
}

function renderBaskets() {
  return `${pageTitle('Weekly baskets', 'Test subscription plans. No recurring payment is collected in demo mode.')}
    <div class="basket-grid">${state.baskets.map((plan) => `<article class="panel basket-card">
      <div class="hero-kicker" style="color:#709271">Weekly plan</div>
      <h2>${esc(plan.name)}</h2>
      <p class="panel-subtitle">${esc(plan.description || '')}</p>
      <div class="basket-price">${money(plan.price_ugx)} <span class="product-unit">/ week</span></div>
      <ul>${(plan.contents || []).map((item) => `<li>${esc(item)}</li>`).join('')}</ul>
      <form data-form="subscription" data-id="${esc(plan.id)}" style="margin-top:auto">
        <div class="field"><label for="basket-address-${esc(plan.id)}">Delivery address</label><input id="basket-address-${esc(plan.id)}" name="address" placeholder="Area, street, landmark" required></div>
        <button class="button button-primary full-width" type="submit" ${state.user?.role === 'customer' ? '' : 'disabled'}>${state.user?.role === 'customer' ? 'Start test subscription' : 'Sign in as a customer to subscribe'}</button>
      </form>
    </article>`).join('')}</div>
    <section class="panel" style="margin-top:17px">
      <h2>Your subscriptions</h2>
      ${state.subscriptions.length ? state.subscriptions.map((sub) => `<div class="vendor-row">
        <div><h3>${esc(sub.plan?.name || state.baskets.find((plan) => plan.id === sub.basket_plan_id)?.name || 'Weekly basket')}</h3><p>Status: ${esc(niceStatus(sub.status))} · Next delivery: ${esc(sub.next_delivery_date || 'To be scheduled')}</p></div>
        <div class="vendor-row-actions"><span class="status-pill ${esc(sub.status)}">${esc(niceStatus(sub.status))}</span>
          ${sub.status === 'active' ? `<button class="button button-secondary button-small" data-action="subscription-status" data-id="${esc(sub.id)}" data-next="paused">Pause</button>` : ''}
          ${sub.status === 'paused' ? `<button class="button button-secondary button-small" data-action="subscription-status" data-id="${esc(sub.id)}" data-next="active">Resume</button>` : ''}
          ${['active', 'paused'].includes(sub.status) ? `<button class="button button-danger button-small" data-action="subscription-status" data-id="${esc(sub.id)}" data-next="cancelled">Cancel</button>` : ''}
        </div>
      </div>`).join('') : '<p class="panel-subtitle">Subscriptions created by your account will appear here.</p>'}
    </section>`;
}

function renderAccount() {
  const user = state.user;
  if (user) {
    return `${pageTitle('Your account', 'Account and access for this marketplace prototype.')}
      <section class="panel">
        <h2>${esc(user.full_name || user.email)}</h2>
        <p class="panel-subtitle">${esc(user.email)} · ${esc(user.role)}${user.isDemo ? ' · Demo session' : ''}</p>
        ${user.role === 'vendor' ? `<p class="panel-subtitle">Supplier status: ${esc(currentVendor()?.approval_status || 'application not submitted')}</p>` : ''}
        <div class="order-actions">
          ${user.role === 'vendor' ? '<button class="button button-primary" data-action="navigate" data-view="supplier">Open supplier portal</button>' : ''}
          ${user.role === 'admin' ? '<button class="button button-primary" data-action="navigate" data-view="admin">Open admin console</button>' : ''}
          <button class="button button-secondary" data-action="navigate" data-view="inbox">Notifications</button>
          <button class="button button-secondary" data-action="signout">Sign out</button>
          ${user.isDemo ? '<button class="button button-danger" data-action="reset-demo">Reset demo data</button>' : ''}
        </div>
      </section>`;
  }
  return `${pageTitle('Welcome to FarmFresh', 'Use a demo role to test the workflows immediately, or create a real account after Supabase is configured.')}
    <section class="panel">
      <h2>Try a demo role</h2>
      <p class="panel-subtitle">Demo actions are stored in this browser and never charge money. Use the vendor role to test inventory and fulfillment, and admin to review a sample supplier application.</p>
      <div class="account-grid">
        ${[
          ['customer', 'Customer', 'Browse products, place test orders, and subscribe to baskets.'],
          ['vendor', 'Supplier', 'Manage the sample butchery catalog and update test orders.'],
          ['applicant', 'New supplier', 'Submit a supplier application and test the admin approval workflow.'],
          ['admin', 'Admin', 'Review sample supplier applications and monitor marketplace activity.'],
        ].map(([role, title, description]) => `<div class="demo-role-card"><h3>${title}</h3><p>${description}</p><button class="button button-primary" data-action="demo-login" data-role="${role}">Continue as ${title.toLowerCase()}</button></div>`).join('')}
      </div>
    </section>
    <section class="panel">
      <div class="order-actions" style="margin:0 0 15px">
        <button class="button ${state.authMode === 'signin' ? 'button-primary' : 'button-secondary'}" data-action="auth-mode" data-mode="signin">Sign in</button>
        <button class="button ${state.authMode === 'signup' ? 'button-primary' : 'button-secondary'}" data-action="auth-mode" data-mode="signup">Create account</button>
      </div>
      <form data-form="auth" class="form-grid">
        ${state.authMode === 'signup' ? `<div class="field"><label for="auth-name">Full name</label><input id="auth-name" name="name" required autocomplete="name"></div>
          <div class="field"><label for="auth-role">Account type</label><select id="auth-role" name="role"><option value="customer">Customer</option><option value="vendor">Supplier</option></select></div>
          <div class="field full"><label for="auth-vendor-name">Supplier/business name (supplier accounts)</label><input id="auth-vendor-name" name="vendorName" placeholder="Business or farm name"></div>
          <div class="field"><label for="auth-location">Supplier location</label><input id="auth-location" name="vendorLocation" placeholder="Area, Kampala"></div>
          <div class="field"><label for="auth-phone">Supplier phone</label><input id="auth-phone" name="vendorPhone" type="tel" placeholder="+256 ..."></div>
          <div class="field"><label for="auth-category">Supplier category</label><select id="auth-category" name="vendorCategory"><option value="produce">Produce</option><option value="meat">Meat</option><option value="fish">Fish</option><option value="fruit">Fruit</option><option value="dairy">Dairy</option></select></div>` : ''}
        <div class="field"><label for="auth-email">Email</label><input id="auth-email" name="email" type="email" required autocomplete="email"></div>
        <div class="field"><label for="auth-password">Password</label><input id="auth-password" name="password" type="password" required minlength="8" autocomplete="${state.authMode === 'signup' ? 'new-password' : 'current-password'}"></div>
        <div class="field full"><button class="button button-primary" type="submit">${state.authMode === 'signup' ? 'Create account' : 'Sign in'}</button></div>
      </form>
      ${!backend.isConfigured ? '<div class="info-note">Supabase credentials are not configured yet. Real account sign-in is unavailable; demo roles remain fully testable.</div>' : ''}
    </section>`;
}

function renderSupplier() {
  if (!state.user || state.user.role !== 'vendor') return `${pageTitle('Supplier portal', 'Sign in with a supplier account to continue.')}<button class="button button-primary" data-action="navigate" data-view="account">Open account</button>`;
  const vendor = currentVendor();
  if (!vendor) {
    return `${pageTitle('Supplier onboarding', 'Submit a supplier profile. The application stays hidden from shoppers until an admin approves it.')}
      <section class="panel"><div class="info-note">Your sign-in account is ready. Submit your store profile for admin review.</div>
      <form data-form="vendor-application" class="form-grid">
        <div class="field"><label for="new-vendor-name">Store or farm name</label><input id="new-vendor-name" name="name" required></div>
        <div class="field"><label for="new-vendor-category">Category</label><select id="new-vendor-category" name="category"><option value="produce">Produce</option><option value="meat">Meat</option><option value="fish">Fish</option><option value="fruit">Fruit</option><option value="dairy">Dairy</option></select></div>
        <div class="field full"><label for="new-vendor-location">Location</label><input id="new-vendor-location" name="location" required></div>
        <div class="field"><label for="new-vendor-phone">Contact phone</label><input id="new-vendor-phone" name="phone" type="tel" placeholder="+256 ..."></div>
        <div class="field"><label for="new-vendor-description">Supplier description</label><input id="new-vendor-description" name="description" placeholder="What products do you supply?"></div>
        <div class="field full"><button class="button button-primary" type="submit">Submit for approval</button></div>
      </form></section>`;
  }
  if (vendor.approval_status !== 'approved') {
    return `${pageTitle('Supplier application', vendor.name)}
      <section class="panel"><span class="status-pill ${esc(vendor.approval_status)}">${esc(niceStatus(vendor.approval_status))}</span>
      <p class="panel-subtitle" style="margin-top:14px">${vendor.approval_status === 'pending' ? 'Your supplier account is waiting for an admin review. Product listings are disabled until approval.' : 'Your supplier application was not approved. Contact the FarmFresh admin for next steps.'}</p></section>`;
  }
  const products = state.products.filter((product) => product.vendor_id === vendor.id);
  const orders = state.orders.filter((order) => order.vendor_id === vendor.id);
  const activeOrders = orders.filter((order) => order.status !== 'delivered' && order.status !== 'cancelled');
  return `${pageTitle('Supplier portal', `${vendor.name} · ${vendor.location}`, '<span class="status-pill">Approved</span>')}
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">Active orders</div><div class="stat-value">${activeOrders.length}</div></div>
      <div class="stat-card"><div class="stat-label">Products</div><div class="stat-value">${products.length}</div></div>
      <div class="stat-card"><div class="stat-label">Orders handled</div><div class="stat-value">${orders.length}</div></div>
      <div class="stat-card"><div class="stat-label">Mode</div><div class="stat-value" style="font-size:17px">${backend.isDemo ? 'Demo' : 'Live data'}</div></div>
    </div>
    <section class="panel"><h2>Add a product</h2>
      <form data-form="new-product" class="form-grid">
        <div class="field"><label for="product-name">Product name</label><input id="product-name" name="name" required></div>
        <div class="field"><label for="product-category">Category</label><select id="product-category" name="category"><option value="produce">Produce</option><option value="meat">Meat</option><option value="fish">Fish</option><option value="fruit">Fruit</option><option value="dairy">Dairy</option></select></div>
        <div class="field"><label for="product-price">Price (UGX)</label><input id="product-price" name="price_ugx" type="number" min="0" step="1" required></div>
        <div class="field"><label for="product-unit">Unit</label><input id="product-unit" name="unit" placeholder="kg, bunch, litre" required></div>
        <div class="field"><label for="product-stock">Available stock</label><input id="product-stock" name="stock_quantity" type="number" min="0" step="1" required></div>
        <div class="field"><label for="product-origin">Origin</label><input id="product-origin" name="origin" placeholder="District or source"></div>
        <div class="field full"><label for="product-image-url">HTTPS product image URL (optional)</label><input id="product-image-url" name="image_url" type="url" placeholder="https://..."></div>
        <div class="field full"><label for="product-description">Description</label><textarea id="product-description" name="description"></textarea></div>
        <div class="field full"><button class="button button-primary" type="submit">Add product to catalog</button></div>
      </form>
    </section>
    <section class="panel"><h2>Inventory</h2>
      ${products.length ? products.map((product) => `<div class="product-manage-row">
        <div class="product-manage-summary"><div class="product-manage-photo">${productImageMarkup(product)}</div><div><div class="product-manage-name">${esc(product.name)}</div><div class="product-manage-meta">${money(product.price_ugx)} / ${esc(product.unit)} · ${esc(product.category)}</div></div></div>
        <form class="inline-stock" data-form="product-update" data-id="${esc(product.id)}">
          <label class="visually-hidden" for="stock-${esc(product.id)}">Available stock</label><input id="stock-${esc(product.id)}" name="stock" type="number" min="0" step="1" value="${Number(product.stock_quantity)}" aria-label="Available stock">
          <label class="visually-hidden" for="price-${esc(product.id)}">Price in UGX</label><input id="price-${esc(product.id)}" name="price" type="number" min="0" step="1" value="${Number(product.price_ugx)}" aria-label="Price in UGX">
          <button class="button button-secondary button-small" type="submit">Save</button>
        </form>
      </div>`).join('') : '<div class="empty-state">No products listed yet.</div>'}
    </section>
    <section class="panel"><h2>Incoming orders</h2><div class="order-list">
      ${activeOrders.length ? activeOrders.map((order) => renderOrderCard(order, true)).join('') : '<div class="empty-state"><strong>No active orders</strong>New paid orders for your products will appear here.</div>'}
    </div></section>`;
}

function renderAdmin() {
  if (!state.user || state.user.role !== 'admin') return `${pageTitle('Admin console', 'Sign in as an administrator to continue.')}<button class="button button-primary" data-action="navigate" data-view="account">Open account</button>`;
  const pending = state.vendors.filter((vendor) => vendor.approval_status === 'pending');
  const approved = state.vendors.filter((vendor) => vendor.approval_status === 'approved');
  const revenue = state.orders.filter((order) => order.payment_status === 'paid').reduce((sum, order) => sum + Number(order.total_ugx || 0), 0);
  return `${pageTitle('Marketplace admin', 'Review supplier applications and monitor test marketplace activity.')}
    <div class="stat-grid">
      <div class="stat-card"><div class="stat-label">Pending suppliers</div><div class="stat-value">${pending.length}</div></div>
      <div class="stat-card"><div class="stat-label">Approved suppliers</div><div class="stat-value">${approved.length}</div></div>
      <div class="stat-card"><div class="stat-label">Orders</div><div class="stat-value">${state.orders.length}</div></div>
      <div class="stat-card"><div class="stat-label">Paid test volume</div><div class="stat-value" style="font-size:17px">${money(revenue)}</div></div>
    </div>
    <section class="panel"><h2>Supplier applications</h2>
      ${pending.length ? pending.map((vendor) => `<div class="vendor-row">
        <div><h3>${esc(vendor.name)}</h3><p>${esc(vendor.location)} · ${esc(vendor.category)}${vendor.phone ? `<br>Contact: ${esc(vendor.phone)}` : ''}${vendor.owner?.email ? `<br>${esc(vendor.owner.full_name || '')} · ${esc(vendor.owner.email)}` : ''}<br>${esc(vendor.description || 'Supplier application submitted for review.')}</p></div>
        <div class="vendor-row-actions"><button class="button button-primary button-small" data-action="review-vendor" data-id="${esc(vendor.id)}" data-decision="approved">Approve</button><button class="button button-danger button-small" data-action="review-vendor" data-id="${esc(vendor.id)}" data-decision="rejected">Reject</button></div>
      </div>`).join('') : '<div class="empty-state"><strong>No pending applications</strong>Supplier sign-ups will appear here for review.</div>'}
    </section>
    <section class="panel"><h2>Marketplace suppliers</h2>${state.vendors.map((vendor) => `<div class="vendor-row">
      <div><h3>${esc(vendor.name)}</h3><p>${esc(vendor.location)} · ${esc(vendor.category)}</p></div><span class="status-pill ${esc(vendor.approval_status)}">${esc(niceStatus(vendor.approval_status))}</span>
    </div>`).join('')}</section>
    <section class="panel"><h2>Product listings</h2>
      ${state.adminProducts.length ? state.adminProducts.slice(0, 40).map((product) => `<div class="product-manage-row">
        <div class="product-manage-summary"><div class="product-manage-photo">${productImageMarkup(product)}</div><div><div class="product-manage-name">${esc(product.name)}</div><div class="product-manage-meta">${esc(product.vendor?.name || 'Supplier')} · ${money(product.price_ugx)} / ${esc(product.unit)}</div></div></div>
        <span class="status-pill ${product.is_active === false ? 'rejected' : 'approved'}">${product.is_active === false ? 'Hidden' : 'Active'}</span>
        <button class="button ${product.is_active === false ? 'button-primary' : 'button-danger'} button-small" data-action="toggle-product" data-id="${esc(product.id)}" data-active="${product.is_active === false ? 'true' : 'false'}">${product.is_active === false ? 'Publish' : 'Hide'}</button>
      </div>`).join('') : '<p class="panel-subtitle">Products appear after suppliers are approved and publish listings.</p>'}
    </section>
    <section class="panel"><h2>Recent orders</h2><div class="order-list">
      ${state.orders.length ? state.orders.slice(0, 20).map((order) => renderOrderCard(order, true)).join('') : '<div class="empty-state">No orders recorded yet.</div>'}
    </div></section>`;
}

function renderInbox() {
  return `${pageTitle('Notifications', 'Order updates and supplier workflow events.')}
    <div class="order-actions" style="margin:0 0 14px"><button class="button button-secondary" data-action="mark-read">Mark all as read</button></div>
    <div class="notification-list">${state.notifications.length ? state.notifications.map((notice) => `<article class="notification-card ${notice.read_at ? '' : 'unread'}">
      <strong>${esc(notice.title)}</strong><p>${esc(notice.message)}</p><time>${esc(new Date(notice.created_at).toLocaleString())}</time>
    </article>`).join('') : '<div class="empty-state"><strong>No notifications</strong>New order and supplier updates will appear here.</div>'}</div>`;
}

function renderContent() {
  switch (state.view) {
    case 'cart': return renderCart();
    case 'orders': return renderOrders();
    case 'baskets': return renderBaskets();
    case 'account': return renderAccount();
    case 'supplier': return renderSupplier();
    case 'admin': return renderAdmin();
    case 'inbox': return renderInbox();
    default: return renderShop();
  }
}

function render() {
  root.innerHTML = `${header()}<main class="market-main">
    ${state.error ? `<div class="error-banner" role="alert">${esc(state.error)}</div>` : ''}
    ${state.success ? `<div class="success-banner" role="status">${esc(state.success)}</div>` : ''}
    ${renderContent()}${footer()}
    </main>${bottomNavigation()}${state.toast ? `<div class="toast-message" role="status">${esc(state.toast)}</div>` : ''}`;
}

async function runAction(action) {
  state.error = '';
  state.success = '';
  try {
    if (action === 'navigate') {
      state.view = actionElement.dataset.view;
      if (state.view === 'orders' || state.view === 'supplier' || state.view === 'admin' || state.view === 'inbox') await loadData();
      else render();
      return;
    }
    if (action === 'category') {
      state.category = actionElement.dataset.category;
      render();
      return;
    }
    if (action === 'add-cart') {
      const product = state.products.find((entry) => entry.id === actionElement.dataset.id);
      if (!product || Number(product.stock_quantity) < 1) throw new Error('This product is out of stock.');
      const existing = state.cart.find((item) => item.id === product.id);
      if (existing) {
        if (existing.quantity >= product.stock_quantity) throw new Error('The requested quantity exceeds available stock.');
        existing.quantity += 1;
      } else state.cart.push({ id: product.id, quantity: 1 });
      setToast(`${product.name} added to cart.`);
      return;
    }
    if (action === 'quantity') {
      const item = state.cart.find((entry) => entry.id === actionElement.dataset.id);
      if (!item) return;
      const next = item.quantity + Number(actionElement.dataset.delta);
      const product = state.products.find((entry) => entry.id === item.id);
      if (next > Number(product?.stock_quantity || 0)) throw new Error('The requested quantity exceeds available stock.');
      if (next <= 0) state.cart = state.cart.filter((entry) => entry !== item);
      else item.quantity = next;
      render();
      return;
    }
    if (action === 'demo-login') {
      state.user = await backend.loginDemo(actionElement.dataset.role);
      state.view = state.user.role === 'vendor' ? 'supplier' : state.user.role === 'admin' ? 'admin' : 'shop';
      await loadData();
      setToast(`Signed in as demo ${state.user.role}.`);
      return;
    }
    if (action === 'auth-mode') {
      state.authMode = actionElement.dataset.mode;
      render();
      return;
    }
    if (action === 'signout') {
      await backend.signOut();
      state.user = null;
      state.view = 'shop';
      state.cart = [];
      await loadData();
      return;
    }
    if (action === 'advance-order') {
      const order = state.orders.find((entry) => entry.id === actionElement.dataset.id);
      if (!order) throw new Error('Order not found.');
      await backend.advanceOrder(order, actionElement.dataset.next, state.user);
      await loadData();
      setToast(`Order updated to ${niceStatus(actionElement.dataset.next)}.`);
      return;
    }
    if (action === 'retry-payment') {
      const { data: { session }, error } = await supabase.auth.getSession();
      if (error) throw error;
      if (!session) throw new Error('Your session expired. Sign in again before payment.');
      const response = await fetch('/api/payments/create', {
        method: 'POST',
        headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ order_id: actionElement.dataset.id }),
      });
      const intent = await response.json();
      if (!response.ok) throw new Error(intent.error || 'Unable to start payment.');
      if (intent.provider === 'mock') {
        const confirmResponse = await fetch('/api/payments/confirm-demo', {
          method: 'POST',
          headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ order_id: actionElement.dataset.id }),
        });
        const confirmation = await confirmResponse.json();
        if (!confirmResponse.ok) throw new Error(confirmation.error || 'Demo payment confirmation failed.');
      } else if (intent.checkout_url) window.location.assign(intent.checkout_url);
      await loadData();
      setToast(intent.provider === 'mock' ? 'Test payment confirmed. No money was charged.' : 'Continue with the payment provider.');
      return;
    }
    if (action === 'review-vendor') {
      await backend.reviewVendor(actionElement.dataset.id, actionElement.dataset.decision);
      await loadData();
      setToast(`Supplier ${actionElement.dataset.decision}.`);
      return;
    }
    if (action === 'mark-read') {
      await backend.markNotificationsRead(state.user);
      await loadData();
      return;
    }
    if (action === 'subscription-status') {
      const subscription = state.subscriptions.find((entry) => entry.id === actionElement.dataset.id);
      if (!subscription) throw new Error('Subscription was not found.');
      await backend.updateSubscription(subscription, actionElement.dataset.next, state.user);
      await loadData();
      setToast(`Subscription ${actionElement.dataset.next}.`);
      return;
    }
    if (action === 'toggle-product') {
      await backend.setProductActive(actionElement.dataset.id, actionElement.dataset.active === 'true');
      await loadData();
      setToast(actionElement.dataset.active === 'true' ? 'Product listing published.' : 'Product listing hidden.');
      return;
    }
    if (action === 'reset-demo') {
      if (!window.confirm('Reset all test catalog changes, orders, stock, and notifications in this browser?')) return;
      await backend.resetDemoData();
      state.cart = [];
      await loadData();
      setToast('Demo data restored.');
    }
  } catch (error) {
    state.error = error.message || 'The requested action failed.';
    render();
  }
}

let actionElement;
let watchedUserId = '';
let stopWatching = null;
root.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  event.preventDefault();
  actionElement = button;
  await runAction(button.dataset.action);
});

root.addEventListener('error', (event) => {
  const image = event.target;
  if (!(image instanceof HTMLImageElement) || !image.classList.contains('product-image')) return;
  image.hidden = true;
  const fallback = image.nextElementSibling;
  if (fallback) fallback.hidden = false;
}, true);

root.addEventListener('input', (event) => {
  if (event.target.id === 'catalog-search') state.search = event.target.value;
});

root.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-form]');
  if (!form) return;
  event.preventDefault();
  state.error = '';
  state.success = '';
  const values = Object.fromEntries(new FormData(form).entries());
  try {
    if (form.dataset.form === 'search') {
      state.search = values.query || '';
      state.view = 'shop';
      render();
    } else if (form.dataset.form === 'auth') {
      if (state.authMode === 'signup') {
        const result = await backend.signUp({
          name: values.name,
          email: values.email,
          password: values.password,
          role: values.role,
          vendorName: values.vendorName,
          vendorLocation: values.vendorLocation,
          vendorCategory: values.vendorCategory,
          vendorPhone: values.vendorPhone,
        });
        state.success = result.needsEmailConfirmation
          ? 'Account created. Confirm the email, then sign in. Supplier listings remain pending admin approval.'
          : 'Account created. Supplier applications are pending admin approval.';
      } else {
        await backend.signIn(values.email, values.password);
        state.user = await backend.getSession();
        await backend.completeVendorApplication();
        state.view = state.user.role === 'vendor' ? 'supplier' : state.user.role === 'admin' ? 'admin' : 'shop';
        await loadData();
      }
      render();
    } else if (form.dataset.form === 'checkout') {
      if (!state.user) throw new Error('Sign in before placing an order.');
      state.address = values.address;
      const cartSnapshot = state.cart.map((item) => ({ ...item }));
      const createdOrders = await backend.createOrders({ user: state.user, cart: cartSnapshot, address: values.address });
      state.cart = [];
      state.view = 'orders';
      await loadData();
      if (!backend.isDemo && supabase) {
        const { data: { session }, error } = await supabase.auth.getSession();
        if (error) throw error;
        if (!session) throw new Error('Your session expired. Sign in again before payment.');
        for (const order of createdOrders) {
          const response = await fetch('/api/payments/create', {
            method: 'POST',
            headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
            body: JSON.stringify({ order_id: order.id }),
          });
          const intent = await response.json();
          if (!response.ok) throw new Error(intent.error || 'Unable to start payment.');
          if (intent.provider === 'mock') {
            const confirmResponse = await fetch('/api/payments/confirm-demo', {
              method: 'POST',
              headers: { authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
              body: JSON.stringify({ order_id: order.id }),
            });
            const confirmation = await confirmResponse.json();
            if (!confirmResponse.ok) throw new Error(confirmation.error || 'Demo payment confirmation failed.');
          } else if (intent.checkout_url) {
            window.location.assign(intent.checkout_url);
          }
        }
      }
      await loadData();
      setToast(backend.isDemo ? 'Test order completed. No money was charged.' : 'Order created. Check its payment and fulfillment status.');
    } else if (form.dataset.form === 'new-product') {
      if (!state.user) throw new Error('Sign in as a supplier first.');
      await backend.createProduct({
        name: values.name.trim(),
        description: values.description.trim(),
        category: values.category,
        unit: values.unit.trim(),
        price_ugx: Number(values.price_ugx),
        stock_quantity: Number(values.stock_quantity),
        image_url: values.image_url.trim(),
        origin: values.origin.trim(),
      }, state.user);
      await loadData();
      setToast('Product added to the catalog.');
    } else if (form.dataset.form === 'stock') {
      await backend.updateStock(form.dataset.id, Number(values.stock), state.user);
      await loadData();
      setToast('Inventory updated.');
    } else if (form.dataset.form === 'product-update') {
      await backend.updateProduct(form.dataset.id, {
        stock_quantity: Number(values.stock),
        price_ugx: Number(values.price),
      }, state.user);
      await loadData();
      setToast('Price and inventory updated.');
    } else if (form.dataset.form === 'vendor-application') {
      await backend.submitVendorApplication({
        name: values.name.trim(),
        location: values.location.trim(),
        category: values.category,
        description: values.description?.trim() || '',
        phone: values.phone?.trim() || '',
      }, state.user);
      await loadData();
      setToast('Supplier application submitted for review.');
    } else if (form.dataset.form === 'subscription') {
      const subscription = await backend.createSubscription(form.dataset.id, values.address, state.user);
      await loadData();
      setToast(`Subscription recorded (${niceStatus(subscription.status)}). No payment was collected.`);
    }
  } catch (error) {
    state.error = error.message || 'The form could not be completed.';
    render();
  }
});

root.innerHTML = '<div class="loading">Loading FarmFresh marketplace…</div>';
loadData();
