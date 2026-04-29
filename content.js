// TimeGuard Content Script — Overlay & Countdown

(function () {
  if (window.__timeGuardInjected) return;
  window.__timeGuardInjected = true;

  let overlayEl = null;
  let countdownInterval = null;
  let warningToastEl = null;

  function createOverlay(breakEndTime, breakDurationMinutes) {
    if (overlayEl) removeOverlay();

    overlayEl = document.createElement('div');
    overlayEl.id = '__timeguard_overlay';

    const totalMs = breakDurationMinutes * 60 * 1000;

    overlayEl.innerHTML = `
      <style>
        @import url('https://fonts.googleapis.com/css2?family=DM+Mono:wght@300;400;500&family=Syne:wght@300;400;700&display=swap');

        #__timeguard_overlay {
          position: fixed !important;
          inset: 0 !important;
          z-index: 2147483647 !important;
          background: rgba(10, 10, 12, 0.92) !important;
          backdrop-filter: blur(12px) saturate(0.3) !important;
          display: flex !important;
          flex-direction: column !important;
          align-items: center !important;
          justify-content: center !important;
          font-family: 'Syne', sans-serif !important;
          pointer-events: all !important;
          animation: __tg_fadeIn 0.6s cubic-bezier(0.16, 1, 0.3, 1) !important;
        }

        @keyframes __tg_fadeIn {
          from { opacity: 0; transform: scale(1.02); }
          to { opacity: 1; transform: scale(1); }
        }

        @keyframes __tg_pulse {
          0%, 100% { opacity: 0.4; transform: scale(1); }
          50% { opacity: 0.9; transform: scale(1.03); }
        }

        @keyframes __tg_rotate {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }

        @keyframes __tg_dash {
          to { stroke-dashoffset: 0; }
        }

        @keyframes __tg_float {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-8px); }
        }

        #__timeguard_overlay .__tg_wrap {
          display: flex !important;
          flex-direction: column !important;
          align-items: center !important;
          gap: 32px !important;
          user-select: none !important;
        }

        #__timeguard_overlay .__tg_label_top {
          font-family: 'DM Mono', monospace !important;
          font-size: 11px !important;
          letter-spacing: 4px !important;
          text-transform: uppercase !important;
          color: rgba(180, 170, 160, 0.5) !important;
          font-weight: 300 !important;
        }

        #__timeguard_overlay .__tg_ring_wrap {
          position: relative !important;
          width: 220px !important;
          height: 220px !important;
          animation: __tg_float 3s ease-in-out infinite !important;
        }

        #__timeguard_overlay .__tg_svg {
          position: absolute !important;
          inset: 0 !important;
          width: 100% !important;
          height: 100% !important;
        }

        #__timeguard_overlay .__tg_ring_bg {
          fill: none !important;
          stroke: rgba(255,255,255,0.04) !important;
          stroke-width: 3 !important;
        }

        #__timeguard_overlay .__tg_ring_prog {
          fill: none !important;
          stroke: rgba(200, 185, 165, 0.7) !important;
          stroke-width: 2.5 !important;
          stroke-linecap: round !important;
          transform-origin: center !important;
          transform: rotate(-90deg) !important;
          transition: stroke-dashoffset 0.9s cubic-bezier(0.4, 0, 0.2, 1) !important;
        }

        #__timeguard_overlay .__tg_inner {
          position: absolute !important;
          inset: 0 !important;
          display: flex !important;
          flex-direction: column !important;
          align-items: center !important;
          justify-content: center !important;
          gap: 6px !important;
        }

        #__timeguard_overlay .__tg_time {
          font-family: 'DM Mono', monospace !important;
          font-size: 52px !important;
          font-weight: 300 !important;
          color: rgba(235, 225, 210, 0.95) !important;
          letter-spacing: -2px !important;
          line-height: 1 !important;
        }

        #__timeguard_overlay .__tg_time_label {
          font-family: 'DM Mono', monospace !important;
          font-size: 9px !important;
          letter-spacing: 3px !important;
          text-transform: uppercase !important;
          color: rgba(180, 170, 155, 0.4) !important;
          font-weight: 400 !important;
        }

        #__timeguard_overlay .__tg_message {
          font-size: 15px !important;
          font-weight: 300 !important;
          color: rgba(200, 190, 175, 0.6) !important;
          letter-spacing: 1px !important;
          text-align: center !important;
          max-width: 280px !important;
          line-height: 1.6 !important;
        }

        #__timeguard_overlay .__tg_dots {
          display: flex !important;
          gap: 8px !important;
          margin-top: 8px !important;
        }

        #__timeguard_overlay .__tg_dot {
          width: 4px !important;
          height: 4px !important;
          border-radius: 50% !important;
          background: rgba(200, 185, 165, 0.3) !important;
          animation: __tg_pulse 1.8s ease-in-out infinite !important;
        }

        #__timeguard_overlay .__tg_dot:nth-child(2) {
          animation-delay: 0.3s !important;
        }
        #__timeguard_overlay .__tg_dot:nth-child(3) {
          animation-delay: 0.6s !important;
        }

        #__timeguard_overlay .__tg_skip {
          margin-top: 16px !important;
          font-family: 'DM Mono', monospace !important;
          font-size: 10px !important;
          letter-spacing: 3px !important;
          text-transform: uppercase !important;
          color: rgba(160, 150, 135, 0.25) !important;
          cursor: pointer !important;
          border: 1px solid rgba(160, 150, 135, 0.1) !important;
          padding: 8px 20px !important;
          border-radius: 2px !important;
          background: none !important;
          transition: all 0.3s ease !important;
          font-weight: 400 !important;
        }

        #__timeguard_overlay .__tg_skip:hover {
          color: rgba(200, 185, 165, 0.6) !important;
          border-color: rgba(200, 185, 165, 0.2) !important;
        }
      </style>

      <div class="__tg_wrap">
        <div class="__tg_label_top">— istirahat sejenak —</div>

        <div class="__tg_ring_wrap">
          <svg class="__tg_svg" viewBox="0 0 220 220">
            <circle class="__tg_ring_bg" cx="110" cy="110" r="100"/>
            <circle class="__tg_ring_prog" id="__tg_prog_circle" cx="110" cy="110" r="100"/>
          </svg>
          <div class="__tg_inner">
            <div class="__tg_time" id="__tg_countdown">--:--</div>
            <div class="__tg_time_label">waktu tersisa</div>
          </div>
        </div>

        <div class="__tg_message">
          Saatnya istirahat dari layar.<br/>Regangkan tubuh, hirup nafas dalam.
        </div>

        <div class="__tg_dots">
          <div class="__tg_dot"></div>
          <div class="__tg_dot"></div>
          <div class="__tg_dot"></div>
        </div>

        <button class="__tg_skip" id="__tg_skip_btn">Lewati istirahat</button>
      </div>
    `;

    document.body.appendChild(overlayEl);

    // Setup circle progress
    const circle = document.getElementById('__tg_prog_circle');
    const circumference = 2 * Math.PI * 100;
    circle.style.strokeDasharray = circumference;
    circle.style.strokeDashoffset = circumference;

    // Skip button
    document.getElementById('__tg_skip_btn').addEventListener('click', () => {
      chrome.runtime.sendMessage({ type: 'END_BREAK' });
      removeOverlay();
    });

    // Start countdown
    startCountdown(breakEndTime, totalMs, circumference, circle);
  }

  function startCountdown(endTime, totalMs, circumference, circle) {
    function update() {
      const remaining = endTime - Date.now();
      if (remaining <= 0) {
        removeOverlay();
        return;
      }

      const minutes = Math.floor(remaining / 60000);
      const seconds = Math.floor((remaining % 60000) / 1000);
      const display = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

      const countdownEl = document.getElementById('__tg_countdown');
      if (countdownEl) countdownEl.textContent = display;

      // Progress ring — fills from 0 to full as time decreases
      const progress = 1 - (remaining / totalMs);
      const offset = circumference * (1 - progress);
      if (circle) circle.style.strokeDashoffset = offset;
    }

    update();
    countdownInterval = setInterval(update, 500);
  }

  function removeOverlay() {
    if (countdownInterval) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
    if (overlayEl && overlayEl.parentNode) {
      overlayEl.remove();
      overlayEl = null;
    }
  }

  function showWarningToast(minutesLeft) {
    if (warningToastEl) warningToastEl.remove();

    warningToastEl = document.createElement('div');
    warningToastEl.id = '__timeguard_warning';
    warningToastEl.innerHTML = `
      <style>
        #__timeguard_warning {
          position: fixed !important;
          top: 20px !important;
          right: 20px !important;
          z-index: 2147483646 !important;
          background: rgba(14, 13, 13, 0.95) !important;
          border: 1px solid rgba(200, 185, 165, 0.2) !important;
          border-radius: 4px !important;
          padding: 14px 20px !important;
          font-family: 'DM Mono', monospace !important;
          color: rgba(200, 185, 165, 0.8) !important;
          font-size: 12px !important;
          letter-spacing: 1.5px !important;
          backdrop-filter: blur(8px) !important;
          animation: __tg_slideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1) !important;
          box-shadow: 0 8px 32px rgba(0,0,0,0.4) !important;
        }
        @keyframes __tg_slideIn {
          from { opacity: 0; transform: translateX(20px); }
          to { opacity: 1; transform: translateX(0); }
        }
        #__timeguard_warning span {
          color: rgba(235, 215, 185, 0.95) !important;
          font-weight: 500 !important;
        }
      </style>
      ⏱ Sisa <span>${minutesLeft} menit</span> sebelum istirahat
    `;

    document.body.appendChild(warningToastEl);
    setTimeout(() => {
      if (warningToastEl) warningToastEl.remove();
    }, 5000);
  }

  // Listen to messages from background
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg.type === 'SHOW_OVERLAY') {
      createOverlay(msg.breakEndTime, msg.breakDuration);
    }
    if (msg.type === 'HIDE_OVERLAY') {
      removeOverlay();
    }
    if (msg.type === 'SHOW_WARNING') {
      showWarningToast(msg.minutesLeft);
    }
  });

  // Check on load if break is active
  chrome.runtime.sendMessage({ type: 'GET_STATUS' }, (res) => {
    if (res && res.breakActive && res.breakEndTime) {
      createOverlay(res.breakEndTime, res.settings?.breakDuration || 5);
    }
  });

})();
