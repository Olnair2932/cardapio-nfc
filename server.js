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
      return json(res, 200, { cloudinary: configurado(), pin: Boolean(APP_PIN) });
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
