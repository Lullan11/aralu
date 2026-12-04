import { defineConfig, loadEnv } from 'vite';

function araluAiPlugin(openAiKey) {
  return {
    name: 'aralu-ai-character',
    configureServer(server) {
      server.middlewares.use('/api/aralu-character', async (request, response, next) => {
        if (request.method !== 'POST') return next();
        if (!openAiKey || !openAiKey.startsWith('sk-')) {
          response.statusCode = 503;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: 'Configura una OPENAI_API_KEY válida del tipo sk-... en el entorno del servidor y reinicia Vite.' }));
          return;
        }
        try {
          let raw = '';
          for await (const chunk of request) raw += chunk;
          const { imageDataUrl, profile } = JSON.parse(raw || '{}');
          if (!imageDataUrl?.startsWith('data:image/')) throw new Error('La selfie no tiene un formato válido.');
          const [, encoded] = imageDataUrl.split(',', 2);
          const imageBuffer = Buffer.from(encoded, 'base64');
          const form = new FormData();
          form.append('model', 'gpt-image-1');
          form.append('image', new Blob([imageBuffer], { type: 'image/jpeg' }), 'selfie.jpg');
          form.append('prompt', `Transforma esta selfie en un personaje ilustrado de ARALU. Conserva con precisión los rasgos, peinado, expresión y pose de la persona. Crea una ilustración limpia, colorida y de alta calidad, con acabado de personaje coleccionable, sin texto, sin cambiar la identidad. Personalidad del personaje: ${profile || 'Explorador'}.`);
          form.append('size', '1024x1024');
          form.append('quality', 'high');
          const openAiResponse = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers: { Authorization: `Bearer ${openAiKey}` }, body: form });
          const payload = await openAiResponse.json();
          if (!openAiResponse.ok) throw new Error(payload?.error?.message || 'OpenAI rechazó la generación.');
          const generated = payload?.data?.[0]?.b64_json;
          if (!generated) throw new Error('OpenAI no devolvió una imagen.');
          response.statusCode = 200;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ imageDataUrl: `data:image/png;base64,${generated}` }));
        } catch (error) {
          response.statusCode = 500;
          response.setHeader('Content-Type', 'application/json');
          response.end(JSON.stringify({ error: error.message }));
        }
      });
    }
  };
}

// Relativo para que funcione tanto en un dominio propio como en GitHub Pages de un repositorio.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return { base: './', plugins: [araluAiPlugin(env.OPENAI_API_KEY || process.env.OPENAI_API_KEY)] };
});
