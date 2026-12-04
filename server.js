import express from 'express';
import { YoutubeTranscript } from 'youtube-transcript';
import { fileURLToPath } from 'url';
import path from 'path';

const app = express();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(__dirname, 'public')));

const decode = (s) =>
  s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
   .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
   .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n))
   .replace(/\s+/g, ' ').trim();

// A lib pode devolver segundos ou milissegundos conforme a versão: normaliza.
function normalize(raw) {
  const durs = raw.map(r => r.duration).sort((a, b) => a - b);
  const k = (durs[Math.floor(durs.length / 2)] || 0) > 100 ? 1000 : 1;
  return raw
    .map(r => ({ start: r.offset / k, dur: r.duration / k, text: decode(r.text) }))
    .filter(l => l.text && !/^\[.*\]$/.test(l.text));
}

app.get('/api/captions', async (req, res) => {
  const { v, lang } = req.query;
  if (!/^[\w-]{11}$/.test(v || '')) return res.status(400).json({ error: 'ID de vídeo inválido.' });
  let raw, firstErr;
  try {
    try { raw = await YoutubeTranscript.fetchTranscript(v, lang ? { lang } : {}); }
    catch (e) { firstErr = e; raw = await YoutubeTranscript.fetchTranscript(v); } // idioma pedido indisponível: usa o padrão
  } catch (e) {
    const detail = String(e?.message || e).slice(0, 300);
    console.error('[captions]', v, '| 1º erro:', firstErr?.message, '| 2º erro:', detail);
    return res.status(404).json({ error: 'Não foi possível obter as legendas.', detail });
  }
  const out = { lang: raw[0]?.lang || lang || null, lines: normalize(raw), tr: null };

  // Faixa de legenda em português (se o vídeo tiver), usada como tradução de apoio
  if (!/^pt/.test(out.lang || '')) {
    try { out.tr = normalize(await YoutubeTranscript.fetchTranscript(v, { lang: 'pt' })); } catch {}
  }
  res.json(out);
});

// Tradução automática (reserva, quando o vídeo não tem legenda em português)
app.get('/api/translate', async (req, res) => {
  const q = String(req.query.q || '').slice(0, 450);
  const from = String(req.query.from || 'it').slice(0, 2).toLowerCase();
  if (!q || from === 'pt') return res.json({ text: '' });
  try {
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=${from}|pt`);
    const d = await r.json();
    res.json({ text: decode(d?.responseData?.translatedText || '') });
  } catch {
    res.json({ text: '' });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`TypeAlong em http://localhost:${port}`));
