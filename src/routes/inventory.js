const { historyOptions, historyDateRange, loadHistory } = require('../utils/history');
const { readForm, redirect, send, json } = require('../utils/http');
const { invalid } = require('../utils/validation');
const { transaction } = require('../utils/transaction');
const { applyStockChange } = require('../services/inventory');
const { stockFormPage, movementHistoryPage, lowStockPage } = require('../views/stock');

async function inventoryRoutes(req, res, { url, user, session, productRepository, inventoryRepository, pool }) {
  const paths = ['/inventory/receive', '/inventory/adjust', '/inventory/history', '/inventory/low-stock'];
  if (!paths.includes(url.pathname)) return false;
  if (!user) return redirect(res, '/login');
  const titles = {
    '/inventory/receive': 'Nhập kho',
    '/inventory/adjust': 'Kiểm kê, điều chỉnh',
    '/inventory/history': 'Lịch sử kho',
    '/inventory/low-stock': 'Cảnh báo tồn thấp'
  };
  const respond = (content, status = 200) => send(res, titles[url.pathname] || 'Kho hàng', content, user, session, status, url.pathname);
  if (url.pathname !== '/inventory/low-stock' && user.role !== 'admin') return respond('<main class="workspace"><section class="card error-state"><h1>Bạn không có quyền quản lý kho.</h1><p class="muted">Chỉ quản trị viên mới có thể thực hiện thao tác này.</p><a class="button-outline" href="/products">Về danh sách sản phẩm</a></section></main>', 403);
  const formPage = ['/inventory/receive', '/inventory/adjust'].includes(url.pathname);
  if (req.method !== 'GET' && !(formPage && req.method === 'POST')) {
    res.setHeader('Allow', formPage ? 'GET, POST' : 'GET');
    return respond('<main class="workspace"><section class="card error-state"><h1>Phương thức không được hỗ trợ.</h1><a class="button-outline" href="/">Về trang chủ</a></section></main>', 405);
  }
  const mode = url.pathname === '/inventory/receive' ? 'receive' : 'adjust';
  const renderForm = async (values = {}, error = '', status = 200) => respond(stockFormPage(await productRepository.list({ status: 'active' }), session, { mode, values, error }), status);
  if (req.method === 'GET') {
    if (formPage) {
      const preselected = (url.searchParams.get('product_id') || '').trim();
      const values = /^[1-9]\d*$/.test(preselected) ? { product_id: preselected } : {};
      return renderForm(values);
    }
    const lowStock = url.pathname === '/inventory/low-stock';
    const wantsJson = req.headers.accept?.includes('application/json');
    if (lowStock) {
      const rows = await inventoryRepository.lowStock();
      return wantsJson ? json(res, rows) : respond(lowStockPage(rows, user));
    }
    const { period, fromDate, toDate } = historyDateRange(url);
    const filters = { fromDate, toDate };
    const history = await loadHistory(historyOptions(url, wantsJson ? 100 : 20),
      inventoryRepository.countHistory(filters), page => inventoryRepository.history({ ...filters, ...page }));
    if (wantsJson) return json(res, history.rows);
    const notices = { receive: 'Đã nhập kho và cập nhật giá bán theo quy tắc hiện tại.', adjust: 'Đã ghi nhận kiểm kê và cập nhật giá bán theo quy tắc hiện tại.' };
    const saved = url.searchParams.get('saved');
    return respond(movementHistoryPage(history, { path: url.pathname, period, title: 'Lịch sử kho',
      notice: Object.hasOwn(notices, saved) ? notices[saved] : '' }));
  }
  if (!(req.headers['content-type'] || '').toLowerCase().startsWith('application/x-www-form-urlencoded')) return renderForm({}, 'Biểu mẫu không được hỗ trợ.', 415);
  const form = await readForm(req);
  if (!form.csrf || form.csrf !== session.csrf) return renderForm(form, 'Phiên biểu mẫu không hợp lệ. Hãy tải lại trang và thử lại.', 403);
  try {
    const directRemoval = mode === 'adjust' &&
      (form.type === 'EXPIRED' ? 'Hàng hết hạn' : form.type === 'DAMAGED' ? 'Hàng hỏng' : '');
    const type = mode === 'receive' ? 'IN' : directRemoval ? 'ADJUST_OUT' : form.type;
    const note = directRemoval ? [directRemoval, form.note?.trim()].filter(Boolean).join(' — ') : form.note;
    if (mode === 'adjust' && !['ADJUST_IN', 'ADJUST_OUT'].includes(type)) invalid('Kiểm kê chỉ cho phép tăng hoặc giảm tồn.');
    await transaction(pool, client => applyStockChange(client, form.product_id, type, form.quantity, user.id, note));
    return redirect(res, `/inventory/history?saved=${mode}`);
  } catch (error) {
    if (error.status) return renderForm(form, error.message, error.status);
    throw error;
  }
}

module.exports = { inventoryRoutes };
