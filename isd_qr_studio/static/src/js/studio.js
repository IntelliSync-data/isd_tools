(() => {
  const PRESET_LOGOS = {
    none: '',
    tuan: 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#0f172a"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#22c55e" font-family="Arial,sans-serif" font-weight="800" font-size="22">QR</text></svg>'
    ),
    wifi: 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#16a34a"/><path d="M16 28a24 24 0 0 1 32 0M22 36a15 15 0 0 1 20 0M28 44a7 7 0 0 1 8 0" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round"/><circle cx="32" cy="50" r="3" fill="#fff"/></svg>'
    ),
    bank: 'data:image/svg+xml;utf8,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="#1d4ed8"/><text x="50%" y="55%" dominant-baseline="middle" text-anchor="middle" fill="#fff" font-family="Arial,sans-serif" font-weight="800" font-size="16">VQR</text></svg>'
    )
  };

  const FAQ_ITEMS = [
    { cat: 'Static QR', q: 'QR thường (Static QR) là gì?', a: 'QR thường chứa nội dung cố định được mã hóa trực tiếp vào hình ảnh. Sau khi phát hành, nội dung đích không thể thay đổi mà vẫn giữ nguyên hình QR. Phù hợp cho thông tin ít thay đổi và hoạt động vĩnh viễn không cần server.' },
    { cat: 'Static QR', q: 'QR thường có Analytics như Dynamic QR không?', a: 'Không. Analytics đầy đủ là thế mạnh của Dynamic QR. QR thường mã hóa trực tiếp nội dung nên không đi qua lớp chuyển hướng trung gian để đo lường lượt quét.' },
    { cat: 'Static QR', q: 'QR Wi-Fi và VietQR hoạt động thế nào?', a: 'Wi-Fi QR dùng chuẩn WIFI:T:WPA;S:...;P:...;; để điện thoại tự động kết nối mạng. VietQR dùng chuẩn EMVCo NAPAS 247 kèm mã kiểm tra CRC-16, tự điền ngân hàng, số tài khoản, số tiền và nội dung chuyển khoản trên mọi app ngân hàng VN.' },
    { cat: 'Dynamic QR', q: 'Dynamic QR khác QR thường ở đâu?', a: 'Dynamic QR giữ nguyên mã QR đã in/phát hành và cho phép bạn cập nhật URL đích bất cứ lúc nào từ Dashboard mà không cần in lại.' },
    { cat: 'Dynamic QR', q: 'Tại sao Dynamic QR cần short URL (/r/slug)?', a: 'Short URL là lớp định tuyến trung gian giúp máy chủ tra cứu URL đích mới nhất, ghi nhận lượt quét (thời gian, thiết bị, hệ điều hành, trình duyệt) và áp dụng các quy tắc như tạm dừng, mật khẩu hoặc hết hạn.' },
    { cat: 'Dynamic QR', q: 'Sau khi in Dynamic QR tôi có đổi link được không?', a: 'Có. Đây là giá trị cốt lõi của Dynamic QR: chỉ cần bấm nút Chỉnh sửa trên Dashboard và nhập URL đích mới, toàn bộ mã QR đã in sẽ tự động chuyển hướng sang trang mới.' },
    { cat: 'Analytics & UTM', q: 'Analytics cho biết những gì?', a: 'Analytics thống kê tổng lượt quét, lượt quét theo từng ngày (7 ngày gần nhất), phân tích thiết bị (Mobile/Desktop), hệ điều hành (iOS/Android/Windows) và trình duyệt/ứng dụng quét (Safari, Chrome, Zalo...).' },
    { cat: 'Analytics & UTM', q: 'UTM là gì và nên đặt utm_source / utm_medium thế nào?', a: 'UTM là các tham số gắn vào URL đích (ví dụ: ?utm_source=qr&utm_medium=offline&utm_campaign=menu-thang-9) để phân biệt nguồn traffic từ bảng in, standee, menu hay sự kiện. Với Dynamic QR, bạn có thể cập nhật tham số UTM sau khi in.' },
    { cat: 'Bảo mật & Vận hành', q: 'Khóa QR bằng mật khẩu & Hết hạn QR dùng khi nào?', a: 'Khóa mật khẩu dùng cho tài liệu nội bộ, khách mời hoặc chiến dịch cần xác thực trước khi mở. Hết hạn QR tự động ngừng chuyển hướng sau mốc thời gian đã đặt và hiển thị trang thông báo hết hạn.' },
    { cat: 'Bảo mật & Vận hành', q: 'Thông tin người quét có lưu IP thô không?', a: 'Trong mô hình production, IP nên được xử lý dạng hash hoặc ẩn bớt để đảm bảo quyền riêng tư và tuân thủ quy định bảo vệ dữ liệu cá nhân, đồng thời vẫn phân biệt được lượt quét duy nhất.' }
  ];

  const state = {
    view: 'generator',
    mode: 'static', // 'static' | 'dynamic'
    qrType: 'url',
    logoDataUrl: '',
    activeDynamicShortUrl: '',
    faqCat: 'Tất cả',
    qrs: [],
    qrInstance: null
  };

  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  function toast(msg, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = msg;
    $('#toast-container').appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Navigation
  function switchView(view) {
    state.view = view;
    $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
    const titles = {
      generator: 'Trình tạo mã QR',
      dashboard: 'Dashboard QR Động & Analytics',
      guide: 'Hướng dẫn sử dụng & Kiến thức QR'
    };
    const paths = { generator: '/', dashboard: '/dashboard', guide: '/guide' };
    $('#page-title').textContent = titles[view] || titles.generator;
    // keep Odoo /qr_studio/app URL
    $('#sidebar').classList.remove('open');
    if (view === 'dashboard') {
      loadDashboard();
    }
  }

  // Build QR payload string from current inputs
  function computePayload() {
    if (state.mode === 'dynamic' && state.activeDynamicShortUrl) {
      return state.activeDynamicShortUrl;
    }

    switch (state.qrType) {
      case 'url':
        return $('#in-url').value.trim() || 'https://xn--tunt-rr5a0s.vn';
      case 'text':
        return $('#in-text').value.trim() || 'QR Studio by Tuan';
      case 'wifi': {
        const ssid = $('#wifi-ssid').value.trim();
        const auth = $('#wifi-auth').value;
        const pass = auth === 'nopass' ? '' : $('#wifi-pass').value;
        const hidden = $('#wifi-hidden').checked ? 'true' : 'false';
        if (!ssid) return 'WIFI:T:WPA;S:TUANTU_WIFI;P:12345678;;';
        return `WIFI:T:${auth};S:${ssid};P:${pass};H:${hidden};;`;
      }
      case 'vcard': {
        const name = $('#vc-name').value.trim() || 'Nguyen Van A';
        const phone = $('#vc-phone').value.trim();
        const email = $('#vc-email').value.trim();
        const org = $('#vc-org').value.trim();
        const url = $('#vc-url').value.trim();
        return [
          'BEGIN:VCARD',
          'VERSION:3.0',
          `FN:${name}`,
          org ? `ORG:${org}` : '',
          phone ? `TEL;TYPE=CELL:${phone}` : '',
          email ? `EMAIL:${email}` : '',
          url ? `URL:${url}` : '',
          'END:VCARD'
        ].filter(Boolean).join('\n');
      }
      case 'email': {
        const to = $('#em-to').value.trim();
        const sub = encodeURIComponent($('#em-sub').value.trim());
        const body = encodeURIComponent($('#em-body').value.trim());
        return `mailto:${to}?subject=${sub}&body=${body}`;
      }
      case 'vietqr': {
        const bin = $('#vqr-bank').value;
        const acc = $('#vqr-account').value.trim();
        const amount = $('#vqr-amount').value.trim();
        const purpose = $('#vqr-purpose').value.trim();
        const payload = window.VietQR
          ? window.VietQR.buildPayload({ bankBin: bin, accountNumber: acc, amount, purpose })
          : '';
        return payload || '00020101021138540010A00000072701240006970436011000000000000208QRIBFTTA53037045802VN6304';
      }
      default:
        return 'https://xn--tunt-rr5a0s.vn';
    }
  }

  function getStyleConfig() {
    const colorMode = $('#clr-mode').value;
    const primary = $('#clr-primary').value;
    const secondary = $('#clr-secondary').value;
    const bg = $('#clr-bg').value;

    const dotsColorObj = colorMode === 'gradient'
      ? {
          color: primary,
          gradient: {
            type: 'linear',
            rotation: 0.785,
            colorStops: [
              { offset: 0, color: primary },
              { offset: 1, color: secondary }
            ]
          }
        }
      : { color: primary, gradient: undefined };

    return {
      width: 240,
      height: 240,
      type: 'svg',
      data: computePayload(),
      image: state.logoDataUrl || undefined,
      dotsOptions: {
        type: $('#st-dots').value,
        ...dotsColorObj
      },
      cornersSquareOptions: {
        type: $('#st-corner-sq').value,
        color: primary
      },
      cornersDotOptions: {
        type: $('#st-corner-dot').value,
        color: primary
      },
      backgroundOptions: {
        color: bg
      },
      imageOptions: {
        crossOrigin: 'anonymous',
        margin: 5,
        imageSize: Number($('#logo-size').value) || 0.35,
        hideBackgroundDots: true
      }
    };
  }

  function renderFrame() {
    const frameStyle = $('#fr-style').value;
    const frameText = $('#fr-text').value.trim() || 'QUÉT MÃ QR';
    const frameColor = $('#fr-color').value;
    const box = $('#qr-frame-box');
    box.dataset.frame = frameStyle;
    box.style.borderColor = frameStyle === 'none' ? 'transparent' : frameColor;
    $('#frame-badge-top').textContent = frameText;
    $('#frame-badge-bottom').textContent = frameText;
    $('#frame-badge-top').style.background = frameColor;
    $('#frame-badge-bottom').style.background = frameColor;
  }

  function hasRealPayload() {
    if (state.mode === 'dynamic' && state.activeDynamicShortUrl) return true;
    switch (state.qrType) {
      case 'url': return Boolean($('#in-url').value.trim());
      case 'text': return Boolean($('#in-text').value.trim());
      case 'wifi': return Boolean($('#wifi-ssid').value.trim());
      case 'vcard':
        return Boolean(
          $('#vc-name').value.trim() ||
          $('#vc-phone').value.trim() ||
          $('#vc-email').value.trim() ||
          $('#vc-url').value.trim()
        );
      case 'email': return Boolean($('#em-to').value.trim());
      case 'vietqr': return Boolean($('#vqr-account').value.trim());
      default: return false;
    }
  }

  function renderPlaceholderQR(mount) {
    const bg = $('#clr-bg').value || '#ffffff';
    const primary = $('#clr-primary').value || '#0f172a';
    mount.innerHTML = `
      <div style="width:240px;height:240px;background:${bg};border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:20px;border:1.5px dashed #cbd5e1;color:#475569;">
        <div style="width:52px;height:52px;border-radius:14px;background:#f1f5f9;display:flex;align-items:center;justify-content:center;margin-bottom:12px;color:${primary};font-size:22px;">
          <i class="fa-solid fa-qrcode"></i>
        </div>
        <div style="font-size:13px;font-weight:700;color:#0f172a;margin-bottom:4px;">Sẵn sàng tạo mã QR</div>
        <div style="font-size:12px;color:#64748b;line-height:1.45;">Nhập URL hoặc nội dung bên trái để hiển thị mã QR</div>
      </div>
    `;
  }

  function renderQR() {
    const mount = $('#qr-canvas-mount');
    const ready = hasRealPayload();
    renderFrame();
    $$('[data-download]').forEach((btn) => { btn.disabled = !ready; });

    if (!ready) {
      state.qrInstance = null;
      $('#preview-payload-len').textContent = 'Chưa có dữ liệu';
      renderPlaceholderQR(mount);
      return;
    }

    const cfg = getStyleConfig();
    $('#preview-payload-len').textContent = `${cfg.data.length} ký tự`;

    if (!window.QRCodeStyling) return;
    if (!state.qrInstance) {
      state.qrInstance = new window.QRCodeStyling(cfg);
      mount.innerHTML = '';
      state.qrInstance.append(mount);
    } else {
      state.qrInstance.update(cfg);
    }
  }

  function setMode(mode) {
    state.mode = mode;
    if (mode === 'static') {
      state.activeDynamicShortUrl = '';
      $('#created-link-box').classList.add('hidden');
    }
    $$('.mode-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
    $('#dynamic-fields').classList.toggle('hidden', mode !== 'dynamic');
    $('#dynamic-save-bar').classList.toggle('hidden', mode !== 'dynamic');

    const tag = $('#preview-mode-tag');
    tag.textContent = mode === 'dynamic' ? 'DYNAMIC QR' : 'STATIC QR';
    tag.classList.toggle('is-dynamic', mode === 'dynamic');

    if (mode === 'dynamic' && state.qrType !== 'url') {
      selectQrType('url');
    }
    renderQR();
  }

  function selectQrType(type) {
    state.qrType = type;
    $$('.type-tab').forEach((t) => t.classList.toggle('active', t.dataset.type === type));
    $$('.type-form').forEach((f) => f.classList.toggle('active', f.dataset.form === type));
    renderQR();
  }

  async function saveDynamicQr() {
    const targetUrl = $('#in-url').value.trim();
    if (!/^https?:\/\/.+/i.test(targetUrl)) {
      toast('QR Động cần URL đích bắt đầu bằng http:// hoặc https://', 'error');
      return;
    }

    const payload = {
      title: $('#dyn-title').value.trim() || `QR Động (${new URL(targetUrl).hostname})`,
      slug: $('#dyn-slug').value.trim(),
      targetUrl,
      type: state.qrType,
      styleConfig: {
        dotsType: $('#st-dots').value,
        dotsColor: $('#clr-primary').value,
        cornersSquareType: $('#st-corner-sq').value,
        cornersDotType: $('#st-corner-dot').value,
        bgColor: $('#clr-bg').value,
        frameText: $('#fr-text').value,
        frameColor: $('#fr-color').value
      }
    };

    try {
      const res = await fetch('/qr_studio/api/go-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast(data.error || 'Không thể lưu QR Động', 'error');
        return;
      }

      const shortUrl = `${window.location.origin}/r/${data.qr.slug}`;
      state.activeDynamicShortUrl = shortUrl;
      $('#created-short-url').href = shortUrl;
      $('#created-short-url').textContent = shortUrl;
      $('#created-link-box').classList.remove('hidden');

      renderQR();
      await loadDashboard(true);
      toast('Đã tạo & kích hoạt QR Động thành công!', 'success');
    } catch (err) {
      toast('Lỗi kết nối máy chủ: ' + err.message, 'error');
    }
  }

  // Dashboard
  async function loadDashboard(quiet = false) {
    try {
      const res = await fetch('/qr_studio/api/qrs', { cache: 'no-store' });
      const data = await res.json();
      if (!data.ok) return;

      state.qrs = data.qrs;
      $('#nav-qr-count').textContent = data.summary.totalQrs;
      $('#kpi-total-qrs').textContent = data.summary.totalQrs;
      $('#kpi-total-scans').textContent = data.summary.totalScans;
      $('#kpi-today-scans').textContent = data.summary.scansToday;
      $('#kpi-active-qrs').textContent = data.summary.activeQrs;

      renderTable();
    } catch (err) {
      if (!quiet) toast('Không tải được danh sách QR', 'error');
    }
  }

  function renderTable() {
    const q = ($('#dash-search').value || '').toLowerCase().trim();
    const list = state.qrs.filter((item) =>
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.slug.toLowerCase().includes(q) ||
      item.targetUrl.toLowerCase().includes(q)
    );

    const tbody = $('#dash-tbody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:28px;">Chưa có mã QR Động nào khớp bộ lọc.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map((qr) => {
      const shortPath = `/r/${escapeHtml(qr.slug)}`;
      const isActive = qr.status === 'active';
      return `
        <tr>
          <td>
            <strong>${escapeHtml(qr.title)}</strong>
            <div style="font-size:11.5px;color:#64748b;margin-top:2px;">Tạo: ${new Date(qr.createdAt).toLocaleDateString('vi-VN')}</div>
          </td>
          <td>
            <a class="slug-pill" href="${shortPath}" target="_blank" title="Mở link chuyển hướng & tính 1 lượt quét">
              <i class="fa-solid fa-arrow-up-right-from-square"></i> ${shortPath}
            </a>
          </td>
          <td><div class="url-cell" title="${escapeHtml(qr.targetUrl)}">${escapeHtml(qr.targetUrl)}</div></td>
          <td><strong style="font-size:15px;">${qr.scanCount}</strong></td>
          <td>
            <span class="status-badge ${isActive ? 'active' : 'paused'}">
              ${isActive ? 'Đang chạy' : 'Tạm dừng'}
            </span>
          </td>
          <td>
            <div class="action-group">
              <button class="btn-icon" title="Xem thống kê" data-act="analytics" data-id="${qr.id}"><i class="fa-solid fa-chart-column"></i></button>
              <button class="btn-icon" title="Đổi URL đích" data-act="edit" data-id="${qr.id}"><i class="fa-solid fa-pen"></i></button>
              <button class="btn-icon" title="${isActive ? 'Tạm dừng' : 'Kích hoạt'}" data-act="toggle" data-id="${qr.id}">
                <i class="fa-solid ${isActive ? 'fa-pause' : 'fa-play'}"></i>
              </button>
              <button class="btn-icon danger" title="Xóa" data-act="delete" data-id="${qr.id}"><i class="fa-solid fa-trash"></i></button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  async function openAnalytics(id) {
    try {
      const res = await fetch(`/qr_studio/api/qrs/${id}/analytics`, { cache: 'no-store' });
      const data = await res.json();
      if (!data.ok) return toast(data.error || 'Lỗi tải thống kê', 'error');

      const { qr, analytics } = data;
      $('#an-title').textContent = qr.title;
      $('#an-subtitle').textContent = `Link rút gọn: /r/${qr.slug} • Tổng ${analytics.totalScans} lượt quét`;

      const maxDay = Math.max(1, ...analytics.daily.map((d) => d.count));
      $('#an-daily-chart').innerHTML = analytics.daily.map((d) => {
        const pct = Math.round((d.count / maxDay) * 100);
        return `
          <div class="bar-col">
            <span class="bar-val">${d.count}</span>
            <div class="bar-fill" style="height:${Math.max(6, pct)}%"></div>
            <span class="bar-lbl">${d.date.slice(5)}</span>
          </div>
        `;
      }).join('');

      renderStatBars('#an-os-list', analytics.byOs, analytics.totalScans);
      renderStatBars('#an-browser-list', analytics.byBrowser, analytics.totalScans);

      $('#an-logs-tbody').innerHTML = analytics.recentScans.length
        ? analytics.recentScans.map((s) => `
            <tr>
              <td>${new Date(s.timestamp).toLocaleString('vi-VN')}</td>
              <td>${escapeHtml(s.device)}</td>
              <td>${escapeHtml(s.os)}</td>
              <td>${escapeHtml(s.browser)}</td>
              <td><code>${escapeHtml(s.ip)}</code></td>
            </tr>
          `).join('')
        : '<tr><td colspan="5" style="text-align:center;color:#64748b">Chưa có lượt quét nào</td></tr>';

      $('#analytics-modal').classList.remove('hidden');
    } catch (err) {
      toast('Lỗi tải analytics', 'error');
    }
  }

  function renderStatBars(selector, obj, total) {
    const entries = Object.entries(obj || {}).sort((a, b) => b[1] - a[1]);
    if (!entries.length) {
      $(selector).innerHTML = '<div style="color:#64748b;font-size:12px;">Chưa có dữ liệu</div>';
      return;
    }
    const denom = Math.max(1, total);
    $(selector).innerHTML = entries.map(([label, count]) => {
      const pct = Math.round((count / denom) * 100);
      return `
        <div class="stat-row">
          <span class="stat-row-label">${escapeHtml(label)}</span>
          <div class="stat-row-track"><div class="stat-row-fill" style="width:${pct}%"></div></div>
          <span class="stat-row-count">${count}</span>
        </div>
      `;
    }).join('');
  }

  async function initBanks() {
    try {
      const res = await fetch('/qr_studio/api/vietqr/banks');
      const data = await res.json();
      if (data.ok && Array.isArray(data.banks)) {
        $('#vqr-bank').innerHTML = data.banks
          .map((b) => `<option value="${b.bin}">${b.shortName} (${b.bin})</option>`)
          .join('');
      }
    } catch {
      $('#vqr-bank').innerHTML = '<option value="970436">Vietcombank (970436)</option>';
    }
  }

  // Event Bindings
  function bindEvents() {
    $$('.nav-item').forEach((btn) =>
      btn.addEventListener('click', () => switchView(btn.dataset.view))
    );

    $('#mobile-menu-btn').addEventListener('click', () => {
      $('#sidebar').classList.toggle('open');
    });

    $('#quick-new-dynamic').addEventListener('click', () => {
      switchView('generator');
      setMode('dynamic');
    });

    $$('.mode-btn').forEach((btn) =>
      btn.addEventListener('click', () => setMode(btn.dataset.mode))
    );

    $$('.type-tab').forEach((tab) =>
      tab.addEventListener('click', () => selectQrType(tab.dataset.type))
    );

    $$('.custom-tab').forEach((tab) =>
      tab.addEventListener('click', () => {
        $$('.custom-tab').forEach((t) => t.classList.toggle('active', t === tab));
        $$('.custom-pane').forEach((p) => p.classList.toggle('active', p.dataset.cpane === tab.dataset.ctab));
      })
    );

    $('#clr-mode').addEventListener('change', () => {
      $('#clr-secondary-wrap').style.display = $('#clr-mode').value === 'gradient' ? 'block' : 'none';
      renderQR();
    });

    $('#logo-size').addEventListener('input', () => {
      $('#logo-size-val').textContent = $('#logo-size').value;
      renderQR();
    });

    $('#logo-file').addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        state.logoDataUrl = String(reader.result || '');
        renderQR();
      };
      reader.readAsDataURL(file);
    });

    $$('.chip[data-logo]').forEach((chip) =>
      chip.addEventListener('click', () => {
        state.logoDataUrl = PRESET_LOGOS[chip.dataset.logo] || '';
        renderQR();
      })
    );

    // Re-render QR on any form or customizer input
    const watchSelectors = [
      '#in-url', '#in-text', '#wifi-ssid', '#wifi-auth', '#wifi-pass', '#wifi-hidden',
      '#vc-name', '#vc-phone', '#vc-email', '#vc-org', '#vc-url',
      '#em-to', '#em-sub', '#em-body',
      '#vqr-bank', '#vqr-account', '#vqr-amount', '#vqr-purpose',
      '#st-dots', '#st-corner-sq', '#st-corner-dot',
      '#clr-primary', '#clr-secondary', '#clr-bg',
      '#fr-style', '#fr-text', '#fr-color'
    ];
    watchSelectors.forEach((sel) => {
      const el = $(sel);
      if (!el) return;
      el.addEventListener('input', renderQR);
      el.addEventListener('change', renderQR);
    });

    $('#btn-save-dynamic').addEventListener('click', saveDynamicQr);
    $('#btn-copy-short').addEventListener('click', async () => {
      const text = $('#created-short-url').textContent;
      if (!text) return;
      await navigator.clipboard.writeText(text);
      toast('Đã sao chép link QR động!', 'success');
    });

    $$('[data-download]').forEach((btn) =>
      btn.addEventListener('click', () => {
        if (!state.qrInstance) return;
        state.qrInstance.download({ name: `qr-studio-${state.qrType}`, extension: btn.dataset.download });
      })
    );

    $('#dash-search').addEventListener('input', renderTable);
    $('#btn-refresh-dash').addEventListener('click', () => loadDashboard());

    $('#dash-tbody').addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const id = btn.dataset.id;
      const act = btn.dataset.act;
      const qr = state.qrs.find((x) => String(x.id) === String(id));
      if (!qr) return;

      if (act === 'analytics') {
        openAnalytics(id);
      } else if (act === 'edit') {
        $('#edit-id').value = qr.id;
        $('#edit-title').value = qr.title;
        $('#edit-target-url').value = qr.targetUrl;
        $('#edit-modal').classList.remove('hidden');
      } else if (act === 'toggle') {
        const nextStatus = qr.status === 'active' ? 'paused' : 'active';
        const res = await fetch(`/qr_studio/api/qrs/${id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: nextStatus })
        });
        if (res.ok) {
          toast(nextStatus === 'active' ? 'Đã kích hoạt lại QR' : 'Đã tạm dừng QR', 'success');
          loadDashboard();
        }
      } else if (act === 'delete') {
        if (!confirm(`Xóa mã QR "${qr.title}" và toàn bộ lịch sử quét?`)) return;
        const res = await fetch(`/qr_studio/api/qrs/${id}`, { method: 'DELETE' });
        if (res.ok) {
          toast('Đã xóa mã QR', 'success');
          loadDashboard();
        }
      }
    });

    $('#btn-confirm-edit').addEventListener('click', async () => {
      const id = $('#edit-id').value;
      const title = $('#edit-title').value.trim();
      const targetUrl = $('#edit-target-url').value.trim();
      const res = await fetch(`/qr_studio/api/qrs/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, targetUrl })
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        toast(data.error || 'Cập nhật thất bại', 'error');
        return;
      }
      $('#edit-modal').classList.add('hidden');
      toast('Đã cập nhật URL đích thành công!', 'success');
      loadDashboard();
    });

    $$('[data-close-modal]').forEach((btn) =>
      btn.addEventListener('click', () => $(`#${btn.dataset.closeModal}`).classList.add('hidden'))
    );

    $('#faq-search').addEventListener('input', renderFaq);
    $('#faq-cats').addEventListener('click', (e) => {
      const btn = e.target.closest('.faq-cat-btn');
      if (!btn) return;
      state.faqCat = btn.dataset.cat;
      renderFaq();
    });
    $('#faq-list').addEventListener('click', (e) => {
      const btn = e.target.closest('.faq-q');
      if (!btn) return;
      btn.closest('.faq-item').classList.toggle('open');
    });
  }

  function renderFaq() {
    const cats = ['Tất cả', ...new Set(FAQ_ITEMS.map((x) => x.cat))];
    $('#faq-cats').innerHTML = cats
      .map((c) => `<button type="button" class="faq-cat-btn ${state.faqCat === c ? 'active' : ''}" data-cat="${escapeHtml(c)}">${escapeHtml(c)}</button>`)
      .join('');

    const q = ($('#faq-search').value || '').toLowerCase().trim();
    const filtered = FAQ_ITEMS.filter((item) => {
      const catOk = state.faqCat === 'Tất cả' || item.cat === state.faqCat;
      const textOk = !q || item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q);
      return catOk && textOk;
    });

    $('#faq-list').innerHTML = filtered.length
      ? filtered.map((item, i) => `
          <div class="faq-item ${i === 0 ? 'open' : ''}">
            <button type="button" class="faq-q">
              <span>${escapeHtml(item.q)}</span>
              <i class="fa-solid fa-chevron-down"></i>
            </button>
            <div class="faq-a">${escapeHtml(item.a)}</div>
          </div>
        `).join('')
      : '<div style="color:#64748b;padding:16px;text-align:center;">Không tìm thấy câu hỏi phù hợp. Thử từ khóa ngắn hơn như "QR", "UTM", "VietQR".</div>';
  }

  async function init() {
    bindEvents();
    renderFaq();
    await initBanks();
    await loadDashboard(true);
    switchView(state.view);
    renderQR();
  }

  window.addEventListener('DOMContentLoaded', init);
})();

