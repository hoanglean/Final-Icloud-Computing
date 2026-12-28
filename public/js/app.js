// V-Inventory - Client-side interactions (bilingual EN default / VI)
const normalizeText = value => String(value || '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/\p{M}/gu, '')
  .replace(/đ/g, 'd')
  .trim();

const isVi = () => document.body?.dataset.lang === 'vi';

const formatVnd = value => new Intl.NumberFormat('vi-VN', {
  style: 'currency',
  currency: 'VND',
  maximumFractionDigits: 2
}).format(value);

const formatInt = value => Number(value).toLocaleString(isVi() ? 'vi-VN' : 'en-US');

const uiText = () => isVi()
  ? {
      confirmTitle: 'Xác nhận thao tác',
      confirmOk: 'Đồng ý thực hiện',
      noImage: 'Chưa chọn ảnh',
      errInt: 'Nhập số nguyên hợp lệ.',
      errMin: 'Số lượng tối thiểu là 1.',
      errMax: max => `Vượt tồn kho (tối đa ${formatInt(max)}).`,
      removeItem: name => `Bỏ ${name} khỏi lượt bán`,
      selection: (count, units) => `${count} sản phẩm · ${formatInt(units)} đơn vị`,
      fixInvalid: 'Vui lòng sửa số lượng không hợp lệ',
      noneSelected: 'Chưa chọn sản phẩm',
      ruleErrThreshold: 'Ngưỡng tồn cao phải lớn hơn ngưỡng tồn thấp.',
      ruleErrDiscount: 'Tỷ lệ giảm giá phải từ 0% đến 100%.',
      ruleErrPrice: 'Giá trần tối đa phải lớn hơn hoặc bằng giá sàn tối thiểu.',
      rulePaused: 'Quy tắc đang tạm ngưng',
      ruleUnchanged: 'Không đổi so với hiện tại',
      ruleRestoreBase: diff => `Khôi phục giá cơ sở (${diff > 0 ? '+' : ''}${formatVnd(diff)})`,
      ruleClampMax: 'Chạm giá trần',
      ruleClampMin: 'Chạm giá sàn',
      ruleIncNote: inc => `+${inc}% từ giá cơ sở`,
      ruleDiscNote: disc => `-${disc}% từ giá cơ sở`,
      zoneLow: 'Vùng tồn thấp',
      zoneHigh: 'Vùng tồn cao',
      zoneNormal: 'Vùng tồn bình thường',
      ruleVsCurrent: (zone, diff) => diff === 0
        ? `${zone} · Không đổi so với hiện tại`
        : `${zone} · ${diff > 0 ? '+' : ''}${formatVnd(diff)} so với hiện tại`
    }
  : {
      confirmTitle: 'Confirm action',
      confirmOk: 'Confirm',
      noImage: 'No image selected',
      errInt: 'Enter a valid whole number.',
      errMin: 'Minimum quantity is 1.',
      errMax: max => `Exceeds available stock (max ${formatInt(max)}).`,
      removeItem: name => `Remove ${name} from sale`,
      selection: (count, units) => `${count} ${count === 1 ? 'product' : 'products'} · ${formatInt(units)} ${units === 1 ? 'unit' : 'units'}`,
      fixInvalid: 'Please fix invalid quantities',
      noneSelected: 'No products selected',
      ruleErrThreshold: 'High-stock threshold must be greater than low-stock threshold.',
      ruleErrDiscount: 'Discount percentage must be between 0% and 100%.',
      ruleErrPrice: 'Maximum price must be greater than or equal to minimum price.',
      rulePaused: 'Rule is paused',
      ruleUnchanged: 'No change from current price',
      ruleRestoreBase: diff => `Restores base price (${diff > 0 ? '+' : ''}${formatVnd(diff)})`,
      ruleClampMax: 'Capped at max price',
      ruleClampMin: 'Floored at min price',
      ruleIncNote: inc => `+${inc}% from base price`,
      ruleDiscNote: disc => `-${disc}% from base price`,
      zoneLow: 'Low-stock zone',
      zoneHigh: 'High-stock zone',
      zoneNormal: 'Normal stock zone',
      ruleVsCurrent: (zone, diff) => diff === 0
        ? `${zone} · No change from current price`
        : `${zone} · ${diff > 0 ? '+' : ''}${formatVnd(diff)} vs current`
    };

document.addEventListener('DOMContentLoaded', () => {
  setupConfirmModal();
  setupMobileSidebar();
  setupStockPicker();

  const saleForm = document.getElementById('sale-form');
  if (saleForm) setupSaleForm(saleForm);

  const pricingRuleForm = document.getElementById('pricing-rule-form');
  if (pricingRuleForm) setupPricingRulePreview(pricingRuleForm);

  const reportFilterForm = document.getElementById('report-filter-form');
  if (reportFilterForm) setupReportFilters(reportFilterForm);

  const productImage = document.getElementById('product-image');
  if (productImage) {
    const fileName = document.getElementById('product-image-name');
    productImage.addEventListener('change', () => {
      fileName.textContent = productImage.files[0]?.name || uiText().noImage;
    });
  }
});

function setupConfirmModal() {
  const confirmModal = document.getElementById('confirm-modal');
  if (!confirmModal) return;
  const confirmTitle = document.getElementById('confirm-modal-title');
  const confirmIcon = document.getElementById('confirm-modal-icon');
  const confirmMsg = document.getElementById('confirm-modal-message');
  const confirmCancel = document.getElementById('confirm-modal-cancel');
  const confirmOk = document.getElementById('confirm-modal-ok');
  const dangerIconSvg = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 10 18H2L12 3Zm0 6v5m0 3v1"></path></svg>';
  const primaryIconSvg = '<svg class="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"></path></svg>';

  let pendingSubmitter = null;
  let confirmedSubmit = false;

  function openConfirm(trigger) {
    if (!trigger?.form) return false;
    if (!trigger.form.reportValidity()) return true;
    const text = uiText();
    const tone = trigger.dataset.confirmTone === 'primary' ? 'primary' : 'danger';
    pendingSubmitter = trigger;
    confirmTitle.textContent = trigger.dataset.confirmTitle || text.confirmTitle;
    confirmMsg.textContent = trigger.dataset.confirm;
    confirmOk.textContent = trigger.dataset.confirmLabel || text.confirmOk;
    confirmOk.classList.toggle('button-danger', tone === 'danger');
    confirmIcon.classList.toggle('modal-icon-danger', tone === 'danger');
    confirmIcon.classList.toggle('modal-icon-primary', tone === 'primary');
    confirmIcon.innerHTML = tone === 'primary' ? primaryIconSvg : dangerIconSvg;
    confirmModal.showModal();
    return true;
  }

  document.addEventListener('submit', event => {
    if (confirmedSubmit) {
      confirmedSubmit = false;
      return;
    }
    const form = event.target;
    const submitter = event.submitter || form.querySelector('button[type="submit"]');
    if (!submitter?.matches('button[type="submit"][data-confirm]')) return;
    event.preventDefault();
    openConfirm(submitter);
  });

  confirmCancel.addEventListener('click', () => confirmModal.close('cancel'));
  confirmOk.addEventListener('click', () => {
    if (!pendingSubmitter?.form) {
      confirmModal.close();
      return;
    }
    const submitter = pendingSubmitter;
    pendingSubmitter = null;
    confirmModal.close('confirm');
    confirmedSubmit = true;
    submitter.form.requestSubmit(submitter);
  });

  confirmModal.addEventListener('close', () => {
    if (pendingSubmitter && confirmModal.returnValue !== 'confirm') {
      pendingSubmitter.focus();
      pendingSubmitter = null;
    }
  });

  confirmModal.addEventListener('click', event => {
    if (event.target !== confirmModal) return;
    const bounds = confirmModal.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right ||
        event.clientY < bounds.top || event.clientY > bounds.bottom) {
      confirmModal.close('cancel');
    }
  });

  confirmModal.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return;
    const last = event.shiftKey ? confirmCancel : confirmOk;
    if (document.activeElement !== last) return;
    event.preventDefault();
    (event.shiftKey ? confirmOk : confirmCancel).focus();
  });
}

function setupMobileSidebar() {
  const toggle = document.getElementById('sidebar-toggle');
  if (!toggle) return;
  const sync = () => toggle.setAttribute('aria-expanded', String(toggle.checked));
  toggle.addEventListener('change', sync);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && toggle.checked) {
      toggle.checked = false;
      sync();
    }
  });
  sync();
}

function setupStockPicker() {
  const stockSearch = document.getElementById('stock-query');
  if (!stockSearch) return;
  const rows = [...document.querySelectorAll('[data-stock-id]')];
  const empty = document.getElementById('stock-picker-empty');
  const searchable = rows.map(row => normalizeText(
    (row.querySelector('.stock-picker-name')?.textContent || '') + ' ' +
    (row.querySelector('.stock-picker-detail')?.textContent || '') + ' ' +
    (row.dataset.stockId || '')
  ));

  const filter = () => {
    const query = normalizeText(stockSearch.value);
    for (const [index, row] of rows.entries()) {
      const checked = row.querySelector('input')?.checked;
      row.hidden = Boolean(query) && !searchable[index].includes(query) && !checked;
    }
    if (empty) empty.hidden = rows.some(row => !row.hidden);
  };

  const searchWrap = document.getElementById('stock-picker-search');
  if (searchWrap) searchWrap.hidden = false;
  stockSearch.addEventListener('input', filter);
  stockSearch.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
  });
  stockSearch.form?.addEventListener('invalid', event => {
    if (!event.target.closest('.stock-picker-row')) return;
    stockSearch.value = '';
    filter();
  }, true);

  const prechecked = rows.find(row => row.querySelector('input:checked'));
  if (prechecked) {
    prechecked.scrollIntoView({ block: 'nearest' });
    const qty = document.getElementById('stock-quantity');
    if (qty && !qty.value) qty.focus();
  }
}

function setupSaleForm(form) {
  const search = form.querySelector('#sale-search');
  const onlyInStock = form.querySelector('#sale-only-instock');
  const inStockToggle = form.querySelector('#sale-instock-toggle');
  const empty = form.querySelector('#sale-search-empty');
  const selection = form.querySelector('#sale-selection');
  const totalOutput = form.querySelector('#sale-total');
  const selectedProducts = form.querySelector('#sale-selected-products');
  const clearAllBtn = form.querySelector('#sale-clear-all');
  const submit = form.querySelector('button[type="submit"]');
  const rows = [...form.querySelectorAll('.sale-product')];
  const quantities = [...form.querySelectorAll('input[data-price]:enabled')];
  const productNames = rows.map(row => row.querySelector('.sale-product-name').textContent);
  const searchableNames = productNames.map(normalizeText);

  function filterProducts() {
    const query = normalizeText(search.value);
    const hideEmpty = Boolean(onlyInStock?.checked);
    for (const [index, row] of rows.entries()) {
      const input = row.querySelector('input[data-price]');
      const hasValue = Boolean(input && input.value !== '');
      const matchesQuery = !query || searchableNames[index].includes(query) || row.dataset.productId.includes(query);
      const matchesStock = !hideEmpty || row.dataset.inStock === 'true' || hasValue;
      row.hidden = !(matchesQuery && matchesStock);
    }
    empty.hidden = rows.some(row => !row.hidden);
  }

  function validateRow(row, input) {
    const errorEl = row.querySelector('.sale-row-error');
    if (!errorEl) return true;
    const text = uiText();
    if (input.disabled || (input.value === '' && !input.validity.badInput)) {
      errorEl.hidden = true;
      errorEl.textContent = '';
      input.removeAttribute('aria-invalid');
      return true;
    }
    const max = Number(input.max);
    let message = '';
    if (input.validity.badInput || !/^\d+$/.test(input.value.trim())) {
      message = text.errInt;
    } else if (input.valueAsNumber < 1) {
      message = text.errMin;
    } else if (input.valueAsNumber > max) {
      message = text.errMax(max);
    }
    if (message) {
      errorEl.textContent = message;
      errorEl.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      return false;
    }
    errorEl.hidden = true;
    errorEl.textContent = '';
    input.removeAttribute('aria-invalid');
    return true;
  }

  function updateTotal() {
    const text = uiText();
    let totalCents = 0n;
    let units = 0;
    let hasInvalid = false;
    const selected = [];
    for (const [index, row] of rows.entries()) {
      const input = row.querySelector('input[data-price]');
      if (!input || input.disabled) continue;
      const valid = validateRow(row, input);
      if (!valid) {
        hasInvalid = true;
        continue;
      }
      if (!input.value) continue;
      const quantity = input.valueAsNumber;
      const [whole, fractional = ''] = input.dataset.price.split('.');
      totalCents += BigInt(whole + fractional.padEnd(2, '0')) * BigInt(quantity);
      const line = document.createElement('li');
      line.className = 'sale-selected-item';
      const label = document.createElement('span');
      label.textContent = `${formatInt(quantity)} × ${productNames[index]}`;
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'sale-remove-item';
      removeBtn.textContent = '×';
      removeBtn.setAttribute('aria-label', text.removeItem(productNames[index]));
      removeBtn.addEventListener('click', () => {
        input.value = '';
        updateTotal();
        filterProducts();
        input.focus();
      });
      line.append(label, removeBtn);
      selected.push(line);
      units += quantity;
    }
    selectedProducts.replaceChildren(...selected);
    selection.textContent = selected.length
      ? text.selection(selected.length, units)
      : hasInvalid ? text.fixInvalid : text.noneSelected;
    if (clearAllBtn) clearAllBtn.hidden = selected.length === 0 && !hasInvalid;
    const amount = String(totalCents / 100n) + '.' + String(totalCents % 100n).padStart(2, '0');
    totalOutput.textContent = formatVnd(Number(amount));
    submit.disabled = hasInvalid || selected.length === 0;
  }

  form.querySelector('#sale-search-field').hidden = false;
  form.querySelector('#sale-totals').hidden = false;
  if (inStockToggle) inStockToggle.hidden = false;

  search.addEventListener('input', filterProducts);
  onlyInStock?.addEventListener('change', filterProducts);
  search.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
  });

  form.addEventListener('click', event => {
    const stepBtn = event.target.closest('.qty-step');
    if (!stepBtn) return;
    const input = stepBtn.parentElement?.querySelector('input[data-price]');
    if (!input || input.disabled) return;
    const step = Number(stepBtn.dataset.step);
    const max = Number(input.max);
    const current = input.value === '' ? 0 : Math.trunc(Number(input.value) || 0);
    const next = Math.min(max, Math.max(0, current + step));
    input.value = next > 0 ? String(next) : '';
    updateTotal();
  });

  clearAllBtn?.addEventListener('click', () => {
    for (const input of quantities) input.value = '';
    updateTotal();
    filterProducts();
  });

  form.addEventListener('input', event => {
    if (event.target.matches('input[data-price]')) updateTotal();
  });
  form.addEventListener('submit', () => { submit.disabled = true; });
  window.addEventListener('pageshow', updateTotal);
  form.addEventListener('invalid', () => {
    search.value = '';
    if (onlyInStock) onlyInStock.checked = false;
    filterProducts();
  }, true);
  form.addEventListener('formdata', event => {
    for (const input of quantities) {
      if (input.value === '') event.formData.delete(input.name);
    }
  });
  filterProducts();
  updateTotal();
}

function setupPricingRulePreview(form) {
  const preview = document.getElementById('pricing-preview');
  if (!preview) return;
  const basePrice = Number(form.dataset.basePrice);
  const currentPrice = Number(form.dataset.currentPrice);
  const stock = Number(form.dataset.stock);
  const lowInput = form.querySelector('#rule-low-stock');
  const highInput = form.querySelector('#rule-high-stock');
  const incInput = form.querySelector('#rule-increase-percent');
  const discInput = form.querySelector('#rule-discount-percent');
  const minInput = form.querySelector('#rule-min-price');
  const maxInput = form.querySelector('#rule-max-price');
  const enabledSelect = form.querySelector('#rule-enabled');

  const errorEl = document.getElementById('pricing-preview-error');
  const gridEl = document.getElementById('pricing-preview-grid');
  const lowThEl = document.getElementById('preview-low-threshold');
  const highThEl = document.getElementById('preview-high-threshold');
  const lowPriceEl = document.getElementById('preview-low-price');
  const lowNoteEl = document.getElementById('preview-low-note');
  const nowPriceEl = document.getElementById('preview-now-price');
  const nowNoteEl = document.getElementById('preview-now-note');
  const highPriceEl = document.getElementById('preview-high-price');
  const highNoteEl = document.getElementById('preview-high-note');

  function calc(raw, minP, maxP, text) {
    const clamped = Math.min(maxP, Math.max(minP, raw));
    const rounded = Math.min(999999999999, Math.round(clamped));
    const clampNote = raw > maxP ? text.ruleClampMax : raw < minP ? text.ruleClampMin : '';
    return { price: rounded, clampNote };
  }

  function render() {
    const text = uiText();
    const lowStock = Number(lowInput.value);
    const highStock = Number(highInput.value);
    const inc = Number(incInput.value);
    const disc = Number(discInput.value);
    const minP = Number(minInput.value);
    const maxP = Number(maxInput.value);
    const enabled = enabledSelect.value === 'true';

    const issues = [];
    if (!Number.isFinite(lowStock) || !Number.isFinite(highStock) || highStock <= lowStock) {
      issues.push(text.ruleErrThreshold);
    }
    if (!Number.isFinite(disc) || disc < 0 || disc > 100) {
      issues.push(text.ruleErrDiscount);
    }
    if (!Number.isFinite(minP) || !Number.isFinite(maxP) || maxP < minP) {
      issues.push(text.ruleErrPrice);
    }

    if (issues.length) {
      errorEl.textContent = issues.join(' ');
      errorEl.hidden = false;
      gridEl.hidden = true;
      return;
    }

    errorEl.hidden = true;
    gridEl.hidden = false;
    lowThEl.textContent = formatInt(lowStock);
    highThEl.textContent = formatInt(highStock);

    const baseRounded = Math.min(999999999999, Math.round(basePrice));
    if (!enabled) {
      lowPriceEl.textContent = formatVnd(baseRounded);
      lowNoteEl.textContent = text.rulePaused;
      highPriceEl.textContent = formatVnd(baseRounded);
      highNoteEl.textContent = text.rulePaused;
      nowPriceEl.textContent = formatVnd(baseRounded);
      const diff = baseRounded - currentPrice;
      nowNoteEl.textContent = diff === 0 ? text.ruleUnchanged : text.ruleRestoreBase(diff);
      return;
    }

    const lowSim = calc(basePrice * (1 + inc / 100), minP, maxP, text);
    const highSim = calc(basePrice * (1 - disc / 100), minP, maxP, text);
    const nowRaw = stock <= lowStock ? basePrice * (1 + inc / 100) : stock >= highStock ? basePrice * (1 - disc / 100) : basePrice;
    const nowSim = calc(nowRaw, minP, maxP, text);

    lowPriceEl.textContent = formatVnd(lowSim.price);
    lowNoteEl.textContent = lowSim.clampNote || text.ruleIncNote(inc);
    highPriceEl.textContent = formatVnd(highSim.price);
    highNoteEl.textContent = highSim.clampNote || text.ruleDiscNote(disc);
    nowPriceEl.textContent = formatVnd(nowSim.price);

    const diff = nowSim.price - currentPrice;
    const zone = stock <= lowStock ? text.zoneLow : stock >= highStock ? text.zoneHigh : text.zoneNormal;
    nowNoteEl.textContent = text.ruleVsCurrent(zone, diff);
  }

  preview.hidden = false;
  form.addEventListener('input', render);
  form.addEventListener('change', render);
  render();
}

function setupReportFilters(form) {
  const period = form.querySelector('#filter-period');
  const fromDate = form.querySelector('#from-date');
  const toDate = form.querySelector('#to-date');
  if (!period || !fromDate || !toDate) return;

  const syncDatesToCustom = () => {
    if (fromDate.value || toDate.value) period.value = 'custom';
  };
  fromDate.addEventListener('change', syncDatesToCustom);
  toDate.addEventListener('change', syncDatesToCustom);

  period.addEventListener('change', () => {
    if (period.value !== 'custom') {
      fromDate.value = '';
      toDate.value = '';
    }
  });
}
