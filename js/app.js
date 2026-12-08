/**
 * Duck Race – Shake to Win
 * Application Entry Point & View Router
 */

import { createDuckSvg } from './duck-art.js';
import { getRealtimeStore } from './firebase.js';
import { HostController } from './host.js';
import { PlayerController } from './player.js';
import { normalizeRoomCode } from './room.js';

const views = {
  landing: document.getElementById('view-landing'),
  host: document.getElementById('view-host'),
  player: document.getElementById('view-player'),
};

function showView(viewName) {
  for (const [name, el] of Object.entries(views)) {
    const active = name === viewName;
    el.classList.toggle('hidden', !active);
    el.classList.toggle('view--active', active);
  }
}

function renderBrandIcons() {
  const topIcon = document.getElementById('brand-duck-icon');
  const heroMascot = document.getElementById('hero-mascot');
  if (topIcon) topIcon.innerHTML = createDuckSvg('sunny', 36);
  if (heroMascot) heroMascot.innerHTML = createDuckSvg('sunny', 124);
}

async function bootstrap() {
  renderBrandIcons();

  const badge = document.getElementById('connection-mode-badge');
  const modeNote = document.getElementById('landing-mode-note');
  const landingError = document.getElementById('landing-error');
  const createRoomBtn = document.getElementById('btn-create-room');
  const landingJoinForm = document.getElementById('landing-join-form');
  const landingRoomInput = document.getElementById('landing-room-code');
  const brandHomeBtn = document.getElementById('brand-home-btn');

  let store;
  try {
    store = await getRealtimeStore();
  } catch (err) {
    badge.textContent = 'Offline Error';
    landingError.textContent = `Could not initialize realtime store: ${err.message}`;
    landingError.classList.remove('hidden');
    return;
  }

  if (store.getMode() === 'firebase') {
    badge.textContent = '● Live (Firebase)';
    badge.className = 'mode-badge mode-badge--firebase';
  } else {
    badge.textContent = '● Local Demo Mode';
    badge.className = 'mode-badge mode-badge--local';
    modeNote.textContent =
      'Running in Local Demo Mode (multi-tab browser sync). To race across real phones over the internet, add your free Firebase config in js/config.js (see README.md).';
    modeNote.classList.remove('hidden');
  }

  const goHome = () => {
    hostCtrl.destroy();
    playerCtrl.destroyRoomSession();
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
    showView('landing');
  };

  const hostCtrl = new HostController({ store, onExit: goHome });
  const playerCtrl = new PlayerController({ store, onExit: goHome });

  brandHomeBtn.addEventListener('click', () => {
    goHome();
  });

  createRoomBtn.addEventListener('click', async () => {
    landingError.classList.add('hidden');
    createRoomBtn.disabled = true;
    createRoomBtn.textContent = 'Creating Room...';
    try {
      await hostCtrl.openNewRoom();
      showView('host');
    } catch (err) {
      landingError.textContent = err.message || 'Failed to create room.';
      landingError.classList.remove('hidden');
    } finally {
      createRoomBtn.disabled = false;
      createRoomBtn.textContent = 'Create Room';
    }
  });

  landingRoomInput.addEventListener('input', () => {
    const clean = normalizeRoomCode(landingRoomInput.value);
    if (landingRoomInput.value !== clean) landingRoomInput.value = clean;
  });

  landingJoinForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = normalizeRoomCode(landingRoomInput.value);
    showView('player');
    playerCtrl.openJoinForm(code);
  });

  // Auto-route to Player Join view if opened via QR code (?room=XXXXXX)
  const params = new URLSearchParams(window.location.search);
  const initialRoom = normalizeRoomCode(params.get('room') || '');
  if (initialRoom) {
    showView('player');
    playerCtrl.openJoinForm(initialRoom);
  } else {
    showView('landing');
  }
}

bootstrap();
