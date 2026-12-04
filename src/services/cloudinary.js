const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

if (!cloudName || !uploadPreset) {
  throw new Error('Faltan variables de Cloudinary. Revisa el archivo .env.');
}

const uploadEndpoint = `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`;

const folders = Object.freeze({
  fundActive: 'aralucolombia/fondos/activos',
  fundHistorical: 'aralucolombia/fondos/historicos',
  photoOriginal: 'aralucolombia/fotografias/originales',
  photoProcessed: 'aralucolombia/fotografias/procesadas',
  photoThumbnail: 'aralucolombia/fotografias/miniaturas',
  resources: 'aralucolombia/recursos'
});

export async function uploadImage(file) {
  if (!(file instanceof File)) throw new TypeError('Debe proporcionarse un archivo de imagen.');
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    throw new Error('Formato no permitido. Usa JPG, PNG o WEBP.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('La imagen supera el límite de 15 MB.');
  }

  const form = new FormData();
  form.append('file', file);
  form.append('upload_preset', uploadPreset);

  const response = await fetch(uploadEndpoint, { method: 'POST', body: form });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = result.error?.message || 'Cloudinary no entregó detalles adicionales.';
    if (response.status === 401 && detail.toLowerCase().includes('unknown api key')) {
      throw new Error('Cloudinary no reconoce este entorno. Verifica el Cloud name exacto del Product Environment y el preset unsigned; este frontend no envía API Key.');
    }
    throw new Error(`Cloudinary rechazó la carga (${response.status}): ${detail}`);
  }
  return result;
}

export function imageUrl(publicId, transformations = []) {
  if (!publicId) throw new Error('El public_id es obligatorio.');
  const transformationPath = transformations.length ? `${transformations.join('/')}/` : '';
  return `https://res.cloudinary.com/${cloudName}/image/upload/${transformationPath}${publicId}`;
}

export function transformationUrl(publicId, transformations = []) {
  return imageUrl(publicId, transformations);
}

// Fuerza la descarga en celulares usando Content-Disposition de Cloudinary.
export function downloadUrl(publicId, filename = 'fotografia.jpg') {
  if (!publicId) throw new Error('El public_id es obligatorio.');
  // No agregamos la extensión al nombre de la transformación: Cloudinary
  // interpreta el punto como un separador de transformaciones.
  return imageUrl(publicId, ['fl_attachment']);
}

export async function createThumbnail(file, maxSize = 480) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88));
  return new File([blob], `miniatura-${Date.now()}.jpg`, { type: 'image/jpeg' });
}

export async function optimizePhoto(file, maxSize = 2600) {
  const bitmap = await createImageBitmap(file);
  if (Math.max(bitmap.width, bitmap.height) <= maxSize && file.type === 'image/jpeg') return file;
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.96));
  return new File([blob], `foto-optimizada-${Date.now()}.jpg`, { type: 'image/jpeg' });
}

export const cloudinaryFolders = folders;
