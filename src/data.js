export const demoVendors = [
  { id: 'demo-v1', name: "Ssekandi's Farm", location: 'Mukono, Kampala delivery zone', category: 'produce', description: 'Seasonal Ugandan greens and vegetables.', approval_status: 'approved', is_demo: true },
  { id: 'demo-v2', name: 'Ggaba Landing Catch', location: 'Ggaba, Kampala', category: 'fish', description: 'Fresh Lake Victoria fish, cleaned to order.', approval_status: 'approved', is_demo: true },
  { id: 'demo-v3', name: 'Nalubaale Butchery', location: 'Ntinda, Kampala', category: 'meat', description: 'Fresh beef and poultry from local suppliers.', approval_status: 'approved', is_demo: true },
  { id: 'demo-v4', name: 'Masaka Orchard Co-op', location: 'Masaka, Kampala delivery zone', category: 'fruit', description: 'Seasonal fruit sourced from member growers.', approval_status: 'approved', is_demo: true },
  { id: 'demo-v5', name: 'Wakiso Greens', location: 'Wakiso, Kampala', category: 'produce', description: 'Fresh greens and vegetables harvested to order.', approval_status: 'approved', is_demo: true },
  { id: 'demo-pending-v1', name: 'Fresh Roots Cooperative', location: 'Kawempe, Kampala', category: 'produce', description: 'Demo supplier application awaiting admin review.', approval_status: 'pending', is_demo: true },
];

const productImagesByName = {
  'sukuma wiki (kale)': '/product-images/leafy-greens.jpg',
  'nakati (african nightshade)': '/product-images/leafy-greens.jpg',
  'fresh tomatoes': '/product-images/tomatoes.jpg',
  'tilapia (whole)': '/product-images/whole-fish.jpg',
  'nile perch fillet': '/product-images/whole-fish.jpg',
  'beef (stewing)': '/product-images/beef.jpg',
  'free-range chicken': '/product-images/whole-chicken.jpg',
  'sweet mangoes': '/product-images/mangoes.jpg',
  'avocados (hass)': '/product-images/avocado.jpg',
  broccoli: '/product-images/broccoli.jpg',
  'fresh carrots': '/product-images/carrots.jpg',
};

const productImagesByCategory = {
  produce: '/product-images/leafy-greens.jpg',
  meat: '/product-images/beef.jpg',
  fish: '/product-images/whole-fish.jpg',
  fruit: '/product-images/mangoes.jpg',
  dairy: '/product-images/leafy-greens.jpg',
};

export function productImageFor(product) {
  const suppliedImage = String(product?.image_url || '').trim();
  if (suppliedImage.startsWith('/') || /^https:\/\//i.test(suppliedImage)) return suppliedImage;
  const productName = String(product?.name || '').trim().toLowerCase();
  if (Object.hasOwn(productImagesByName, productName)) return productImagesByName[productName];
  if (Object.hasOwn(productImagesByCategory, product?.category)) return productImagesByCategory[product.category];
  return productImagesByCategory.produce;
}

export const demoProducts = [
  { id: 'demo-p1', vendor_id: 'demo-v1', name: 'Sukuma Wiki (Kale)', description: 'Fresh bunch, picked for the demo catalog.', category: 'produce', unit: 'bunch', price_ugx: 3500, stock_quantity: 40, image_url: '/product-images/leafy-greens.jpg', origin: 'Mukono' },
  { id: 'demo-p2', vendor_id: 'demo-v1', name: 'Nakati (African Nightshade)', description: 'Traditional Ugandan leafy greens.', category: 'produce', unit: 'bunch', price_ugx: 2500, stock_quantity: 32, image_url: '/product-images/leafy-greens.jpg', origin: 'Mukono' },
  { id: 'demo-p3', vendor_id: 'demo-v1', name: 'Fresh Tomatoes', description: 'Ripe tomatoes sold by the kilogram.', category: 'produce', unit: 'kg', price_ugx: 5000, stock_quantity: 28, image_url: '/product-images/tomatoes.jpg', origin: 'Mukono' },
  { id: 'demo-p4', vendor_id: 'demo-v2', name: 'Tilapia (Whole)', description: 'Whole fresh tilapia, sold by weight.', category: 'fish', unit: 'kg', price_ugx: 18000, stock_quantity: 18, image_url: '/product-images/whole-fish.jpg', origin: 'Lake Victoria' },
  { id: 'demo-p5', vendor_id: 'demo-v2', name: 'Nile Perch Fillet', description: 'Filleted Nile perch, sold by weight.', category: 'fish', unit: 'kg', price_ugx: 25000, stock_quantity: 12, image_url: '/product-images/whole-fish.jpg', origin: 'Lake Victoria' },
  { id: 'demo-p6', vendor_id: 'demo-v3', name: 'Beef (Stewing)', description: 'Fresh stewing beef, sold by the kilogram.', category: 'meat', unit: 'kg', price_ugx: 22000, stock_quantity: 20, image_url: '/product-images/beef.jpg', origin: 'Kampala' },
  { id: 'demo-p7', vendor_id: 'demo-v3', name: 'Free-Range Chicken', description: 'Whole chicken, sold per bird.', category: 'meat', unit: 'whole', price_ugx: 35000, stock_quantity: 10, image_url: '/product-images/whole-chicken.jpg', origin: 'Kampala' },
  { id: 'demo-p8', vendor_id: 'demo-v4', name: 'Sweet Mangoes', description: 'Seasonal mangoes, sold by the kilogram.', category: 'fruit', unit: 'kg', price_ugx: 8000, stock_quantity: 25, image_url: '/product-images/mangoes.jpg', origin: 'Masaka' },
  { id: 'demo-p9', vendor_id: 'demo-v4', name: 'Avocados (Hass)', description: 'Three fresh avocados per pack.', category: 'fruit', unit: 'pack of 3', price_ugx: 6000, stock_quantity: 0, image_url: '/product-images/avocado.jpg', origin: 'Masaka' },
  { id: 'demo-p10', vendor_id: 'demo-v5', name: 'Broccoli', description: 'Fresh broccoli sold per head.', category: 'produce', unit: 'head', price_ugx: 7000, stock_quantity: 14, image_url: '/product-images/broccoli.jpg', origin: 'Wakiso' },
  { id: 'demo-p11', vendor_id: 'demo-v5', name: 'Fresh Carrots', description: 'Fresh carrots sold per bunch.', category: 'produce', unit: 'bunch', price_ugx: 4000, stock_quantity: 22, image_url: '/product-images/carrots.jpg', origin: 'Wakiso' },
];

export const demoBasketPlans = [
  { id: 'demo-b1', name: 'Small Basket', description: 'A weekly produce and protein box for 1–2 people.', price_ugx: 45000, contents: ['Greens x2', 'Seasonal vegetables x2', 'Fruit', '500g meat'] },
  { id: 'demo-b2', name: 'Family Basket', description: 'A weekly box sized for a household of five.', price_ugx: 85000, contents: ['Seasonal vegetable box', '1kg meat', 'Fruit x2', 'Grains'] },
  { id: 'demo-b3', name: 'Restaurant Starter', description: 'A starter weekly basket for a small food business.', price_ugx: 200000, contents: ['Bulk vegetables', '3kg meat', 'Fish', 'Herbs and spices'] },
];

export const orderStatuses = [
  'awaiting_payment',
  'placed',
  'accepted',
  'preparing',
  'ready',
  'picked_up',
  'delivered',
  'cancelled',
];

export const nextOrderStatus = {
  placed: 'accepted',
  accepted: 'preparing',
  preparing: 'ready',
  ready: 'picked_up',
  picked_up: 'delivered',
};
