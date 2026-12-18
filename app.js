const codeInput = document.getElementById('codeInput');
const lineNumbers = document.getElementById('lineNumbers');
const pasteBtn = document.getElementById('pasteBtn');
const clearBtn = document.getElementById('clearBtn');
const statusBadge = document.getElementById('statusBadge');
const statusText = document.getElementById('statusText');
const previewStage = document.getElementById('previewStage');
const previewIframe = document.getElementById('previewIframe');
const renderIframe = document.getElementById('renderIframe');
const resDimensions = document.getElementById('resDimensions');
const resolutionSelect = document.getElementById('resolutionSelect');
const qualitySelect = document.getElementById('qualitySelect');
const filenameInput = document.getElementById('filenameInput');
const exportBtn = document.getElementById('exportBtn');
const playPauseBtn = document.getElementById('playPauseBtn');
const playPauseIcon = document.getElementById('playPauseIcon');
const timecodeCurrent = document.getElementById('timecodeCurrent');
const timecodeTotal = document.getElementById('timecodeTotal');
const downloadCoverBtn = document.getElementById('downloadCoverBtn');
const timelineTrack = document.getElementById('timelineTrack');
const timelineRuler = document.getElementById('timelineRuler');
const timelineFill = document.getElementById('timelineFill');
const timelinePlayhead = document.getElementById('timelinePlayhead');
const exportOverlay = document.getElementById('exportOverlay');
const exportDetail = document.getElementById('exportDetail');
const exportProgressFill = document.getElementById('exportProgressFill');
const exportFrameCount = document.getElementById('exportFrameCount');
const cancelExportBtn = document.getElementById('cancelExportBtn');
const toast = document.getElementById('toast');

const PLAY_SVG = '<polygon points="7,4 20,12 7,20"></polygon>';
const PAUSE_SVG = '<rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect>';

const STORAGE_KEYS = {
  code: 'motionNext.code',
  resolution: 'motionNext.resolution',
  quality: 'motionNext.quality',
  filename: 'motionNext.filename'
};

const QUALITY_MULTIPLIER = {
  standard: 0.7,
  high: 1.0,
  master: 1.6
};

let aspectRatio = [16, 9];
let durationSec = 10;
let fpsValue = 30;
let isPlaying = false;
let progress = 0;
let lastTick = null;
let cancelExport = false;
let toastTimer = null;
let inputTimer = null;
let hasValidPreview = false;
let isDragging = false;

function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
}

function setStatusError(msg) {
  if (!msg) {
    statusBadge.hidden = true;
    statusBadge.classList.remove('is-error');
    statusText.textContent = '';
    return;
  }
  statusBadge.hidden = false;
  statusBadge.classList.add('is-error');
  statusText.textContent = msg;
}

function setPlayingState(playing) {
  isPlaying = playing;
  playPauseIcon.innerHTML = playing ? PAUSE_SVG : PLAY_SVG;
  playPauseBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  if (!playing) lastTick = null;
}

function updateLineNumbers() {
  const count = codeInput.value ? codeInput.value.split('\n').length : 1;
  let lines = '';
  for (let i = 1; i <= count; i++) {
    lines += i === count ? `${i}` : `${i}\n`;
  }
  lineNumbers.textContent = lines;
  lineNumbers.scrollTop = codeInput.scrollTop;
}

function saveSettings() {
  try {
    localStorage.setItem(STORAGE_KEYS.code, codeInput.value);
    localStorage.setItem(STORAGE_KEYS.resolution, resolutionSelect.value);
    localStorage.setItem(STORAGE_KEYS.quality, qualitySelect.value);
    localStorage.setItem(STORAGE_KEYS.filename, filenameInput.value);
  } catch (_) {}
}

function restoreSettings() {
  try {
    const savedRes = localStorage.getItem(STORAGE_KEYS.resolution);
    if (savedRes) resolutionSelect.value = savedRes;

    const savedQuality = localStorage.getItem(STORAGE_KEYS.quality);
    if (savedQuality) qualitySelect.value = savedQuality;

    const savedFilename = localStorage.getItem(STORAGE_KEYS.filename);
    if (savedFilename !== null) filenameInput.value = savedFilename;

    const savedCode = localStorage.getItem(STORAGE_KEYS.code);
    if (savedCode) codeInput.value = savedCode;
  } catch (_) {}
}

function formatTimecode(sec) {
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

function updateTimecode(p) {
  timecodeCurrent.textContent = formatTimecode(p * durationSec);
  timecodeTotal.textContent = formatTimecode(durationSec);
}

function buildTimelineRuler(dur) {
  const total = Math.max(1, Math.round(dur));
  const majorStep = total <= 10 ? 2 : total <= 15 ? 3 : total <= 20 ? 5 : Math.ceil(total / 5);
  let html = '';

  for (let s = 0; s <= total; s++) {
    const pct = (s / total) * 100;
    const isMajor = s === 0 || s === total || s % majorStep === 0;
    html += `<div class="tick ${isMajor ? 'major' : 'minor'}" style="left:${pct}%"></div>`;
    if (isMajor) {
      const edgeClass = s === 0 ? 'first' : s === total ? 'last' : '';
      html += `<span class="tick-label ${edgeClass}" style="left:${pct}%">${s}s</span>`;
    }
  }

  timelineRuler.innerHTML = html;
  timelineTrack.setAttribute('aria-valuemax', String(dur));
}

// Inject MANUAL_MODE, preserveDrawingBuffer, and optional DPR=1 before any user script runs
function injectEnginePatch(html, { forceDpr1 = false } = {}) {
  const dprPatch = forceDpr1
    ? `try { Object.defineProperty(window, 'devicePixelRatio', { get: function(){ return 1; }, configurable: true }); } catch(_) {}`
    : '';
  const patchScript = `<script>
(function(){
  window.MANUAL_MODE = true;
  ${dprPatch}
  const origGetContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, attrs) {
    if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') {
      return origGetContext.call(this, type, Object.assign({}, attrs || {}, { preserveDrawingBuffer: true }));
    }
    return origGetContext.call(this, type, attrs);
  };
})();
<\/script>`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (match) => `${match}\n${patchScript}`);
  }
  return `${patchScript}\n${html}`;
}

function fitPreviewBox() {
  const rect = previewStage.getBoundingClientRect();
  const maxW = Math.max(80, rect.width - 32);
  const maxH = Math.max(80, rect.height - 32);
  const ratio = aspectRatio[0] / aspectRatio[1];

  let w = maxW;
  let h = w / ratio;
  if (h > maxH) {
    h = maxH;
    w = h * ratio;
  }

  previewIframe.style.width = `${Math.floor(w)}px`;
  previewIframe.style.height = `${Math.floor(h)}px`;
}

function parseMeta(html) {
  const ratioMatch = html.match(/<meta\s+name=["']aspect-ratio["']\s+content=["']([^"']+)["']/i);
  if (ratioMatch) {
    const parts = ratioMatch[1].split(':').map(Number);
    aspectRatio = (parts.length === 2 && parts[0] > 0 && parts[1] > 0) ? parts : [16, 9];
  } else {
    aspectRatio = [16, 9];
  }

  const durMatch = html.match(/<meta\s+name=["']duration["']\s+content=["'](\d+(?:\.\d+)?)["']/i);
  durationSec = durMatch ? Math.max(0.1, Number(durMatch[1])) : 10;

  const fpsMatch = html.match(/<meta\s+name=["']fps["']\s+content=["'](\d+(?:\.\d+)?)["']/i);
  fpsValue = fpsMatch ? Math.max(1, Math.round(Number(fpsMatch[1]))) : 30;

  updateResolutionUI();
  buildTimelineRuler(durationSec);
  fitPreviewBox();
  updateTimecode(progress);
}

function getTargetSize() {
  const base = Number(resolutionSelect.value);
  const [rw, rh] = aspectRatio;
  let width, height;
  if (rw >= rh) {
    height = base;
    width = Math.round((base * rw) / rh);
  } else {
    width = base;
    height = Math.round((base * rh) / rw);
  }
  // H.264 requires even pixel dimensions
  if (width % 2 !== 0) width += 1;
  if (height % 2 !== 0) height += 1;
  return { width, height };
}

function updateResolutionUI() {
  if (!codeInput.value.trim()) {
    resDimensions.textContent = '—';
    return;
  }
  const { width, height } = getTargetSize();
  resDimensions.textContent = `${width} × ${height}`;
}

function looksLikeFullHtml(text) {
  return /<html[\s>]/i.test(text) && /<\/html>/i.test(text) && /<canvas[\s>]/i.test(text);
}

function loadPreview() {
  const html = codeInput.value.trim();
  if (!html) {
    hasValidPreview = false;
    setPlayingState(false);
    previewStage.classList.remove('has-preview');
    previewIframe.srcdoc = '';
    setStatusError('');
    parseMeta('');
    applySeek(0);
    return;
  }

  if (!looksLikeFullHtml(html)) {
    hasValidPreview = false;
    setPlayingState(false);
    previewStage.classList.remove('has-preview');
    setStatusError('Needs <html> and <canvas>');
    return;
  }

  setStatusError('');
  parseMeta(html);
  previewStage.classList.add('has-preview');
  previewIframe.srcdoc = injectEnginePatch(html, { forceDpr1: false });
  previewIframe.onload = () => {
    try {
      const win = previewIframe.contentWindow;
      const hasSeek = typeof win.seekTo === 'function';
      const hasCanvas = !!previewIframe.contentDocument.querySelector('canvas');
      if (hasSeek && hasCanvas) {
        win.MANUAL_MODE = true;
        hasValidPreview = true;
        setStatusError('');
        applySeek(progress);
      } else {
        hasValidPreview = false;
        setPlayingState(false);
        setStatusError(!hasCanvas ? 'Missing <canvas>' : 'Missing window.seekTo()');
      }
    } catch (_) {
      hasValidPreview = false;
      setPlayingState(false);
      setStatusError('Preview error');
    }
  };
}

function applySeek(p) {
  const clamped = Math.max(0, Math.min(1, p));
  progress = clamped;
  const pct = `${clamped * 100}%`;
  timelineFill.style.width = pct;
  timelinePlayhead.style.left = pct;
  timelineTrack.setAttribute('aria-valuenow', (clamped * durationSec).toFixed(2));
  updateTimecode(clamped);

  try {
    const win = previewIframe.contentWindow;
    if (win && typeof win.seekTo === 'function') {
      win.seekTo(clamped);
    }
  } catch (_) {}
}

function scrubFromClientX(clientX) {
  const rect = timelineTrack.getBoundingClientRect();
  if (rect.width <= 0) return;
  applySeek((clientX - rect.left) / rect.width);
}

timelineTrack.addEventListener('pointerdown', (e) => {
  isDragging = true;
  timelineTrack.setPointerCapture(e.pointerId);
  scrubFromClientX(e.clientX);
});

timelineTrack.addEventListener('pointermove', (e) => {
  if (!isDragging) return;
  scrubFromClientX(e.clientX);
});

timelineTrack.addEventListener('pointerup', (e) => {
  isDragging = false;
  try { timelineTrack.releasePointerCapture(e.pointerId); } catch (_) {}
});

timelineTrack.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') {
    e.preventDefault();
    applySeek(progress + 1 / Math.max(1, durationSec));
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    applySeek(progress - 1 / Math.max(1, durationSec));
  }
});

function tick(now) {
  if (isPlaying && hasValidPreview && !isDragging) {
    if (lastTick === null) lastTick = now;
    const dt = (now - lastTick) / 1000;
    lastTick = now;
    applySeek((progress + dt / durationSec) % 1);
  } else {
    lastTick = null;
  }
  requestAnimationFrame(tick);
}

function onCodeChanged() {
  updateLineNumbers();
  saveSettings();
  clearTimeout(inputTimer);
  inputTimer = setTimeout(loadPreview, 250);
}

codeInput.addEventListener('input', onCodeChanged);
codeInput.addEventListener('scroll', () => {
  lineNumbers.scrollTop = codeInput.scrollTop;
});

codeInput.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') {
    e.preventDefault();
    const start = codeInput.selectionStart;
    const end = codeInput.selectionEnd;
    codeInput.value = `${codeInput.value.slice(0, start)}  ${codeInput.value.slice(end)}`;
    codeInput.selectionStart = codeInput.selectionEnd = start + 2;
    onCodeChanged();
  }
});

pasteBtn.addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (!text) return showToast('Clipboard is empty');
    codeInput.value = text;
    updateLineNumbers();
    saveSettings();
    loadPreview();
    showToast('HTML pasted from clipboard');
  } catch (_) {
    showToast('Clipboard permission denied — paste with Ctrl+V');
  }
});

clearBtn.addEventListener('click', () => {
  codeInput.value = '';
  updateLineNumbers();
  saveSettings();
  loadPreview();
});

[resolutionSelect, qualitySelect, filenameInput].forEach((el) => {
  el.addEventListener('change', () => {
    updateResolutionUI();
    saveSettings();
  });
});

playPauseBtn.addEventListener('click', () => {
  if (!hasValidPreview) {
    return showToast('Paste valid animation HTML code first.');
  }
  setPlayingState(!isPlaying);
});

downloadCoverBtn.addEventListener('click', async () => {
  try {
    const doc = previewIframe.contentDocument;
    const canvas = doc && doc.querySelector('canvas');
    if (!canvas) return showToast('Canvas not found in preview.');

    const win = previewIframe.contentWindow;
    if (win && typeof win.seekTo === 'function') {
      win.seekTo(progress);
    }

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) return showToast('Failed to capture cover image.');

    const prefix = sanitizeFilename(filenameInput.value.trim()) || 'motion-next';
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const sec = (progress * durationSec).toFixed(2);
    a.href = url;
    a.download = `${prefix}-cover-${sec}s.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast('Cover PNG downloaded');
  } catch (err) {
    showToast('Capture error: ' + err.message);
  }
});

cancelExportBtn.addEventListener('click', () => {
  cancelExport = true;
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && exportOverlay.classList.contains('active')) {
    cancelExport = true;
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    e.preventDefault();
    loadPreview();
    showToast('Preview reloaded');
    return;
  }

  const tag = document.activeElement && document.activeElement.tagName;
  const inInput = tag === 'TEXTAREA' || tag === 'INPUT' || tag === 'SELECT';
  if (e.code === 'Space' && !inInput && !exportOverlay.classList.contains('active')) {
    e.preventDefault();
    playPauseBtn.click();
  }
});

window.addEventListener('resize', fitPreviewBox);

function sanitizeFilename(name) {
  return name.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
}

exportBtn.addEventListener('click', async () => {
  const html = codeInput.value.trim();
  if (!html || !looksLikeFullHtml(html)) {
    return showToast('Paste valid animation HTML code first.');
  }
  if (!('VideoEncoder' in window) || typeof Mp4Muxer === 'undefined') {
    return showToast('WebCodecs or Mp4Muxer is not available.');
  }

  parseMeta(html);
  const { width, height } = getTargetSize();
  const fps = fpsValue;
  const dur = durationSec;
  const totalFrames = Math.round(fps * dur);

  const baseBitrate =
    height >= 2160 || width >= 2160 ? 35_000_000 :
    height >= 1440 || width >= 1440 ? 20_000_000 :
    12_000_000;
  const bitrate = Math.round(baseBitrate * (QUALITY_MULTIPLIER[qualitySelect.value] || 1));

  cancelExport = false;
  setPlayingState(false);

  exportOverlay.classList.add('active');
  exportProgressFill.style.width = '0%';
  exportDetail.textContent = `Target: ${width}×${height}, ${fps}fps, ${dur}s (${totalFrames} frames)`;
  exportFrameCount.textContent = `0 / ${totalFrames} frames`;

  let encoder = null;
  let encoderError = null;

  try {
    renderIframe.style.width = `${width}px`;
    renderIframe.style.height = `${height}px`;

    await new Promise((resolve) => {
      renderIframe.onload = () => setTimeout(resolve, 120);
      renderIframe.srcdoc = injectEnginePatch(html, { forceDpr1: true });
    });

    const rWin = renderIframe.contentWindow;
    const rDoc = renderIframe.contentDocument;
    const rCanvas = rDoc.querySelector('canvas');

    if (!rWin || typeof rWin.seekTo !== 'function' || !rCanvas) {
      return showToast('HTML must include <canvas> and window.seekTo(progress).');
    }

    rWin.MANUAL_MODE = true;
    rWin.dispatchEvent(new Event('resize'));
    await new Promise((r) => rWin.requestAnimationFrame(() => r()));

    const muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: 'avc', width, height },
      fastStart: 'in-memory'
    });

    encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => { encoderError = err; }
    });

    const candidates = [
      (width > 1920 || height > 1920) ? 'avc1.640033' : 'avc1.640028',
      'avc1.640032',
      'avc1.4d0032',
      'avc1.42001f'
    ];

    let chosenConfig = null;
    for (const codec of candidates) {
      for (const accel of ['no-preference', 'prefer-software']) {
        const cfg = { codec, width, height, bitrate, framerate: fps, hardwareAcceleration: accel };
        const support = await VideoEncoder.isConfigSupported(cfg);
        if (support.supported) {
          chosenConfig = cfg;
          break;
        }
      }
      if (chosenConfig) break;
    }

    if (!chosenConfig) {
      throw new Error('No supported H.264 configuration found for this resolution.');
    }

    encoder.configure(chosenConfig);

    const frameDurationUs = Math.round(1_000_000 / fps);

    for (let i = 0; i < totalFrames; i++) {
      if (cancelExport || encoderError) break;

      rWin.seekTo(i / totalFrames);

      const frame = new VideoFrame(rCanvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs
      });
      encoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();

      // Drain queue per frame to prevent GPU memory spikes at 4K
      while (encoder.encodeQueueSize > 0 && !cancelExport && !encoderError) {
        await new Promise((r) => setTimeout(r, 8));
      }

      const pct = Math.round(((i + 1) / totalFrames) * 100);
      exportProgressFill.style.width = `${pct}%`;
      exportFrameCount.textContent = `${i + 1} / ${totalFrames} frames (${pct}%)`;

      if ((i + 1) % 30 === 0) {
        await encoder.flush();
      } else {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    if (encoderError) throw encoderError;
    if (cancelExport) return;

    exportDetail.textContent = 'Finalizing MP4 file...';

    await Promise.race([
      encoder.flush(),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Flush timeout: try 1080p or 2K resolution.')), 15000)
      )
    ]);

    if (encoderError) throw encoderError;

    muxer.finalize();

    const prefix = sanitizeFilename(filenameInput.value.trim()) || 'motion-next';
    const blob = new Blob([muxer.target.buffer], { type: 'video/mp4' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${prefix}_${width}x${height}_${fps}fps_${dur}s.mp4`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);

    showToast('MP4 export complete');
  } catch (err) {
    console.error('Export error:', err);
    showToast('Export failed: ' + err.message);
  } finally {
    if (encoder && encoder.state !== 'closed') {
      try { encoder.close(); } catch (_) {}
    }
    renderIframe.srcdoc = '';
    exportOverlay.classList.remove('active');
  }
});

restoreSettings();
updateLineNumbers();
updateResolutionUI();
buildTimelineRuler(durationSec);
fitPreviewBox();
updateTimecode(0);
if (codeInput.value.trim()) {
  loadPreview();
}
requestAnimationFrame(tick);
