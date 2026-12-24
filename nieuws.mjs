// Haalt het voetbalnieuws van NOS op en schrijft news.json voor de app.
// Draait elke paar uur in GitHub Actions (zie .github/workflows/publiceer.yml).
import { writeFileSync } from 'node:fs';

const FEED = process.env.FEED || 'https://feeds.nos.nl/nosvoetbal';
const MAX = 8;
// Woorden die op Eredivisie nieuws wijzen (clubs en competitie).
const KEYS = ['Eredivisie','PSV','Ajax','Feyenoord','AZ','Twente','FC Utrecht','Utrecht','NEC','Heerenveen','Groningen',
  'Go Ahead','Sparta','Excelsior','Fortuna Sittard','Heracles','NAC','PEC Zwolle','Telstar','Volendam','ADO Den Haag',
  'Willem II','Vitesse','RKC','Almere City','Cambuur','KNVB-beker'];
const re = new RegExp('\\b(' + KEYS.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b');

const ent = s => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const text = s => ent(s.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const cdata = s => (s || '').replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '');
const tag = (s, t) => { const m = s.match(new RegExp('<' + t + '[^>]*>([\\s\\S]*?)</' + t + '>')); return m ? cdata(m[1]) : ''; };

function blocks(html) {
  const out = [];
  const rx = /<(h2|h3|p)[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = rx.exec(html))) {
    const x = text(m[2]);
    if (x) out.push({ t: m[1].toLowerCase() === 'p' ? 'p' : 'h', x });
  }
  return out;
}

const res = await fetch(FEED, { headers: { 'user-agent': 'LucBoomerApp/1.0 (persoonlijke nieuwslezer)' } });
if (!res.ok) throw new Error('Feed gaf ' + res.status);
const xml = await res.text();

const all = xml.split(/<item[\s>]/).slice(1).map(raw => {
  const desc = tag(raw, 'description');
  const img = (raw.match(/<enclosure[^>]*url="([^"]+)"/) || [])[1] || '';
  const d = new Date(tag(raw, 'pubDate'));
  return {
    kop: text(tag(raw, 'title')),
    url: text(tag(raw, 'link')),
    datum: isNaN(d) ? '' : d.toISOString(),
    img: img.startsWith('https://') ? img : '',
    blokken: blocks(desc),
    _zoek: text(tag(raw, 'title')) + ' ' + text(desc).slice(0, 600),
  };
}).filter(o => o.kop && o.url.startsWith('https://') && o.blokken.length);

let items = all.filter(o => re.test(o._zoek));
if (items.length < 3) items = items.concat(all.filter(o => !items.includes(o))).slice(0, 4);
items = items.slice(0, MAX).map(({ _zoek, ...o }) => o);

writeFileSync('news.json', JSON.stringify({ bijgewerkt: new Date().toISOString(), bron: 'NOS', items }));
console.log('news.json geschreven met', items.length, 'artikelen');
