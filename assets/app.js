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
  const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const hint = document.getElementById('ios-hint');
  if (hint && isIOS && !standalone) hint.hidden = false;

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
    if (!notify || !vapid) return;
    const pushOk = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    if (!pushOk) {
      if (isIOS && !standalone) { notify.hidden = false; show('notify-ios'); }
      return;
    }
    notify.hidden = false;
    if (Notification.permission === 'denied') return show('notify-denied');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) { api({ endpoint: sub.endpoint }); show('notify-state'); } else show('notify-on');
  }

  document.getElementById('notify-on')?.addEventListener('click', async () => {
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return show(perm === 'denied' ? 'notify-denied' : 'notify-on');
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapid) });
      const res = await api({ endpoint: sub.endpoint });
      if (!res.ok) throw new Error('serveur');
      show('notify-state');
    } catch (e) {
      alert("Impossible d'activer les notifications sur cet appareil.");
    }
  });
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
          await navigator.share({ files: [file], title: data.title, text: (data.text ? data.text + '\n' : '') + data.url });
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

  // --- Vidéo de l'instant (photo + audio → MP4 fabriqué sur le téléphone) ---
  const vdlg = document.getElementById('video-dialog');
  let videoBusy = false, videoFile = null, videoUrl = null;
  document.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('[data-video]');
    if (!btn || !vdlg || videoBusy) return;
    const $ = (s) => vdlg.querySelector(s);
    const bar = $('progress'), msg = $('.video-msg'), err = $('.video-error');
    $('.video-progress').hidden = false; $('.video-ready').hidden = true; err.hidden = true;
    bar.value = 0; msg.textContent = 'Préparation…';
    if (videoUrl) { URL.revokeObjectURL(videoUrl); videoUrl = null; }
    $('video').removeAttribute('src');
    vdlg.showModal();
    videoBusy = true;
    let wake = null;
    try { wake = await navigator.wakeLock?.request('screen'); } catch (e) { /* l'écran pourra se mettre en veille */ }
    try {
      if (!window.SophroVideo) {
        await new Promise((ok, ko) => {
          const sc = document.createElement('script');
          sc.src = vdlg.dataset.src; sc.onload = ok; sc.onerror = ko;
          document.head.appendChild(sc);
        });
      }
      const d = btn.dataset;
      videoFile = await window.SophroVideo.make({
        image: d.image, audio: d.audio, title: d.title, text: d.text, slug: d.id,
        site: vdlg.dataset.site, tagline: vdlg.dataset.tagline, host: vdlg.dataset.host,
        onProgress: (p, m) => { bar.value = Math.round(p * 100); if (m) msg.textContent = m + (p > 0 && p < 1 ? ` ${Math.round(p * 100)} %` : ''); },
      });
      videoUrl = URL.createObjectURL(videoFile);
      $('video').src = videoUrl;
      const dl = $('[data-video-download]');
      dl.href = videoUrl; dl.download = videoFile.name;
      const mo = videoFile.size / 1048576;
      $('.video-info').textContent = `Format ${videoFile.name.split('.').pop().toUpperCase()}, ${mo < 1 ? '< 1' : mo.toFixed(mo < 10 ? 1 : 0).replace('.', ',')} Mo`;
      const canShare = navigator.canShare && navigator.canShare({ files: [videoFile] });
      $('[data-video-share]').hidden = !canShare;
      $('.video-hint').hidden = !(canShare && isIOS);
      $('.video-progress').hidden = true; $('.video-ready').hidden = false;
    } catch (e) {
      console.error(e);
      $('.video-progress').hidden = true;
      err.textContent = 'Ce navigateur n’a pas réussi à fabriquer la vidéo. Essayez avec Chrome (Android, ordinateur) ou Safari à jour (iPhone).';
      err.hidden = false;
    } finally {
      videoBusy = false;
      wake?.release().catch(() => {});
    }
  });
  vdlg?.querySelector('[data-video-share]')?.addEventListener('click', async () => {
    if (!videoFile) return;
    try { await navigator.share({ files: [videoFile] }); } catch (e) { /* partage annulé */ }
  });
  vdlg?.addEventListener('close', () => { vdlg.querySelector('video')?.pause(); });

  // --- Partager l'application (QR code) ---
  const qr = document.getElementById('qr-dialog');
  document.getElementById('share-app')?.addEventListener('click', () => qr?.showModal());
  qr?.querySelector('[data-share-app]')?.addEventListener('click', async (ev) => {
    const d = ev.currentTarget.dataset;
    const data = { url: d.url, title: d.title, text: d.text };
    if (navigator.share) {
      try { await navigator.share(data); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    qr.close();
    openShareMenu(data);
  });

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
    initUpload(form);
  }

  // --- Admin : envoi de l'instant (photo réduite dans le navigateur, progression, erreurs claires) ---
  function initUpload(form) {
    const btn = form.querySelector('button[type=submit]');
    const label = btn.textContent;
    const imgInput = form.querySelector('input[name=image]');
    const status = document.createElement('p');
    status.className = 'small upload-status';
    status.setAttribute('role', 'status');
    btn.parentNode.after(status);
    const reset = () => { btn.disabled = false; btn.textContent = label; };
    const fail = (msg) => {
      reset();
      status.className = 'alert error upload-status';
      status.textContent = msg;
      status.scrollIntoView({ block: 'center', behavior: 'smooth' });
    };
    // Retour arrière du navigateur : le bouton ne doit pas rester bloqué sur « Envoi en cours… »
    window.addEventListener('pageshow', reset);

    // Photo de téléphone (souvent 3 à 15 Mo) → JPEG de 1600 px max (quelques centaines de Ko), remise à l'endroit.
    const shrink = async (file) => {
      if (!file || !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type) || !window.createImageBitmap) return file;
      let bmp;
      try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { return file; }
      const max = 1600;
      const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
      if (r === 1 && file.size < 1.5e6) { bmp.close?.(); return file; }
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bmp.width * r);
      canvas.height = Math.round(bmp.height * r);
      const ctx = canvas.getContext('2d');
      const png = file.type === 'image/png';
      if (!png) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close?.();
      const type = png ? 'image/webp' : 'image/jpeg';
      const blob = await new Promise((res) => canvas.toBlob(res, type, 0.85));
      if (!blob || blob.type !== type || blob.size >= file.size) return file;
      return new File([blob], file.name.replace(/\.\w+$/, '') + (png ? '.webp' : '.jpg'), { type });
    };

    form.addEventListener('submit', async (ev) => {
      if (!window.FormData || !window.XMLHttpRequest) {   // très vieux navigateur : envoi classique
        btn.disabled = true; btn.textContent = 'Envoi en cours…';
        return;
      }
      ev.preventDefault();
      if (btn.disabled) return;
      btn.disabled = true;
      status.className = 'small upload-status';
      status.textContent = '';
      const data = new FormData(form);
      const original = imgInput?.files[0];
      const audio = form.querySelector('input[name=audio]')?.files[0];
      if (audio && audio.size > 64 * 1024 * 1024) {
        return fail(`Le fichier audio est trop lourd (${Math.round(audio.size / 1048576)} Mo, 64 Mo maximum). Exportez-le en MP3 ou M4A plus léger, ou enregistrez directement avec le bouton « Enregistrer » du micro.`);
      }
      if (original) {
        btn.textContent = 'Préparation de l’image…';
        try {
          const small = await shrink(original);
          if (small !== original) data.set('image', small, small.name);
        } catch (e) { /* on envoie la photo d'origine */ }
      }
      const expired = 'Votre connexion à l’administration a expiré. Ouvrez l’administration dans un autre onglet pour vous reconnecter, puis revenez ici et cliquez à nouveau sur « Enregistrer » : rien n’est perdu.';
      // Jeton de sécurité périmé (page restée ouverte longtemps) : on en reprend un neuf et on réessaie une fois.
      const freshToken = async () => {
        try {
          const res = await fetch(location.href, { credentials: 'same-origin', cache: 'no-store' });
          if (!res.ok || !new URL(res.url).pathname.endsWith('/edit.php')) return null;
          const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
          return doc.querySelector('#edit-form input[name=csrf]')?.value || null;
        } catch (e) { return null; }
      };
      const send = (retry) => {
        btn.textContent = 'Envoi en cours…';
        const xhr = new XMLHttpRequest();
        xhr.open('POST', form.getAttribute('action') || location.href);
        // Pas de délai global (un long audio peut mettre plusieurs minutes en 4G) :
        // on abandonne seulement si plus rien ne part pendant 90 secondes.
        let stall = null;
        const watch = () => { clearTimeout(stall); stall = setTimeout(() => { xhr.abort(); slow(); }, 90000); };
        const slow = () => fail('L’envoi est bloqué depuis 1 min 30 (connexion trop faible ?). Réessayez, de préférence en Wi-Fi : rien n’est perdu.');
        watch();
        xhr.upload.onloadend = () => { clearTimeout(stall); stall = setTimeout(() => { xhr.abort(); slow(); }, 150000); };
        xhr.addEventListener('loadend', () => clearTimeout(stall));
        xhr.upload.onprogress = (e) => {
          watch();
          if (e.lengthComputable && e.total > 300000) {
            const pct = Math.round((e.loaded / e.total) * 100);
            btn.textContent = pct < 100 ? `Envoi en cours… ${pct} %` : 'Enregistrement…';
          }
        };
        xhr.onload = async () => {
          const url = new URL(xhr.responseURL || location.href, location.href);
          if (xhr.status === 200 && url.pathname === '/admin/') {
            if (url.searchParams.has('ok')) { location.href = url.href; return; }
            return fail(expired);                       // renvoyée vers la page de connexion
          }
          if (xhr.status === 400 && /session/i.test(xhr.responseText) && retry) {
            const token = await freshToken();
            if (!token) return fail(expired);
            form.querySelector('input[name=csrf]').value = token;
            data.set('csrf', token);
            return send(false);
          }
          if (xhr.status === 413) return fail('Le fichier est trop lourd pour le serveur. Essayez une image ou un audio plus léger.');
          const doc = new DOMParser().parseFromString(xhr.responseText || '', 'text/html');
          const msg = doc.querySelector('.alert.error')?.textContent.trim();
          if (msg && xhr.status < 500) return fail(msg);
          fail(`Le serveur n’a pas pu enregistrer l’instant (erreur ${xhr.status}). Réessayez ; si cela recommence, essayez avec une autre image.`);
        };
        xhr.onerror = () => fail('La connexion a été interrompue pendant l’envoi. Vérifiez le réseau (Wi-Fi ou 4G) puis cliquez à nouveau sur « Enregistrer » : rien n’est perdu.');
        xhr.send(data);
      };
      send(true);
    });
  }
})();
