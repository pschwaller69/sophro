(() => {
  'use strict';

  // --- Service worker (application installable) ---
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
  }

  // --- Bouton « Installer l'app » ---
  const installBtn = document.getElementById('install-btn');
  let deferredPrompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (installBtn) installBtn.hidden = false;
  });
  installBtn?.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
    installBtn.hidden = true;
  });
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /android/i.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  // Navigateurs intégrés aux applis (Facebook, Instagram, Messenger…) : l'installation y est impossible,
  // on explique comment rouvrir la page dans Chrome ou Safari.
  const ua = navigator.userAgent;
  const inApp = /FBAN|FBAV|FB_IAB|FBIOS|FB4A|Instagram|Messenger|LinkedInApp|Snapchat|TikTok|musical_ly|Bytedance|Pinterest|\bLine\//i.test(ua);

  // --- « Recevoir l'instant chaque jour » : guide d'installation pas à pas ---
  const guide = document.getElementById('install-guide');
  const cta = document.getElementById('daily-cta');
  const platform = inApp ? 'inapp' : isIOS ? 'ios' : isAndroid ? 'android' : 'desktop';
  if (guide && !standalone) {
    guide.querySelectorAll('[data-guide]').forEach((el) => { el.hidden = el.dataset.guide !== platform; });
    if (cta) cta.hidden = false;
    document.getElementById('daily-cta-btn')?.addEventListener('click', () => guide.showModal());
  }
  const inappHint = document.getElementById('inapp-hint');
  if (inappHint && inApp && !standalone) {
    const appName = /Instagram/i.test(ua) ? 'Instagram' : /Messenger/i.test(ua) ? 'Messenger'
      : /FBAN|FBAV|FB_IAB|FBIOS|FB4A/.test(ua) ? 'Facebook' : 'cette application';
    const browser = isIOS ? 'Safari' : 'Chrome';
    inappHint.querySelectorAll('[data-inapp-app]').forEach((el) => { el.textContent = appName; });
    inappHint.querySelectorAll('[data-inapp-browser]').forEach((el) => { el.textContent = browser; });
    const steps = inappHint.querySelector(`[data-inapp-os="${isIOS ? 'ios' : 'android'}"]`);
    if (steps) steps.hidden = false;
    // La page rouverte dans le navigateur affiche directement la suite du guide (?guide=1).
    const target = new URL(location.href);
    target.searchParams.set('guide', '1');
    const url = target.href;
    // Bouton direct : Android sait ouvrir Chrome, iOS récent sait ouvrir Safari (sinon les étapes restent là).
    const open = document.getElementById('inapp-open');
    if (open && isAndroid) {
      open.href = 'intent://' + url.replace(/^https?:\/\//, '') + '#Intent;scheme=' + location.protocol.replace(':', '') + ';package=com.android.chrome;end';
      open.hidden = false;
    } else if (open && isIOS) {
      open.href = url.replace(/^https?:/, 'x-safari-https:');
      open.textContent = 'Ouvrir dans Safari';
      open.hidden = false;
    }
    document.getElementById('inapp-copy')?.addEventListener('click', async () => {
      const ok = await copyText(url);
      const done = document.getElementById('inapp-copied');
      if (done) { done.hidden = false; if (!ok) done.textContent = 'Copiez ce lien : ' + url; }
    });
  }
  // Arrivée depuis le navigateur de Facebook (?guide=1) : on reprend le guide là où il en était.
  if (guide && !standalone && !inApp && new URLSearchParams(location.search).has('guide')) {
    window.addEventListener('load', () => { if (!guide.open) guide.showModal(); });
  }
  // Android : vrai bouton « Installer » quand Chrome le permet.
  const guideInstall = document.getElementById('guide-install');
  window.addEventListener('beforeinstallprompt', () => {
    if (!guideInstall) return;
    guideInstall.hidden = false;
    document.getElementById('guide-install-manual').hidden = true;
  });
  guideInstall?.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    deferredPrompt = null;
    if (installBtn) installBtn.hidden = true;
    if (choice.outcome === 'accepted') markInstalled();
  });
  function markInstalled() {
    if (guideInstall) guideInstall.hidden = true;
    const manual = document.getElementById('guide-install-manual');
    if (manual) manual.hidden = true;
    const done = document.getElementById('guide-installed');
    if (done) done.hidden = false;
  }
  window.addEventListener('appinstalled', markInstalled);

  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) {
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0';
      document.body.appendChild(t); t.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { /* rien */ }
      t.remove();
      return ok;
    }
  }

  // --- Mesure d'audience anonyme : « combien de personnes ont vu l'instant » ---
  // Un numéro au hasard propre à l'appareil, gardé sur le téléphone, jamais partagé avec un autre site.
  const viewed = document.querySelector('main[data-view]');
  if (viewed) {
    let vid = '';
    try {
      vid = localStorage.getItem('sophro-vid') || '';
      if (!vid) { vid = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()); localStorage.setItem('sophro-vid', vid); }
    } catch (e) { /* navigation privée : non compté */ }
    const src = new URLSearchParams(location.search).get('source');
    const body = JSON.stringify({
      p: Number(viewed.dataset.view), kind: viewed.dataset.viewKind, v: vid,
      source: src === 'notification' ? 'notification' : (standalone || src === 'pwa' ? 'app' : 'web'),
    });
    if (vid) fetch('/api/hit.php', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true }).catch(() => {});
  }

  // --- Pastille sur l'icône : on l'enlève dès que l'app est ouverte ---
  const clearBadge = () => {
    if ('clearAppBadge' in navigator) navigator.clearAppBadge().catch(() => {});
    navigator.serviceWorker?.ready.then((reg) => reg.getNotifications?.().then((ns) => ns.forEach((n) => n.close()))).catch(() => {});
  };
  clearBadge();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) clearBadge(); });

  // --- Notification quotidienne ---
  const notify = document.getElementById('notify');
  const vapid = document.querySelector('meta[name=vapid-key]')?.content;
  const show = (id) => ['notify-on', 'notify-state', 'notify-ios', 'notify-denied'].forEach((x) => {
    const el = document.getElementById(x); if (el) el.hidden = x !== id;
  });
  const keyBytes = (b64) => {
    const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4));
    return Uint8Array.from(s, (ch) => ch.charCodeAt(0));
  };
  const api = (body) => fetch('/api/subscribe.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  async function initNotify() {
    if (!vapid) guideNotify('none');
    if (!notify || !vapid) return;
    const pushOk = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!pushOk || !vapid) { guideNotify('none'); }
    if (!pushOk) {
      if (isIOS && !standalone && !inApp && !guide) { notify.hidden = false; show('notify-ios'); }
      return;
    }
    notify.hidden = false;
    if (Notification.permission === 'denied') { guideNotify('denied'); return show('notify-denied'); }
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { api({ endpoint: sub.endpoint }); show('notify-state'); guideNotify('done'); } else { show('notify-on'); guideNotify('on'); }
  }

  // Boutons de rappel du guide : même état que le bouton principal
  const guideNotify = (state) => document.querySelectorAll('[data-notify-on]').forEach((b) => {
    const li = b.parentElement;
    li.hidden = state === 'none';
    b.hidden = state !== 'on';
    li.querySelector('[data-notify-done]')?.toggleAttribute('hidden', state !== 'done');
    li.querySelector('[data-notify-blocked]')?.toggleAttribute('hidden', state !== 'denied');
  });

  async function enableNotify() {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { guideNotify(perm === 'denied' ? 'denied' : 'on'); return show(perm === 'denied' ? 'notify-denied' : 'notify-on'); }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapid) });
      const res = await api({ endpoint: sub.endpoint });
      if (!res.ok) throw new Error('serveur');
      show('notify-state');
      guideNotify('done');
    } catch (e) {
      alert("Impossible d'activer les notifications sur cet appareil.");
    }
  }
  document.getElementById('notify-on')?.addEventListener('click', enableNotify);
  document.querySelectorAll('[data-notify-on]').forEach((b) => b.addEventListener('click', enableNotify));
  document.getElementById('notify-off')?.addEventListener('click', async () => {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { await api({ action: 'unsubscribe', endpoint: sub.endpoint }); await sub.unsubscribe(); }
    show('notify-on');
  });
  initNotify().catch(() => {});

  // --- Partage ---
  // On prépare l'image à l'avance : Safari exige que navigator.share() soit appelé tout de suite après le clic.
  const files = new Map();
  document.querySelectorAll('[data-share][data-image]').forEach(async (btn) => {
    try {
      const res = await fetch(btn.dataset.image);
      const blob = await res.blob();
      const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
      files.set(btn, new File([blob], 'sophro-du-jour.' + ext, { type: blob.type }));
    } catch (e) { /* tant pis : on partagera le lien seul */ }
  });

  const dialog = document.getElementById('share-dialog');

  // Petit message temporaire en bas de l'écran
  function toast(msg) {
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast.t);
    toast.t = setTimeout(() => el.classList.remove('show'), 8000);
  }

  function openShareMenu({ url, title, text }) {
    const u = encodeURIComponent(url);
    const t = encodeURIComponent(text || title);
    const links = {
      whatsapp: `https://wa.me/?text=${encodeURIComponent((text || title) + '\n' + url)}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
      messenger: `fb-messenger://share/?link=${u}`,
      x: `https://twitter.com/intent/tweet?text=${t}&url=${u}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`,
      email: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent((text ? text + '\n\n' : '') + url)}`,
    };
    dialog.querySelectorAll('a[data-net]').forEach((a) => { a.href = links[a.dataset.net]; });
    const copy = dialog.querySelector('[data-net=copy]');
    copy.textContent = 'Copier le lien';
    copy.onclick = async () => {
      try { await navigator.clipboard.writeText(url); copy.textContent = 'Lien copié ✔'; }
      catch (e) { prompt('Copiez ce lien :', url); }
    };
    dialog.showModal();
  }

  document.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-share]');
    if (!btn) return;
    const data = { url: btn.dataset.url, title: btn.dataset.title, text: btn.dataset.text };
    if (navigator.share) {
      try {
        const file = files.get(btn);
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          const full = (data.text ? data.text + '\n' : '') + data.url;
          // Instagram ne garde que l'image : on met le texte dans le presse-papiers pour le coller en légende.
          // (pas d'await : Safari exige que navigator.share() suive immédiatement le clic)
          navigator.clipboard?.writeText(full).then(() => toast('Texte copié : si l’appli ne l’a pas repris (Instagram…), collez-le dans la légende.')).catch(() => {});
          await navigator.share({ files: [file], title: data.title, text: full });
        } else {
          await navigator.share(data);
        }
        return;
      } catch (e) {
        if (e.name === 'AbortError') return; // partage annulé par l'utilisateur
      }
    }
    openShareMenu(data);
  });

  // --- Offrir à un proche : lien d'invitation vers l'application ---
  const qr = document.getElementById('qr-dialog');
  const giftBtn = document.getElementById('gift-btn');
  document.getElementById('share-app')?.addEventListener('click', () => qr?.showModal());
  async function gift() {
    if (!giftBtn) return;
    const d = giftBtn.dataset;
    if (navigator.share) {
      try { await navigator.share({ title: d.title, text: d.text, url: d.url }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    // Pas de partage natif (ordinateur…) : on copie le message avec le lien.
    if (await copyText(d.text + '\n' + d.url)) {
      toast('Message copié avec le lien : collez-le dans un SMS, WhatsApp ou un e-mail.');
    } else {
      qr?.close();
      openShareMenu({ url: d.url, title: d.title, text: d.text });
    }
  }
  giftBtn?.addEventListener('click', gift);
  qr?.querySelector('[data-gift]')?.addEventListener('click', () => { qr.close(); gift(); });

  // --- Admin : enregistreur audio (micro du téléphone) ---
  function initRecorder(form) {
    const box = document.getElementById('recorder');
    const input = form.querySelector('input[name=audio]');
    if (!box || !input || !window.MediaRecorder || !navigator.mediaDevices?.getUserMedia || !window.DataTransfer) return;
    box.hidden = false;
    const $ = (sel) => box.querySelector(sel);
    const btn = (name) => box.querySelector(`[data-rec=${name}]`);
    // MP4/AAC d'abord : lisible partout (Android, iPhone, ordinateurs)
    const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
      .find((t) => MediaRecorder.isTypeSupported(t)) || '';
    let rec = null, stream = null, chunks = [], seconds = 0, timer = null, wakeLock = null;

    const show = (state) => {
      btn('start').hidden = state !== 'idle';
      btn('pause').hidden = state !== 'rec';
      btn('resume').hidden = state !== 'paused';
      btn('stop').hidden = state !== 'rec' && state !== 'paused';
      $('.rec-time').hidden = state === 'idle';
      $('.rec-time').classList.toggle('live', state === 'rec');
    };
    const tick = () => { $('.rec-time').textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'); };
    const error = (msg) => { const e = $('.rec-error'); e.textContent = msg; e.hidden = !msg; };

    btn('start').addEventListener('click', async () => {
      error('');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
      } catch (e) {
        return error("Impossible d'accéder au micro. Autorisez le micro pour ce site dans les réglages du navigateur.");
      }
      chunks = [];
      rec = new MediaRecorder(stream, type ? { mimeType: type, audioBitsPerSecond: 96000 } : undefined);
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(timer);
        wakeLock?.release().catch(() => {});
        const mime = (rec.mimeType || type || 'audio/webm').split(';')[0];
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(chunks, { type: mime });
        const file = new File([blob], `seance-${new Date().toISOString().slice(0, 10)}.${ext}`, { type: mime });
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;               // envoyé avec le formulaire, comme un fichier choisi
        const audio = $('.rec-result audio');
        audio.src = URL.createObjectURL(blob);
        $('.rec-result').hidden = false;
        show('idle');
        btn('start').hidden = true;
      };
      rec.start(1000);
      seconds = 0; tick();
      timer = setInterval(() => { if (rec.state === 'recording') { seconds++; tick(); } }, 1000);
      try { wakeLock = await navigator.wakeLock?.request('screen'); } catch (e) { /* l'écran pourra se mettre en veille */ }
      $('.rec-result').hidden = true;
      show('rec');
    });
    btn('pause').addEventListener('click', () => { rec.pause(); show('paused'); });
    btn('resume').addEventListener('click', () => { rec.resume(); show('rec'); });
    btn('stop').addEventListener('click', () => rec.stop());
    btn('restart').addEventListener('click', () => {
      input.value = '';
      $('.rec-result').hidden = true;
      show('idle');
    });
    show('idle');
  }

  // --- Admin : options selon le mode de publication ---
  const form = document.getElementById('edit-form');
  if (form) {
    const sync = () => {
      const mode = form.querySelector('input[name=mode]:checked')?.value;
      form.querySelectorAll('.mode-opts').forEach((el) => { el.hidden = el.dataset.for !== mode; });
    };
    form.addEventListener('change', sync);
    sync();
    form.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => {
      const [s, e] = b.dataset.preset.split(',');
      const set = (p, md) => {
        const [m, d] = md.split('-').map(Number);
        form.querySelector(`[name=${p}_m]`).value = m;
        form.querySelector(`[name=${p}_d]`).value = d;
      };
      set('ys', s); set('ye', e);
    }));
    initRecorder(form);
    form.addEventListener('submit', () => {
      const btn = form.querySelector('button[type=submit]');
      btn.disabled = true;
      btn.textContent = 'Envoi en cours…';
    });
  }
})();
