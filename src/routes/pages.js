const { redirect, send } = require('../utils/http');
const { roleHome } = require('../config/roles');
const { hasRole } = require('../middleware/auth');
const { loginPage } = require('../views/auth/login');
const { passwordPage } = require('../views/auth/change-password');
const { homePage } = require('../views/dashboard/home');
const { navigation } = require('../config/navigation');
const { escape } = require('../utils/html');

function pageRoutes(req, res, { url, user, session }) {
      const respond = (title, content, status = 200) => send(res, title, content, user, session, status, url.pathname);
      if(req.method !== 'GET') { res.writeHead(405); return res.end('Method not allowed'); }
      if(url.pathname === '/login') {
        if(user) return redirect(res,roleHome(user.role));
        const message = url.searchParams.get('changed') === '1' ? '<div class="alert success" role="status">Đổi mật khẩu thành công. Hãy đăng nhập lại.</div>' : '';
        return send(res,'Đăng nhập',loginPage(session).replace('<form method="post" action="/login">',message+'<form method="post" action="/login">'),null,session);
      }
      if(!user) return redirect(res,'/login');
      if(url.pathname === '/') return redirect(res,roleHome(user.role));
      if(url.pathname === '/admin' && !hasRole(user, 'admin')) return send(res,'Không có quyền','<main class="workspace"><section class="card error-state"><p class="page-eyebrow">TRUY CẬP BỊ TỪ CHỐI · 403</p><h1>Bạn không có quyền vào trang quản trị.</h1><p class="muted">Tài khoản hiện tại thuộc nhóm nhân viên bán hàng.</p><a class="button" href="/staff">Về trang nhân viên</a></section></main>',user,session,403);
      if(url.pathname === '/admin' || url.pathname === '/staff') return respond(url.pathname === '/admin' ? 'Trang quản trị' : 'Trang nhân viên',homePage(user));
      if(url.pathname === '/change-password') return respond('Đổi mật khẩu',passwordPage(session));
      const item = navigation.flatMap(group => group.items).find(item => item.path === url.pathname);
      if (item) {
        if ((item.adminOnly && !hasRole(user, 'admin')) || (item.staffOnly && user.role !== 'staff')) return respond('Không có quyền', '<main class="workspace"><section class="card error-state"><p class="page-eyebrow">TRUY CẬP BỊ TỪ CHỐI · 403</p><h1>Bạn không có quyền sử dụng chức năng này.</h1><p class="muted">Vui lòng quay về không gian làm việc phù hợp với vai trò của bạn.</p><a class="button-outline" href="/">Về trang chủ</a></section></main>', 403);
        const admin = user.role === 'admin';
        const title = admin && item.adminLabel ? item.adminLabel : item.label;
        const description = admin && item.adminDescription ? item.adminDescription : item.description;
        return respond(title, `<main class="workspace"><div class="page-title"><div><h1>${escape(title)}</h1><p class="muted">${escape(description)}</p></div></div><section class="module-placeholder"><span class="pill" role="status" aria-label="ĐANG PHÁT TRIỂN">Đang phát triển</span><h2>Chức năng sẽ sớm được bổ sung</h2><p>Trang này hiện dùng để điều hướng. Nghiệp vụ và dữ liệu sẽ được triển khai ở bước tiếp theo.</p></section></main>`);
      }
      return send(res,'Không tìm thấy','<main class="workspace"><section class="card error-state"><p class="page-eyebrow">KHÔNG TÌM THẤY · 404</p><h1>Không tìm thấy trang bạn yêu cầu</h1><p class="muted">Đường dẫn có thể đã thay đổi hoặc không còn tồn tại trong hệ thống.</p><a class="button" href="/">Về trang chủ</a></section></main>',user,session,404);

}
module.exports = { pageRoutes };
