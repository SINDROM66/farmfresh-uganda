create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  role text not null default 'customer' check (role in ('customer', 'vendor', 'admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.vendors (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid unique references public.profiles(id) on delete set null,
  name text not null,
  location text not null default '',
  category text not null default 'produce',
  description text not null default '',
  phone text not null default '',
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'rejected')),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors(id) on delete cascade,
  name text not null,
  description text not null default '',
  category text not null,
  unit text not null,
  price_ugx integer not null check (price_ugx >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  image_url text not null default '',
  emoji text not null default '',
  origin text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id),
  vendor_id uuid not null references public.vendors(id),
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment', 'placed', 'accepted', 'preparing', 'ready', 'picked_up', 'delivered', 'cancelled')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'pending', 'paid', 'failed', 'refunded')),
  payment_provider text not null default 'mock',
  delivery_address text not null,
  subtotal_ugx integer not null check (subtotal_ugx >= 0),
  delivery_fee_ugx integer not null default 5000 check (delivery_fee_ugx >= 0),
  total_ugx integer not null check (total_ugx = subtotal_ugx + delivery_fee_ugx),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  unit text not null,
  unit_price_ugx integer not null check (unit_price_ugx >= 0),
  quantity integer not null check (quantity > 0),
  line_total_ugx integer not null check (line_total_ugx = unit_price_ugx * quantity)
);

create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  customer_id uuid not null references public.profiles(id),
  provider text not null,
  provider_reference text unique,
  status text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'refunded')),
  amount_ugx integer not null check (amount_ugx >= 0),
  currency text not null default 'UGX',
  checkout_url text,
  provider_payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_events (
  id text primary key,
  provider text not null,
  received_at timestamptz not null default now()
);

create or replace function public.process_payment_event(p_event_id text, p_provider text, p_reference text, p_status text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  payment_row public.payments;
  inserted_event text;
begin
  if p_status not in ('succeeded', 'failed', 'refunded') then raise exception 'Unsupported payment status'; end if;
  insert into public.payment_events(id, provider)
  values (p_event_id, p_provider)
  on conflict (id) do nothing
  returning id into inserted_event;
  if inserted_event is null then return false; end if;

  update public.payments
  set status = p_status, updated_at = now()
  where provider_reference = p_reference
  returning * into payment_row;
  if not found then raise exception 'Payment reference not found'; end if;

  if p_status = 'succeeded' then
    update public.orders set status = 'placed', payment_status = 'paid', updated_at = now()
    where id = payment_row.order_id and status = 'awaiting_payment';
  else
    update public.orders
    set payment_status = case when p_status = 'refunded' then 'refunded' else 'failed' end, updated_at = now()
    where id = payment_row.order_id;
  end if;
  return true;
end;
$$;

create or replace function public.confirm_demo_payment(p_order_id uuid, p_customer_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  payment_row public.payments;
begin
  select * into payment_row from public.payments
  where order_id = p_order_id and customer_id = p_customer_id and provider = 'mock'
  for update;
  if not found then raise exception 'Pending demo payment not found'; end if;
  if payment_row.status = 'succeeded' then return true; end if;
  if payment_row.status <> 'pending' then raise exception 'Demo payment is not pending'; end if;
  update public.payments set status = 'succeeded', updated_at = now() where id = payment_row.id;
  update public.orders set status = 'placed', payment_status = 'paid', updated_at = now()
  where id = p_order_id and customer_id = p_customer_id and status = 'awaiting_payment';
  if not found then raise exception 'Order is not awaiting payment'; end if;
  return true;
end;
$$;

create table if not exists public.basket_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text not null default '',
  price_ugx integer not null check (price_ugx >= 0),
  contents text[] not null default '{}',
  active boolean not null default true
);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id),
  basket_plan_id uuid not null references public.basket_plans(id),
  status text not null default 'pending_payment' check (status in ('pending_payment', 'active', 'paused', 'cancelled')),
  delivery_address text not null,
  next_delivery_date date,
  payment_provider text not null default 'mock',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  message text not null,
  payload jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'notifications'
     ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

create index if not exists products_vendor_active_idx on public.products(vendor_id, is_active);
create index if not exists orders_customer_created_idx on public.orders(customer_id, created_at desc);
create index if not exists orders_vendor_created_idx on public.orders(vendor_id, created_at desc);
create index if not exists notifications_user_created_idx on public.notifications(user_id, created_at desc);

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid()
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_user_role() = 'admin', false)
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    case when new.raw_user_meta_data->>'role' = 'vendor' then 'vendor' else 'customer' end
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.guard_profile_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role and auth.uid() is not null and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Profile roles can only be changed by an administrator';
  end if;
  return new;
end;
$$;

drop trigger if exists profile_role_guard on public.profiles;
create trigger profile_role_guard
  before update on public.profiles
  for each row execute procedure public.guard_profile_role();

create or replace function public.guard_vendor_approval()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.approval_status is distinct from old.approval_status
     and auth.uid() is not null
     and coalesce(auth.role(), '') <> 'service_role'
     and not public.is_admin() then
    raise exception 'Only an administrator can change supplier approval';
  end if;
  return new;
end;
$$;

drop trigger if exists vendor_approval_guard on public.vendors;
create trigger vendor_approval_guard
  before update on public.vendors
  for each row execute procedure public.guard_vendor_approval();

create or replace function public.notify_order_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  vendor_owner uuid;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'placed' then return new; end if;
    select owner_id into vendor_owner from public.vendors where id = new.vendor_id;
    if vendor_owner is not null then
      insert into public.notifications(user_id, kind, title, message, payload)
      values (vendor_owner, 'new_order', 'New order', 'A customer placed an order for your products.', jsonb_build_object('order_id', new.id));
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    insert into public.notifications(user_id, kind, title, message, payload)
    values (
      new.customer_id,
      'order_status',
      'Order update',
      'Your order status is now ' || replace(new.status, '_', ' ') || '.',
      jsonb_build_object('order_id', new.id, 'status', new.status)
    );
    select owner_id into vendor_owner from public.vendors where id = new.vendor_id;
    if vendor_owner is not null and vendor_owner <> new.customer_id then
      insert into public.notifications(user_id, kind, title, message, payload)
      values (
        vendor_owner,
        'order_status',
        'Order updated',
        'Order ' || left(new.id::text, 8) || ' is now ' || replace(new.status, '_', ' ') || '.',
        jsonb_build_object('order_id', new.id, 'status', new.status)
      );
    end if;
  end if;
  if new.payment_status is distinct from old.payment_status then
    insert into public.notifications(user_id, kind, title, message, payload)
    values (
      new.customer_id,
      'payment_status',
      'Payment update',
      'Your payment is now ' || replace(new.payment_status, '_', ' ') || '.',
      jsonb_build_object('order_id', new.id, 'payment_status', new.payment_status)
    );
  end if;
  return new;
end;
$$;

create or replace function public.notify_vendor_review()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.approval_status is distinct from old.approval_status and new.owner_id is not null then
    insert into public.notifications(user_id, kind, title, message, payload)
    values (
      new.owner_id,
      'supplier_review',
      'Supplier application reviewed',
      'Your application was ' || new.approval_status || '.',
      jsonb_build_object('vendor_id', new.id, 'status', new.approval_status)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists vendor_review_notification_trigger on public.vendors;
create trigger vendor_review_notification_trigger
  after update of approval_status on public.vendors
  for each row execute procedure public.notify_vendor_review();

create or replace function public.notify_subscription_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  plan_name text;
begin
  select name into plan_name from public.basket_plans where id = new.basket_plan_id;
  insert into public.notifications(user_id, kind, title, message, payload)
  values (
    new.customer_id,
    'subscription',
    'Basket subscription created',
    coalesce(plan_name, 'Weekly basket') || ' is awaiting payment setup.',
    jsonb_build_object('subscription_id', new.id, 'status', new.status)
  );
  return new;
end;
$$;

drop trigger if exists subscription_notification_trigger on public.subscriptions;
create trigger subscription_notification_trigger
  after insert on public.subscriptions
  for each row execute procedure public.notify_subscription_created();

create or replace function public.notify_subscription_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is distinct from old.status then
    insert into public.notifications(user_id, kind, title, message, payload)
    values (
      new.customer_id,
      'subscription',
      'Subscription updated',
      'Your basket subscription is now ' || replace(new.status, '_', ' ') || '.',
      jsonb_build_object('subscription_id', new.id, 'status', new.status)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists subscription_status_notification_trigger on public.subscriptions;
create trigger subscription_status_notification_trigger
  after update of status on public.subscriptions
  for each row execute procedure public.notify_subscription_status();

drop trigger if exists order_notification_trigger on public.orders;
create trigger order_notification_trigger
  after insert or update of status, payment_status on public.orders
  for each row execute procedure public.notify_order_change();

create or replace function public.create_checkout_orders(p_items jsonb, p_delivery_address text, p_payment_provider text default 'mock')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  customer uuid := auth.uid();
  vendor_row record;
  item_row record;
  new_order public.orders;
  created_orders jsonb := '[]'::jsonb;
  subtotal integer;
begin
  if customer is null then raise exception 'Sign in is required'; end if;
  if public.current_user_role() is distinct from 'customer' then raise exception 'A customer account is required'; end if;
  if coalesce(trim(p_delivery_address), '') = '' then raise exception 'Delivery address is required'; end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Cart is empty'; end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_items) as input(product_id uuid, quantity integer)
    left join public.products p on p.id = input.product_id
    left join public.vendors v on v.id = p.vendor_id
    where p.id is null or input.quantity is null or input.quantity < 1
       or p.is_active is false or p.stock_quantity < input.quantity
       or v.approval_status <> 'approved'
  ) then
    raise exception 'One or more products are unavailable or have insufficient stock';
  end if;

  for vendor_row in
    select distinct p.vendor_id
    from jsonb_to_recordset(p_items) as input(product_id uuid, quantity integer)
    join public.products p on p.id = input.product_id
  loop
    select coalesce(sum(p.price_ugx * input.quantity), 0)::integer into subtotal
    from jsonb_to_recordset(p_items) as input(product_id uuid, quantity integer)
    join public.products p on p.id = input.product_id
    where p.vendor_id = vendor_row.vendor_id;

    insert into public.orders(customer_id, vendor_id, status, payment_status, payment_provider, delivery_address, subtotal_ugx, delivery_fee_ugx, total_ugx)
    values (customer, vendor_row.vendor_id, 'awaiting_payment', 'pending', p_payment_provider, p_delivery_address, subtotal, 5000, subtotal + 5000)
    returning * into new_order;

    for item_row in
      select p.id as product_id, p.name, p.unit, p.price_ugx, input.quantity
      from jsonb_to_recordset(p_items) as input(product_id uuid, quantity integer)
      join public.products p on p.id = input.product_id
      where p.vendor_id = vendor_row.vendor_id
    loop
      insert into public.order_items(order_id, product_id, product_name, unit, unit_price_ugx, quantity, line_total_ugx)
      values (new_order.id, item_row.product_id, item_row.name, item_row.unit, item_row.price_ugx, item_row.quantity, item_row.price_ugx * item_row.quantity);
      update public.products set stock_quantity = stock_quantity - item_row.quantity, updated_at = now()
      where id = item_row.product_id;
    end loop;

    created_orders := created_orders || jsonb_build_array(jsonb_build_object(
      'id', new_order.id,
      'vendor_id', new_order.vendor_id,
      'status', new_order.status,
      'subtotal_ugx', new_order.subtotal_ugx,
      'delivery_fee_ugx', new_order.delivery_fee_ugx,
      'total_ugx', new_order.total_ugx
    ));
  end loop;

  return created_orders;
end;
$$;

create or replace function public.advance_vendor_order(p_order_id uuid, p_next_status text)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  current_order public.orders;
  vendor_owner uuid;
  allowed boolean := false;
begin
  select * into current_order from public.orders where id = p_order_id for update;
  if not found then raise exception 'Order not found'; end if;
  select owner_id into vendor_owner from public.vendors where id = current_order.vendor_id;
  if not public.is_admin() and (vendor_owner is null or vendor_owner <> auth.uid()) then
    raise exception 'You are not allowed to manage this order';
  end if;

  allowed := (current_order.status = 'placed' and p_next_status in ('accepted', 'cancelled'))
    or (current_order.status = 'accepted' and p_next_status = 'preparing')
    or (current_order.status = 'preparing' and p_next_status = 'ready')
    or (current_order.status = 'ready' and p_next_status = 'picked_up')
    or (current_order.status = 'picked_up' and p_next_status = 'delivered');
  if not allowed then raise exception 'Invalid order status transition'; end if;

  update public.orders set status = p_next_status, updated_at = now()
  where id = p_order_id returning * into current_order;
  return current_order;
end;
$$;

create or replace function public.create_basket_subscription(p_plan_id uuid, p_delivery_address text, p_payment_provider text default 'mock')
returns public.subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  new_subscription public.subscriptions;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  if public.current_user_role() is distinct from 'customer' then raise exception 'A customer account is required'; end if;
  if coalesce(trim(p_delivery_address), '') = '' then raise exception 'Delivery address is required'; end if;
  if not exists (select 1 from public.basket_plans where id = p_plan_id and active) then raise exception 'Basket plan is unavailable'; end if;
  insert into public.subscriptions(customer_id, basket_plan_id, delivery_address, payment_provider)
  values (auth.uid(), p_plan_id, p_delivery_address, p_payment_provider)
  returning * into new_subscription;
  return new_subscription;
end;
$$;

create or replace function public.set_subscription_status(p_subscription_id uuid, p_status text)
returns public.subscriptions
language plpgsql
security definer
set search_path = public
as $$
declare
  current_subscription public.subscriptions;
begin
  select * into current_subscription from public.subscriptions where id = p_subscription_id for update;
  if not found then raise exception 'Subscription not found'; end if;
  if current_subscription.customer_id <> auth.uid() and not public.is_admin() then
    raise exception 'You cannot update this subscription';
  end if;
  if not (
    (current_subscription.status = 'active' and p_status in ('paused', 'cancelled'))
    or (current_subscription.status = 'paused' and p_status in ('active', 'cancelled'))
  ) then
    raise exception 'Invalid subscription status transition';
  end if;
  update public.subscriptions set status = p_status, updated_at = now()
  where id = p_subscription_id returning * into current_subscription;
  return current_subscription;
end;
$$;

alter table public.profiles enable row level security;
alter table public.vendors enable row level security;
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.basket_plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.notifications enable row level security;

grant usage on schema public to anon, authenticated, service_role;
grant select on public.vendors, public.products, public.basket_plans to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.vendors to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select on public.orders, public.order_items, public.payments, public.subscriptions, public.notifications to authenticated;
grant update on public.subscriptions, public.notifications to authenticated;
grant all on public.profiles, public.vendors, public.products, public.orders, public.order_items,
  public.payments, public.payment_events, public.basket_plans, public.subscriptions, public.notifications to service_role;

drop policy if exists "Profiles visible to owner and admins" on public.profiles;
create policy "Profiles visible to owner and admins" on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
drop policy if exists "Users can update own profile details" on public.profiles;
create policy "Users can update own profile details" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "Approved vendors are public" on public.vendors;
create policy "Approved vendors are public" on public.vendors for select to anon, authenticated
  using (approval_status = 'approved' or owner_id = auth.uid() or public.is_admin());
drop policy if exists "Vendors can create own application" on public.vendors;
create policy "Vendors can create own application" on public.vendors for insert to authenticated
  with check (owner_id = auth.uid() and public.current_user_role() = 'vendor' and approval_status = 'pending');
drop policy if exists "Owners update own vendor details" on public.vendors;
create policy "Owners update own vendor details" on public.vendors for update to authenticated
  using (owner_id = auth.uid() or public.is_admin()) with check (owner_id = auth.uid() or public.is_admin());

drop policy if exists "Approved vendor products are public" on public.products;
create policy "Approved vendor products are public" on public.products for select to anon, authenticated
  using (
    (is_active and exists (select 1 from public.vendors v where v.id = vendor_id and v.approval_status = 'approved'))
    or exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid())
    or public.is_admin()
  );
drop policy if exists "Vendors manage own products" on public.products;
create policy "Vendors manage own products" on public.products for all to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid() and v.approval_status = 'approved'
    )
  )
  with check (
    public.is_admin() or exists (
      select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid() and v.approval_status = 'approved'
    )
  );

drop policy if exists "Order parties can view orders" on public.orders;
create policy "Order parties can view orders" on public.orders for select to authenticated
  using (
    customer_id = auth.uid() or public.is_admin()
    or exists (select 1 from public.vendors v where v.id = vendor_id and v.owner_id = auth.uid())
  );
drop policy if exists "Order parties can view order items" on public.order_items;
create policy "Order parties can view order items" on public.order_items for select to authenticated
  using (exists (
    select 1 from public.orders o where o.id = order_id
      and (o.customer_id = auth.uid() or public.is_admin()
        or exists (select 1 from public.vendors v where v.id = o.vendor_id and v.owner_id = auth.uid()))
  ));

drop policy if exists "Customers can view own payments" on public.payments;
create policy "Customers can view own payments" on public.payments for select to authenticated
  using (customer_id = auth.uid() or public.is_admin());
drop policy if exists "Public can read active basket plans" on public.basket_plans;
create policy "Public can read active basket plans" on public.basket_plans for select to anon, authenticated using (active or public.is_admin());
drop policy if exists "Customers and admins view subscriptions" on public.subscriptions;
create policy "Customers and admins view subscriptions" on public.subscriptions for select to authenticated
  using (customer_id = auth.uid() or public.is_admin());
drop policy if exists "Customers can pause own subscriptions" on public.subscriptions;

drop policy if exists "Users can read own notifications" on public.notifications;
create policy "Users can read own notifications" on public.notifications for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
drop policy if exists "Users can mark own notifications read" on public.notifications;
create policy "Users can mark own notifications read" on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on function public.create_checkout_orders(jsonb, text, text) from public, anon;
grant execute on function public.create_checkout_orders(jsonb, text, text) to authenticated;
revoke all on function public.advance_vendor_order(uuid, text) from public, anon;
grant execute on function public.advance_vendor_order(uuid, text) to authenticated;
revoke all on function public.create_basket_subscription(uuid, text, text) from public, anon;
grant execute on function public.create_basket_subscription(uuid, text, text) to authenticated;
revoke all on function public.set_subscription_status(uuid, text) from public, anon;
grant execute on function public.set_subscription_status(uuid, text) to authenticated;
revoke all on function public.process_payment_event(text, text, text, text) from public, anon, authenticated;
grant execute on function public.process_payment_event(text, text, text, text) to service_role;
revoke all on function public.confirm_demo_payment(uuid, uuid) from public, anon, authenticated;
grant execute on function public.confirm_demo_payment(uuid, uuid) to service_role;

insert into public.vendors(id, name, location, category, description, approval_status, is_demo) values
  ('10000000-0000-4000-8000-000000000001', 'Ssekandi''s Farm', 'Mukono, Kampala delivery zone', 'produce', 'Family farm supplying seasonal Ugandan greens and vegetables.', 'approved', true),
  ('10000000-0000-4000-8000-000000000002', 'Ggaba Landing Catch', 'Ggaba, Kampala', 'fish', 'Fresh Lake Victoria fish, cleaned to order.', 'approved', true),
  ('10000000-0000-4000-8000-000000000003', 'Nalubaale Butchery', 'Ntinda, Kampala', 'meat', 'Fresh beef and poultry from local suppliers.', 'approved', true),
  ('10000000-0000-4000-8000-000000000004', 'Masaka Orchard Co-op', 'Masaka, Kampala delivery zone', 'fruit', 'Seasonal fruit sourced from member growers.', 'approved', true),
  ('10000000-0000-4000-8000-000000000005', 'Wakiso Greens', 'Wakiso, Kampala', 'produce', 'Fresh greens and vegetables harvested to order.', 'approved', true),
  ('10000000-0000-4000-8000-000000000006', 'Fresh Roots Cooperative', 'Kawempe, Kampala', 'produce', 'Seeded test supplier application for the admin review workflow.', 'pending', true)
on conflict (id) do nothing;

insert into public.products(id, vendor_id, name, description, category, unit, price_ugx, stock_quantity, origin, image_url) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Sukuma Wiki (Kale)', 'Fresh bunch, picked for the demo catalog.', 'produce', 'bunch', 3500, 40, 'Mukono', '/product-images/leafy-greens.jpg'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001', 'Nakati (African Nightshade)', 'Traditional Ugandan leafy greens.', 'produce', 'bunch', 2500, 32, 'Mukono', '/product-images/leafy-greens.jpg'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001', 'Fresh Tomatoes', 'Ripe tomatoes sold by the kilogram.', 'produce', 'kg', 5000, 28, 'Mukono', '/product-images/tomatoes.jpg'),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000002', 'Tilapia (Whole)', 'Whole fresh tilapia, sold by weight.', 'fish', 'kg', 18000, 18, 'Lake Victoria', '/product-images/whole-fish.jpg'),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000002', 'Nile Perch Fillet', 'Filleted Nile perch, sold by weight.', 'fish', 'kg', 25000, 12, 'Lake Victoria', '/product-images/whole-fish.jpg'),
  ('20000000-0000-4000-8000-000000000006', '10000000-0000-4000-8000-000000000003', 'Beef (Stewing)', 'Fresh stewing beef, sold by the kilogram.', 'meat', 'kg', 22000, 20, 'Kampala', '/product-images/beef.jpg'),
  ('20000000-0000-4000-8000-000000000007', '10000000-0000-4000-8000-000000000003', 'Free-Range Chicken', 'Whole chicken, sold per bird.', 'meat', 'whole', 35000, 10, 'Kampala', '/product-images/whole-chicken.jpg'),
  ('20000000-0000-4000-8000-000000000008', '10000000-0000-4000-8000-000000000004', 'Sweet Mangoes', 'Seasonal mangoes, sold by the kilogram.', 'fruit', 'kg', 8000, 25, 'Masaka', '/product-images/mangoes.jpg'),
  ('20000000-0000-4000-8000-000000000009', '10000000-0000-4000-8000-000000000004', 'Avocados (Hass)', 'Three fresh avocados per pack.', 'fruit', 'pack of 3', 6000, 0, 'Masaka', '/product-images/avocado.jpg'),
  ('20000000-0000-4000-8000-000000000010', '10000000-0000-4000-8000-000000000005', 'Broccoli', 'Fresh broccoli sold per head.', 'produce', 'head', 7000, 14, 'Wakiso', '/product-images/broccoli.jpg'),
  ('20000000-0000-4000-8000-000000000011', '10000000-0000-4000-8000-000000000005', 'Fresh Carrots', 'Fresh carrots sold per bunch.', 'produce', 'bunch', 4000, 22, 'Wakiso', '/product-images/carrots.jpg')
on conflict (id) do nothing;

insert into public.basket_plans(id, name, description, price_ugx, contents) values
  ('30000000-0000-4000-8000-000000000001', 'Small Basket', 'A weekly produce and protein box for 1–2 people.', 45000, array['Greens x2', 'Seasonal vegetables x2', 'Fruit', '500g meat']),
  ('30000000-0000-4000-8000-000000000002', 'Family Basket', 'A weekly box sized for a household of five.', 85000, array['Seasonal vegetable box', '1kg meat', 'Fruit x2', 'Grains']),
  ('30000000-0000-4000-8000-000000000003', 'Restaurant Starter', 'A starter weekly basket for a small food business.', 200000, array['Bulk vegetables', '3kg meat', 'Fish', 'Herbs and spices'])
on conflict (id) do nothing;
