# Aralú Colombia

Base de integración para el proyecto Firebase `aralucolombia` y la cuenta Cloudinary `aralucolombia`.

## Desarrollo

```bash
npm install
npm run dev
```

Las variables locales se encuentran en `.env` y la plantilla sin valores en `.env.example`. `.env` está excluido de Git.

## Firebase

- La inicialización está centralizada en `src/config/firebase.js`.
- El cliente no implementa registro público; las cuentas de operadores deben crearse desde Firebase Console o un backend con Admin SDK.
- `firestore.rules` y `firestore.indexes.json` deben desplegarse con una cuenta autorizada:

```bash
firebase deploy --only firestore:rules,firestore:indexes
```

Antes del despliegue, revisar las reglas en el emulador o en una revisión controlada. La aplicación no realiza escrituras automáticas de prueba.

## Cloudinary

El preset `ibvkewc0` debe existir como Unsigned Upload Preset en la cuenta indicada y debe tener restricciones de formato, tamaño, carpeta y transformaciones. El frontend solo usa el cloud name y el preset público; nunca contiene el API Secret.

Las cargas reales deben invocarse desde una acción autenticada de la aplicación y persistir en Firestore el `public_id` retornado por Cloudinary.

## GitHub Pages

El proyecto incluye `.github/workflows/deploy-pages.yml`. Para usarlo, crea en el repositorio los ocho secrets `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_CLOUDINARY_CLOUD_NAME` y `VITE_CLOUDINARY_UPLOAD_PRESET`. Después selecciona **Settings → Pages → GitHub Actions** y publica la rama `main`.

En Firebase Authentication agrega el dominio de GitHub Pages a **Authorized domains**. GitHub Pages sirve el frontend estático; Firebase y Cloudinary continúan siendo los servicios de autenticación, base de datos y almacenamiento.
