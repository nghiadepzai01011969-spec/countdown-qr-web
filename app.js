// =============================================================================
// CẤU HÌNH NHANH (Chỉnh sửa tại đây trước khi up lên GitHub Pages)
// =============================================================================

// 1. Thời điểm mở khóa (định dạng ISO 8601, múi giờ Việt Nam +07:00)
//    Ví dụ: '2026-12-25T20:00:00+07:00'
const TARGET_DATE = '2026-12-25T20:00:00+07:00';

// 2. Đường link Firebase Realtime Database (miễn phí gói Spark, không cần thẻ)
//    Ví dụ: 'https://ten-project-default-rtdb.asia-southeast1.firebasedatabase.app'
//    Để trống '' nếu chỉ muốn chạy thử ở chế độ Demo giao diện cục bộ.
const FIREBASE_DB_URL = 'https://countdown-qr-default-rtdb.asia-southeast1.firebasedatabase.app';

// 3. Hiện nút nhỏ "Test mở khóa" ở góc dưới phải
//    Đổi thành false khi phát hành chính thức.
//    (Dù tắt nút này, bạn vẫn mở khóa test được bằng Ctrl+Shift+U hoặc thêm ?unlock=1 vào URL)
const ENABLE_TEST_BUTTON = true;

// 4. Thông số tối ưu ảnh trước khi gửi (giữ mã QR cực sắc nét, tải nhanh)
const MAX_IMAGE_DIMENSION = 1600;
const JPEG_QUALITY = 0.88;
const MAX_LOSSLESS_PNG_BYTES = 450 * 1024; // Giữ nguyên PNG không nén nếu ảnh QR/PNG nhỏ < 450 KB

// =============================================================================
// LOGIC ỨNG DỤNG (Không cần sửa bên dưới)
// =============================================================================

(() => {
  const targetTimestamp = new Date(TARGET_DATE).getTime();

  // DOM references
  const mainCard = document.getElementById('mainCard');
  const statusDot = document.getElementById('statusDot');
  const statusText = document.getElementById('statusText');

  const countdownView = document.getElementById('countdownView');
  const uploadView = document.getElementById('uploadView');

  const cdDays = document.getElementById('cdDays');
  const cdHours = document.getElementById('cdHours');
  const cdMinutes = document.getElementById('cdMinutes');
  const cdSeconds = document.getElementById('cdSeconds');
  const targetDateDisplay = document.getElementById('targetDateDisplay');

  const demoBanner = document.getElementById('demoBanner');
  const uploadFormPanel = document.getElementById('uploadFormPanel');
  const successPanel = document.getElementById('successPanel');
  const successDesc = document.getElementById('successDesc');
  const sentPreviewImage = document.getElementById('sentPreviewImage');
  const sendAnotherBtn = document.getElementById('sendAnotherBtn');

  const fileInput = document.getElementById('fileInput');
  const dropzone = document.getElementById('dropzone');
  const previewCard = document.getElementById('previewCard');
  const previewImage = document.getElementById('previewImage');
  const previewFileName = document.getElementById('previewFileName');
  const previewFileSize = document.getElementById('previewFileSize');
  const changeImageBtn = document.getElementById('changeImageBtn');
  const noteInput = document.getElementById('noteInput');
  const errorBox = document.getElementById('errorBox');
  const sendBtn = document.getElementById('sendBtn');
  const sendSpinner = document.getElementById('sendSpinner');
  const sendBtnText = document.getElementById('sendBtnText');
  const sendArrow = document.getElementById('sendArrow');

  const testToggleBtn = document.getElementById('testToggleBtn');
  const testToggleLabel = document.getElementById('testToggleLabel');

  // App state
  const urlParams = new URLSearchParams(window.location.search);
  let forceUnlockTest = urlParams.get('unlock') === '1' || urlParams.get('test') === '1';
  let isNaturallyUnlocked = false;
  let isCurrentlyUnlocked = false;
  let lastRenderedSecond = -1;

  let preparedUpload = null; // { base64, dataUrl, mimeType, fileName, width, height, sizeBytes }
  let isUploading = false;

  function getEffectiveDbUrl() {
    // Cho phép ghi đè tạm thời qua ?db=https://... để test nhanh nếu cần
    const paramDb = urlParams.get('db');
    const raw = (paramDb || FIREBASE_DB_URL || '').trim();
    if (!raw || raw.includes('YOUR_PROJECT')) return '';
    return raw.replace(/\/+$/, '');
  }

  function isDemoMode() {
    return getEffectiveDbUrl() === '';
  }

  function pad2(num) {
    return String(Math.max(0, Math.floor(num))).padStart(2, '0');
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function formatTargetDate(ts) {
    if (Number.isNaN(ts)) return 'Sai định dạng TARGET_DATE';
    return new Intl.DateTimeFormat('vi-VN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(ts));
  }

  function updateViewState() {
    const shouldUnlock = isNaturallyUnlocked || forceUnlockTest;

    if (shouldUnlock !== isCurrentlyUnlocked) {
      isCurrentlyUnlocked = shouldUnlock;
      if (shouldUnlock) {
        countdownView.hidden = true;
        uploadView.hidden = false;
        mainCard.classList.add('is-unlocked');
      } else {
        uploadView.hidden = true;
        countdownView.hidden = false;
        mainCard.classList.remove('is-unlocked');
      }
    }

    // Update top status badge
    statusDot.classList.remove('unlocked', 'test-mode');
    if (isNaturallyUnlocked) {
      statusDot.classList.add('unlocked');
      statusText.textContent = 'Đã mở khóa • Sẵn sàng nhận ảnh';
    } else if (forceUnlockTest) {
      statusDot.classList.add('test-mode');
      statusText.textContent = 'Chế độ Test mở khóa';
    } else {
      statusText.textContent = 'Đang đếm ngược thời gian thực';
    }

    // Update corner test button
    if (ENABLE_TEST_BUTTON && !isNaturallyUnlocked) {
      testToggleBtn.hidden = false;
      testToggleBtn.classList.toggle('active', forceUnlockTest);
      testToggleLabel.textContent = forceUnlockTest ? 'Về đếm ngược' : 'Test mở khóa';
    } else {
      testToggleBtn.hidden = true;
    }

    // Show demo banner inside upload view if Firebase URL is not configured
    demoBanner.hidden = !isDemoMode();
  }

  function setValueWithTick(el, nextText) {
    if (el.textContent !== nextText) {
      el.textContent = nextText;
      el.classList.add('tick');
      setTimeout(() => el.classList.remove('tick'), 160);
    }
  }

  function tickCountdown() {
    const now = Date.now();
    const diffMs = Number.isNaN(targetTimestamp) ? 0 : targetTimestamp - now;

    if (diffMs <= 0) {
      isNaturallyUnlocked = true;
      cdDays.textContent = '00';
      cdHours.textContent = '00';
      cdMinutes.textContent = '00';
      cdSeconds.textContent = '00';
      updateViewState();
      return; // Stop rAF loop once naturally unlocked
    }

    const totalSeconds = Math.ceil(diffMs / 1000);
    if (totalSeconds !== lastRenderedSecond) {
      lastRenderedSecond = totalSeconds;
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const minutes = Math.floor((totalSeconds % 3600) / 60);
      const seconds = totalSeconds % 60;

      setValueWithTick(cdDays, pad2(days));
      setValueWithTick(cdHours, pad2(hours));
      setValueWithTick(cdMinutes, pad2(minutes));
      setValueWithTick(cdSeconds, pad2(seconds));
    }

    requestAnimationFrame(tickCountdown);
  }

  // ==================== IMAGE PROCESSING ====================
  function showError(msg) {
    errorBox.textContent = msg;
    errorBox.hidden = false;
  }

  function clearError() {
    errorBox.textContent = '';
    errorBox.hidden = true;
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Không thể đọc tệp ảnh đã chọn.'));
      reader.readAsDataURL(file);
    });
  }

  function loadImageElement(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Tệp không phải định dạng ảnh hợp lệ.'));
      img.src = src;
    });
  }

  async function processSelectedFile(file) {
    clearError();
    if (!file || !file.type.startsWith('image/')) {
      showError('Vui lòng chọn một tệp hình ảnh hợp lệ (PNG, JPG, WebP...).');
      return;
    }

    try {
      const rawDataUrl = await readFileAsDataURL(file);
      const img = await loadImageElement(rawDataUrl);

      let finalDataUrl = rawDataUrl;
      let finalMime = file.type || 'image/jpeg';
      let finalWidth = img.naturalWidth;
      let finalHeight = img.naturalHeight;

      const isSmallSharpPng =
        file.type === 'image/png' &&
        file.size <= MAX_LOSSLESS_PNG_BYTES &&
        Math.max(img.naturalWidth, img.naturalHeight) <= MAX_IMAGE_DIMENSION;

      if (!isSmallSharpPng) {
        const scale = Math.min(
          1,
          MAX_IMAGE_DIMENSION / Math.max(img.naturalWidth, img.naturalHeight)
        );
        finalWidth = Math.max(1, Math.round(img.naturalWidth * scale));
        finalHeight = Math.max(1, Math.round(img.naturalHeight * scale));

        const canvas = document.createElement('canvas');
        canvas.width = finalWidth;
        canvas.height = finalHeight;
        const ctx = canvas.getContext('2d');
        // White background fallback so transparent QR PNGs stay crisp when encoded as JPEG
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, finalWidth, finalHeight);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, finalWidth, finalHeight);

        finalMime = 'image/jpeg';
        finalDataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
      }

      const commaIdx = finalDataUrl.indexOf(',');
      const base64 = commaIdx >= 0 ? finalDataUrl.slice(commaIdx + 1) : finalDataUrl;
      const estimatedBytes = Math.round((base64.length * 3) / 4);

      if (estimatedBytes > 6 * 1024 * 1024) {
        showError('Ảnh vẫn quá lớn sau khi tối ưu (> 6 MB). Vui lòng chọn ảnh nhẹ hơn.');
        return;
      }

      preparedUpload = {
        base64,
        dataUrl: finalDataUrl,
        mimeType: finalMime,
        fileName: file.name || `image_${Date.now()}.jpg`,
        width: finalWidth,
        height: finalHeight,
        sizeBytes: estimatedBytes,
      };

      // Update Preview UI
      previewImage.src = finalDataUrl;
      previewFileName.textContent = preparedUpload.fileName;
      previewFileSize.textContent = `${finalWidth}×${finalHeight} • ${formatBytes(estimatedBytes)}`;
      dropzone.hidden = true;
      previewCard.hidden = false;
      sendBtn.disabled = false;
    } catch (err) {
      showError(err.message || 'Có lỗi khi xử lý ảnh.');
    }
  }

  function resetUploadForm() {
    preparedUpload = null;
    fileInput.value = '';
    noteInput.value = '';
    previewImage.removeAttribute('src');
    previewCard.hidden = true;
    dropzone.hidden = false;
    successPanel.hidden = true;
    uploadFormPanel.hidden = false;
    sendBtn.disabled = true;
    clearError();
  }

  function setUploadingUI(loading, labelText) {
    isUploading = loading;
    sendBtn.disabled = loading || !preparedUpload;
    sendSpinner.hidden = !loading;
    sendArrow.hidden = loading;
    sendBtnText.textContent = labelText;
  }

  function createSortableEventId() {
    const ts = String(Date.now()).padStart(13, '0');
    const rand = Math.random().toString(36).slice(2, 6);
    return `evt_${ts}_${rand}`;
  }

  async function putFirebaseJson(url, payload) {
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      let detail = '';
      try {
        const errJson = await res.json();
        detail = errJson && errJson.error ? ` (${errJson.error})` : '';
      } catch (_) {}
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          `Firebase từ chối quyền ghi (HTTP ${res.status})${detail}. Hãy kiểm tra lại Rules của Realtime Database.`
        );
      }
      throw new Error(`Lỗi máy chủ Firebase (HTTP ${res.status})${detail}`);
    }
    return res.json();
  }

  async function handleSend() {
    if (!preparedUpload || isUploading) return;
    clearError();

    const dbUrl = getEffectiveDbUrl();
    const note = noteInput.value.trim();
    const createdAt = Date.now();

    if (!dbUrl) {
      // Demo simulation mode
      setUploadingUI(true, 'Đang gửi (Demo)...');
      await new Promise((r) => setTimeout(r, 850));
      setUploadingUI(false, 'Gửi ảnh ngay');
      sentPreviewImage.src = preparedUpload.dataUrl;
      successDesc.textContent =
        'Chế độ Demo cục bộ đã hoàn tất. Điền FIREBASE_DB_URL vào đầu file app.js để gửi thật về điện thoại Xiaomi.';
      uploadFormPanel.hidden = true;
      successPanel.hidden = false;
      return;
    }

    try {
      const eventId = createSortableEventId();
      setUploadingUI(true, 'Đang tải ảnh lên...');

      // Bước 1: Ghi dữ liệu ảnh vào /images/{id} trước để App đọc được ngay lập tức
      await putFirebaseJson(`${dbUrl}/images/${eventId}.json`, {
        id: eventId,
        imageBase64: preparedUpload.base64,
        mimeType: preparedUpload.mimeType,
        fileName: preparedUpload.fileName,
        width: preparedUpload.width,
        height: preparedUpload.height,
        sizeBytes: preparedUpload.sizeBytes,
        createdAt,
      });

      setUploadingUI(true, 'Đang phát tín hiệu thông báo...');

      // Bước 2: Ghi sự kiện nhẹ vào /events/{id} để kích hoạt SSE Realtime trên App Android
      await putFirebaseJson(`${dbUrl}/events/${eventId}.json`, {
        id: eventId,
        fileName: preparedUpload.fileName,
        note,
        mimeType: preparedUpload.mimeType,
        width: preparedUpload.width,
        height: preparedUpload.height,
        sizeBytes: preparedUpload.sizeBytes,
        createdAt,
      });

      setUploadingUI(false, 'Gửi ảnh ngay');
      sentPreviewImage.src = preparedUpload.dataUrl;
      successDesc.textContent =
        'Ảnh của bạn đã được gửi thành công và đẩy thông báo tức thì về thiết bị nhận!';
      uploadFormPanel.hidden = true;
      successPanel.hidden = false;
    } catch (err) {
      setUploadingUI(false, 'Gửi ảnh ngay');
      showError(
        err.message ||
          'Không thể gửi ảnh. Vui lòng kiểm tra kết nối mạng và link FIREBASE_DB_URL.'
      );
    }
  }

  // ==================== EVENT LISTENERS ====================
  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput.click();
    }
  });

  changeImageBtn.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) processSelectedFile(file);
  });

  // Drag & Drop
  ['dragenter', 'dragover'].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.add('drag-over');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    dropzone.addEventListener(evt, (e) => {
      e.preventDefault();
      e.stopPropagation();
      dropzone.classList.remove('drag-over');
    });
  });

  dropzone.addEventListener('drop', (e) => {
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) processSelectedFile(file);
  });

  // Paste image from clipboard (Ctrl+V) when unlocked
  window.addEventListener('paste', (e) => {
    if (!isCurrentlyUnlocked || !successPanel.hidden) return;
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          processSelectedFile(file);
          break;
        }
      }
    }
  });

  sendBtn.addEventListener('click', handleSend);
  sendAnotherBtn.addEventListener('click', resetUploadForm);

  // Test Unlock Toggle Button
  testToggleBtn.addEventListener('click', () => {
    if (isNaturallyUnlocked) return;
    forceUnlockTest = !forceUnlockTest;
    updateViewState();
  });

  // Keyboard shortcut: Ctrl + Shift + U
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'u') {
      e.preventDefault();
      if (!isNaturallyUnlocked) {
        forceUnlockTest = !forceUnlockTest;
        updateViewState();
      }
    }
  });

  // ==================== INIT ====================
  targetDateDisplay.textContent = formatTargetDate(targetTimestamp);
  updateViewState();
  tickCountdown();
})();
