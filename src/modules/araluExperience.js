import QRCode from 'qrcode';
import { FaceMesh } from '@mediapipe/face_mesh';
import { createExperience, createPublicDownload } from '../services/firestore.js';
import { optimizePhoto, uploadImage } from '../services/cloudinary.js';

const profiles = {
  explorador: { name: 'El explorador', icon: '✦', color: '#2C87BF', text: 'Tu curiosidad te lleva a descubrir caminos nuevos.' },
  creativo: { name: 'El creativo', icon: '✺', color: '#F2AE30', text: 'Conviertes cualquier idea en algo único y memorable.' },
  sonador: { name: 'El soñador', icon: '☼', color: '#8B6BE8', text: 'Ves posibilidades donde otros todavía no las imaginan.' },
  lider: { name: 'El líder', icon: '◆', color: '#5A7340', text: 'Tu energía inspira a los demás a dar el siguiente paso.' }
};

const questions = [
  { text: 'En ARALU, tu primera misión sería…', options: [['explorador', 'Descubrir un lugar secreto'], ['creativo', 'Diseñar algo inesperado'], ['sonador', 'Imaginar un mundo nuevo'], ['lider', 'Guiar al equipo'] ] },
  { text: 'Elige tu poder especial:', options: [['explorador', 'Encontrar pistas'], ['creativo', 'Transformar ideas'], ['sonador', 'Viajar con la mente'], ['lider', 'Encender la motivación']] },
  { text: '¿Qué te representa más?', options: [['explorador', 'La aventura'], ['creativo', 'Los colores'], ['sonador', 'Las historias'], ['lider', 'Los retos']] },
  { text: 'Tu equipo te recuerda por…', options: [['explorador', 'Siempre querer probar'], ['creativo', 'Tener ideas brillantes'], ['sonador', 'Ver el lado especial'], ['lider', 'Hacer que suceda']] }
];

const safe = (value = '') => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');

export function renderAraluExperience(content, { user, notify, busy }) {
  let questionIndex = 0;
  const answers = [];
  let stream = null;
  content.innerHTML = `<div class="experience-page"><div class="experience-hero"><span class="eyebrow">EXPERIENCIA ARALU</span><h1>Descubre tu personaje ARALU</h1><p>Responde el reto, descubre tu personalidad y conviértete en un personaje único.</p><div class="experience-progress"><span id="experience-progress-bar"></span></div></div><section id="experience-stage"></section></div>`;
  const stage = content.querySelector('#experience-stage');

  const renderMenu = () => {
    stage.innerHTML = `<article class="experience-card"><div class="experience-kicker">ELIGE UNA DINÁMICA</div><h2>¿Qué quieres hacer hoy?</h2><p class="muted">Tres experiencias rápidas para compartir en la pantalla ARALU.</p><div class="experience-menu"><button class="experience-menu-card" data-mode="memory"><span>▦</span><strong>Memoria visual</strong><small>Encuentra todas las parejas.</small></button><button class="experience-menu-card" data-mode="reaction"><span>⚡</span><strong>Reto de reacción</strong><small>Demuestra qué tan rápido eres.</small></button><button class="experience-menu-card" data-mode="photobooth"><span>✦</span><strong>Photobooth ARALU</strong><small>Posa, elige un marco y comparte.</small></button><button class="experience-menu-card" data-mode="personality"><span>◈</span><strong>Tu personalidad</strong><small>Descubre tu perfil ARALU.</small></button></div></article>`;
    stage.querySelectorAll('[data-mode]').forEach((button) => button.addEventListener('click', () => ({ memory: renderMemory, reaction: renderReaction, photobooth: renderPhotobooth, personality: renderQuestion }[button.dataset.mode])()));
  };

  const backToMenu = () => { stream?.getTracks().forEach((track) => track.stop()); stream = null; renderMenu(); };

  const renderMemory = () => {
    const symbols = ['✦', '✺', '☼', '◆', '●', '▲'];
    const cards = [...symbols, ...symbols].sort(() => Math.random() - 0.5);
    let open = [], matches = 0, moves = 0, locked = false;
    stage.innerHTML = `<article class="experience-card game-card"><button class="game-back" id="memory-back">← Menú</button><div class="experience-kicker">RETO 2 · MEMORIA VISUAL</div><h2>Encuentra todas las parejas</h2><p class="muted">Toca dos tarjetas para descubrir si combinan.</p><div class="memory-board">${cards.map((symbol, index) => `<button class="memory-tile" data-index="${index}" data-symbol="${symbol}"><span>${symbol}</span></button>`).join('')}</div><p class="game-score">Parejas: <strong id="memory-score">0</strong>/6 · Intentos: <strong id="memory-moves">0</strong></p></article>`;
    stage.querySelector('#memory-back').addEventListener('click', backToMenu);
    stage.querySelectorAll('.memory-tile').forEach((tile) => tile.addEventListener('click', () => {
      if (locked || tile.classList.contains('matched') || open.includes(tile)) return;
      tile.classList.add('revealed'); open.push(tile);
      if (open.length < 2) return;
      moves += 1; stage.querySelector('#memory-moves').textContent = moves; locked = true;
      if (open[0].dataset.symbol === open[1].dataset.symbol) {
        open.forEach((item) => item.classList.add('matched')); matches += 1; stage.querySelector('#memory-score').textContent = matches; open = []; locked = false;
        if (matches === symbols.length) setTimeout(() => { stage.querySelector('.game-score').innerHTML = `¡Completaste el reto en ${moves} intentos! <button class="button button-primary" id="memory-again">Jugar de nuevo</button>`; stage.querySelector('#memory-again').addEventListener('click', renderMemory); }, 350);
      } else setTimeout(() => { open.forEach((item) => item.classList.remove('revealed')); open = []; locked = false; }, 750);
    }));
  };

  const renderReactionLegacy = () => {
    let timer = null; let startedAt = 0; let ready = false;
    stage.innerHTML = `<article class="experience-card game-card reaction-card"><button class="game-back" id="reaction-back">← Menú</button><div class="experience-kicker">RETO 4 · REACCIÓN</div><h2>Espera el cambio y toca</h2><p id="reaction-help" class="muted">Pulsa comenzar y toca el botón cuando se vuelva verde.</p><button id="reaction-target" class="reaction-target">Comenzar</button><div id="reaction-result" class="game-result"></div></article>`;
    stage.querySelector('#reaction-back').addEventListener('click', backToMenu);
    const target = stage.querySelector('#reaction-target');
    target.addEventListener('click', () => {
      if (!ready) { if (timer) { clearTimeout(timer); timer = null; target.textContent = 'Espera…'; target.className = 'reaction-target waiting'; stage.querySelector('#reaction-help').textContent = 'No toques todavía…'; timer = setTimeout(() => { ready = true; startedAt = performance.now(); target.textContent = '¡TOCA!'; target.className = 'reaction-target go'; }, 1200 + Math.random() * 2600); } else { const time = Math.round(performance.now() - startedAt); ready = false; target.textContent = 'Jugar otra vez'; target.className = 'reaction-target'; stage.querySelector('#reaction-help').textContent = 'Tu resultado quedó registrado en esta pantalla.'; stage.querySelector('#reaction-result').innerHTML = `Tu tiempo: <strong>${time} ms</strong>`; } }
    });
  };

  const renderReaction = () => {
    let timer = null; let countdownTimer = null; let startedAt = 0; let phase = 'idle';
    stage.innerHTML = `<article class="experience-card game-card reaction-card"><button class="game-back" id="reaction-back">← Menú</button><div class="experience-kicker">RETO 4 · REACCIÓN</div><h2>Espera el cambio y toca</h2><p id="reaction-help" class="muted">Pulsa comenzar y espera la cuenta regresiva.</p><div id="reaction-countdown" class="reaction-countdown">—</div><button id="reaction-target" class="reaction-target">Comenzar</button><div id="reaction-result" class="game-result"></div></article>`;
    stage.querySelector('#reaction-back').addEventListener('click', backToMenu);
    const target = stage.querySelector('#reaction-target'); const help = stage.querySelector('#reaction-help'); const countdown = stage.querySelector('#reaction-countdown');
    target.addEventListener('click', () => {
      if (phase === 'idle') {
        phase = 'waiting'; target.textContent = 'Espera…'; target.className = 'reaction-target waiting'; help.textContent = 'No toques todavía. La cuenta avanza y luego cambia a verde.';
        let seconds = 3; countdown.textContent = seconds;
        countdownTimer = setInterval(() => { seconds -= 1; countdown.textContent = seconds > 0 ? seconds : '¡YA!'; if (seconds <= 0) clearInterval(countdownTimer); }, 1000);
        timer = setTimeout(() => { phase = 'go'; startedAt = performance.now(); target.textContent = '¡TOCA!'; target.className = 'reaction-target go'; help.textContent = '¡Ahora!'; countdown.textContent = '0'; }, 3000); return;
      }
      if (phase === 'waiting') { clearTimeout(timer); clearInterval(countdownTimer); phase = 'idle'; countdown.textContent = '—'; target.textContent = 'Comenzar'; target.className = 'reaction-target'; help.textContent = 'Te adelantaste. Pulsa comenzar para intentarlo otra vez.'; return; }
      const time = Math.round(performance.now() - startedAt); phase = 'idle'; countdown.textContent = '✓'; target.textContent = 'Jugar otra vez'; target.className = 'reaction-target'; help.textContent = 'Resultado registrado en esta pantalla.'; stage.querySelector('#reaction-result').innerHTML = `Tu tiempo: <strong>${time} ms</strong>`;
    });
  };

  const renderPhotoboothLegacy = () => {
    stage.innerHTML = `<article class="experience-card character-card"><button class="game-back" id="photo-back">← Menú</button><div class="experience-kicker">RETO 6 · PHOTOBOOTH ARALU</div><h2>Posa y crea tu recuerdo</h2><p class="muted">Elige un marco, agrega un sticker y comparte tu foto con QR.</p><div class="character-camera photobooth-camera"><video id="booth-video" autoplay playsinline muted></video><canvas id="booth-canvas" hidden></canvas><div id="booth-status">Pulsa abrir cámara para comenzar.</div></div><div class="booth-controls"><label>Marco<select id="booth-frame"><option value="#5A7340">Verde ARALU</option><option value="#2C87BF">Azul aventura</option><option value="#F2AE30">Amarillo creativo</option></select></label><label>Sticker<select id="booth-sticker"><option value="✦">Destello</option><option value="★">Estrella</option><option value="ARALU">ARALU</option></select></label></div><div class="camera-actions"><button class="button button-secondary" id="booth-start">Abrir cámara</button><button class="button button-primary" id="booth-capture" disabled>Tomar foto</button></div><label class="character-upload">También puedes elegir una foto<input id="booth-file" type="file" accept="image/jpeg,image/png,image/webp" capture="user"></label><div id="booth-result"></div></article>`;
    const video = stage.querySelector('#booth-video'); const canvas = stage.querySelector('#booth-canvas'); const status = stage.querySelector('#booth-status'); const capture = stage.querySelector('#booth-capture'); const frame = stage.querySelector('#booth-frame'); const sticker = stage.querySelector('#booth-sticker');
    const openCamera = async () => { try { stream?.getTracks().forEach((track) => track.stop()); stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false }); video.srcObject = stream; await video.play(); capture.disabled = false; status.textContent = 'Listo. Sonríe y toma la foto.'; } catch (error) { status.textContent = 'No se pudo abrir la cámara.'; notify('Permite la cámara o selecciona una imagen.', 'error'); } };
    const savePhoto = async (file) => { busy(true); status.textContent = 'Guardando tu recuerdo…'; try { const image = new Image(); image.src = URL.createObjectURL(file); await image.decode(); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const context = canvas.getContext('2d'); context.drawImage(image, 0, 0, canvas.width, canvas.height); context.strokeStyle = frame.value; context.lineWidth = Math.max(18, canvas.width / 35); context.strokeRect(context.lineWidth / 2, context.lineWidth / 2, canvas.width - context.lineWidth, canvas.height - context.lineWidth); context.fillStyle = frame.value; context.font = `800 ${Math.max(28, canvas.width / 18)}px sans-serif`; context.fillText(sticker.value, canvas.width * .06, canvas.height * .13); const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .96)); const uploaded = await uploadImage(await optimizePhoto(new File([blob], `photobooth-${Date.now()}.jpg`, { type: 'image/jpeg' }))); const ref = await createExperience({ tipo: 'photobooth', publicId: uploaded.public_id, url: uploaded.secure_url, marco: frame.value, sticker: sticker.value, creadoPor: user.uid }); const token = crypto.randomUUID(); await createPublicDownload(token, { experienciaId: ref.id, publicId: uploaded.public_id, url: uploaded.secure_url, usuarioId: user.uid }); const publicUrl = `${window.location.origin}${window.location.pathname}#/descargar/${token}?url=${encodeURIComponent(uploaded.secure_url)}&id=${encodeURIComponent(ref.id)}`; const qr = await QRCode.toDataURL(publicUrl, { width: 360, margin: 2 }); stage.querySelector('#booth-result').innerHTML = `<div class="character-final"><span class="experience-kicker">RECUERDO LISTO</span><img src="${safe(uploaded.secure_url)}" alt="Recuerdo ARALU"><img class="experience-qr" src="${qr}" alt="QR de descarga"><a class="button button-primary" href="${safe(publicUrl)}" target="_blank" rel="noreferrer">Abrir foto pública</a></div>`; stream?.getTracks().forEach((track) => track.stop()); } catch (error) { notify(`No se pudo guardar la foto: ${error.message}`, 'error'); status.textContent = 'Inténtalo de nuevo.'; } finally { busy(false); } };
    stage.querySelector('#photo-back').addEventListener('click', backToMenu); stage.querySelector('#booth-start').addEventListener('click', openCamera); capture.addEventListener('click', () => { canvas.width = video.videoWidth; canvas.height = video.videoHeight; canvas.toBlob((blob) => savePhoto(new File([blob], 'photobooth.jpg', { type: 'image/jpeg' })), 'image/jpeg', .96); }); stage.querySelector('#booth-file').addEventListener('change', (event) => savePhoto(event.target.files[0]));
  };

  const renderPhotobooth = () => {
    let faceMesh = null; let animationFrame = null; let latestLandmarks = null; let drawing = false;
    const animals = { fox: { label: 'Zorro', color: '#E8752F' }, cat: { label: 'Gato', color: '#9B6BE8' }, dog: { label: 'Perro', color: '#A87543' }, panda: { label: 'Panda', color: '#263238' } };
    stage.innerHTML = `<article class="experience-card character-card"><button class="game-back" id="photo-back">← Menú</button><div class="experience-kicker">RETO 6 · FILTRO ARALU</div><h2>Conviértete en un animal</h2><p class="muted">Elige un animal y verás sus orejas, máscara y nariz siguiendo tu cara en vivo.</p><div class="booth-controls animal-picker"><label>Animal<select id="booth-animal"><option value="fox">🦊 Zorro</option><option value="cat">🐱 Gato</option><option value="dog">🐶 Perro</option><option value="panda">🐼 Panda</option></select></label><label>Marco<select id="booth-frame"><option value="#5A7340">Verde ARALU</option><option value="#2C87BF">Azul aventura</option><option value="#F2AE30">Amarillo creativo</option></select></label></div><div class="character-camera photobooth-camera"><video id="booth-video" autoplay playsinline muted></video><canvas id="booth-live-canvas"></canvas><canvas id="booth-canvas" hidden></canvas><div id="booth-status">Escoge tu animal y pulsa abrir cámara.</div></div><div class="camera-actions"><button class="button button-secondary" id="booth-start">Abrir cámara</button><button class="button button-primary" id="booth-capture" disabled>Tomar foto</button></div><label class="character-upload">También puedes elegir una foto<input id="booth-file" type="file" accept="image/jpeg,image/png,image/webp" capture="user"></label><div id="booth-result"></div></article>`;
    const video = stage.querySelector('#booth-video'); const liveCanvas = stage.querySelector('#booth-live-canvas'); const canvas = stage.querySelector('#booth-canvas'); const context = liveCanvas.getContext('2d'); const status = stage.querySelector('#booth-status'); const capture = stage.querySelector('#booth-capture'); const frame = stage.querySelector('#booth-frame'); const animalSelect = stage.querySelector('#booth-animal');
    const drawAnimal = (ctx, landmarks, width, height) => {
      if (!landmarks?.length) return;
      const p = (index) => ({ x: (1 - landmarks[index].x) * width, y: landmarks[index].y * height }); const left = p(33); const right = p(263); const nose = p(1); const forehead = p(10); const chin = p(152); const cx = (left.x + right.x) / 2; const eyeWidth = Math.hypot(right.x - left.x, right.y - left.y); const faceWidth = eyeWidth * 2.55; const faceHeight = Math.max(eyeWidth * 2.8, Math.abs(chin.y - forehead.y) * 1.15); const style = animals[animalSelect.value];
      ctx.save(); ctx.globalAlpha = .72; ctx.fillStyle = style.color; ctx.beginPath(); ctx.ellipse(cx, (forehead.y + chin.y) / 2, faceWidth / 2, faceHeight / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
      const earY = forehead.y - faceHeight * .48; const earW = faceWidth * .34; const earH = faceHeight * .42; ctx.fillStyle = style.color; [cx - faceWidth * .34, cx + faceWidth * .34].forEach((earX) => { ctx.beginPath(); ctx.moveTo(earX - earW / 2, earY + earH); ctx.lineTo(earX, earY); ctx.lineTo(earX + earW / 2, earY + earH); ctx.closePath(); ctx.fill(); });
      ctx.fillStyle = '#171720'; ctx.beginPath(); ctx.ellipse(nose.x, nose.y + eyeWidth * .36, eyeWidth * .16, eyeWidth * .11, 0, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#ffffffcc'; ctx.lineWidth = Math.max(2, eyeWidth * .025); ctx.beginPath(); ctx.moveTo(cx - eyeWidth * .65, nose.y + eyeWidth * .42); ctx.lineTo(cx - eyeWidth * 1.25, nose.y + eyeWidth * .25); ctx.moveTo(cx - eyeWidth * .65, nose.y + eyeWidth * .5); ctx.lineTo(cx - eyeWidth * 1.25, nose.y + eyeWidth * .52); ctx.moveTo(cx + eyeWidth * .65, nose.y + eyeWidth * .42); ctx.lineTo(cx + eyeWidth * 1.25, nose.y + eyeWidth * .25); ctx.moveTo(cx + eyeWidth * .65, nose.y + eyeWidth * .5); ctx.lineTo(cx + eyeWidth * 1.25, nose.y + eyeWidth * .52); ctx.stroke(); ctx.font = `800 ${Math.max(18, eyeWidth * .24)}px sans-serif`; ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.fillText(style.label, cx, chin.y + eyeWidth * .8); ctx.restore();
    };
    const renderFrame = () => { if (!video.videoWidth || !video.videoHeight) { animationFrame = requestAnimationFrame(renderFrame); return; } liveCanvas.width = video.videoWidth; liveCanvas.height = video.videoHeight; context.save(); context.translate(liveCanvas.width, 0); context.scale(-1, 1); context.drawImage(video, 0, 0, liveCanvas.width, liveCanvas.height); context.restore(); drawAnimal(context, latestLandmarks, liveCanvas.width, liveCanvas.height); animationFrame = requestAnimationFrame(renderFrame); };
    const openCamera = async () => { try { if (!navigator.mediaDevices?.getUserMedia) throw new Error('La cámara no está disponible en este navegador.'); stream?.getTracks().forEach((track) => track.stop()); stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false }); video.srcObject = stream; await video.play(); faceMesh = new FaceMesh({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh@0.4.1633559619/${file}` }); faceMesh.setOptions({ maxNumFaces: 1, refineLandmarks: true, minDetectionConfidence: .55, minTrackingConfidence: .55 }); faceMesh.onResults((results) => { latestLandmarks = results.multiFaceLandmarks?.[0] || null; }); renderFrame(); const detect = async () => { if (stream && !drawing && video.readyState >= 2) { drawing = true; try { await faceMesh.send({ image: video }); } finally { drawing = false; } } if (stream) requestAnimationFrame(detect); }; detect(); capture.disabled = false; status.textContent = 'Filtro activo. Mueve tu cara y toma la foto.'; } catch (error) { status.textContent = 'No se pudo abrir la cámara.'; notify(`Permite la cámara o selecciona una imagen: ${error.message}`, 'error'); } };
    const savePhoto = async (file) => { if (!file) return; busy(true); status.textContent = 'Procesando y guardando tu recuerdo…'; try { const image = new Image(); image.src = URL.createObjectURL(file); await image.decode(); canvas.width = image.naturalWidth; canvas.height = image.naturalHeight; const finalContext = canvas.getContext('2d'); finalContext.drawImage(image, 0, 0, canvas.width, canvas.height); finalContext.strokeStyle = frame.value; finalContext.lineWidth = Math.max(18, canvas.width / 35); finalContext.strokeRect(finalContext.lineWidth / 2, finalContext.lineWidth / 2, canvas.width - finalContext.lineWidth, canvas.height - finalContext.lineWidth); finalContext.fillStyle = frame.value; finalContext.font = `800 ${Math.max(28, canvas.width / 18)}px sans-serif`; finalContext.fillText('ARALU', canvas.width * .06, canvas.height * .13); const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', .96)); const uploaded = await uploadImage(await optimizePhoto(new File([blob], `animal-${Date.now()}.jpg`, { type: 'image/jpeg' }))); const ref = await createExperience({ tipo: 'filtro-animal', animal: animals[animalSelect.value].label, publicId: uploaded.public_id, url: uploaded.secure_url, marco: frame.value, creadoPor: user.uid }); const token = crypto.randomUUID(); await createPublicDownload(token, { experienciaId: ref.id, publicId: uploaded.public_id, url: uploaded.secure_url, usuarioId: user.uid }); const publicUrl = `${window.location.origin}${window.location.pathname}#/descargar/${token}?url=${encodeURIComponent(uploaded.secure_url)}&id=${encodeURIComponent(ref.id)}`; const qr = await QRCode.toDataURL(publicUrl, { width: 360, margin: 2 }); stage.querySelector('#booth-result').innerHTML = `<div class="character-final"><span class="experience-kicker">RECUERDO LISTO</span><img src="${safe(uploaded.secure_url)}" alt="Foto con filtro de ${safe(animals[animalSelect.value].label)}"><img class="experience-qr" src="${qr}" alt="QR de descarga"><a class="button button-primary" href="${safe(publicUrl)}" target="_blank" rel="noreferrer">Abrir foto pública</a></div>`; stream?.getTracks().forEach((track) => track.stop()); stream = null; cancelAnimationFrame(animationFrame); } catch (error) { notify(`No se pudo guardar la foto: ${error.message}`, 'error'); status.textContent = 'Inténtalo de nuevo.'; } finally { busy(false); } };
    stage.querySelector('#photo-back').addEventListener('click', backToMenu); stage.querySelector('#booth-start').addEventListener('click', openCamera); capture.addEventListener('click', () => { if (!liveCanvas.width || !liveCanvas.height) return; liveCanvas.toBlob((blob) => savePhoto(new File([blob], 'animal-aralu.jpg', { type: 'image/jpeg' })), 'image/jpeg', .96); }); stage.querySelector('#booth-file').addEventListener('change', (event) => savePhoto(event.target.files[0]));
  };

  const renderQuestion = () => {
    const question = questions[questionIndex];
    stage.innerHTML = `<article class="experience-card quiz-card"><div class="experience-kicker">RETO ${questionIndex + 1} DE ${questions.length}</div><h2>${question.text}</h2><div class="quiz-options">${question.options.map(([key, label]) => `<button class="quiz-option" data-answer="${key}"><span>${profiles[key].icon}</span>${label}</button>`).join('')}</div></article>`;
    content.querySelector('#experience-progress-bar').style.width = `${((questionIndex + 1) / questions.length) * 100}%`;
    stage.querySelectorAll('[data-answer]').forEach((button) => button.addEventListener('click', () => {
      answers.push(button.dataset.answer);
      questionIndex += 1;
      if (questionIndex < questions.length) renderQuestion(); else renderResult();
    }));
  };

  const renderResult = () => {
    const counts = answers.reduce((result, answer) => ({ ...result, [answer]: (result[answer] || 0) + 1 }), {});
    const key = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'explorador';
    const profile = profiles[key];
    stage.innerHTML = `<article class="experience-card personality-result" style="--profile-color:${profile.color}"><span class="result-symbol">${profile.icon}</span><div class="experience-kicker">TU PERSONALIDAD ARALU</div><h2>${profile.name}</h2><p>${profile.text}</p><div class="result-actions"><button class="button button-primary" id="become-character">Convertirme en personaje</button><button class="button button-secondary" id="restart-experience">Intentarlo de nuevo</button></div></article>`;
    stage.querySelector('#restart-experience').addEventListener('click', () => { questionIndex = 0; answers.length = 0; renderQuestion(); });
    stage.querySelector('#become-character').addEventListener('click', () => renderCharacterCreator(profile));
  };

  const renderCharacterCreator = (profile) => {
    stage.innerHTML = `<article class="experience-card character-card"><div class="experience-kicker">${profile.name.toUpperCase()}</div><h2>Ahora crea tu personaje</h2><p>Permite la cámara y posa dentro del marco. La imagen se convertirá en una ilustración ARALU.</p><div class="character-camera"><video id="character-video" autoplay playsinline muted></video><canvas id="character-canvas" hidden></canvas><div id="character-camera-status">Preparando cámara…</div></div><div class="camera-actions"><button class="button button-secondary" id="start-character-camera">Abrir cámara</button><button class="button button-primary" id="capture-character" disabled>Crear mi personaje</button></div><label class="character-upload">También puedes elegir una selfie<input id="character-file" type="file" accept="image/jpeg,image/png,image/webp" capture="user"></label><div id="character-result"></div></article>`;
    const video = stage.querySelector('#character-video');
    const canvas = stage.querySelector('#character-canvas');
    const status = stage.querySelector('#character-camera-status');
    const capture = stage.querySelector('#capture-character');
    const fileInput = stage.querySelector('#character-file');
    const startCamera = async () => {
      try {
        stream?.getTracks().forEach((track) => track.stop());
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('La cámara no está disponible.');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 1280 } }, audio: false });
        video.srcObject = stream;
        await video.play();
        capture.disabled = false;
        status.textContent = 'Listo. Mira a la cámara y crea tu personaje.';
      } catch (error) { status.textContent = error.message; notify('Permite el acceso a la cámara o selecciona una selfie.', 'error'); }
    };
    const renderCharacter = async (file) => {
      if (!file) return;
      busy(true);
      status.textContent = 'Diseñando tu personaje ARALU…';
      try {
        const image = new Image();
        image.src = URL.createObjectURL(file);
        await image.decode();
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext('2d');
        context.filter = 'saturate(1.22) contrast(1.08)';
        context.drawImage(image, 0, 0);
        context.filter = 'none';
        context.globalCompositeOperation = 'multiply';
        context.fillStyle = `${profile.color}26`;
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.globalCompositeOperation = 'source-over';
        context.fillStyle = '#ffffffdd';
        context.fillRect(0, canvas.height * 0.84, canvas.width, canvas.height * 0.16);
        context.fillStyle = profile.color;
        context.font = `800 ${Math.max(22, canvas.width / 28)}px sans-serif`;
        context.fillText('PERSONAJE ARALU', canvas.width * 0.05, canvas.height * 0.93);
        let blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96));
        const aiEndpoint = import.meta.env.VITE_ARALU_AI_ENDPOINT || '/api/aralu-character';
        if (aiEndpoint) {
          const imageDataUrl = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = reject; reader.readAsDataURL(blob); });
          const response = await fetch(aiEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ imageDataUrl, profile: profile.name }) });
          const payload = await response.json();
          if (!response.ok || !payload.imageDataUrl) {
            if (/credit|billing|saldo/i.test(payload.error || '')) {
              notify('OpenAI no tiene créditos disponibles. Se usará el estilo ARALU local.', 'info');
            } else {
              throw new Error(payload.error || 'El servicio de IA no pudo generar el personaje.');
            }
          } else {
            blob = await (await fetch(payload.imageDataUrl)).blob();
          }
        }
        const uploaded = await uploadImage(await optimizePhoto(new File([blob], `personaje-${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' })));
        const experienceRef = await createExperience({ perfil: profile.name, perfilClave: Object.keys(profiles).find((key) => profiles[key] === profile), publicId: uploaded.public_id, url: uploaded.secure_url, creadoPor: user.uid });
        const token = crypto.randomUUID();
        await createPublicDownload(token, { experienciaId: experienceRef.id, publicId: uploaded.public_id, url: uploaded.secure_url, usuarioId: user.uid });
        const publicUrl = `${window.location.origin}${window.location.pathname}#/descargar/${token}?url=${encodeURIComponent(uploaded.secure_url)}&id=${encodeURIComponent(experienceRef.id)}`;
        const qr = await QRCode.toDataURL(publicUrl, { width: 420, margin: 2, errorCorrectionLevel: 'H' });
        stage.querySelector('#character-result').innerHTML = `<div class="character-final"><span class="experience-kicker">¡TU PERSONAJE ESTÁ LISTO!</span><img src="${safe(uploaded.secure_url)}" alt="Personaje ARALU"><h3>${safe(profile.name)}</h3><p>Escanea el QR para compartir tu creación.</p><img class="experience-qr" src="${qr}" alt="QR para compartir personaje"><a class="button button-primary" href="${safe(publicUrl)}" target="_blank" rel="noreferrer">Abrir enlace público</a><button class="button button-secondary" id="new-experience">Nueva experiencia</button></div>`;
        stage.querySelector('#new-experience').addEventListener('click', () => { questionIndex = 0; answers.length = 0; renderQuestion(); });
        stream?.getTracks().forEach((track) => track.stop());
      } catch (error) { notify(`No se pudo crear el personaje: ${error.message}`, 'error'); status.textContent = 'No se pudo procesar la imagen.'; } finally { busy(false); }
    };
    stage.querySelector('#start-character-camera').addEventListener('click', startCamera);
    capture.addEventListener('click', () => { canvas.width = video.videoWidth; canvas.height = video.videoHeight; canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height); canvas.toBlob((blob) => renderCharacter(new File([blob], 'selfie.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.96); });
    fileInput.addEventListener('change', () => renderCharacter(fileInput.files[0]));
  };

  renderMenu();
}
