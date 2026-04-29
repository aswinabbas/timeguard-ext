// TimeGuard Background Service Worker

let activeTimers = {}; // tabId -> { startTime, sessionTime, domain }
let settings = {};

// Load settings from storage
async function loadSettings() {
  const data = await chrome.storage.sync.get(['settings']);
  settings = data.settings || getDefaultSettings();
  return settings;
}

function getDefaultSettings() {
  return {
    enabled: true,
    mode: 'all', // 'all' or 'specific'
    specificSites: [],
    browseLimit: 25,    // minutes
    breakDuration: 5,   // minutes
    warningAt: 2,       // minutes before limit
  };
}

// Check if a URL/domain should be tracked
function shouldTrack(url) {
  if (!settings.enabled) return false;
  if (!url || url.startsWith('chrome://') || url.startsWith('chrome-extension://')) return false;

  if (settings.mode === 'all') return true;

  if (settings.mode === 'specific') {
    try {
      const domain = new URL(url).hostname.replace('www.', '');
      return settings.specificSites.some(site => {
        const cleanSite = site.replace('www.', '').trim();
        return domain === cleanSite || domain.endsWith('.' + cleanSite);
      });
    } catch {
      return false;
    }
  }
  return false;
}

// Get domain from URL
function getDomain(url) {
  try {
    return new URL(url).hostname.replace('www.', '');
  } catch {
    return null;
  }
}

// Start tracking a tab
function startTracking(tabId, url) {
  const domain = getDomain(url);
  if (!domain) return;

  activeTimers[tabId] = {
    startTime: Date.now(),
    domain,
    url,
    accumulatedTime: 0
  };
}

// Get total session time (minutes)
async function getSessionTime() {
  const data = await chrome.storage.local.get(['sessionTime', 'sessionDate', 'breakActive', 'breakEndTime']);
  const today = new Date().toDateString();

  // Reset if new day
  if (data.sessionDate !== today) {
    await chrome.storage.local.set({ sessionTime: 0, sessionDate: today, breakActive: false });
    return 0;
  }

  return data.sessionTime || 0;
}

// Add time to session
async function addSessionTime(minutes) {
  const current = await getSessionTime();
  const newTime = current + minutes;
  await chrome.storage.local.set({ sessionTime: newTime });
  return newTime;
}

// Check if break is active
async function isBreakActive() {
  const data = await chrome.storage.local.get(['breakActive', 'breakEndTime']);
  if (!data.breakActive) return false;
  if (Date.now() >= data.breakEndTime) {
    // Break ended
    await chrome.storage.local.set({ breakActive: false, sessionTime: 0 });
    return false;
  }
  return true;
}

// Start break
async function startBreak() {
  await loadSettings();
  const breakDuration = (settings.breakDuration || 5) * 60 * 1000; // ms
  const breakEndTime = Date.now() + breakDuration;
  await chrome.storage.local.set({ breakActive: true, breakEndTime, sessionTime: 0 });

  // Notify all tabs to show overlay
  const tabs = await chrome.tabs.query({ url: '<all_urls>' });
  for (const tab of tabs) {
    try {
      await chrome.tabs.sendMessage(tab.id, {
        type: 'SHOW_OVERLAY',
        breakEndTime,
        breakDuration: settings.breakDuration
      });
    } catch (e) {
      // Tab might not have content script
    }
  }

  // Set alarm for break end
  chrome.alarms.create('breakEnd', { when: breakEndTime });
}

// End break
async function endBreak() {
  await chrome.storage.local.set({ breakActive: false, sessionTime: 0 });
  const tabs = await chrome.tabs.query({ url: '<all_urls>' });
  for (const tab of tabs) {
    try {
      await chrome.tabs.sendMessage(tab.id, { type: 'HIDE_OVERLAY' });
    } catch (e) {}
  }
}

// Tick function - called periodically
async function tick() {
  await loadSettings();

  // Check if break is active
  if (await isBreakActive()) {
    return; // Don't accumulate during break
  }

  // Check active tab
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (!activeTab || !activeTab.url) return;

  if (!shouldTrack(activeTab.url)) return;

  // Add 1 second worth of tracking
  const currentTime = await getSessionTime();
  const limitMinutes = settings.browseLimit || 25;
  const limitMs = limitMinutes * 60 * 1000;
  const warningMs = (limitMinutes - (settings.warningAt || 2)) * 60 * 1000;

  const newTime = currentTime + (1 / 60); // add 1 second as fraction of minute
  await chrome.storage.local.set({ sessionTime: newTime });

  // Warning notification
  if (currentTime < warningMs / 60000 && newTime >= warningMs / 60000) {
    try {
      await chrome.tabs.sendMessage(activeTab.id, {
        type: 'SHOW_WARNING',
        minutesLeft: settings.warningAt
      });
    } catch (e) {}
  }

  // Time limit reached
  if (newTime >= limitMinutes) {
    await startBreak();
  }
}

// Alarm handler
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === 'breakEnd') {
    await endBreak();
  }
  if (alarm.name === 'tick') {
    await tick();
  }
});

// Start tick alarm (every second via repeated alarm isn't ideal; use 1 minute minimum)
// We'll use a 1-minute alarm and handle fractions
chrome.alarms.create('tick', { periodInMinutes: 1/60 }); // Every second approx

// Tab events
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  const tab = await chrome.tabs.get(activeInfo.tabId);
  // Check if break is active for new tab
  const breakData = await chrome.storage.local.get(['breakActive', 'breakEndTime']);
  if (breakData.breakActive && Date.now() < breakData.breakEndTime) {
    try {
      await chrome.tabs.sendMessage(activeInfo.tabId, {
        type: 'SHOW_OVERLAY',
        breakEndTime: breakData.breakEndTime,
        breakDuration: settings.breakDuration
      });
    } catch (e) {}
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' && tab.url) {
    const breakData = await chrome.storage.local.get(['breakActive', 'breakEndTime']);
    if (breakData.breakActive && Date.now() < breakData.breakEndTime) {
      try {
        await chrome.tabs.sendMessage(tabId, {
          type: 'SHOW_OVERLAY',
          breakEndTime: breakData.breakEndTime,
          breakDuration: settings.breakDuration
        });
      } catch (e) {}
    }
  }
});

// Message handler
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'GET_STATUS') {
    (async () => {
      await loadSettings();
      const sessionTime = await getSessionTime();
      const breakActive = await isBreakActive();
      const breakData = await chrome.storage.local.get(['breakEndTime']);
      sendResponse({
        sessionTime,
        breakActive,
        breakEndTime: breakData.breakEndTime,
        settings
      });
    })();
    return true;
  }

  if (msg.type === 'SAVE_SETTINGS') {
    (async () => {
      settings = msg.settings;
      await chrome.storage.sync.set({ settings: msg.settings });
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg.type === 'RESET_SESSION') {
    (async () => {
      await chrome.storage.local.set({ sessionTime: 0, breakActive: false });
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg.type === 'FORCE_BREAK') {
    (async () => {
      await startBreak();
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg.type === 'END_BREAK') {
    (async () => {
      await endBreak();
      sendResponse({ ok: true });
    })();
    return true;
  }
});

// Init
loadSettings();
