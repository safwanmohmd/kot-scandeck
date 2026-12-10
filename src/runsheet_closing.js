// runsheet_closing.js — Sky-Blue Grouped Switch (Scanner + Auto Close) + Strict Active-Tab Lock
window.KOT_RunsheetClosingModule = (() => {
  let caughtTids = [];
  let capturedErpInput = null;
  let isClosingRunning = false;
  let shouldStopClosing = false;

  // Track explicitly which tab the user has selected (defaults to scanner)
  let currentActiveTabId = 'tab-btn-scanner';

  // Independent Saved Settings for Auto Close
  let autoCloseOnReco = localStorage.getItem('rc_auto_close_on_reco') !== 'false'; // default ON
  let autoClickContinue = localStorage.getItem('rc_auto_click_continue') !== 'false'; // default ON
  let closeHotkey = localStorage.getItem('rc_close_hotkey') || 'Alt + C';
  let rcScanDelay = parseInt(localStorage.getItem('rc_scan_delay') || '1', 10);
  let startKmVal = localStorage.getItem('rc_start_km') || '1';
  let endKmVal = localStorage.getItem('rc_end_km') || '2';

  const TID_REGEX = /\b[A-Z]{3,4}[A-Z0-9\-_]{5,15}\b/gi;

  // ---------------------------------------------------------------------------
  // 1. Scrape Pending TIDs from Shipment Reconciliation List
  // ---------------------------------------------------------------------------
  function extractPendingTids(container = document) {
    const found = new Set();

    const rows = container.querySelectorAll('table tbody tr, [role="row"]');
    if (rows.length > 0) {
      rows.forEach((row) => {
        const text = row.innerText || '';
        const matches = text.match(TID_REGEX);
        if (matches) {
          matches.forEach((id) => {
            const upper = id.toUpperCase();
            if (/^FMP[A-Z0-9]{7,15}$/.test(upper) || (/[A-Z]/.test(upper) && /\d/.test(upper))) {
              found.add(upper);
            }
          });
        }
      });
    }

    if (found.size === 0) {
      const nodes = container.querySelectorAll('a, div, span, td');
      nodes.forEach((el) => {
        if (el.closest('#barcode-injector-root')) return;
        const txt = (el.textContent || '').trim();
        if (/^[A-Z]{3,4}[0-9]{6,14}$/i.test(txt)) {
          found.add(txt.toUpperCase());
        }
      });
    }

    caughtTids = Array.from(found);
    return caughtTids;
  }

  // ---------------------------------------------------------------------------
  // 2. Locate Exact "Scan expected shipments" Input Box
  // ---------------------------------------------------------------------------
  function catchErpScanInput() {
    const allNodes = Array.from(document.querySelectorAll('label, span, div, p')).filter((el) => {
      if (el.closest('#barcode-injector-root')) return false;
      const txt = (el.textContent || '').trim();
      return /scan\s*expected\s*shipments/i.test(txt) && txt.length < 45;
    });

    const labelEl = allNodes[allNodes.length - 1];
    if (labelEl) {
      let ancestor = labelEl.parentElement;
      for (let depth = 0; depth < 4 && ancestor; depth++) {
        const inputs = Array.from(
          ancestor.querySelectorAll('input[type="text"], input:not([type])')
        ).filter((inp) => {
          if (inp.closest('#barcode-injector-root')) return false;
          if (inp.id === 'startKms' || inp.id === 'endKms') return false;
          const rect = inp.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0 && !inp.disabled && !inp.readOnly;
        });

        if (inputs.length > 0) {
          capturedErpInput = inputs[0];
          return capturedErpInput;
        }
        ancestor = ancestor.parentElement;
      }
    }

    const candidates = Array.from(
      document.querySelectorAll('input[type="text"], input:not([type])')
    ).filter((el) => {
      if (el.closest('#barcode-injector-root')) return false;
      if (el.id === 'startKms' || el.id === 'endKms') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && !el.disabled && !el.readOnly;
    });

    const exactMatch =
      candidates.find((el) => el === document.activeElement) ||
      candidates.find((el) =>
        /scan|expected|tracking|tid|awb|shipment|barcode|reco/i.test(
          `${el.placeholder} ${el.name} ${el.id} ${el.getAttribute('aria-label') || ''}`
        )
      );

    capturedErpInput = exactMatch || candidates[candidates.length - 1] || null;
    return capturedErpInput;
  }

  // ---------------------------------------------------------------------------
  // 3. Fill Required Start KM (1) and End KM (2) Inputs
  // ---------------------------------------------------------------------------
  function setReactInputValue(el, value) {
    if (!el) return false;
    el.focus();
    const nativeSetter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      'value'
    )?.set;

    if (nativeSetter) {
      nativeSetter.call(el, String(value));
    } else {
      el.value = String(value);
    }

    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    return true;
  }

  function fillKilometers(startKm = '1', endKm = '2') {
    const startInput =
      document.querySelector('input[data-testid="startKms"]') ||
      document.getElementById('startKms');
    const endInput =
      document.querySelector('input[data-testid="endKms"]') ||
      document.getElementById('endKms');

    let filledAny = false;
    if (startInput && !startInput.disabled) {
      setReactInputValue(startInput, startKm);
      filledAny = true;
    }
    if (endInput && !endInput.disabled) {
      setReactInputValue(endInput, endKm);
      filledAny = true;
    }
    return filledAny;
  }

  // ---------------------------------------------------------------------------
  // 4. Locate & Click Exact "Close shipments & continue" Button
  // ---------------------------------------------------------------------------
  function clickCloseShipmentsAndContinue() {
    const closeBtn =
      document.querySelector('button[data-testid="closeShipments"]') ||
      document.querySelector('button[data-cy="close-shipment"]') ||
      document.querySelector('button[data-track-name="close_shipments_click"]') ||
      Array.from(document.querySelectorAll('button.pcm-btn.primary, button')).find(
        (btn) =>
          !btn.closest('#barcode-injector-root') &&
          /close\s*shipments\s*&?\s*continue/i.test(
            (btn.innerText || btn.textContent || '').replace(/\s+/g, ' ').trim()
          )
      );

    if (closeBtn && !closeBtn.disabled) {
      closeBtn.focus();
      closeBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window }));
      closeBtn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, view: window }));
      closeBtn.click();
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------------------
  // 5. EXACT Non-PRC Instant Injection Method (Matches Main Scanner Mode 1)
  // ---------------------------------------------------------------------------
  function injectNonPrcInstant(element, text) {
    if (!element) return false;
    element.focus();

    const inputProto = window.HTMLInputElement.prototype;
    const textareaProto = window.HTMLTextAreaElement.prototype;
    const nativeSetter =
      Object.getOwnPropertyDescriptor(inputProto, 'value')?.set ||
      Object.getOwnPropertyDescriptor(textareaProto, 'value')?.set;

    if (nativeSetter) {
      nativeSetter.call(element, text);
    } else {
      element.value = text;
    }

    element.dispatchEvent(new Event('input', { bubbles: true }));
    element.dispatchEvent(new Event('change', { bubbles: true }));

    ['keydown', 'keypress', 'keyup'].forEach((eventType) => {
      element.dispatchEvent(
        new KeyboardEvent(eventType, {
          key: 'Enter',
          code: 'Enter',
          keyCode: 13,
          which: 13,
          bubbles: true,
        })
      );
    });

    return true;
  }

  // ---------------------------------------------------------------------------
  // 6. Mount Sky-Blue Grouped Switch (Scanner + Auto Close) & Strict Active Guard
  // ---------------------------------------------------------------------------
  function mount(shadowRoot) {
    if (!shadowRoot) return;
    if (shadowRoot.getElementById('tab-btn-closing')) return;

    const tabBar = shadowRoot.querySelector('.tab-bar');
    const panelBody = shadowRoot.getElementById('panel-body');
    const scannerTab = shadowRoot.getElementById('tab-content-scanner');
    const scannerBtn = shadowRoot.getElementById('tab-btn-scanner');
    if (!tabBar || !panelBody || !scannerBtn) return;

    // A) Inject Sky-Blue Group Styling for Scanner + Auto Close Switches
    const groupStyle = document.createElement('style');
    groupStyle.textContent = `
      .scanner-closing-group {
        display: flex;
        align-items: center;
        gap: 2px;
        background: #e0f2fe;
        border: 1px solid #7dd3fc;
        border-radius: 6px;
        padding: 2px;
        flex: 1.3;
        box-shadow: inset 0 1px 1px rgba(255, 255, 255, 0.7);
      }
      .scanner-closing-group .tab-btn {
        color: #0369a1;
        border-radius: 4px;
        padding: 3px 5px;
      }
      .scanner-closing-group .tab-btn:hover:not(.active) {
        background: rgba(255, 255, 255, 0.55);
        color: #0c4a6e;
      }
      .scanner-closing-group .tab-btn.active {
        background: #0284c7;
        color: #ffffff;
        box-shadow: 0 1px 3px rgba(2, 132, 199, 0.35);
      }
    `;
    shadowRoot.appendChild(groupStyle);

    // B) Wrap #tab-btn-scanner + #tab-btn-closing inside the Sky-Blue Group Pill
    const groupWrapper = document.createElement('div');
    groupWrapper.id = 'scanner-closing-group';
    groupWrapper.className = 'scanner-closing-group';

    const tabBtn = document.createElement('button');
    tabBtn.id = 'tab-btn-closing';
    tabBtn.className = 'tab-btn';
    tabBtn.dataset.target = 'tab-content-closing';
    tabBtn.textContent = '📦 Auto Close';

    tabBar.insertBefore(groupWrapper, scannerBtn);
    groupWrapper.appendChild(scannerBtn);
    groupWrapper.appendChild(tabBtn);

    // Keep the sky-blue group pinned at the start of .tab-bar if other tabs mount later
    const orderObserver = new MutationObserver(() => {
      if (tabBar.firstElementChild !== groupWrapper) {
        tabBar.prepend(groupWrapper);
      }
    });
    orderObserver.observe(tabBar, { childList: true });

    // C) Add Quick Master Switch inside Main Scanner Tab's .filter-section
    if (scannerTab && !shadowRoot.getElementById('rc-scanner-master-switch')) {
      const filterSection = scannerTab.querySelector('.filter-section');
      if (filterSection) {
        const masterRow = document.createElement('div');
        masterRow.className = 'switch-row';
        masterRow.style.borderTop = '1px solid #e2e8f0';
        masterRow.style.paddingTop = '4px';
        masterRow.style.marginTop = '2px';
        masterRow.innerHTML = `
          <span class="switch-title" style="color:#0369a1; font-weight:700;" title="Enable Auto Close when the Auto Close tab is active">📦 Auto Close</span>
          <label class="smooth-switch">
            <input type="checkbox" id="rc-scanner-master-switch" ${autoCloseOnReco ? 'checked' : ''} />
            <span class="switch-slider"></span>
          </label>
        `;
        filterSection.appendChild(masterRow);
      }
    }

    // D) Create Dedicated Tab Content Panel (#tab-content-closing)
    const tabContent = document.createElement('div');
    tabContent.id = 'tab-content-closing';
    tabContent.className = 'tab-content hidden-tab';
    tabContent.innerHTML = `
      <div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
          <label>Pending Reco TIDs</label>
          <div style="display:flex; gap:3px;">
            <button id="rc-catch-tids-btn" class="btn btn-secondary" style="padding: 1px 5px; font-size: clamp(7px, 2.3cqw, 8.5px); border-radius:3px;" title="Catch pending tracking IDs">🔍 TIDs</button>
            <button id="rc-catch-input-btn" class="btn btn-secondary" style="padding: 1px 5px; font-size: clamp(7px, 2.3cqw, 8.5px); border-radius:3px;" title="Lock Scan expected shipments input">🎯 Input</button>
          </div>
        </div>
        <textarea id="rc-tid-input" placeholder="Open this tab & click 'Start Reco' in ERP..."></textarea>
      </div>

      <div class="filter-section">
        <div class="switch-row">
          <span class="switch-title">⚡ Auto-Run on Start Reco</span>
          <label class="smooth-switch">
            <input type="checkbox" id="rc-tab-auto-reco-chk" ${autoCloseOnReco ? 'checked' : ''} />
            <span class="switch-slider"></span>
          </label>
        </div>

        <div class="switch-row">
          <span class="switch-title">✅ Auto KM + Close & Continue</span>
          <label class="smooth-switch">
            <input type="checkbox" id="rc-auto-continue-chk" ${autoClickContinue ? 'checked' : ''} />
            <span class="switch-slider"></span>
          </label>
        </div>
      </div>

      <div class="settings-grid">
        <div class="setting-row">
          <label>Start / End KM:</label>
          <div style="display:flex; gap:3px;">
            <input type="number" id="rc-start-km-input" class="setting-input" style="cursor:text; width:38px;" value="${startKmVal}" min="0" title="Start KMs" />
            <input type="number" id="rc-end-km-input" class="setting-input" style="cursor:text; width:38px;" value="${endKmVal}" min="0" title="End KMs" />
          </div>
        </div>
        <div class="setting-row">
          <label>Auto Close:</label>
          <input type="text" id="rc-hotkey-input" class="setting-input" value="${closeHotkey}" readonly />
        </div>
        <div class="setting-row">
          <label>Delay (ms):</label>
          <input type="number" id="rc-delay-input" class="setting-input" style="cursor:text;" value="${rcScanDelay}" step="1" min="1" />
        </div>
      </div>

      <div class="btn-group">
        <button id="rc-start-btn" class="btn btn-primary">▶ Start</button>
        <button id="rc-stop-btn" class="btn btn-danger" disabled>⏹ Stop</button>
      </div>

      <div class="progress-box">
        <div class="status-text">
          <span id="rc-status-label">Status: Idle</span>
          <span id="rc-counter-label">0/0</span>
        </div>
        <div class="progress-bar-bg">
          <div id="rc-progress-fill" class="progress-bar-fill"></div>
        </div>
      </div>
    `;
    panelBody.appendChild(tabContent);

    // Track EVERY tab click inside .tab-bar so we always know the true active tab
    tabBar.addEventListener('click', (e) => {
      const clicked = e.target.closest('.tab-btn');
      if (!clicked) return;

      currentActiveTabId = clicked.id || clicked.textContent.trim();

      if (clicked === tabBtn) {
        shadowRoot.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
        shadowRoot.querySelectorAll('.tab-content').forEach((c) => c.classList.add('hidden-tab'));
        tabBtn.classList.add('active');
        tabContent.classList.remove('hidden-tab');
      } else {
        tabBtn.classList.remove('active');
        tabContent.classList.add('hidden-tab');
        if (isClosingRunning) {
          shouldStopClosing = true;
        }
      }
    }, true);

    // Strict Multi-Layer Guard: Returns true ONLY when user is actively viewing "📦 Auto Close"
    function isAutoCloseTabActive() {
      const panel = shadowRoot.getElementById('panel');
      if (!panel || panel.classList.contains('panel-hidden')) return false;
      if (panelBody.classList.contains('minimized')) return false;
      if (currentActiveTabId !== 'tab-btn-closing') return false;

      const activeBtns = Array.from(tabBar.querySelectorAll('.tab-btn.active'));
      if (activeBtns.length !== 1 || activeBtns[0] !== tabBtn) return false;
      if (tabContent.classList.contains('hidden-tab')) return false;
      if (window.getComputedStyle(tabContent).display === 'none') return false;

      return true;
    }

    // Element References
    const tidInput = shadowRoot.getElementById('rc-tid-input');
    const catchTidsBtn = shadowRoot.getElementById('rc-catch-tids-btn');
    const catchInputBtn = shadowRoot.getElementById('rc-catch-input-btn');
    const masterSwitchChk = shadowRoot.getElementById('rc-scanner-master-switch');
    const tabAutoRecoChk = shadowRoot.getElementById('rc-tab-auto-reco-chk');
    const autoContinueChk = shadowRoot.getElementById('rc-auto-continue-chk');
    const startKmInput = shadowRoot.getElementById('rc-start-km-input');
    const endKmInput = shadowRoot.getElementById('rc-end-km-input');
    const hotkeyInput = shadowRoot.getElementById('rc-hotkey-input');
    const delayInput = shadowRoot.getElementById('rc-delay-input');
    const startBtn = shadowRoot.getElementById('rc-start-btn');
    const stopBtn = shadowRoot.getElementById('rc-stop-btn');
    const statusLabel = shadowRoot.getElementById('rc-status-label');
    const counterLabel = shadowRoot.getElementById('rc-counter-label');
    const progressFill = shadowRoot.getElementById('rc-progress-fill');

    function syncQueue() {
      const list = tidInput.value.split(/[\n,\s]+/).map((s) => s.trim()).filter(Boolean);
      counterLabel.textContent = `0/${list.length}`;
      return list;
    }

    tidInput.addEventListener('input', syncQueue);

    function setAutoCloseOnReco(val) {
      autoCloseOnReco = Boolean(val);
      localStorage.setItem('rc_auto_close_on_reco', autoCloseOnReco);
      if (masterSwitchChk) masterSwitchChk.checked = autoCloseOnReco;
      if (tabAutoRecoChk) tabAutoRecoChk.checked = autoCloseOnReco;
    }

    if (masterSwitchChk) {
      masterSwitchChk.addEventListener('change', () => setAutoCloseOnReco(masterSwitchChk.checked));
    }
    if (tabAutoRecoChk) {
      tabAutoRecoChk.addEventListener('change', () => setAutoCloseOnReco(tabAutoRecoChk.checked));
    }

    autoContinueChk.addEventListener('change', () => {
      autoClickContinue = autoContinueChk.checked;
      localStorage.setItem('rc_auto_click_continue', autoClickContinue);
    });

    startKmInput.addEventListener('change', () => {
      startKmVal = startKmInput.value !== '' ? startKmInput.value : '1';
      startKmInput.value = startKmVal;
      localStorage.setItem('rc_start_km', startKmVal);
    });

    endKmInput.addEventListener('change', () => {
      endKmVal = endKmInput.value !== '' ? endKmInput.value : '2';
      endKmInput.value = endKmVal;
      localStorage.setItem('rc_end_km', endKmVal);
    });

    delayInput.addEventListener('change', () => {
      let val = parseInt(delayInput.value, 10);
      if (isNaN(val) || val < 1) val = 1;
      rcScanDelay = val;
      delayInput.value = rcScanDelay;
      localStorage.setItem('rc_scan_delay', rcScanDelay);
    });

    // Hotkey Recorder for Auto Close
    let isRecordingRcKey = false;
    hotkeyInput.addEventListener('click', () => {
      isRecordingRcKey = true;
      hotkeyInput.value = 'Press keys...';
      hotkeyInput.style.borderColor = '#f59e0b';
    });

    hotkeyInput.addEventListener('keydown', (e) => {
      if (!isRecordingRcKey) return;
      e.preventDefault();
      e.stopPropagation();

      const keys = [];
      if (e.ctrlKey) keys.push('Ctrl');
      if (e.altKey) keys.push('Alt');
      if (e.shiftKey) keys.push('Shift');

      if (!['Control', 'Alt', 'Shift', 'Meta'].includes(e.key)) {
        keys.push(e.key.toUpperCase());
      }

      if (keys.length > 0 && !['Control', 'Alt', 'Shift'].includes(keys[keys.length - 1])) {
        closeHotkey = keys.join(' + ');
        localStorage.setItem('rc_close_hotkey', closeHotkey);
        hotkeyInput.value = closeHotkey;
        hotkeyInput.style.borderColor = '#cbd5e1';
        hotkeyInput.blur();
        isRecordingRcKey = false;
      }
    });

    hotkeyInput.addEventListener('blur', () => {
      if (isRecordingRcKey) {
        hotkeyInput.value = closeHotkey;
        hotkeyInput.style.borderColor = '#cbd5e1';
        isRecordingRcKey = false;
      }
    });

    // Global Hotkey Trigger — ONLY works when Auto Close tab is active
    window.addEventListener('keydown', (e) => {
      if (isRecordingRcKey) return;
      if (!isAutoCloseTabActive()) return;

      const parts = closeHotkey.split(' + ');
      const needCtrl = parts.includes('Ctrl');
      const needAlt = parts.includes('Alt');
      const needShift = parts.includes('Shift');
      const targetKey = parts[parts.length - 1];

      if (
        e.ctrlKey === needCtrl &&
        e.altKey === needAlt &&
        e.shiftKey === needShift &&
        e.key.toUpperCase() === targetKey
      ) {
        e.preventDefault();
        if (!isClosingRunning) {
          runFullClosingAutomation(true);
        }
      }
    });

    catchTidsBtn.addEventListener('click', () => {
      const tids = extractPendingTids();
      tidInput.value = tids.join('\n');
      syncQueue();
      statusLabel.textContent = tids.length ? `Caught ${tids.length} TIDs` : 'No TIDs found';
    });

    catchInputBtn.addEventListener('click', () => {
      const el = catchErpScanInput();
      if (el) {
        el.focus();
        el.style.outline = '2px solid #2563eb';
        setTimeout(() => { el.style.outline = ''; }, 1000);
        statusLabel.textContent = 'Locked: Scan expected shipments';
      } else {
        statusLabel.textContent = '⚠️ ERP input not found';
      }
    });

    // Core Isolated Automation Runner
    async function runFullClosingAutomation(autoCatchIfEmpty = false) {
      if (isClosingRunning) return;
      if (!isAutoCloseTabActive()) return;

      let queue = syncQueue();
      if (queue.length === 0 && autoCatchIfEmpty) {
        const tids = extractPendingTids();
        tidInput.value = tids.join('\n');
        queue = syncQueue();
      }

      if (queue.length === 0) {
        statusLabel.textContent = '⚠️ No pending TIDs';
        return;
      }

      const inputEl =
        capturedErpInput && document.body.contains(capturedErpInput)
          ? capturedErpInput
          : catchErpScanInput();

      if (!inputEl) {
        statusLabel.textContent = '⚠️ Scan input not found';
        return;
      }

      window._kotIsAutomatedScanningActive = true;
      isClosingRunning = true;
      shouldStopClosing = false;
      startBtn.disabled = true;
      tidInput.disabled = true;
      stopBtn.disabled = false;

      try {
        for (let i = 0; i < queue.length; i++) {
          if (shouldStopClosing || !isAutoCloseTabActive()) break;
          const tid = queue[i];

          statusLabel.textContent = `Injecting: ${tid}`;
          counterLabel.textContent = `${i + 1}/${queue.length}`;
          progressFill.style.width = `${((i + 1) / queue.length) * 100}%`;

          injectNonPrcInstant(inputEl, tid);

          if (rcScanDelay > 0) {
            await new Promise((r) => setTimeout(r, rcScanDelay));
          }
        }

        if (!shouldStopClosing && isAutoCloseTabActive() && autoClickContinue) {
          statusLabel.textContent = `Setting KMs (${startKmVal} → ${endKmVal})...`;
          await new Promise((r) => setTimeout(r, 250));
          fillKilometers(startKmVal, endKmVal);

          statusLabel.textContent = 'Clicking Close & Continue...';
          let clicked = false;
          for (let attempt = 0; attempt < 8; attempt++) {
            await new Promise((r) => setTimeout(r, 250));
            fillKilometers(startKmVal, endKmVal);
            if (clickCloseShipmentsAndContinue()) {
              clicked = true;
              break;
            }
          }
          statusLabel.textContent = clicked
            ? 'Status: Completed! ✅'
            : 'Scanned! Click Continue';
        } else {
          statusLabel.textContent = shouldStopClosing ? 'Status: Stopped' : 'Status: Completed! ✅';
        }
      } finally {
        window._kotIsAutomatedScanningActive = false;
        isClosingRunning = false;
        startBtn.disabled = false;
        tidInput.disabled = false;
        stopBtn.disabled = true;
      }
    }

    startBtn.addEventListener('click', () => runFullClosingAutomation(true));
    stopBtn.addEventListener('click', () => {
      shouldStopClosing = true;
      statusLabel.textContent = 'Status: Stopping...';
    });

    // -------------------------------------------------------------------------
    // 7. Passive "Start Reco" Hook — ONLY runs if "📦 Auto Close" tab is active
    // -------------------------------------------------------------------------
    function waitForRecoElementsAndRun(attempts = 0) {
      if (!isAutoCloseTabActive()) return;

      const tids = extractPendingTids();
      const inputEl = catchErpScanInput();

      if (tids.length > 0 && inputEl) {
        tidInput.value = tids.join('\n');
        syncQueue();
        statusLabel.textContent = `Caught ${tids.length} TIDs`;

        if (autoCloseOnReco && isAutoCloseTabActive()) {
          runFullClosingAutomation(false);
        }
        return;
      }

      if (attempts < 20) {
        setTimeout(() => waitForRecoElementsAndRun(attempts + 1), 200);
      } else {
        statusLabel.textContent = '⚠️ Reco timeout — click 🔍 TIDs';
      }
    }

    document.addEventListener(
      'click',
      (e) => {
        if (!isAutoCloseTabActive()) return;

        const btn = e.target.closest('button, a, [role="button"]');
        if (!btn || btn.closest('#barcode-injector-root')) return;
        const label = (btn.innerText || btn.textContent || '').trim();

        if (/start\s*reco/i.test(label)) {
          statusLabel.textContent = 'Waiting for Reco...';
          setTimeout(() => waitForRecoElementsAndRun(0), 350);
        }
      },
      true
    );
  }

  // Attach reliably regardless of manifest script order
  window.addEventListener('SCANDECK_PANEL_READY', (e) => {
    if (e.detail && e.detail.shadowRoot) {
      mount(e.detail.shadowRoot);
    }
  });

  const existingHost = document.getElementById('barcode-injector-root');
  if (existingHost && existingHost.shadowRoot) {
    mount(existingHost.shadowRoot);
  }

  return {
    mount,
    extractPendingTids,
    catchErpScanInput,
    fillKilometers,
    clickCloseShipmentsAndContinue,
  };
})();