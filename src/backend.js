import { createClient } from '@supabase/supabase-js';
import { demoBasketPlans, demoProducts, demoVendors, nextOrderStatus, productImageFor } from './data.js';

const STORAGE_KEY = 'farmfresh-marketplace-demo-v2';
const DEMO_SESSION_KEY = 'farmfresh-marketplace-demo-session';
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

function initialDemoData() {
  return {
    vendors: structuredClone(demoVendors),
    products: structuredClone(demoProducts),
    basketPlans: structuredClone(demoBasketPlans),
    orders: [],
    subscriptions: [],
    notifications: [],
    nextOrderNumber: 3001,
  };
}

function readDemoData() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (!saved) {
    const data = initialDemoData();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    return data;
  }
  const parsed = JSON.parse(saved);
  if (!parsed || !Array.isArray(parsed.vendors) || !Array.isArray(parsed.products) || !Array.isArray(parsed.orders)) {
    throw new Error('Saved demo data is invalid. Use Reset demo data to restore the test catalog.');
  }
  return parsed;
}

let demoData = readDemoData();
let demoSession = JSON.parse(localStorage.getItem(DEMO_SESSION_KEY) || 'null');
const listeners = new Set();

function saveDemoData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(demoData));
  listeners.forEach((listener) => listener());
}

function announceDemoNotification(userId, kind, title, message, payload = {}) {
  if (!userId) return;
  demoData.notifications.unshift({
    id: crypto.randomUUID(),
    user_id: userId,
    kind,
    title,
    message,
    payload,
    read_at: null,
    created_at: new Date().toISOString(),
  });
}

function demoIdentity(role) {
  const identities = {
    customer: { id: 'demo-customer', email: 'customer@farmfresh.demo', full_name: 'Demo Customer', role },
    vendor: { id: 'demo-vendor', email: 'supplier@farmfresh.demo', full_name: 'Demo Supplier', role, vendor_id: 'demo-v3' },
    applicant: { id: 'demo-supplier-applicant', email: 'applicant@farmfresh.demo', full_name: 'Demo Supplier Applicant', role: 'vendor', vendor_id: null },
    admin: { id: 'demo-admin', email: 'admin@farmfresh.demo', full_name: 'Demo Admin', role },
  };
  if (!identities[role]) throw new Error('Unknown demo role.');
  return { ...identities[role], isDemo: true };
}

function mapProduct(row) {
  return {
    ...row,
    price_ugx: row.price_ugx,
    image_url: productImageFor(row),
    vendor: row.vendor || row.vendors || demoData.vendors.find((vendor) => vendor.id === row.vendor_id),
  };
}

async function getRealUser() {
  if (!supabase) return null;
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!session) return null;
  const { data: profile, error: profileError } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
  if (profileError) throw profileError;
  const { data: vendor, error: vendorError } = await supabase.from('vendors').select('*').eq('owner_id', session.user.id).maybeSingle();
  if (vendorError) throw vendorError;
  return { ...profile, email: session.user.email, vendor_id: vendor?.id || null, isDemo: false };
}

export const backend = {
  get isConfigured() {
    return Boolean(supabase);
  },
  get isDemo() {
    return Boolean(demoSession);
  },
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  watch(user, listener) {
    if (supabase && !demoSession) {
      const channel = supabase
        .channel(`farmfresh-notifications-${user.id}`)
        .on('postgres_changes', {
          event: '*',
          schema: 'public',
          table: 'notifications',
          filter: `user_id=eq.${user.id}`,
        }, listener)
        .subscribe();
      return () => { supabase.removeChannel(channel); };
    }
    return this.subscribe(listener);
  },
  async getSession() {
    if (demoSession) {
      if (demoSession.role === 'vendor' && !demoSession.vendor_id) {
        const application = demoData.vendors.find((vendor) => vendor.owner_id === demoSession.id);
        if (application) demoSession = { ...demoSession, vendor_id: application.id };
      }
      return demoSession;
    }
    return getRealUser();
  },
  async loginDemo(role) {
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    }
    demoSession = demoIdentity(role);
    localStorage.setItem(DEMO_SESSION_KEY, JSON.stringify(demoSession));
    return demoSession;
  },
  async signIn(email, password) {
    if (!supabase) throw new Error('Supabase is not configured. Use a demo role or configure the Supabase environment variables.');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    demoSession = null;
    localStorage.removeItem(DEMO_SESSION_KEY);
    return this.getSession();
  },
  async signUp({ name, email, password, role, vendorName, vendorLocation, vendorCategory, vendorPhone }) {
    if (!supabase) throw new Error('Supabase is not configured. Real account creation requires a Supabase project.');
    if (role === 'vendor' && (!vendorName?.trim() || !vendorLocation?.trim())) {
      throw new Error('Supplier name and location are required to create a supplier account.');
    }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: name, role } },
    });
    if (error) throw error;
    if (role === 'vendor') {
      localStorage.setItem('farmfresh-pending-vendor', JSON.stringify({
        name: vendorName,
        location: vendorLocation,
        category: vendorCategory,
        phone: vendorPhone || '',
      }));
      if (data.session) await this.completeVendorApplication();
    }
    return { needsEmailConfirmation: !data.session };
  },
  async completeVendorApplication() {
    if (!supabase) return;
    const user = await getRealUser();
    if (!user || user.role !== 'vendor' || user.vendor_id) return;
    const application = JSON.parse(localStorage.getItem('farmfresh-pending-vendor') || 'null');
    if (!application) return;
    const { error } = await supabase.from('vendors').insert({
      owner_id: user.id,
      name: application.name,
      location: application.location,
      category: application.category,
      phone: application.phone || '',
      approval_status: 'pending',
    });
    if (error) throw error;
    localStorage.removeItem('farmfresh-pending-vendor');
  },
  async signOut() {
    if (demoSession) {
      demoSession = null;
      localStorage.removeItem(DEMO_SESSION_KEY);
      return;
    }
    if (supabase) {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    }
  },
  async listProducts() {
    if (supabase && !demoSession) {
      const { data, error } = await supabase
        .from('products')
        .select('*, vendor:vendors!inner(id,name,location,category,description,approval_status)')
        .eq('is_active', true)
        .eq('vendor.approval_status', 'approved')
        .order('name');
      if (error) throw error;
      return data.map(mapProduct);
    }
    return demoData.products
      .filter((product) => product.is_active !== false)
      .map(mapProduct);
  },
  async listAllProducts() {
    if (supabase && !demoSession) {
      const { data, error } = await supabase.from('products').select('*, vendor:vendors(name,location,approval_status)').order('created_at', { ascending: false });
      if (error) throw error;
      return data.map(mapProduct);
    }
    return demoData.products.map(mapProduct);
  },
  async listVendors({ includePending = false, includeOwner = false } = {}) {
    if (supabase && !demoSession) {
      let query = supabase.from('vendors')
        .select(includeOwner
          ? '*, owner:profiles!vendors_owner_id_fkey(full_name,email)'
          : 'id,name,location,category,description,approval_status,is_demo')
        .order('created_at', { ascending: false });
      if (!includePending) query = query.eq('approval_status', 'approved');
      const { data, error } = await query;
      if (error) throw error;
      return data;
    }
    return demoData.vendors.filter((vendor) => includePending || vendor.approval_status === 'approved');
  },
  async listBasketPlans() {
    if (supabase && !demoSession) {
      const { data, error } = await supabase.from('basket_plans').select('*').eq('active', true).order('price_ugx');
      if (error) throw error;
      return data;
    }
    return demoData.basketPlans;
  },
  async listOrders(user) {
    if (supabase && !demoSession) {
      const { data, error } = await supabase
        .from('orders')
        .select('*, order_items(*), vendor:vendors(name,location)')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    }
    if (!user) return [];
    if (user.role === 'admin') return demoData.orders;
    if (user.role === 'vendor') return demoData.orders.filter((order) => order.vendor_id === user.vendor_id);
    return demoData.orders.filter((order) => order.customer_id === user.id);
  },
  async createOrders({ user, cart, address }) {
    if (!user || user.role !== 'customer') throw new Error('Sign in as a customer before placing an order.');
    if (!address.trim()) throw new Error('Enter a delivery address.');
    if (!cart.length) throw new Error('Your cart is empty.');
    if (supabase && !demoSession) {
      const items = cart.map((item) => ({ product_id: item.id, quantity: item.quantity }));
      const { data, error } = await supabase.rpc('create_checkout_orders', {
        p_items: items,
        p_delivery_address: address.trim(),
        p_payment_provider: 'mock',
      });
      if (error) throw error;
      return data;
    }

    const grouped = new Map();
    for (const item of cart) {
      const product = demoData.products.find((candidate) => candidate.id === item.id);
      if (!product || product.stock_quantity < item.quantity || product.is_active === false) {
        throw new Error(`${item.name} is no longer available in the requested quantity.`);
      }
      const vendor = demoData.vendors.find((candidate) => candidate.id === product.vendor_id);
      if (!vendor || vendor.approval_status !== 'approved') throw new Error(`${item.name} is not available from an approved supplier.`);
      if (!grouped.has(product.vendor_id)) grouped.set(product.vendor_id, []);
      grouped.get(product.vendor_id).push({ product, quantity: item.quantity });
    }

    const created = [];
    for (const [vendorId, items] of grouped.entries()) {
      const subtotal = items.reduce((sum, item) => sum + item.product.price_ugx * item.quantity, 0);
      const order = {
        id: `FF-${demoData.nextOrderNumber++}`,
        customer_id: user.id,
        vendor_id: vendorId,
        vendor: demoData.vendors.find((vendor) => vendor.id === vendorId),
        status: 'placed',
        payment_status: 'paid',
        payment_provider: 'demo',
        delivery_address: address.trim(),
        subtotal_ugx: subtotal,
        delivery_fee_ugx: 5000,
        total_ugx: subtotal + 5000,
        order_items: items.map(({ product, quantity }) => ({
          product_id: product.id,
          product_name: product.name,
          unit: product.unit,
          unit_price_ugx: product.price_ugx,
          quantity,
          line_total_ugx: product.price_ugx * quantity,
        })),
        created_at: new Date().toISOString(),
      };
      items.forEach(({ product, quantity }) => { product.stock_quantity -= quantity; });
      demoData.orders.unshift(order);
      created.push(order);
      const supplier = demoData.vendors.find((vendor) => vendor.id === vendorId);
      const supplierUserId = supplier.owner_id || (vendorId === 'demo-v3' ? 'demo-vendor' : null);
      if (supplierUserId) announceDemoNotification(supplierUserId, 'new_order', 'New order', `A customer placed order ${order.id}.`, { order_id: order.id });
      announceDemoNotification(user.id, 'order_status', 'Order placed', `Your order ${order.id} is confirmed in demo mode.`, { order_id: order.id });
    }
    saveDemoData();
    return created;
  },
  async advanceOrder(order, status, user) {
    if (!nextOrderStatus[order.status] || nextOrderStatus[order.status] !== status) throw new Error('That order status transition is not allowed.');
    if (supabase && !demoSession) {
      const { data, error } = await supabase.rpc('advance_vendor_order', { p_order_id: order.id, p_next_status: status });
      if (error) throw error;
      return data;
    }
    if (user.role !== 'admin' && order.vendor_id !== user.vendor_id) throw new Error('You cannot manage this supplier order.');
    order.status = status;
    order.updated_at = new Date().toISOString();
    announceDemoNotification(order.customer_id, 'order_status', 'Order update', `Order ${order.id} is now ${status.replaceAll('_', ' ')}.`, { order_id: order.id, status });
    saveDemoData();
    return order;
  },
  async createProduct(product, user) {
    if (!user) throw new Error('Sign in as a supplier before adding products.');
    if (!product.name?.trim() || !product.unit?.trim()) throw new Error('Product name and unit are required.');
    if (!Number.isInteger(product.price_ugx) || product.price_ugx < 0) throw new Error('Enter a valid whole-number price in UGX.');
    if (!Number.isInteger(product.stock_quantity) || product.stock_quantity < 0) throw new Error('Enter a valid whole-number stock quantity.');
    if (!['produce', 'meat', 'fish', 'fruit', 'dairy'].includes(product.category)) throw new Error('Choose a supported product category.');
    if (supabase && !demoSession) {
      const { data, error } = await supabase
        .from('products')
        .insert({ ...product, vendor_id: user.vendor_id })
        .select()
        .single();
      if (error) throw error;
      return data;
    }
    const vendor = demoData.vendors.find((entry) => entry.id === user.vendor_id);
    if (!vendor || vendor.approval_status !== 'approved') throw new Error('Supplier approval is required before listing products.');
    const created = { ...product, id: crypto.randomUUID(), vendor_id: vendor.id, created_at: new Date().toISOString() };
    demoData.products.unshift(created);
    saveDemoData();
    return created;
  },
  async submitVendorApplication(application, user) {
    if (!user || user.role !== 'vendor') throw new Error('Sign in with a supplier account to apply.');
    if (!application.name.trim() || !application.location.trim()) throw new Error('Supplier name and location are required.');
    if (supabase && !demoSession) {
      const { data, error } = await supabase.from('vendors').insert({
        owner_id: user.id,
        name: application.name.trim(),
        location: application.location.trim(),
        category: application.category,
        description: application.description.trim(),
        phone: application.phone.trim(),
        approval_status: 'pending',
      }).select().single();
      if (error) throw error;
      return data;
    }
    if (demoData.vendors.some((vendor) => vendor.owner_id === user.id)) throw new Error('A supplier application already exists for this demo account.');
    const vendor = {
      id: crypto.randomUUID(),
      owner_id: user.id,
      ...application,
      phone: application.phone.trim(),
      approval_status: 'pending',
      is_demo: true,
      created_at: new Date().toISOString(),
    };
    demoData.vendors.unshift(vendor);
    announceDemoNotification('demo-admin', 'supplier_application', 'New supplier application', `${vendor.name} is waiting for review.`, { vendor_id: vendor.id });
    saveDemoData();
    return vendor;
  },
  async updateStock(productId, stock, user) {
    if (!Number.isInteger(stock) || stock < 0) throw new Error('Stock must be a whole number greater than or equal to zero.');
    if (supabase && !demoSession) {
      const { error } = await supabase.from('products').update({ stock_quantity: stock, updated_at: new Date().toISOString() }).eq('id', productId);
      if (error) throw error;
      return;
    }
    const product = demoData.products.find((entry) => entry.id === productId);
    if (!product) throw new Error('Product was not found.');
    if (user.role !== 'admin' && product.vendor_id !== user.vendor_id) throw new Error('You cannot change another supplier’s stock.');
    product.stock_quantity = stock;
    saveDemoData();
  },
  async updateProduct(productId, updates, user) {
    const price = Number(updates.price_ugx);
    const stock = Number(updates.stock_quantity);
    if (!Number.isInteger(price) || price < 0) throw new Error('Price must be a whole number greater than or equal to zero.');
    if (!Number.isInteger(stock) || stock < 0) throw new Error('Stock must be a whole number greater than or equal to zero.');
    if (supabase && !demoSession) {
      const { error } = await supabase.from('products')
        .update({ price_ugx: price, stock_quantity: stock, updated_at: new Date().toISOString() })
        .eq('id', productId);
      if (error) throw error;
      return;
    }
    const product = demoData.products.find((entry) => entry.id === productId);
    if (!product) throw new Error('Product was not found.');
    if (user.role !== 'admin' && product.vendor_id !== user.vendor_id) throw new Error('You cannot edit another supplier’s listing.');
    product.price_ugx = price;
    product.stock_quantity = stock;
    saveDemoData();
  },
  async setProductActive(productId, isActive) {
    if (supabase && !demoSession) {
      const { error } = await supabase.from('products').update({ is_active: isActive, updated_at: new Date().toISOString() }).eq('id', productId);
      if (error) throw error;
      return;
    }
    const product = demoData.products.find((entry) => entry.id === productId);
    if (!product) throw new Error('Product was not found.');
    product.is_active = isActive;
    saveDemoData();
  },
  async reviewVendor(vendorId, decision) {
    if (!['approved', 'rejected'].includes(decision)) throw new Error('Choose approve or reject.');
    if (supabase && !demoSession) {
      const { error } = await supabase.from('vendors').update({ approval_status: decision, updated_at: new Date().toISOString() }).eq('id', vendorId);
      if (error) throw error;
      return;
    }
    const vendor = demoData.vendors.find((entry) => entry.id === vendorId);
    if (!vendor) throw new Error('Supplier application was not found.');
    vendor.approval_status = decision;
    if (vendor.owner_id) announceDemoNotification(vendor.owner_id, 'supplier_review', 'Supplier application reviewed', `Your application was ${decision}.`, { vendor_id: vendorId });
    saveDemoData();
  },
  async listNotifications(user) {
    if (!user) return [];
    if (supabase && !demoSession) {
      const { data, error } = await supabase.from('notifications').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(50);
      if (error) throw error;
      return data;
    }
    return demoData.notifications.filter((notification) => notification.user_id === user.id);
  },
  async markNotificationsRead(user) {
    if (!user) return;
    if (supabase && !demoSession) {
      const { error } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null);
      if (error) throw error;
      return;
    }
    demoData.notifications.forEach((notification) => {
      if (notification.user_id === user.id && !notification.read_at) notification.read_at = new Date().toISOString();
    });
    saveDemoData();
  },
  async createSubscription(planId, address, user) {
    if (!user || user.role !== 'customer') throw new Error('Sign in as a customer to subscribe to a basket.');
    if (!address.trim()) throw new Error('Enter a delivery address.');
    if (supabase && !demoSession) {
      const { data, error } = await supabase.rpc('create_basket_subscription', {
        p_plan_id: planId,
        p_delivery_address: address.trim(),
        p_payment_provider: 'mock',
      });
      if (error) throw error;
      return data;
    }
    const plan = demoData.basketPlans.find((entry) => entry.id === planId);
    if (!plan) throw new Error('Basket plan was not found.');
    const subscription = {
      id: crypto.randomUUID(),
      customer_id: user.id,
      basket_plan_id: plan.id,
      plan,
      status: 'active',
      delivery_address: address.trim(),
      payment_provider: 'demo',
      next_delivery_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      created_at: new Date().toISOString(),
    };
    demoData.subscriptions.unshift(subscription);
    announceDemoNotification(user.id, 'subscription', 'Basket subscription started', `${plan.name} is scheduled for weekly delivery in demo mode.`, { subscription_id: subscription.id });
    saveDemoData();
    return subscription;
  },
  async listSubscriptions(user) {
    if (!user) return [];
    if (supabase && !demoSession) {
      const { data, error } = await supabase.from('subscriptions').select('*, plan:basket_plans(name,price_ugx)').eq('customer_id', user.id).order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    }
    return demoData.subscriptions.filter((subscription) => subscription.customer_id === user.id);
  },
  async updateSubscription(subscription, status, user) {
    const allowed = subscription.status === 'active' && ['paused', 'cancelled'].includes(status)
      || subscription.status === 'paused' && ['active', 'cancelled'].includes(status);
    if (!allowed) throw new Error('That subscription status transition is not allowed.');
    if (supabase && !demoSession) {
      const { data, error } = await supabase.rpc('set_subscription_status', {
        p_subscription_id: subscription.id,
        p_status: status,
      });
      if (error) throw error;
      return data;
    }
    if (subscription.customer_id !== user.id) throw new Error('You cannot update another customer’s subscription.');
    subscription.status = status;
    subscription.updated_at = new Date().toISOString();
    announceDemoNotification(user.id, 'subscription', 'Subscription updated', `Your basket subscription is now ${status}.`, { subscription_id: subscription.id });
    saveDemoData();
    return subscription;
  },
  async resetDemoData() {
    if (!demoSession?.isDemo) throw new Error('Reset is only available in demo mode.');
    demoData = initialDemoData();
    saveDemoData();
    return true;
  },
};

if (supabase) {
  supabase.auth.onAuthStateChange((_event, session) => {
    if (session) {
      demoSession = null;
      localStorage.removeItem(DEMO_SESSION_KEY);
    }
  });
}
