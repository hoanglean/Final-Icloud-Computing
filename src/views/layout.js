const { escape } = require('../utils/html');
const { roleHome } = require('../config/roles');
const { sidebar } = require('./sidebar');

function layout(title, content, user, session, currentPath = '') {
  const role = user?.role === 'admin' ? 'Quản trị viên' : 'Nhân viên';
  const brand = user ? `<a class="brand dashboard-brand" href="${roleHome(user.role)}" aria-label="V-Inventory, về trang chủ"><span class="logo">V</span><span>V-Inventory</span></a>` : '';
  const mainContent = typeof content === 'string' && content.includes('<main ') && !content.includes('id="main-content"')
    ? content.replace('<main ', '<main id="main-content" tabindex="-1" ')
    : content;
  const skipLink = '<a class="skip-link" href="#main-content">Chuyển đến nội dung chính</a>';
  const account = user ? `<header class="app-header">
    <div class="header-top-row">
      <div class="header-mobile-brand">${brand}</div>
      <div class="header-location"><span>${user.role === 'admin' ? 'Quản trị' : 'Không gian làm việc'}</span><span aria-hidden="true">/</span><strong>${escape(title)}</strong></div>
      <form class="header-search" method="get" action="/products" role="search" aria-label="Tìm sản phẩm">
        <input name="q" type="search" placeholder="Tìm tên hoặc ID sản phẩm" aria-label="Tên hoặc ID sản phẩm">
        <button type="submit" aria-label="Tìm sản phẩm"><span class="search-icon" aria-hidden="true"></span></button>
      </form>
      <div class="header-account">
        <div class="account-name"><span class="account-avatar" aria-hidden="true">${escape([...user.name][0] || 'V')}</span><div><strong>${escape(user.name)}</strong><span>${role}</span></div></div>
        <nav aria-label="Tài khoản"><a href="/change-password">Đổi mật khẩu</a><form method="post" action="/logout"><input type="hidden" name="csrf" value="${session.csrf}"><button class="nav-button" type="submit">Đăng xuất</button></form></nav>
      </div>
    </div>
  </header>` : '';
  const modalDangerIcon = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 10 18H2L12 3Zm0 6v5m0 3v1"></path></svg>';
  const modals = `<dialog id="confirm-modal" class="modal-box" aria-labelledby="confirm-modal-title" aria-describedby="confirm-modal-message"><div class="modal-header"><span class="modal-icon modal-icon-danger" id="confirm-modal-icon" aria-hidden="true">${modalDangerIcon}</span><h3 id="confirm-modal-title">Xác nhận thao tác</h3></div><div class="modal-body"><p id="confirm-modal-message">Bạn có chắc chắn muốn thực hiện thao tác này không?</p></div><div class="modal-actions"><button type="button" class="button" id="confirm-modal-cancel" autofocus>Hủy bỏ</button><button type="button" class="button button-danger" id="confirm-modal-ok">Đồng ý thực hiện</button></div></dialog>`;
  const footer = `<footer class="app-footer"><div class="footer-brand"><span class="footer-mark" aria-hidden="true">V</span><div><strong>V-Inventory</strong><span class="footer-copyright">© ${new Date().getFullYear()} V-Inventory</span></div></div><div class="footer-description"><span>Quản lý tồn kho</span><span class="footer-divider" aria-hidden="true"></span><span>Định giá động</span></div></footer>`;
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="V-Inventory, không gian quản lý tồn kho và định giá dành cho cửa hàng."><title>${escape(title)} | V-Inventory</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><link rel="stylesheet" href="/style.css"><script src="/app.js" defer></script></head><body${user ? ' class="signed-in"' : ''}>${skipLink}${user ? `<div class="app-shell">${sidebar(user, currentPath, brand)}<div class="app-main">${account}<div class="app-content">${mainContent}${footer}</div></div></div>` : `${mainContent}${footer}`}${modals}</body></html>`;
}

module.exports = { layout };
