// Gym check-in camera. It shows the live camera inside the app and has no way
// to pick a file, so a check-in photo can only be taken there and then.
// The date and time are burned into the photo.
//
// takePhoto({ title, caption }) → Promise<string | undefined>: a JPEG data URL, or
// undefined when cancelled. `caption` may be a function, read at the moment of the shot.

const MAX_EDGE = 1280;
const QUALITY = 0.8;
const FACING_KEY = 'ft.camera.facing';

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function takePhoto({ title = 'Gym check-in', caption = '', accent = '#8fb3ff' } = {}) {
  return new Promise((resolve) => {
    let stream = null;
    let facing = localStorage.getItem(FACING_KEY) === 'user' ? 'user' : 'environment';
    let shot = null;

    const root = document.createElement('div');
    root.className = 'cam';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', title);
    root.innerHTML = `
      <div class="cam-top">
        <button type="button" class="cam-close" data-cam="cancel">Cancel</button>
        <h3>${esc(title)}</h3>
        <span></span>
      </div>
      <div class="cam-stage">
        <video playsinline muted autoplay></video>
        <img alt="Check-in photo" hidden>
        <p class="cam-msg" hidden></p>
      </div>
      <div class="cam-bar cam-live">
        <span></span>
        <button type="button" class="shutter" data-cam="shoot" aria-label="Take photo"></button>
        <button type="button" class="cam-flip" data-cam="flip" aria-label="Switch camera">
          <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.5 13a2.5 2.5 0 0 1 4.6-1.4M14.5 13a2.5 2.5 0 0 1-4.6 1.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
        </button>
      </div>
      <div class="cam-bar cam-review" hidden>
        <button type="button" class="cam-btn" data-cam="retake">Retake</button>
        <button type="button" class="cam-btn primary" data-cam="use">Use photo</button>
      </div>`;
    document.body.append(root);
    document.body.style.overflow = 'hidden';

    const video = root.querySelector('video');
    const img = root.querySelector('img');
    const msg = root.querySelector('.cam-msg');
    const live = root.querySelector('.cam-live');
    const review = root.querySelector('.cam-review');
    const shutter = root.querySelector('.shutter');

    const stop = () => {
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    };
    const showError = (text) => {
      msg.textContent = text;
      msg.hidden = false;
      video.hidden = true;
      shutter.disabled = true;
    };

    async function start() {
      stop();
      shutter.disabled = true;
      if (!navigator.mediaDevices?.getUserMedia) {
        showError('This browser cannot open the camera. Open the app in Safari or Chrome on your phone.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1920 } },
          audio: false,
        });
        video.srcObject = stream;
        video.classList.toggle('mirror', facing === 'user');
        video.hidden = false;
        msg.hidden = true;
        await video.play().catch(() => {});
        shutter.disabled = false;
      } catch (err) {
        console.error(err);
        showError(
          err.name === 'NotAllowedError'
            ? 'Camera access is blocked. Allow the camera for this site in your browser settings, then try again.'
            : `Couldn't open the camera: ${err.message}`
        );
      }
    }

    function capture() {
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (!w || !h) return;
      const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
      const cw = Math.round(w * scale);
      const ch = Math.round(h * scale);
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (facing === 'user') {
        // Keep the photo the way the person saw it in the preview.
        ctx.translate(cw, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(video, 0, 0, cw, ch);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      stamp(ctx, cw, ch, typeof caption === 'function' ? caption() : caption, accent);
      return canvas.toDataURL('image/jpeg', QUALITY);
    }

    function close(result) {
      stop();
      root.remove();
      document.body.style.overflow = '';
      document.removeEventListener('keydown', onKey);
      resolve(result);
    }
    const onKey = (e) => {
      if (e.key === 'Escape') close(undefined);
    };
    document.addEventListener('keydown', onKey);

    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cam]');
      if (!b) return;
      switch (b.dataset.cam) {
        case 'cancel':
          close(undefined);
          break;
        case 'flip':
          facing = facing === 'user' ? 'environment' : 'user';
          localStorage.setItem(FACING_KEY, facing);
          start();
          break;
        case 'shoot':
          shot = capture();
          if (!shot) return;
          stop();
          img.src = shot;
          img.hidden = false;
          video.hidden = true;
          live.hidden = true;
          review.hidden = false;
          break;
        case 'retake':
          shot = null;
          img.hidden = true;
          review.hidden = true;
          live.hidden = false;
          start();
          break;
        case 'use':
          close(shot);
          break;
      }
    });

    start();
  });
}

// Date, time and caption in the bottom corner, over a dark fade so they read on any photo.
function stamp(ctx, w, h, caption, accent) {
  const now = new Date();
  const date = now.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const time = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const u = Math.max(w, h) / 100;
  const pad = 3.2 * u;

  const fade = ctx.createLinearGradient(0, h - 22 * u, 0, h);
  fade.addColorStop(0, 'rgba(15,18,22,0)');
  fade.addColorStop(1, 'rgba(15,18,22,0.78)');
  ctx.fillStyle = fade;
  ctx.fillRect(0, h - 22 * u, w, 22 * u);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#f4f4f2';
  ctx.font = `italic 800 ${6.4 * u}px "Barlow Condensed", "Arial Narrow", sans-serif`;
  ctx.fillText(time, pad, h - pad - (caption ? 4.6 * u : 0));
  const tw = ctx.measureText(time).width;
  ctx.font = `600 ${2.6 * u}px Barlow, system-ui, sans-serif`;
  ctx.fillText(date, pad + tw + 1.8 * u, h - pad - (caption ? 4.6 * u : 0));
  if (caption) {
    ctx.fillStyle = accent;
    ctx.font = `600 ${2.6 * u}px Barlow, system-ui, sans-serif`;
    ctx.fillText(caption, pad, h - pad);
  }
}
