import express from 'express';
import { YoutubeTranscript } from 'youtube-transcript';
import { fileURLToPath } from 'url';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import os from 'os';

const run = promisify(execFile);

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

// Lê .srt e devolve [{start, dur, text}] (remove repetições das legendas automáticas)
function parseSrt(text) {
  const ts = s => { const m = s.trim().match(/(?:(\d+):)?(\d+):(\d+)[.,](\d+)/); return m ? (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) + (+('0.' + m[4])) : NaN; };
  const cues = [];
  for (const b of text.replace(/\r/g, '').replace(/^\uFEFF/, '').split(/\n{2,}/)) {
    const ls = b.split('\n'), i = ls.findIndex(l => l.includes('-->'));
    if (i < 0) continue;
    const [a, c] = ls[i].split('-->'), st = ts(a), en = ts(c);
    const t = decode(ls.slice(i + 1).join(' ').replace(/<[^>]+>/g, '').replace(/\{[^}]*\}/g, ''));
    if (!t || isNaN(st) || isNaN(en) || /^\[.*\]$/.test(t)) continue;
    const p = cues[cues.length - 1];
    if (p && (t === p.text || p.text.endsWith(t))) { p.dur = Math.max(p.dur, en - p.start); continue; }
    if (p && t.startsWith(p.text)) { p.text = t; p.dur = Math.max(p.dur, en - p.start); continue; }
    cues.push({ start: st, dur: Math.max(en - st, 0.5), text: t });
  }
  return cues;
}

// Plano B: usa o yt-dlp (se estiver instalado) para baixar a legenda. Funciona bem rodando no seu computador.
// Opcional: YTDLP_BIN (caminho do programa) e YTDLP_COOKIES (arquivo de cookies).
async function viaYtDlp(v, lang) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-'));
  try {
    const okLang = lang && /^[a-z]{2,3}(-[A-Za-z0-9]+)?$/.test(lang);
    const args = ['--skip-download', '--write-subs', '--write-auto-subs', '--no-playlist',
      '--sub-langs', okLang ? `${lang}.*,${lang}` : '.*-orig,en,it,es,pt',
      '--convert-subs', 'srt', '-o', path.join(dir, '%(id)s')];
    if (process.env.YTDLP_COOKIES) args.push('--cookies', process.env.YTDLP_COOKIES);
    args.push(`https://www.youtube.com/watch?v=${v}`);
    await run(process.env.YTDLP_BIN || 'yt-dlp', args, { timeout: 90000 });
    const files = (await fs.readdir(dir)).filter(f => f.endsWith('.srt'));
    if (!files.length) return null;
    const pick = (okLang && files.find(f => f.includes('.' + lang))) || files[0];
    const m = pick.match(/\.([\w-]+)\.srt$/);
    return { lang: m ? m[1].replace(/-orig$/, '').slice(0, 2) : (lang || null),
             lines: parseSrt(await fs.readFile(path.join(dir, pick), 'utf8')) };
  } catch (e) {
    console.error('[yt-dlp]', String(e.stderr || e.message).slice(0, 300));
    return null;
  } finally {
    fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

app.get('/api/captions', async (req, res) => {
  const { v, lang } = req.query;
  if (!/^[\w-]{11}$/.test(v || '')) return res.status(400).json({ error: 'ID de vídeo inválido.' });
  let raw, firstErr, lastErr, out = null;
  try { raw = await YoutubeTranscript.fetchTranscript(v, lang ? { lang } : {}); }
  catch (e) {
    firstErr = e;
    try { raw = await YoutubeTranscript.fetchTranscript(v); } // idioma pedido indisponível: usa o padrão
    catch (e2) { lastErr = e2; }
  }
  if (raw) out = { lang: raw[0]?.lang || lang || null, lines: normalize(raw), tr: null };
  else {
    const y = await viaYtDlp(v, lang);
    if (y && y.lines.length) out = { ...y, tr: null };
  }
  if (!out) {
    const detail = String(lastErr?.message || lastErr || '').slice(0, 300);
    console.error('[captions]', v, '| 1º erro:', firstErr?.message, '| 2º erro:', detail);
    return res.status(404).json({ error: 'Não foi possível obter as legendas.', detail });
  }

  // Faixa de legenda em português (se o vídeo tiver), usada como tradução de apoio
  if (!/^pt/.test(out.lang || '')) {
    try { out.tr = normalize(await YoutubeTranscript.fetchTranscript(v, { lang: 'pt' })); } catch {}
  }
  res.json(out);
});

// Tradução automática (reserva, quando o vídeo não tem legenda em português)
// Dica: defina MYMEMORY_EMAIL no Render para o MyMemory liberar um limite diário bem maior.
const cache = new Map();
app.get('/api/translate', async (req, res) => {
  const q = String(req.query.q || '').slice(0, 450);
  const from = String(req.query.from || 'it').slice(0, 2).toLowerCase();
  if (!q || from === 'pt') return res.json({ text: '' });
  const key = from + '|' + q;
  if (cache.has(key)) return res.json({ text: cache.get(key) });
  try {
    const de = process.env.MYMEMORY_EMAIL ? `&de=${encodeURIComponent(process.env.MYMEMORY_EMAIL)}` : '';
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(q)}&langpair=${from}|pt${de}`);
    const d = await r.json();
    const t = d?.responseData?.translatedText || '';
    if (r.status === 429 || d?.quotaFinished || /MYMEMORY WARNING/i.test(t)) return res.json({ text: '', limit: true });
    const text = decode(t);
    if (cache.size > 5000) cache.clear();
    cache.set(key, text);
    res.json({ text });
  } catch {
    res.json({ text: '' });
  }
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`TypeAlong em http://localhost:${port}`));
