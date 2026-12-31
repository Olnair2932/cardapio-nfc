// Backend do Cardápio NFC: serve a página e protege as credenciais do Cloudinary.
// Credenciais SOMENTE em variáveis de ambiente do Render:
//   CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET, APP_PIN
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 10000;
const CLOUD = process.env.CLOUDINARY_CLOUD_NAME || '';
const API_KEY = process.env.CLOUDINARY_API_KEY || '';
const API_SECRET = process.env.CLOUDINARY_API_SECRET || '';
const APP_PIN = process.env.APP_PIN || '';
const FAL_KEY = process.env.FAL_KEY || '';
const PASTA = 'cardapio-nfc/lojas';

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', 'https://cardapio-nfc.onrender.com');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-app-pin');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
}
function json(res, status, obj) {
  cors(res);
  const corpo = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(corpo);
}

function pinOk(req) {
  if (!APP_PIN) return false;
  const enviado = String(req.headers['x-app-pin'] || '');
  const a = Buffer.from(enviado);
  const b = Buffer.from(APP_PIN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let dados = '';
    req.on('data', (parte) => {
      dados += parte;
      if (dados.length > 100000) reject(new Error('corpo grande demais'));
    });
    req.on('end', () => {
      try { resolve(dados ? JSON.parse(dados) : {}); } catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

function configurado() {
  return Boolean(CLOUD && API_KEY && API_SECRET);
}

async function cloudinaryVideo(metodo, caminho, corpo) {
  const auth = Buffer.from(API_KEY + ':' + API_SECRET).toString('base64');
  const resp = await fetch('https://api.cloudinary.com/v2/video/' + encodeURIComponent(CLOUD) + caminho, {
    method: metodo,
    headers: { Authorization: 'Basic ' + auth, 'Content-Type': 'application/json' },
    body: corpo ? JSON.stringify(corpo) : undefined,
  });
  const dados = await resp.json().catch(() => ({}));
  return { status: resp.status, dados };
}

async function falChamar(metodo, url, corpo, chaveUsuario) {
  const chave = String(chaveUsuario || '').trim() || FAL_KEY;
  if (!chave) return { status: 503, dados: { erro: 'A chave da IA de vídeo Pro ainda não foi colocada no servidor (Render).' } };
  if (!url.startsWith('https://queue.fal.run/fal-ai/kling-video/')) return { status: 400, dados: { erro: 'Endereço de status inválido.' } };
  const resp = await fetch(url, { method: metodo, headers: { Authorization: 'Key ' + chave, 'Content-Type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined });
  const dados = await resp.json().catch(() => ({}));
  return { status: resp.status, dados };
}
function chaveUsuarioOk(chave) {
  return !chave || (chave.length <= 200 && /^[A-Za-z0-9_\-:]+$/.test(chave));
}

const servidor = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') { cors(res); res.writeHead(204); return res.end(); }
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      const html = fs.readFileSync(path.join(__dirname, 'index.html'));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(html);
    }

    if (req.method === 'GET' && url.pathname === '/api/status') {
      return json(res, 200, { cloudinary: configurado(), pin: Boolean(APP_PIN), fal: Boolean(FAL_KEY) });
    }

    // Vídeo Pro cinematográfico (Kling via fal.ai): PIN do operador ou chave fal do próprio usuário.
    if (req.method === 'POST' && (url.pathname === '/api/video-pro' || url.pathname === '/api/video-pro/status')) {
      const corpo = await lerCorpo(req);
      const chaveUsuario = String(corpo.fal_key || '').trim();
      if (!chaveUsuarioOk(chaveUsuario)) return json(res, 400, { erro: 'Chave fal inválida.' });
      if (!chaveUsuario && !pinOk(req)) return json(res, 401, { erro: 'PIN incorreto ou cole sua chave fal.' });
      if (url.pathname === '/api/video-pro') {
        const imagem = String(corpo.image_url || '').trim();
        if (!imagem.startsWith('https://res.cloudinary.com/') || imagem.length > 500) return json(res, 400, { erro: 'Envie a foto da loja antes de gerar o vídeo Pro.' });
        const loja = String(corpo.loja || '').slice(0, 80);
        const duracao = [5, 10, 15].includes(Number(corpo.duration)) ? Number(corpo.duration) : 10;
        const metade = Math.max(2, Math.floor(duracao / 2));
        const { status, dados } = await falChamar('POST', 'https://queue.fal.run/fal-ai/kling-video/v3/standard/image-to-video', {
          start_image_url: imagem,
          multi_prompt: [
            { prompt: ('Vertical cinematic video, same presenter from the photo smiling and talking to camera in front of a real local store in Viamao, Brazil, natural daylight, realistic skin, smooth handheld camera, no invented text, no extra logos. Store: ' + (loja || 'local store')).slice(0, 512), duration: String(metade) },
            { prompt: 'Vertical cinematic video, same presenter riding a delivery motorcycle slowly past local stores in Viamao, Brazil, red delivery box, realistic motion, natural daylight, smooth tracking camera, no invented text, no extra logos.', duration: String(duracao - metade) },
          ],
          shot_type: 'customize', duration: String(duracao), generate_audio: false,
          negative_prompt: 'blur, distort, low quality, deformed text, extra logos, watermark, flickering, extra fingers', cfg_scale: 0.5,
        }, chaveUsuario);
        if (status >= 400) return json(res, status, { erro: dados.erro || dados.detail || 'A IA de vídeo Pro recusou a geração. Confira saldo e chave.' });
        return json(res, 201, { request_id: dados.request_id, status_url: dados.status_url, response_url: dados.response_url, status: 'IN_QUEUE' });
      }
      const st = await falChamar('GET', String(corpo.status_url || ''), null, chaveUsuario);
      if (st.status >= 400) return json(res, st.status, { erro: st.dados.erro || 'Não consegui consultar o vídeo Pro.' });
      const saida = { status: st.dados.status };
      if (st.dados.status === 'COMPLETED') {
        const resp2 = await falChamar('GET', String(corpo.response_url || ''), null, chaveUsuario);
        saida.url = resp2.dados.video && resp2.dados.video.url;
      }
      return json(res, 200, saida);
    }

    if (url.pathname.startsWith('/api/')) {
      if (!configurado() || !APP_PIN) {
        return json(res, 503, { erro: 'Cloudinary ainda não configurado no servidor. Configure as variáveis de ambiente no Render.' });
      }
      if (!pinOk(req)) {
        return json(res, 401, { erro: 'PIN incorreto. Confira o PIN do operador e tente de novo.' });
      }

      // Assinatura para upload direto da foto do navegador para o Cloudinary.
      if (req.method === 'POST' && url.pathname === '/api/cloudinary/assinatura') {
        const timestamp = Math.floor(Date.now() / 1000);
        const assinatura = crypto.createHash('sha1')
          .update('folder=' + PASTA + '&timestamp=' + timestamp + API_SECRET)
          .digest('hex');
        return json(res, 200, { cloudName: CLOUD, apiKey: API_KEY, timestamp, folder: PASTA, signature: assinatura });
      }

      // Criar vídeo anúncio a partir da foto enviada (Image to Video).
      if (req.method === 'POST' && url.pathname === '/api/video') {
        const corpo = await lerCorpo(req);
        const assetId = String(corpo.imageAssetId || '');
        if (!/^[A-Za-z0-9_-]{8,128}$/.test(assetId)) {
          return json(res, 400, { erro: 'Envie a foto da loja antes de gerar o vídeo.' });
        }
        const duracao = [4, 6, 8].includes(Number(corpo.duration)) ? Number(corpo.duration) : 4;
        const prompt = String(corpo.prompt || '').slice(0, 1000).trim()
          || 'Anúncio de loja local: movimento de câmera suave e cinematográfico sobre a foto, luz bonita, clima convidativo, sem inventar texto.';
        const { status, dados } = await cloudinaryVideo('POST', '/image_to_video/generate', {
          prompt,
          image_asset_id: assetId,
          aspect_ratio: '9:16',
          resolution: '720p',
          duration: duracao,
          generate_audio: false,
          enhance_prompt: true,
          negative_prompt: ['watermark', 'deformed text', 'extra logos', 'flickering'],
        });
        if (status >= 400) {
          const msg = (dados.error && dados.error.message) || 'O Cloudinary recusou a geração. Confira créditos e ativação do Image to Video.';
          return json(res, status, { erro: msg });
        }
        return json(res, 201, dados.data || {});
      }

      // Consultar andamento do vídeo.
      const consulta = url.pathname.match(/^\/api\/video\/([A-Za-z0-9_-]{8,128})$/);
      if (req.method === 'GET' && consulta) {
        const { status, dados } = await cloudinaryVideo('GET', '/image_to_video/generate/' + encodeURIComponent(consulta[1]));
        if (status >= 400) {
          const msg = (dados.error && dados.error.message) || 'Não consegui consultar o vídeo.';
          return json(res, status, { erro: msg });
        }
        return json(res, 200, dados.data || {});
      }

      return json(res, 404, { erro: 'Rota não encontrada.' });
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Não encontrado');
  } catch (e) {
    return json(res, 500, { erro: 'Erro no servidor. Tente novamente em instantes.' });
  }
});

servidor.listen(PORT, () => console.log('Cardápio NFC ouvindo na porta ' + PORT));
