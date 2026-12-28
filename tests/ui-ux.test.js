const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const { applySchema } = require('./helpers/schema');
const { createApp } = require('../src/app');
const { hashPassword } = require('../src/services/password');
const { transaction } = require('../src/utils/transaction');
const { applyStockChange } = require('../src/services/inventory');

test('UI/UX enhancements: titles, deep-links, request status filters, POS, pricing preview and error states', async t => {
  const db = new PGlite();
  let server;
  let available = Promise.resolve();
  const pool = {
    async query(sql, values) {
      const result = await db.query(sql, values);
      return { rows: result.rows, rowCount: result.affectedRows };
    },
    async connect() {
      const previous = available;
      let release;
      available = new Promise(resolve => { release = resolve; });
      await previous;
      return { query: pool.query, release };
    },
    async end() {}
  };

  try {
    await applySchema(db);
    const hash = await hashPassword('Testing@123');
    for (const [name, role] of [['Admin', 'admin'], ['Staff', 'staff']]) {
      await db.query('INSERT INTO users(name,email,role,password_hash) VALUES ($1,$2,$3,$4)', [name, `${role}@test.invalid`, role, hash]);
    }
    await db.exec(`
      INSERT INTO categories(name) VALUES ('Đồ uống');
      INSERT INTO products(sku,name,category_id,base_price,current_price,stock)
      VALUES ('U-1','Cà phê sữa đá',1,30000,33000,4),
             ('U-2','Trà đào cam sả',1,45000,45000,25),
             ('U-3','Nước suối',1,10000,10000,0);
      INSERT INTO pricing_rules(product_id,low_stock,high_stock,increase_percent,discount_percent,min_price,max_price)
      VALUES (1,10,100,10,10,20000,60000);
    `);
    const sale = await transaction(pool, client => applyStockChange(client, 2, 'SALE', 3, 2));
    await db.query(`INSERT INTO stock_requests(type,product_id,quantity,reason,related_movement_id,requested_by)
      VALUES ('RETURN', 2, 1, 'Khách đổi vị', $1, 2)`, [sale.id]);
    const dmg = (await db.query(`INSERT INTO stock_requests(type,product_id,quantity,reason,requested_by)
      VALUES ('DAMAGE', 1, 1, 'Hộp bị rách', 2) RETURNING id`)).rows[0];
    await db.query(`UPDATE stock_requests SET status='REJECTED', reviewed_by=1, reviewed_at=now(), review_note='Chưa đủ ảnh' WHERE id=$1`, [dmg.id]);

    server = await createApp({ pool });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    const base = `http://127.0.0.1:${server.address().port}`;

    function client() {
      const cookies = new Map();
      return async (route, form) => {
        const cookieHeader = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
        const res = await fetch(base + route, {
          method: form ? 'POST' : 'GET',
          redirect: 'manual',
          headers: { cookie: cookieHeader, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
          ...(form ? { body: new URLSearchParams(form) } : {})
        });
        const setCookies = typeof res.headers.getSetCookie === 'function'
          ? res.headers.getSetCookie()
          : (res.headers.has('set-cookie') ? [res.headers.get('set-cookie')] : []);
        for (const sc of setCookies) {
          const [pair] = sc.split(';');
          const eq = pair.indexOf('=');
          if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
        }
        const text = await res.text();
        return { status: res.status, location: res.headers.get('location'), text, csrf: text.match(/name="csrf" value="([a-f0-9]+)"/)?.[1] };
      };
    }

    const admin = client(), staff = client();
    for (const [req, role] of [[admin, 'admin'], [staff, 'staff']]) {
      const login = await req('/login');
      assert.equal((await req('/login', { csrf: login.csrf, email: `${role}@test.invalid`, password: 'Testing@123' })).status, 303);
    }

    await t.test('defaults to English and switches cleanly between English and Vietnamese', async () => {
      const dashboard = await admin('/admin');
      assert.ok(dashboard.text.includes('<html lang="en">'));
      assert.ok(dashboard.text.includes('Store overview'));
      assert.ok(dashboard.text.includes('class="skip-link" href="#main-content"'));
      assert.ok(dashboard.text.includes('id="main-content"'));
      assert.ok(dashboard.text.includes('/inventory/receive?product_id=1'));

      const lowStock = await admin('/inventory/low-stock');
      assert.ok(lowStock.text.includes('<title>Low-stock alerts | V-Inventory</title>'));
      assert.ok(lowStock.text.includes('/inventory/receive?product_id=1'));
      assert.ok(lowStock.text.includes('class="table-scroll"'));

      const receive = await admin('/inventory/receive?product_id=1');
      assert.ok(receive.text.includes('<title>Receive stock | V-Inventory</title>'));
      assert.match(receive.text, /type="radio" name="product_id" value="1" required checked/);

      const salesHist = await admin('/admin/sales-history');
      assert.ok(salesHist.text.includes('<title>Staff sales history | V-Inventory</title>'));

      const pricingHist = await admin('/pricing/history');
      assert.ok(pricingHist.text.includes('<title>Price change history | V-Inventory</title>'));

      // Reject open redirect & missing CSRF on POST /language
      assert.equal((await admin('/language', { lang: 'vi', returnTo: '/admin' })).status, 403);
      const switchedVi = await admin('/language', { csrf: dashboard.csrf, lang: 'vi', returnTo: '//evil.example' });
      assert.equal(switchedVi.status, 303);
      assert.equal(switchedVi.location, '/');

      // Verify Vietnamese mode across HTML and CSV export
      const viDash = await admin('/admin');
      assert.ok(viDash.text.includes('<html lang="vi">'));
      assert.ok(viDash.text.includes('Tổng quan cửa hàng'));
      const viCsv = await admin('/reports/export?period=all');
      assert.ok(viCsv.text.includes('BÁO CÁO KINH DOANH VÀ BIẾN ĐỘNG GIÁ - V-INVENTORY'));

      // Switch back to English and verify returnTo preservation
      const switchedEn = await admin('/language', { csrf: viDash.csrf, lang: 'en', returnTo: '/inventory/low-stock' });
      assert.equal(switchedEn.status, 303);
      assert.equal(switchedEn.location, '/inventory/low-stock');
      const enLowStock = await admin('/inventory/low-stock');
      assert.ok(enLowStock.text.includes('<html lang="en">'));
      assert.ok(enLowStock.text.includes('<title>Low-stock alerts | V-Inventory</title>'));
    });

    await t.test('filters requests by status tab and marks confirm modal tones properly', async () => {
      const allReqs = await admin('/requests');
      assert.ok(allReqs.text.includes('status-tab'));
      assert.ok(allReqs.text.includes('status-pending'));
      assert.ok(allReqs.text.includes('status-rejected'));
      assert.ok(allReqs.text.includes('data-confirm-tone="primary"'));
      assert.ok(allReqs.text.includes('data-confirm-tone="danger"'));

      const pendingOnly = await admin('/requests?status=PENDING');
      assert.ok(pendingOnly.text.includes('Khách đổi vị'));
      assert.ok(!pendingOnly.text.includes('Hộp bị rách'));

      const rejectedOnly = await admin('/requests?status=REJECTED');
      assert.ok(rejectedOnly.text.includes('Hộp bị rách'));
      assert.ok(!rejectedOnly.text.includes('Khách đổi vị'));
    });

    await t.test('renders POS stepper controls, live pricing preview, and styled 404 page', async () => {
      const pos = await staff('/sales');
      assert.ok(pos.text.includes('class="sale-qty-control"'));
      assert.ok(pos.text.includes('data-step="-1"'));
      assert.ok(pos.text.includes('data-step="1"'));
      assert.ok(pos.text.includes('id="sale-only-instock"'));
      assert.ok(pos.text.includes('id="sale-clear-all"'));

      const ruleForm = await admin('/pricing/1/edit');
      assert.ok(ruleForm.text.includes('id="pricing-rule-form"'));
      assert.ok(ruleForm.text.includes('id="pricing-preview"'));
      assert.ok(ruleForm.text.includes('aria-describedby="rule-low-hint"'));

      const notFound = await admin('/does-not-exist-xyz');
      assert.equal(notFound.status, 404);
      assert.ok(notFound.text.includes('error-state'));
    });
  } finally {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await db.close();
  }
});
