const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { hashPassword } = require('./services/password');
const { resolveAuth } = require('./middleware/auth');
const { securityHeaders } = require('./middleware/security');
const { resolveLang, runWithLang, setLangCookie, safeReturnPath, translateHtml, SUPPORTED_LANGS } = require('./utils/i18n');
const { readForm, redirect } = require('./utils/http');
const { authRoutes } = require('./routes/auth');
const { pageRoutes } = require('./routes/pages');
const { createPool } = require('./db');
const { createPostgresUserRepository } = require('./repositories/users-postgres');
const { createCategoryRepository } = require('./repositories/categories');
const { categoryRoutes } = require('./routes/categories');
const { createProductRepository } = require('./repositories/products');
const { productRoutes } = require('./routes/products');
const { userRoutes } = require('./routes/users');
const { createInventoryRepository } = require('./repositories/inventory');
const { inventoryRoutes } = require('./routes/inventory');
const { salesRoutes } = require('./routes/sales');
const { createRequestRepository } = require('./repositories/requests');
const { requestsRoutes } = require('./routes/requests');
const { createPricingRepository } = require('./repositories/pricing');
const { pricingRoutes } = require('./routes/pricing');
const { createReportsRepository } = require('./repositories/reports-postgres');
const { dashboardRoutes } = require('./routes/dashboard');

async function createApp({ pool = createPool() } = {}) {
  const root = path.join(__dirname, '..');
  const userRepository = createPostgresUserRepository(pool);
  const categoryRepository = createCategoryRepository(pool);
  const productRepository = createProductRepository(pool);
  const inventoryRepository = createInventoryRepository(pool);
  const requestRepository = createRequestRepository(pool);
  const pricingRepository = createPricingRepository(pool);
  const reportsRepository = createReportsRepository(pool);
  try {
    await userRepository.all();
    await pool.query('SELECT token_hash FROM public.app_sessions LIMIT 0');
  }
  catch (error) { await pool.end(); throw error; }
  const dummyHash = await hashPassword(crypto.randomBytes(32).toString('hex'));
  const attempts = new Map();
  const cleanup = setInterval(() => {
    pool.query('DELETE FROM public.app_sessions WHERE expires_at <= now()').catch(error => console.error('Session cleanup failed', error.code));
    for (const [id, a] of attempts) if (a.until < Date.now()) attempts.delete(id);
  }, 60000);
  cleanup.unref();
  const server = http.createServer(async (req, res) => {
    securityHeaders(res);
    const url = new URL(req.url, 'http://localhost');
    const lang = resolveLang(req);
    return runWithLang(lang, url.pathname + url.search, async () => {
    try {
      if (['/style.css', '/tokens.css', '/base.css', '/app.js'].includes(url.pathname) && req.method === 'GET') {
        res.writeHead(200, { 'Content-Type': url.pathname.endsWith('.js') ? 'application/javascript; charset=utf-8' : 'text/css; charset=utf-8' });
        return res.end(fs.readFileSync(path.join(root, url.pathname.endsWith('.js') ? 'public/js/app.js' : 'public/css' + url.pathname)));
      }
      if (['/favicon.svg', '/favicon.ico'].includes(url.pathname) && ['GET', 'HEAD'].includes(req.method)) {
        const icon = fs.readFileSync(path.join(root, 'public/images/favicon.svg'));
        res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Content-Length': icon.length });
        return res.end(req.method === 'HEAD' ? undefined : icon);
      }
      const users = await userRepository.all();
      const context = {
        url,
        lang,
        ...await resolveAuth(req, res, users, pool),
        users,
        userRepository,
        categoryRepository,
        productRepository,
        inventoryRepository,
        requestRepository,
        pricingRepository,
        reportsRepository,
        pool,
        attempts,
        dummyHash
      };
      if (url.pathname === '/language' && req.method === 'POST') {
        if (!(req.headers['content-type'] || '').toLowerCase().startsWith('application/x-www-form-urlencoded')) {
          res.writeHead(415, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('Unsupported form');
        }
        const form = await readForm(req);
        if (!form.csrf || form.csrf !== context.session.csrf) {
          res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
          return res.end('Invalid form session');
        }
        const nextLang = SUPPORTED_LANGS.has(form.lang) ? form.lang : lang;
        setLangCookie(res, nextLang);
        return redirect(res, safeReturnPath(form.returnTo || '/'));
      }
      if (url.pathname === '/categories' || url.pathname.startsWith('/categories/')) return await categoryRoutes(req, res, context);
      if (url.pathname === '/products' || url.pathname.startsWith('/products/')) return await productRoutes(req, res, context);
      if (url.pathname === '/users' || url.pathname.startsWith('/users/')) return await userRoutes(req, res, context);
      if (await inventoryRoutes(req, res, context) !== false) return;
      if (await salesRoutes(req, res, context) !== false) return;
      if (await requestsRoutes(req, res, context) !== false) return;
      if (await pricingRoutes(req, res, context) !== false) return;
      if (await dashboardRoutes(req, res, context) !== false) return;
      if (req.method === 'POST') return await authRoutes(req, res, context);
      return pageRoutes(req, res, context);
    } catch (error) {
      console.error(error.message);
      const status = error.message === 'FORM_TOO_LARGE' ? 413 : 500;
      const message = status === 413
        ? 'Dữ liệu gửi lên vượt quá giới hạn cho phép. Vui lòng rút gọn và thử lại.'
        : 'Không thể xử lý yêu cầu lúc này. Vui lòng thử lại sau ít phút.';
      if (!res.headersSent) {
        res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
      }
      const errHtml = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Lỗi hệ thống | V-Inventory</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="stylesheet" href="/style.css"></head><body data-lang="${lang}"><main class="workspace narrow"><section class="card error-state"><p class="page-eyebrow">SỰ CỐ HỆ THỐNG · ${status}</p><h1>Không thể xử lý yêu cầu</h1><p class="muted">${message}</p><a class="button" href="/">Về trang chủ</a></section></main></body></html>`;
      res.end(translateHtml(errHtml, lang));
    }
    });
  });
  server.on('close', () => { clearInterval(cleanup); pool.end().catch(() => {}); });
  return server;
}
module.exports = { createApp };
