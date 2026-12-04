import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { SelfieSegmentation } from '@mediapipe/selfie_segmentation';
import { auth } from './config/firebase.js';
import { getCurrentUserProfile, observeAuth, resetPassword, signIn, signOutUser } from './services/auth.js';
import { cloudinaryFolders, downloadUrl, optimizePhoto, uploadImage } from './services/cloudinary.js';
import { collections, createFund, createPhoto, createPublicDownload, getPublicDownload, listCollection, listPhotosByDocument, listPhotosWithoutOwner, recordAudit, recordQrDownload, saveUserProfile, updateDocument } from './services/firestore.js';
import './styles.css';
import './theme.css';
import { renderAraluExperience } from './modules/araluExperience.js';

const app = document.querySelector('#app');
const state = { user: null, profile: null, section: 'inicio', loading: false };
const escapeHtml = (value = '') => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
const dateText = (value) => { if (!value) return '—'; const date = value.toDate ? value.toDate() : new Date(value); return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' }); };
const notify = (message, type = 'info') => { const element = document.createElement('div'); element.className = `toast toast-${type}`; element.textContent = message; document.body.append(element); setTimeout(() => element.remove(), 4200); };
const busy = (value) => { state.loading = value; document.querySelectorAll('button[type="submit"]').forEach((button) => { button.disabled = value; if (value) button.dataset.originalText = button.textContent; button.textContent = value ? 'Procesando…' : (button.dataset.originalText || button.textContent); }); };

function renderLogin() {
  if (isPublicRoute()) { renderPublicDownload(location.hash.split('/').pop()); return; }
  app.innerHTML = `<main class="auth-shell"><section class="auth-card"><div class="brand-mark">A</div><p class="eyebrow">ARALÚ COLOMBIA</p><h1>Centro fotográfico</h1><p class="muted">Acceso exclusivo para administradores y operadores autorizados.</p><form id="login-form" class="stack-form"><label>Correo electrónico<input name="email" type="email" autocomplete="username" required placeholder="operador@organizacion.com"></label><label>Contraseña<input name="password" type="password" autocomplete="current-password" required placeholder="••••••••"></label><button class="button button-primary" type="submit">Ingresar al sistema</button></form><button id="forgot-password" class="link-button" type="button">¿Olvidaste tu contraseña?</button><div class="security-note"><span>●</span> Conexión protegida con Firebase Authentication</div></section></main>`;
  document.querySelector('#login-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); try { busy(true); await signIn(form.get('email').trim(), form.get('password')); } catch (error) { notify(authError(error), 'error'); busy(false); } });
  document.querySelector('#forgot-password').addEventListener('click', async () => { const email = window.prompt('Escribe el correo de la cuenta:'); if (!email) return; try { await resetPassword(email.trim()); notify('Si la cuenta existe, recibirás un enlace para restablecer la contraseña.', 'success'); } catch (error) { notify(authError(error), 'error'); } });
}
function authError(error) { const messages = { 'auth/invalid-credential': 'El correo o la contraseña no son correctos.', 'auth/user-not-found': 'No existe una cuenta con ese correo.', 'auth/wrong-password': 'La contraseña no es correcta.', 'auth/user-disabled': 'Esta cuenta está deshabilitada.', 'auth/too-many-requests': 'Demasiados intentos. Espera unos minutos.', 'auth/invalid-email': 'El correo no es válido.', 'auth/operation-not-allowed': 'El proveedor Correo/Contraseña no está habilitado en Firebase Authentication.', 'auth/network-request-failed': 'No hay conexión con Firebase. Revisa internet y bloqueadores del navegador.', 'auth/invalid-api-key': 'La API Key de Firebase no es válida.', 'auth/app-not-authorized': 'Este dominio no está autorizado en Firebase Authentication.', 'auth/unauthorized-domain': 'Agrega este dominio en Firebase Authentication → Settings → Authorized domains.' }; return messages[error.code] || `No fue posible completar la operación (${error.code || 'error desconocido'}).`; }
function navButton(section, icon, label) { return `<button class="nav-item ${state.section === section ? 'active' : ''}" data-section="${section}"><span class="nav-icon">${icon}</span>${label}</button>`; }
function sectionTitle() { return ({ inicio: 'Resumen general', experiencia: 'Experiencia ARALU', fondos: 'Fondos', fotografias: 'Fotografías', consulta: 'Consulta por documento', auditoria: 'Auditoría' })[state.section]; }

function renderShell() {
  if (isPublicRoute()) { renderPublicDownload(location.hash.split('/').pop()); return; }
  const isAdmin = state.profile?.rol === 'admin';
  app.innerHTML = `<div class="app-shell"><aside class="sidebar"><div class="sidebar-brand"><div class="brand-mark small">A</div><div><strong>ARALÚ</strong><span>COLOMBIA</span></div></div><div class="workspace-label">CENTRO DE CONTROL</div><nav class="nav-list">${navButton('inicio', '⌂', 'Resumen')}${navButton('experiencia', '✦', 'Experiencia ARALU')}${navButton('fondos', '▣', 'Fondos')}${navButton('fotografias', '▧', 'Fotografías')}${navButton('consulta', '⌕', 'Consulta por documento')}${isAdmin ? navButton('auditoria', '◌', 'Auditoría') : ''}</nav><div class="sidebar-bottom"><div class="connection"><i></i><span>Servicios conectados</span></div><button id="logout" class="logout">Cerrar sesión <span>↗</span></button></div></aside><div class="main-area"><header class="topbar"><div><span class="topbar-kicker">PLATAFORMA OPERATIVA</span><h2>${sectionTitle()}</h2></div><div class="user-chip"><div class="avatar">${escapeHtml((state.profile?.nombre || state.user.email || 'A').slice(0, 1).toUpperCase())}</div><div><strong>${escapeHtml(state.profile?.nombre || 'Usuario')}</strong><small>${isAdmin ? 'Administrador' : 'Operador'}</small></div></div></header><main id="content" class="content"></main></div></div>`;
  document.querySelectorAll('[data-section]').forEach((button) => button.addEventListener('click', () => { state.section = button.dataset.section; renderShell(); }));
  document.querySelector('#logout').addEventListener('click', () => signOutUser());
  renderSection();
}

async function renderSection() { const content = document.querySelector('#content'); content.innerHTML = '<div class="loading-state">Cargando información segura…</div>'; try { if (state.section === 'inicio') await renderHome(content); if (state.section === 'experiencia') renderAraluExperience(content, { user: state.user, notify, busy }); if (state.section === 'fondos') await renderFunds(content); if (state.section === 'fotografias') await renderPhotos(content); if (state.section === 'consulta') renderSearch(content); if (state.section === 'auditoria') await renderAudit(content); } catch (error) { content.innerHTML = `<div class="empty-state"><strong>No se pudo cargar esta sección</strong><p>${escapeHtml(error.message)}</p></div>`; } }

async function renderHome(content) { const [funds, photos] = await Promise.all([listCollection(collections.funds), listCollection(collections.photos)]); const activeFunds = funds.filter((item) => item.estado !== 'historico'); content.innerHTML = `<div class="welcome"><div><span class="eyebrow">PANEL DE OPERACIONES</span><h1>Buenos días, ${escapeHtml((state.profile?.nombre || 'equipo').split(' ')[0])}.</h1><p>Administra fondos, fotografías y consultas desde un solo lugar.</p></div><div class="date-card">${new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })}</div></div><div class="metrics"><article class="metric-card"><span class="metric-icon violet">▧</span><div><span>Fotografías registradas</span><strong>${photos.length}</strong><small>En Firestore</small></div></article><article class="metric-card"><span class="metric-icon orange">▣</span><div><span>Fondos activos</span><strong>${activeFunds.length}</strong><small>Disponibles para operación</small></div></article><article class="metric-card"><span class="metric-icon green">✓</span><div><span>Estado del sistema</span><strong class="status-live">Operativo</strong><small>Firebase · Cloudinary</small></div></article></div><div class="section-heading"><div><h3>Acciones rápidas</h3><p>Comienza una operación frecuente.</p></div></div><div class="quick-actions"><button data-section="fotografias"><span>＋</span><strong>Registrar fotografía</strong><small>Subir y guardar una nueva fotografía</small></button><button data-section="fondos"><span>◈</span><strong>Gestionar fondos</strong><small>Administrar fondos disponibles</small></button><button data-section="consulta"><span>⌕</span><strong>Consultar documento</strong><small>Encontrar fotografías existentes</small></button></div>`; content.querySelectorAll('[data-section]').forEach((button) => button.addEventListener('click', () => { state.section = button.dataset.section; renderShell(); })); }

async function renderFunds(content) { const funds = await listCollection(collections.funds); content.innerHTML = `<div class="section-heading"><div><h3>Fondos institucionales</h3><p>Gestiona los fondos visuales utilizados por el sistema.</p></div><button class="button button-primary" id="new-fund">＋ Nuevo fondo</button></div><div id="fund-form-slot"></div><div class="cards-grid">${funds.length ? funds.map(fundCard).join('') : emptyCard('Aún no hay fondos registrados.')}</div>`; document.querySelector('#new-fund').addEventListener('click', showFundForm); content.querySelectorAll('[data-archive-fund]').forEach((button) => button.addEventListener('click', async () => { try { await updateDocument(collections.funds, button.dataset.archiveFund, { estado: 'historico' }); notify('Fondo archivado.', 'success'); await renderFunds(content); } catch (error) { notify(error.message, 'error'); } })); }
function fundCard(fund) { return `<article class="media-card"><div class="media-preview ${fund.url ? '' : 'preview-empty'}" ${fund.url ? `style="background-image:url('${escapeHtml(fund.url)}')"` : ''}><span>${fund.url ? '' : 'Sin imagen'}</span></div><div class="media-body"><div class="card-line"><h4>${escapeHtml(fund.nombre)}</h4><span class="badge ${fund.estado === 'historico' ? 'badge-muted' : 'badge-success'}">${fund.estado === 'historico' ? 'Histórico' : 'Activo'}</span></div><p>${escapeHtml(fund.descripcion || 'Sin descripción')}</p><small>Creado ${dateText(fund.createdAt)}</small>${fund.estado !== 'historico' ? `<button class="text-action" data-archive-fund="${fund.id}">Archivar fondo</button>` : ''}</div></article>`; }
function showFundForm() { const slot = document.querySelector('#fund-form-slot'); slot.innerHTML = `<form id="fund-form" class="panel-form"><div class="form-title"><div><h3>Nuevo fondo</h3><p>La imagen se almacenará en fondos/activos.</p></div><button type="button" class="icon-button" id="close-fund">×</button></div><div class="form-grid"><label>Nombre<input name="nombre" required placeholder="Fondo institucional 2026"></label><label>Imagen<input name="file" type="file" accept="image/jpeg,image/png,image/webp" required></label><label class="full">Descripción<textarea name="descripcion" rows="2" placeholder="Descripción opcional"></textarea></label></div><button class="button button-primary" type="submit">Guardar fondo</button></form>`; document.querySelector('#close-fund').addEventListener('click', () => { slot.innerHTML = ''; }); document.querySelector('#fund-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); try { busy(true); const result = await uploadImage(form.get('file'), cloudinaryFolders.fundActive); const ref = await createFund({ nombre: form.get('nombre').trim(), descripcion: form.get('descripcion').trim(), estado: 'activo', publicId: result.public_id, url: result.secure_url, creadoPor: state.user.uid }); await recordAudit({ accion: 'crear_fondo', entidad: 'fondos', entidadId: ref.id, usuarioId: state.user.uid, detalle: form.get('nombre').trim() }); notify('Fondo guardado correctamente.', 'success'); await renderFunds(document.querySelector('#content')); } catch (error) { notify(error.message, 'error'); } finally { busy(false); } }); }

async function renderPhotosLegacy(content) { const photos = await listCollection(collections.photos); content.innerHTML = `<div class="section-heading"><div><h3>Fotografías</h3><p>Registra las imágenes originales y procesadas asociadas a un documento.</p></div><button class="button button-primary" id="new-photo">＋ Registrar fotografía</button></div><div id="photo-form-slot"></div><div class="table-wrap"><table><thead><tr><th>Documento</th><th>Persona</th><th>Vista previa</th><th>Estado</th><th>Fecha</th></tr></thead><tbody>${photos.length ? photos.map(photoRow).join('') : '<tr><td colspan="5" class="table-empty">No hay fotografías registradas.</td></tr>'}</tbody></table></div>`; document.querySelector('#new-photo').addEventListener('click', showPhotoForm); }
function photoRow(photo) { return `<tr><td><strong>${escapeHtml(photo.documento)}</strong></td><td>${escapeHtml(photo.nombrePersona || '—')}</td><td>${photo.thumbnailUrl ? `<img class="table-thumb" src="${escapeHtml(photo.thumbnailUrl)}" alt="Miniatura">` : '—'}</td><td><span class="badge badge-success">${escapeHtml(photo.estado || 'Disponible')}</span></td><td>${dateText(photo.createdAt)}</td></tr>`; }
function showPhotoForm() { const slot = document.querySelector('#photo-form-slot'); slot.innerHTML = `<form id="photo-form" class="panel-form"><div class="form-title"><div><h3>Registrar fotografía</h3><p>Se generará una miniatura optimizada automáticamente.</p></div><button type="button" class="icon-button" id="close-photo">×</button></div><div class="form-grid"><label>Documento de identidad<input name="documento" required placeholder="Número de documento"></label><label>Nombre de la persona<input name="nombrePersona" required placeholder="Nombre completo"></label><label>Fotografía original<input name="original" type="file" accept="image/jpeg,image/png,image/webp" required></label><label>Fotografía procesada<input name="processed" type="file" accept="image/jpeg,image/png,image/webp" required></label></div><button class="button button-primary" type="submit">Subir y registrar fotografía</button></form>`; document.querySelector('#close-photo').addEventListener('click', () => { slot.innerHTML = ''; }); document.querySelector('#photo-form').addEventListener('submit', async (event) => { event.preventDefault(); const form = new FormData(event.currentTarget); try { busy(true); const original = await uploadImage(form.get('original'), cloudinaryFolders.photoOriginal); const processedFile = form.get('processed'); const processed = await uploadImage(processedFile, cloudinaryFolders.photoProcessed); const thumbnailFile = await createThumbnail(processedFile); const thumbnail = await uploadImage(thumbnailFile, cloudinaryFolders.photoThumbnail); const ref = await createPhoto({ documento: form.get('documento').trim(), nombrePersona: form.get('nombrePersona').trim(), originalPublicId: original.public_id, originalUrl: original.secure_url, processedPublicId: processed.public_id, processedUrl: processed.secure_url, thumbnailPublicId: thumbnail.public_id, thumbnailUrl: thumbnail.secure_url, estado: 'Disponible', creadoPor: state.user.uid }); await recordAudit({ accion: 'crear_fotografia', entidad: 'fotografias', entidadId: ref.id, usuarioId: state.user.uid, detalle: form.get('documento').trim() }); notify('Fotografía registrada correctamente.', 'success'); await renderPhotos(document.querySelector('#content')); } catch (error) { notify(error.message, 'error'); } finally { busy(false); } }); }

function renderSearchLegacy(content) { content.innerHTML = `<div class="section-heading"><div><h3>Consulta por documento</h3><p>Busca fotografías registradas sin exponer información públicamente.</p></div></div><form id="search-form" class="search-form"><input name="documento" required placeholder="Escribe el número de documento"><button class="button button-primary" type="submit">Buscar</button></form><div id="search-results"></div>`; document.querySelector('#search-form').addEventListener('submit', async (event) => { event.preventDefault(); const documento = new FormData(event.currentTarget).get('documento').trim(); const result = document.querySelector('#search-results'); result.innerHTML = '<div class="loading-state">Buscando…</div>'; try { const photos = await listPhotosByDocument(documento); result.innerHTML = photos.length ? `<div class="results-grid">${photos.map(photoResultLegacy).join('')}</div>` : '<div class="empty-state"><strong>Sin resultados</strong><p>No existe una fotografía asociada a ese documento.</p></div>'; } catch (error) { result.innerHTML = `<div class="empty-state"><strong>No fue posible realizar la consulta</strong><p>${escapeHtml(error.message)}</p></div>`; } }); }
function photoResultLegacy(photo) { return `<article class="result-card"><img src="${escapeHtml(photo.thumbnailUrl || photo.processedUrl)}" alt="Fotografía de ${escapeHtml(photo.nombrePersona)}"><div class="result-body"><span class="eyebrow">${escapeHtml(photo.documento)}</span><h3>${escapeHtml(photo.nombrePersona)}</h3><small>Registrada ${dateText(photo.createdAt)}</small><div class="result-actions"><a class="button button-secondary" href="${escapeHtml(photo.processedUrl || photo.originalUrl)}" target="_blank" rel="noreferrer">Ver imagen</a><button class="button button-primary" data-qr-photo="${photo.id}" data-qr-public-id="${escapeHtml(photo.processedPublicId || photo.publicId || '')}" data-qr-url="${escapeHtml(photo.processedUrl || photo.originalUrl)}">Generar QR de descarga</button></div></div></article>`; }
async function renderAudit(content) { const entries = await listCollection(collections.audit); content.innerHTML = `<div class="section-heading"><div><h3>Registro de auditoría</h3><p>Actividad administrativa reciente del sistema.</p></div></div><div class="table-wrap"><table><thead><tr><th>Acción</th><th>Entidad</th><th>Detalle</th><th>Fecha</th></tr></thead><tbody>${entries.length ? entries.map((entry) => `<tr><td><span class="badge badge-info">${escapeHtml(entry.accion)}</span></td><td>${escapeHtml(entry.entidad || '—')}</td><td>${escapeHtml(entry.detalle || '—')}</td><td>${dateText(entry.createdAt)}</td></tr>`).join('') : '<tr><td colspan="4" class="table-empty">No hay actividad registrada.</td></tr>'}</tbody></table></div>`; }
function emptyCard(message) { return `<div class="empty-state"><strong>${message}</strong><p>Usa el botón de arriba para comenzar.</p></div>`; }

document.addEventListener('click', async (event) => { const button = event.target.closest('[data-qr-photo]'); if (!button) return; try { button.disabled = true; const qrUrl = button.dataset.qrPublicId ? downloadUrl(button.dataset.qrPublicId) : button.dataset.qrUrl; const dataUrl = await QRCode.toDataURL(qrUrl, { width: 640, margin: 2, errorCorrectionLevel: 'H' }); const popup = document.createElement('div'); popup.className = 'modal-backdrop'; popup.innerHTML = `<div class="qr-modal"><button class="icon-button close-modal">×</button><span class="eyebrow">CÓDIGO DE DESCARGA</span><h3>QR listo para descargar</h3><img src="${dataUrl}" alt="Código QR de descarga"><p class="muted">Al escanearlo, la fotografía se descargará directamente.</p><a class="button button-primary" download="codigo-qr.png" href="${dataUrl}">Descargar QR</a></div>`; document.body.append(popup); popup.querySelector('.close-modal').addEventListener('click', () => popup.remove()); popup.addEventListener('click', (e) => { if (e.target === popup) popup.remove(); }); await recordQrDownload({ fotografiaId: button.dataset.qrPhoto, usuarioId: state.user.uid, url: qrUrl }); } catch (error) { notify(error.message, 'error'); } finally { button.disabled = false; } });

observeAuth(async (user) => { state.user = user; if (!user) { state.profile = null; renderLogin(); return; } try { state.profile = await getCurrentUserProfile(user); if (!state.profile) { await saveUserProfile(user.uid, { nombre: user.displayName || user.email?.split('@')[0] || 'Operador', correo: user.email || '', rol: 'operador', activo: true }); state.profile = await getCurrentUserProfile(user); } if (!state.profile || !['admin', 'operador'].includes(state.profile.rol)) { notify(`La cuenta ${user.email || ''} no tiene un rol operativo válido.`, 'error'); await signOutUser(); return; } renderShell(); } catch (error) { notify(error.code === 'permission-denied' ? 'Firebase rechazó la lectura o creación del perfil. Publica las reglas actualizadas de Firestore.' : `No se pudo cargar tu perfil operativo (${error.code || 'error desconocido'}).`, 'error'); await signOutUser(); } });
async function showPhotoCaptureFormLegacy() {
  const slot = document.querySelector('#photo-form-slot');
  const funds = await listCollection(collections.funds);
  const activeFunds = funds.filter((fund) => fund.estado !== 'historico');
  if (!activeFunds.length) {
    notify('Primero debes registrar al menos un fondo.', 'error');
    return;
  }
  slot.innerHTML = `<form id="photo-capture-form" class="panel-form"><div class="form-title"><div><h3>Tomar fotografía</h3><p>Selecciona el fondo y captura la imagen desde el dispositivo.</p></div><button type="button" class="icon-button" id="close-capture">×</button></div><div class="form-grid"><label>Fondo<select name="fondoId" required><option value="">Selecciona un fondo</option>${activeFunds.map((fund) => `<option value="${fund.id}" data-name="${escapeHtml(fund.nombre)}">${escapeHtml(fund.nombre)}</option>`).join('')}</select></label><label>Documento de identidad<input name="documento" required placeholder="Número de documento"></label><label>Nombre de la persona<input name="nombrePersona" required placeholder="Nombre completo"></label><label>Tomar fotografía<input name="original" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required></label><label>Fotografía procesada <small>(opcional)</small><input name="processed" type="file" accept="image/jpeg,image/png,image/webp" capture="environment"></label></div><button class="button button-primary" type="submit">Subir y registrar</button></form>`;
  document.querySelector('#close-capture').addEventListener('click', () => { slot.innerHTML = ''; });
  document.querySelector('#photo-capture-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      busy(true);
      const originalFile = form.get('original');
      const processedFile = form.get('processed')?.size ? form.get('processed') : originalFile;
      const selectedFund = event.currentTarget.querySelector('[name="fondoId"] option:checked');
      const original = await uploadImage(originalFile);
      const processed = await uploadImage(processedFile);
      const thumbnail = await uploadImage(await createThumbnail(processedFile));
      const photoData = { documento: form.get('documento').trim(), nombrePersona: form.get('nombrePersona').trim(), fondoId: form.get('fondoId'), fondoNombre: selectedFund.dataset.name, originalPublicId: original.public_id, originalUrl: original.secure_url, processedPublicId: processed.public_id, processedUrl: processed.secure_url, thumbnailPublicId: thumbnail.public_id, thumbnailUrl: thumbnail.secure_url, estado: 'Disponible', creadoPor: state.user.uid };
      const ref = await createPhoto(photoData);
      await recordAudit({ accion: 'crear_fotografia', entidad: 'fotografias', entidadId: ref.id, usuarioId: state.user.uid, detalle: `${photoData.documento} · ${photoData.fondoNombre}` });
      notify(`Fotografía guardada en Firestore (${ref.id}).`, 'success');
      await renderPhotos(document.querySelector('#content'));
    } catch (error) {
      notify(`No se pudo completar el registro: ${error.message}`, 'error');
    } finally { busy(false); }
  });
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('#new-photo');
  if (!button) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  showPhotoCaptureForm();
}, true);
// Flujo simple: una sola imagen en Cloudinary y un solo public_id en Firestore.
async function showPhotoCaptureForm() {
  const slot = document.querySelector('#photo-form-slot');
  const funds = (await listCollection(collections.funds)).filter((fund) => fund.estado !== 'historico');
  if (!funds.length) { notify('Primero debes registrar al menos un fondo.', 'error'); return; }
  slot.innerHTML = `<form id="photo-capture-form" class="panel-form"><div class="form-title"><div><h3>Tomar fotografía</h3><p>Selecciona el fondo y captura una imagen.</p></div><button type="button" class="icon-button" id="close-capture">×</button></div><div class="form-grid"><label>Fondo<select name="fondoId" required><option value="">Selecciona un fondo</option>${funds.map((fund) => `<option value="${fund.id}" data-name="${escapeHtml(fund.nombre)}">${escapeHtml(fund.nombre)}</option>`).join('')}</select></label><label>Documento de identidad<input name="documento" required placeholder="Número de documento"></label><label>Nombre de la persona<input name="nombrePersona" required placeholder="Nombre completo"></label><label class="full">Tomar fotografía<input name="image" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required></label></div><button class="button button-primary" type="submit">Guardar fotografía</button></form>`;
  document.querySelector('#close-capture').addEventListener('click', () => { slot.innerHTML = ''; });
  document.querySelector('#photo-capture-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      busy(true);
      const uploaded = await uploadImage(form.get('image'));
      const selectedFund = event.currentTarget.querySelector('[name="fondoId"] option:checked');
      const photoData = { documento: form.get('documento').trim(), nombrePersona: form.get('nombrePersona').trim(), fondoId: form.get('fondoId'), fondoNombre: selectedFund.dataset.name, publicId: uploaded.public_id, url: uploaded.secure_url, originalPublicId: uploaded.public_id, originalUrl: uploaded.secure_url, estado: 'Disponible', creadoPor: state.user.uid };
      const ref = await createPhoto(photoData);
      await recordAudit({ accion: 'crear_fotografia', entidad: 'fotografias', entidadId: ref.id, usuarioId: state.user.uid, detalle: `${photoData.documento} · ${photoData.fondoNombre}` });
      notify(`Imagen guardada. ID de Cloudinary: ${uploaded.public_id}`, 'success');
      await renderPhotos(document.querySelector('#content'));
    } catch (error) { notify(`No se pudo completar el registro: ${error.message}`, 'error'); }
    finally { busy(false); }
  });
}
const isPublicRoute = () => location.hash.startsWith('#/descargar/');

async function renderPhotos(content) {
  const funds = (await listCollection(collections.funds)).filter((fund) => fund.estado !== 'historico');
  content.innerHTML = `<div class="section-heading"><div><h3>Escoge un fondo</h3><p>Selecciona el fondo que usarás para tomar la fotografía.</p></div></div><div class="fund-picker-grid">${funds.length ? funds.map((fund) => `<article class="fund-picker-card"><div class="fund-picker-image" style="background-image:url('${escapeHtml(fund.url)}')"></div><div class="fund-picker-body"><h3>${escapeHtml(fund.nombre)}</h3><button class="button button-primary" data-select-fund="${fund.id}">Escoger para tomar la foto</button></div></article>`).join('') : emptyCard('Aún no hay fondos registrados.')}</div>`;
}

async function openPhotoFlow(fundId) {
  const fund = (await listCollection(collections.funds)).find((item) => item.id === fundId);
  if (!fund) return notify('No se encontró el fondo seleccionado.', 'error');
  const modal = document.createElement('div');
  modal.className = 'modal-backdrop';
  modal.innerHTML = `<div class="qr-modal photo-flow-modal"><button class="icon-button close-flow">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>¿Quieres conservar el registro?</h3><p class="muted">Si eliges conservarlo, se asociará a un número de documento. Si no, quedará como fotografía sin dueño.</p><div class="flow-choice"><button class="button button-primary" data-keep="yes">Sí, conservar registro</button><button class="button button-secondary" data-keep="no">No, dejar sin dueño</button></div></div>`;
  document.body.append(modal);
  const close = () => modal.remove();
  modal.querySelector('.close-flow').addEventListener('click', close);
  modal.addEventListener('click', (event) => { if (event.target === modal) close(); });
  modal.querySelectorAll('[data-keep]').forEach((button) => button.addEventListener('click', () => renderCaptureForm(modal, fund, button.dataset.keep === 'yes')));
}

function renderCaptureFormLegacy(modal, fund, keepRecord) {
  modal.querySelector('.photo-flow-modal').innerHTML = `<button class="icon-button close-flow">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Tomar fotografía</h3><p class="muted">${keepRecord ? 'Escribe únicamente el número de documento.' : 'Esta imagen se guardará como sin dueño.'}</p><form id="capture-form" class="capture-form">${keepRecord ? '<label>Número de documento<input name="documento" inputmode="numeric" required placeholder="Número de documento"></label>' : ''}<label>Fotografía<input name="image" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" required></label><button class="button button-primary" type="submit">Tomar y guardar</button></form>`;
  modal.querySelector('.close-flow').addEventListener('click', () => modal.remove());
  modal.querySelector('#capture-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const image = await optimizePhoto(form.get('image'));
      busy(true);
      const uploaded = await uploadImage(image);
      const photo = { fondoId: fund.id, fondoNombre: fund.nombre, documento: keepRecord ? form.get('documento').trim() : null, sinDueno: !keepRecord, publicId: uploaded.public_id, url: uploaded.secure_url, estado: 'Disponible', creadoPor: state.user.uid };
      const photoRef = await createPhoto(photo);
      const token = crypto.randomUUID();
      await createPublicDownload(token, { fotografiaId: photoRef.id, publicId: uploaded.public_id, url: uploaded.secure_url, usuarioId: state.user.uid });
      await recordAudit({ accion: 'crear_fotografia', entidad: 'fotografias', entidadId: photoRef.id, usuarioId: state.user.uid, detalle: keepRecord ? `Documento ${photo.documento}` : 'Sin dueño' });
      const publicUrl = downloadUrl(uploaded.public_id);
      modal.querySelector('.photo-flow-modal').innerHTML = `<span class="eyebrow">REGISTRO COMPLETADO</span><h3>Fotografía guardada</h3><p class="muted">ID de fotografía: <strong>${escapeHtml(photoRef.id)}</strong></p><div class="flow-choice"><button class="button button-primary" data-create-pdf>Descargar PDF</button><a class="button button-secondary" href="${escapeHtml(publicUrl)}" target="_blank" rel="noreferrer">Abrir descarga pública</a></div>`;
      modal.querySelector('[data-create-pdf]').addEventListener('click', () => downloadPhotoPdf(photoRef.id, publicUrl, uploaded.secure_url));
    } catch (error) { notify(`No se pudo guardar la fotografía: ${error.message}`, 'error'); }
    finally { busy(false); }
  });
}

function downloadPhotoPdf(photoId, publicUrl, imageUrl) {
  const pdf = new jsPDF();
  pdf.setFontSize(20); pdf.text('Aralú Colombia', 20, 25);
  pdf.setFontSize(12); pdf.text('Registro de fotografía', 20, 38);
  pdf.text(`ID de fotografía: ${photoId}`, 20, 55);
  pdf.text('Enlace público de descarga:', 20, 70);
  pdf.setFontSize(9); pdf.textWithLink(publicUrl, 20, 80, { url: publicUrl });
  pdf.setFontSize(9); pdf.text('La imagen se encuentra almacenada en Cloudinary.', 20, 100);
  pdf.save(`fotografia-${photoId}.pdf`);
}

async function renderPublicDownload(token) {
  app.innerHTML = '<main class="auth-shell"><div class="loading-state">Cargando descarga…</div></main>';
  try {
    const query = new URLSearchParams(location.hash.includes('?') ? location.hash.split('?')[1] : '');
    const fallbackUrl = query.get('url');
    const fallbackId = query.get('id') || token;
    const download = await getPublicDownload(token).catch(() => null);
    if (!download && fallbackUrl) {
      app.innerHTML = `<main class="auth-shell"><section class="auth-card public-download"><div class="brand-mark">A</div><p class="eyebrow">ARALU COLOMBIA</p><h1>Descarga de fotografía</h1><img class="public-photo" src="${escapeHtml(fallbackUrl)}" alt="Fotografía disponible para descarga"><p class="muted">ID de fotografía: ${escapeHtml(fallbackId)}</p><a class="button button-primary" download="fotografia.jpg" href="${escapeHtml(fallbackUrl)}">Descargar fotografía</a></section></main>`;
      return;
    }
    if (!download || download.publico === false) throw new Error('Enlace no disponible.');
    const attachmentUrl = download.publicId ? downloadUrl(download.publicId) : download.url;
    app.innerHTML = `<main class="auth-shell"><section class="auth-card public-download"><div class="brand-mark">A</div><p class="eyebrow">ARALÚ COLOMBIA</p><h1>Descarga de fotografía</h1><img class="public-photo" src="${escapeHtml(download.url)}" alt="Fotografía disponible para descarga"><p class="muted">ID de fotografía: ${escapeHtml(download.fotografiaId)}</p><a class="button button-primary" download="fotografia.jpg" href="${escapeHtml(attachmentUrl)}">Descargar fotografía</a></section></main>`;
  } catch (error) { app.innerHTML = `<main class="auth-shell"><section class="auth-card"><h1>Enlace no disponible</h1><p class="muted">Esta descarga no existe o ya no está disponible.</p></section></main>`; }
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-select-fund]');
  if (!button) return;
  event.preventDefault();
  openPhotoFlow(button.dataset.selectFund);
});
window.addEventListener('hashchange', () => { document.querySelectorAll('.modal-backdrop').forEach((modal) => modal.remove()); if (isPublicRoute()) renderPublicDownload(location.hash.split('/').pop()); });

function renderCaptureFormLegacy2(modal, fund, keepRecord) {
  let stream = null;
  let capturedFile = null;
  const panel = modal.querySelector('.photo-flow-modal');
  panel.innerHTML = `<button class="icon-button close-flow">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Tomar fotografía</h3><p class="muted">${keepRecord ? 'Escribe únicamente el número de documento.' : 'Esta imagen se guardará como sin dueño.'}</p><form id="capture-form" class="capture-form">${keepRecord ? '<label>Número de documento<input name="documento" inputmode="numeric" required placeholder="Número de documento"></label>' : ''}<div class="camera-box"><video id="live-camera" autoplay playsinline muted></video><canvas id="camera-canvas" hidden></canvas><div id="camera-status" class="camera-status">Solicitando acceso a la cámara…</div></div><div class="camera-actions"><button class="button button-secondary" type="button" id="start-camera">Activar cámara</button><button class="button button-primary" type="button" id="take-photo" disabled>Tomar foto</button></div><label class="file-fallback">O elegir una imagen<input id="fallback-image" type="file" accept="image/jpeg,image/png,image/webp"></label><img id="capture-preview" class="capture-preview" hidden alt="Vista previa de la fotografía"><button class="button button-primary" type="submit">Guardar fotografía</button></form>`;
  const video = panel.querySelector('#live-camera');
  const canvas = panel.querySelector('#camera-canvas');
  const status = panel.querySelector('#camera-status');
  const takeButton = panel.querySelector('#take-photo');
  const preview = panel.querySelector('#capture-preview');

  const stopCamera = () => {
    if (stream) stream.getTracks().forEach((track) => track.stop());
    stream = null;
    video.srcObject = null;
    takeButton.disabled = true;
  };
  const showPreview = (file) => {
    capturedFile = file;
    preview.src = URL.createObjectURL(file);
    preview.hidden = false;
  };
  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      status.textContent = 'Este navegador no ofrece acceso a la cámara. Puedes elegir una imagen.';
      return;
    }
    stopCamera();
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      video.srcObject = stream;
      await video.play();
      takeButton.disabled = false;
      status.textContent = 'Cámara activa. Encuadra y toma la foto.';
    } catch (error) {
      status.textContent = 'No se pudo abrir la cámara. Revisa los permisos del navegador.';
      notify('Permite el acceso a la cámara. En PC se usará la webcam y en otros equipos, la cámara disponible.', 'error');
    }
  };
  panel.querySelector('.close-flow').addEventListener('click', () => { stopCamera(); modal.remove(); });
  panel.querySelector('#start-camera').addEventListener('click', startCamera);
  takeButton.addEventListener('click', async () => {
    if (!video.videoWidth || !video.videoHeight) return;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96));
    if (!blob) return notify('No fue posible capturar la imagen.', 'error');
    showPreview(new File([blob], `foto-capturada-${Date.now()}.jpg`, { type: 'image/jpeg' }));
    status.textContent = 'Foto capturada. Puedes guardarla o volver a tomarla.';
  });
  panel.querySelector('#fallback-image').addEventListener('change', (event) => {
    const [file] = event.target.files;
    if (file) showPreview(file);
  });
  panel.querySelector('#capture-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!capturedFile) return notify('Toma una foto o elige una imagen antes de continuar.', 'error');
    const form = new FormData(event.currentTarget);
    try {
      busy(true);
      const image = await optimizePhoto(capturedFile);
      const uploaded = await uploadImage(image);
      const photo = { fondoId: fund.id, fondoNombre: fund.nombre, documento: keepRecord ? form.get('documento').trim() : null, sinDueno: !keepRecord, publicId: uploaded.public_id, url: uploaded.secure_url, estado: 'Disponible', creadoPor: state.user.uid };
      const photoRef = await createPhoto(photo);
      const token = crypto.randomUUID();
      await createPublicDownload(token, { fotografiaId: photoRef.id, publicId: uploaded.public_id, url: uploaded.secure_url, usuarioId: state.user.uid });
      await recordAudit({ accion: 'crear_fotografia', entidad: 'fotografias', entidadId: photoRef.id, usuarioId: state.user.uid, detalle: keepRecord ? `Documento ${photo.documento}` : 'Sin dueño' });
      stopCamera();
      const publicUrl = downloadUrl(uploaded.public_id);
      panel.innerHTML = `<span class="eyebrow">REGISTRO COMPLETADO</span><h3>Fotografía guardada</h3><p class="muted">ID de fotografía: <strong>${escapeHtml(photoRef.id)}</strong></p><div class="flow-choice"><button class="button button-primary" data-create-pdf>Descargar PDF</button><a class="button button-secondary" href="${escapeHtml(publicUrl)}" target="_blank" rel="noreferrer">Abrir descarga pública</a></div>`;
      panel.querySelector('[data-create-pdf]').addEventListener('click', () => downloadPhotoPdf(photoRef.id, publicUrl, uploaded.secure_url));
    } catch (error) {
      notify(`No se pudo guardar la fotografía: ${error.message}`, 'error');
    } finally {
      busy(false);
    }
  });
  startCamera();
}

function renderCaptureFormLegacy3(modal, fund, keepRecord) {
  let stream = null;
  let capturedFile = null;
  const panel = modal.querySelector('.photo-flow-modal');
  panel.innerHTML = keepRecord ? `<button class="icon-button close-flow">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Identificar registro</h3><p class="muted">Antes de abrir la cámara, escribe el número de documento que se conservará con la fotografía.</p><form id="document-step" class="capture-form"><label>Número de documento<input name="documento" inputmode="numeric" required autofocus placeholder="Número de documento"></label><button class="button button-primary" type="submit">Continuar a la cámara</button></form>` : `<button class="icon-button close-flow">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Preparar cámara</h3><p class="muted">La fotografía se guardará como sin dueño.</p><button class="button button-primary" id="open-camera-step" type="button">Abrir cámara</button>`;
  const stopCamera = () => { if (stream) stream.getTracks().forEach((track) => track.stop()); stream = null; };
  const close = () => { stopCamera(); modal.remove(); };
  panel.querySelector('.close-flow').addEventListener('click', close);
  const openCamera = (documento = null) => {
    panel.innerHTML = `<button class="icon-button close-flow" type="button">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Tomar fotografía</h3><p class="muted">Fondo seleccionado: <strong>${escapeHtml(fund.nombre)}</strong>. Colócate frente a la cámara y captura la imagen.</p><form id="capture-form" class="capture-form"><div class="camera-box camera-composition" style="background-image:url('${escapeHtml(fund.url)}')"><video id="live-camera" autoplay playsinline muted></video><canvas id="camera-canvas" hidden></canvas><div id="camera-status" class="camera-status">Solicitando acceso a la cámara…</div></div><div class="selected-background"><span>Fondo seleccionado</span><img src="${escapeHtml(fund.url)}" alt="Fondo ${escapeHtml(fund.nombre)}"></div><div class="camera-actions"><button class="button button-secondary" type="button" id="start-camera">Activar cámara</button><button class="button button-primary" type="button" id="take-photo" disabled>Tomar foto</button></div><img id="capture-preview" class="capture-preview" hidden alt="Vista previa de la fotografía"><button class="button button-primary" type="submit">Guardar y generar QR</button></form>`;
    const video = panel.querySelector('#live-camera');
    const canvas = panel.querySelector('#camera-canvas');
    const status = panel.querySelector('#camera-status');
    const takeButton = panel.querySelector('#take-photo');
    const preview = panel.querySelector('#capture-preview');
    panel.querySelector('.close-flow').addEventListener('click', close);
    const showPreview = (file) => { capturedFile = file; preview.src = URL.createObjectURL(file); preview.hidden = false; };
    const startCamera = async () => { if (!navigator.mediaDevices?.getUserMedia) { status.textContent = 'Este navegador no ofrece cámara. No se puede continuar sin capturar una foto.'; return; } stopCamera(); try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); video.srcObject = stream; await video.play(); takeButton.disabled = false; status.textContent = 'Cámara activa. El fondo seleccionado se muestra detrás de la vista.'; } catch (error) { status.textContent = 'No se pudo abrir la cámara. Revisa los permisos del navegador.'; notify('Debes permitir la cámara para tomar la fotografía.', 'error'); } };
    panel.querySelector('#start-camera').addEventListener('click', startCamera);
    takeButton.addEventListener('click', async () => { if (!video.videoWidth || !video.videoHeight) return; canvas.width = video.videoWidth; canvas.height = video.videoHeight; canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height); const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96)); if (!blob) return notify('No fue posible capturar la imagen.', 'error'); showPreview(new File([blob], `foto-capturada-${Date.now()}.jpg`, { type: 'image/jpeg' })); status.textContent = 'Foto capturada. Pulsa “Guardar y generar QR” para finalizar.'; });
    panel.querySelector('#capture-form').addEventListener('submit', async (event) => { event.preventDefault(); if (!capturedFile) return notify('Toma la fotografía antes de continuar.', 'error'); try { busy(true); const uploaded = await uploadImage(await optimizePhoto(capturedFile)); const photo = { fondoId: fund.id, fondoNombre: fund.nombre, documento, sinDueno: !keepRecord, publicId: uploaded.public_id, url: uploaded.secure_url, originalPublicId: uploaded.public_id, originalUrl: uploaded.secure_url, estado: 'Disponible', creadoPor: state.user.uid }; const photoRef = await createPhoto(photo); const token = crypto.randomUUID(); await createPublicDownload(token, { fotografiaId: photoRef.id, publicId: uploaded.public_id, url: uploaded.secure_url, usuarioId: state.user.uid }); await recordAudit({ accion: 'crear_fotografia', entidad: 'fotografias', entidadId: photoRef.id, usuarioId: state.user.uid, detalle: keepRecord ? `Documento ${documento}` : 'Sin dueño' }); stopCamera(); const publicUrl = `${window.location.origin}${window.location.pathname}#/descargar/${token}`; const qrDataUrl = await QRCode.toDataURL(publicUrl, { width: 640, margin: 2, errorCorrectionLevel: 'H' }); panel.innerHTML = `<span class="eyebrow">REGISTRO COMPLETADO</span><h3>Fotografía guardada</h3><p class="muted">ID de fotografía: <strong>${escapeHtml(photoRef.id)}</strong></p><img class="generated-qr" src="${qrDataUrl}" alt="Código QR de descarga"><div class="flow-choice"><a class="button button-primary" download="codigo-qr.png" href="${qrDataUrl}">Descargar QR</a><a class="button button-secondary" href="${escapeHtml(publicUrl)}" target="_blank" rel="noreferrer">Abrir descarga pública</a></div>`; await recordQrDownload({ fotografiaId: photoRef.id, usuarioId: state.user.uid, url: publicUrl }); } catch (error) { notify(`No se pudo guardar la fotografía: ${error.message}`, 'error'); } finally { busy(false); } });
    startCamera();
  };
  if (keepRecord) panel.querySelector('#document-step').addEventListener('submit', (event) => { event.preventDefault(); const documento = new FormData(event.currentTarget).get('documento').trim(); if (documento) openCamera(documento); });
  else panel.querySelector('#open-camera-step').addEventListener('click', () => openCamera());
}

function renderSearch(content) { content.innerHTML = `<div class="section-heading"><div><h3>Consulta por documento</h3><p>Busca fotografías registradas y también las que quedaron sin dueño.</p></div></div><form id="search-form" class="search-form"><input name="documento" required placeholder="Escribe el número de documento"><button class="button button-primary" type="submit">Buscar</button><button class="button button-secondary" type="button" id="search-unowned">Ver sin dueño</button></form><div id="search-results"></div>`; const result = document.querySelector('#search-results'); const showResults = (photos, message) => { result.innerHTML = photos.length ? `<div class="results-grid">${photos.map(photoResult).join('')}</div>` : `<div class="empty-state"><strong>Sin resultados</strong><p>${message}</p></div>`; }; document.querySelector('#search-form').addEventListener('submit', async (event) => { event.preventDefault(); const documento = new FormData(event.currentTarget).get('documento').trim(); result.innerHTML = '<div class="loading-state">Buscando…</div>'; try { showResults(await listPhotosByDocument(documento), 'No existe una fotografía asociada a ese documento.'); } catch (error) { result.innerHTML = `<div class="empty-state"><strong>No fue posible realizar la consulta</strong><p>${escapeHtml(error.message)}</p></div>`; } }); document.querySelector('#search-unowned').addEventListener('click', async () => { result.innerHTML = '<div class="loading-state">Cargando fotografías sin dueño…</div>'; try { showResults(await listPhotosWithoutOwner(), 'No hay fotografías sin dueño registradas.'); } catch (error) { result.innerHTML = `<div class="empty-state"><strong>No fue posible realizar la consulta</strong><p>${escapeHtml(error.message)}</p></div>`; } }); }
function photoResult(photo) { const imageUrl = photo.thumbnailUrl || photo.processedUrl || photo.url || photo.originalUrl; const label = photo.sinDueno ? 'Sin dueño' : (photo.documento || 'Sin documento'); return `<article class="result-card"><img src="${escapeHtml(imageUrl)}" alt="Fotografía registrada"><div class="result-body"><span class="eyebrow">${escapeHtml(label)}</span><h3>${escapeHtml(photo.nombrePersona || photo.fondoNombre || 'Fotografía')}</h3><small>Registrada ${dateText(photo.createdAt)}</small><div class="result-actions"><a class="button button-secondary" href="${escapeHtml(photo.processedUrl || photo.url || photo.originalUrl)}" target="_blank" rel="noreferrer">Ver imagen</a><button class="button button-primary" data-qr-photo="${photo.id}" data-qr-public-id="${escapeHtml(photo.processedPublicId || photo.publicId || '')}" data-qr-url="${escapeHtml(photo.processedUrl || photo.url || photo.originalUrl)}">Generar QR de descarga</button></div></div></article>`; }

function renderCaptureForm(modal, fund, keepRecord) {
  let stream = null;
  let segmenter = null;
  let animationFrame = null;
  let processingFrame = false;
  const panel = modal.querySelector('.photo-flow-modal');
  panel.innerHTML = keepRecord ? `<button class="icon-button close-flow" type="button">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Identificar registro</h3><p class="muted">Escribe el número de documento antes de abrir la cámara.</p><form id="document-step" class="capture-form"><label>Número de documento<input name="documento" inputmode="numeric" required autofocus placeholder="Número de documento"></label><button class="button button-primary" type="submit">Continuar</button></form>` : `<button class="icon-button close-flow" type="button">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Preparar fotografía</h3><p class="muted">La imagen se guardará como sin dueño.</p><button class="button button-primary" id="open-camera-step" type="button">Preparar cámara</button>`;
  const stopCamera = () => { if (animationFrame) cancelAnimationFrame(animationFrame); animationFrame = null; if (stream) stream.getTracks().forEach((track) => track.stop()); stream = null; if (segmenter) { segmenter.close(); segmenter = null; } };
  const close = () => { stopCamera(); modal.remove(); };
  panel.querySelector('.close-flow').addEventListener('click', close);
  const openCamera = (documento = null) => {
    panel.innerHTML = `<button class="icon-button close-flow" type="button">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Preparar fotografía</h3><p class="muted">La segmentación está activa. Solo tú aparecerás sobre el fondo seleccionado.</p><form id="capture-form" class="capture-form"><div class="camera-box camera-composition"><canvas id="segmented-camera" class="camera-output"></canvas><video id="live-camera" class="camera-source" autoplay playsinline muted></video><div id="camera-status" class="camera-status">Preparando cámara…</div></div><div class="camera-actions"><button class="button button-primary" type="button" id="take-photo" disabled>Tomar foto</button></div></form>`;
    const video = panel.querySelector('#live-camera');
    const output = panel.querySelector('#segmented-camera');
    const outputContext = output.getContext('2d');
    const personCanvas = document.createElement('canvas');
    const personContext = personCanvas.getContext('2d');
    const maskCanvas = document.createElement('canvas');
    const maskContext = maskCanvas.getContext('2d', { willReadFrequently: true });
    const rawCapture = document.createElement('canvas');
    const rawCaptureContext = rawCapture.getContext('2d');
    const background = new Image();
    background.crossOrigin = 'anonymous';
    background.src = fund.url;
    const cameraBox = panel.querySelector('.camera-box');
    const applyBackgroundAspect = () => {
      if (background.naturalWidth && background.naturalHeight) {
        cameraBox.style.aspectRatio = `${background.naturalWidth} / ${background.naturalHeight}`;
      }
    };
    if (background.complete) applyBackgroundAspect();
    else background.addEventListener('load', applyBackgroundAspect, { once: true });
    const drawCover = (context, image, width, height) => {
      if (!image.naturalWidth || !image.naturalHeight) return;
      const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight);
      const drawWidth = image.naturalWidth * scale;
      const drawHeight = image.naturalHeight * scale;
      context.drawImage(image, (width - drawWidth) / 2, (height - drawHeight) / 2, drawWidth, drawHeight);
    };
    const drawMirrored = (context, image, width, height) => {
      context.save();
      context.translate(width, 0);
      context.scale(-1, 1);
      context.drawImage(image, 0, 0, width, height);
      context.restore();
    };
    const status = panel.querySelector('#camera-status');
    const takeButton = panel.querySelector('#take-photo');
    panel.querySelector('.close-flow').addEventListener('click', close);
    const stopBeforeProcess = () => { if (animationFrame) cancelAnimationFrame(animationFrame); animationFrame = null; if (stream) stream.getTracks().forEach((track) => track.stop()); stream = null; if (segmenter) { segmenter.close(); segmenter = null; } };
    const saveComposition = async (documento) => {
      takeButton.disabled = true;
      status.textContent = 'Procesando fotografía y mejorando calidad…';
      rawCapture.width = video.videoWidth;
      rawCapture.height = video.videoHeight;
      drawMirrored(rawCaptureContext, video, rawCapture.width, rawCapture.height);
      stopBeforeProcess();
      try {
        const enhanced = document.createElement('canvas');
        enhanced.width = output.width;
        enhanced.height = output.height;
        const enhancedContext = enhanced.getContext('2d');
        enhancedContext.imageSmoothingEnabled = true;
        enhancedContext.imageSmoothingQuality = 'high';
        enhancedContext.filter = 'contrast(1.04) saturate(1.04)';
        personCanvas.width = rawCapture.width;
        personCanvas.height = rawCapture.height;
        personContext.clearRect(0, 0, personCanvas.width, personCanvas.height);
        personContext.globalCompositeOperation = 'source-over';
        personContext.drawImage(rawCapture, 0, 0);
        personContext.globalCompositeOperation = 'destination-in';
        drawMirrored(personContext, maskCanvas, personCanvas.width, personCanvas.height);
        personContext.globalCompositeOperation = 'source-over';
        drawCover(enhancedContext, background, enhanced.width, enhanced.height);
        enhancedContext.drawImage(personCanvas, 0, 0, enhanced.width, enhanced.height);
        const blob = await new Promise((resolve) => enhanced.toBlob(resolve, 'image/jpeg', 0.98));
        if (!blob) throw new Error('No fue posible procesar la fotografía.');
        const uploaded = await uploadImage(await optimizePhoto(new File([blob], `foto-final-${Date.now()}.jpg`, { type: 'image/jpeg' })));
        const photo = { fondoId: fund.id, fondoNombre: fund.nombre, documento, sinDueno: !keepRecord, publicId: uploaded.public_id, url: uploaded.secure_url, originalPublicId: uploaded.public_id, originalUrl: uploaded.secure_url, estado: 'Disponible', creadoPor: state.user.uid };
        const photoRef = await createPhoto(photo);
        const token = crypto.randomUUID();
        await createPublicDownload(token, { fotografiaId: photoRef.id, publicId: uploaded.public_id, url: uploaded.secure_url, usuarioId: state.user.uid });
        await recordAudit({ accion: 'crear_fotografia', entidad: 'fotografias', entidadId: photoRef.id, usuarioId: state.user.uid, detalle: keepRecord ? `Documento ${documento}` : 'Sin dueño' });
        const publicUrl = downloadUrl(uploaded.public_id);
        const qrDataUrl = await QRCode.toDataURL(publicUrl, { width: 640, margin: 2, errorCorrectionLevel: 'H' });
        panel.innerHTML = `<span class="eyebrow">REGISTRO COMPLETADO</span><h3>Fotografía guardada</h3><img class="final-photo" src="${escapeHtml(uploaded.secure_url)}" alt="Fotografía final procesada"><p class="muted">ID de fotografía: <strong>${escapeHtml(photoRef.id)}</strong></p><img class="generated-qr" src="${qrDataUrl}" alt="Código QR de descarga"><div class="flow-choice"><a class="button button-primary" download="codigo-qr.png" href="${qrDataUrl}">Descargar QR</a><a class="button button-secondary" href="${escapeHtml(publicUrl)}" target="_blank" rel="noreferrer">Abrir descarga pública</a></div>`;
        await recordQrDownload({ fotografiaId: photoRef.id, usuarioId: state.user.uid, url: publicUrl });
      } catch (error) {
        notify(`No se pudo procesar la fotografía: ${error.message}`, 'error');
        status.textContent = 'No se pudo procesar. Puedes cerrar e intentarlo de nuevo.';
        takeButton.disabled = false;
      } finally { busy(false); }
    };
    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) { status.textContent = 'Este navegador no ofrece cámara.'; return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'user' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        video.srcObject = stream;
        await video.play();
        if (!background.complete) await new Promise((resolve) => background.addEventListener('load', resolve, { once: true }));
        segmenter = new SelfieSegmentation({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/${file}` });
        segmenter.setOptions({ modelSelection: 1 });
        segmenter.onResults((results) => { if (!video.videoWidth) return; output.width = video.videoWidth; output.height = video.videoHeight; personCanvas.width = output.width; personCanvas.height = output.height; maskCanvas.width = output.width; maskCanvas.height = output.height; maskContext.clearRect(0, 0, maskCanvas.width, maskCanvas.height); maskContext.filter = 'blur(1px)'; maskContext.drawImage(results.segmentationMask, 0, 0, maskCanvas.width, maskCanvas.height); maskContext.filter = 'none'; const maskData = maskContext.getImageData(0, 0, maskCanvas.width, maskCanvas.height); for (let index = 0; index < maskData.data.length; index += 4) { const confidence = maskData.data[index] / 255; const normalized = Math.max(0, Math.min(1, (confidence - 0.34) / 0.32)); const smooth = normalized * normalized * (3 - 2 * normalized); const alpha = Math.round(smooth * 255); maskData.data[index] = 255; maskData.data[index + 1] = 255; maskData.data[index + 2] = 255; maskData.data[index + 3] = alpha; } maskContext.putImageData(maskData, 0, 0); personContext.clearRect(0, 0, personCanvas.width, personCanvas.height); personContext.globalCompositeOperation = 'source-over'; personContext.filter = 'none'; personContext.drawImage(results.image, 0, 0, personCanvas.width, personCanvas.height); personContext.globalCompositeOperation = 'destination-in'; personContext.drawImage(maskCanvas, 0, 0, personCanvas.width, personCanvas.height); personContext.globalCompositeOperation = 'source-over'; outputContext.clearRect(0, 0, output.width, output.height); drawCover(outputContext, background, output.width, output.height); outputContext.save(); outputContext.translate(output.width, 0); outputContext.scale(-1, 1); outputContext.drawImage(personCanvas, 0, 0); outputContext.restore(); });
        await segmenter.initialize();
        const renderLoop = async () => { if (video.readyState >= 2 && !processingFrame) { processingFrame = true; try { await segmenter.send({ image: video }); } finally { processingFrame = false; } } animationFrame = requestAnimationFrame(renderLoop); };
        renderLoop();
        takeButton.disabled = false;
        status.textContent = 'Listo. Toma la foto cuando quieras.';
      } catch (error) { status.textContent = 'No se pudo preparar la cámara.'; notify('Permite la cámara y verifica tu conexión para cargar la segmentación.', 'error'); }
    };
    takeButton.addEventListener('click', () => saveComposition(documento));
    startCamera();
  };
  if (keepRecord) panel.querySelector('#document-step').addEventListener('submit', (event) => { event.preventDefault(); const documento = new FormData(event.currentTarget).get('documento').trim(); if (documento) openCamera(documento); });
  else panel.querySelector('#open-camera-step').addEventListener('click', () => openCamera());
}

function renderCaptureFormLegacy4(modal, fund, keepRecord) {
  let stream = null;
  let segmenter = null;
  let animationFrame = null;
  let processing = false;
  let capturedFile = null;
  const panel = modal.querySelector('.photo-flow-modal');
  panel.innerHTML = keepRecord ? `<button class="icon-button close-flow" type="button">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Identificar registro</h3><p class="muted">Antes de abrir la cámara, escribe el número de documento que se conservará con la fotografía.</p><form id="document-step" class="capture-form"><label>Número de documento<input name="documento" inputmode="numeric" required autofocus placeholder="Número de documento"></label><button class="button button-primary" type="submit">Continuar a la cámara</button></form>` : `<button class="icon-button close-flow" type="button">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Preparar cámara</h3><p class="muted">La fotografía se guardará como sin dueño.</p><button class="button button-primary" id="open-camera-step" type="button">Abrir cámara</button>`;
  const stopCamera = () => { if (animationFrame) cancelAnimationFrame(animationFrame); animationFrame = null; if (stream) stream.getTracks().forEach((track) => track.stop()); stream = null; if (segmenter) { segmenter.close(); segmenter = null; } };
  const close = () => { stopCamera(); modal.remove(); };
  panel.querySelector('.close-flow').addEventListener('click', close);
  const openCamera = (documento = null) => {
    panel.innerHTML = `<button class="icon-button close-flow" type="button">×</button><span class="eyebrow">${escapeHtml(fund.nombre)}</span><h3>Tomar fotografía</h3><p class="muted">La IA quitará el fondo real y conservará únicamente tu persona.</p><form id="capture-form" class="capture-form"><div class="camera-box camera-composition"><canvas id="segmented-camera" class="camera-output"></canvas><video id="live-camera" class="camera-source" autoplay playsinline muted></video><div id="camera-status" class="camera-status">Solicitando acceso a la cámara…</div></div><div class="selected-background"><span>Fondo aplicado detrás de la persona</span><img src="${escapeHtml(fund.url)}" alt="Fondo ${escapeHtml(fund.nombre)}"></div><div class="camera-actions"><button class="button button-secondary" type="button" id="start-camera">Activar cámara</button><button class="button button-primary" type="button" id="take-photo" disabled>Tomar foto</button></div><img id="capture-preview" class="capture-preview" hidden alt="Vista previa de la fotografía"><button class="button button-primary" type="submit">Guardar y generar QR</button></form>`;
    const video = panel.querySelector('#live-camera');
    const output = panel.querySelector('#segmented-camera');
    const outputContext = output.getContext('2d');
    const personCanvas = document.createElement('canvas');
    const personContext = personCanvas.getContext('2d');
    const background = new Image();
    background.crossOrigin = 'anonymous';
    background.src = fund.url;
    const status = panel.querySelector('#camera-status');
    const takeButton = panel.querySelector('#take-photo');
    const preview = panel.querySelector('#capture-preview');
    panel.querySelector('.close-flow').addEventListener('click', close);
    const showPreview = (file) => { capturedFile = file; preview.src = URL.createObjectURL(file); preview.hidden = false; };
    const drawRaw = () => { if (video.videoWidth) { output.width = video.videoWidth; output.height = video.videoHeight; outputContext.drawImage(video, 0, 0, output.width, output.height); } };
    const startSegmentation = async () => {
      segmenter = new SelfieSegmentation({ locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation@0.1.1675465747/${file}` });
      segmenter.setOptions({ modelSelection: 1 });
      segmenter.onResults((results) => { if (!video.videoWidth) return; output.width = video.videoWidth; output.height = video.videoHeight; personCanvas.width = output.width; personCanvas.height = output.height; personContext.clearRect(0, 0, personCanvas.width, personCanvas.height); personContext.globalCompositeOperation = 'source-over'; personContext.drawImage(results.image, 0, 0, personCanvas.width, personCanvas.height); personContext.globalCompositeOperation = 'destination-in'; personContext.drawImage(results.segmentationMask, 0, 0, personCanvas.width, personCanvas.height); outputContext.clearRect(0, 0, output.width, output.height); outputContext.drawImage(background, 0, 0, output.width, output.height); outputContext.drawImage(personCanvas, 0, 0); });
      await segmenter.initialize();
      const renderLoop = async () => { if (video.readyState >= 2 && !processing) { processing = true; try { await segmenter.send({ image: video }); } finally { processing = false; } } animationFrame = requestAnimationFrame(renderLoop); };
      renderLoop();
      takeButton.disabled = false;
      status.textContent = 'Cámara activa: solo tu persona queda sobre el fondo seleccionado.';
    };
    const startCamera = async () => { if (!navigator.mediaDevices?.getUserMedia) { status.textContent = 'Este navegador no ofrece cámara.'; return; } stopCamera(); try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false }); video.srcObject = stream; await video.play(); status.textContent = 'Cargando segmentación de persona…'; await startSegmentation(); } catch (error) { status.textContent = 'No se pudo iniciar la cámara o la segmentación.'; notify('Permite la cámara y verifica que tengas conexión para cargar el modelo de segmentación.', 'error'); } };
    panel.querySelector('#start-camera').addEventListener('click', startCamera);
    takeButton.addEventListener('click', async () => { if (!output.width || !output.height) return; const blob = await new Promise((resolve) => output.toBlob(resolve, 'image/jpeg', 0.96)); if (!blob) return notify('No fue posible capturar la composición.', 'error'); showPreview(new File([blob], `foto-segmentada-${Date.now()}.jpg`, { type: 'image/jpeg' })); status.textContent = 'Composición capturada. Pulsa “Guardar y generar QR”.'; });
    panel.querySelector('#capture-form').addEventListener('submit', async (event) => { event.preventDefault(); if (!capturedFile) return notify('Toma la fotografía antes de continuar.', 'error'); try { busy(true); const uploaded = await uploadImage(await optimizePhoto(capturedFile)); const photo = { fondoId: fund.id, fondoNombre: fund.nombre, documento, sinDueno: !keepRecord, publicId: uploaded.public_id, url: uploaded.secure_url, originalPublicId: uploaded.public_id, originalUrl: uploaded.secure_url, estado: 'Disponible', creadoPor: state.user.uid }; const photoRef = await createPhoto(photo); const token = crypto.randomUUID(); await createPublicDownload(token, { fotografiaId: photoRef.id, publicId: uploaded.public_id, url: uploaded.secure_url, usuarioId: state.user.uid }); await recordAudit({ accion: 'crear_fotografia', entidad: 'fotografias', entidadId: photoRef.id, usuarioId: state.user.uid, detalle: keepRecord ? `Documento ${documento}` : 'Sin dueño' }); stopCamera(); const publicUrl = `${window.location.origin}${window.location.pathname}#/descargar/${token}`; const qrDataUrl = await QRCode.toDataURL(publicUrl, { width: 640, margin: 2, errorCorrectionLevel: 'H' }); panel.innerHTML = `<span class="eyebrow">REGISTRO COMPLETADO</span><h3>Fotografía guardada</h3><p class="muted">ID de fotografía: <strong>${escapeHtml(photoRef.id)}</strong></p><img class="generated-qr" src="${qrDataUrl}" alt="Código QR de descarga"><div class="flow-choice"><a class="button button-primary" download="codigo-qr.png" href="${qrDataUrl}">Descargar QR</a><a class="button button-secondary" href="${escapeHtml(publicUrl)}" target="_blank" rel="noreferrer">Abrir descarga pública</a></div>`; await recordQrDownload({ fotografiaId: photoRef.id, usuarioId: state.user.uid, url: publicUrl }); } catch (error) { notify(`No se pudo guardar la fotografía: ${error.message}`, 'error'); } finally { busy(false); } });
    startCamera();
  };
  if (keepRecord) panel.querySelector('#document-step').addEventListener('submit', (event) => { event.preventDefault(); const documento = new FormData(event.currentTarget).get('documento').trim(); if (documento) openCamera(documento); });
  else panel.querySelector('#open-camera-step').addEventListener('click', () => openCamera());
}
