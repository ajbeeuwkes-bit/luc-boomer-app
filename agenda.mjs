// Ververst de films in LUX en de nieuwe tentoonstellingen in data.json.
// Draait op maandag en donderdag via .github/workflows/agenda.yml.
import { readFileSync, writeFileSync } from 'node:fs';

const FILM = 'https://www.filmvandaag.nl', MUS = 'https://www.museum.nl/nl/';
const MUSEA = ['valkhof-museum', 'museum-arnhem', 'rijksmuseum-amsterdam', 'stedelijk-museum-amsterdam', 'van-gogh-museum',
  'kroller-muller-museum', 'kunstmuseum-den-haag', 'mauritshuis', 'museum-boijmans-van-beuningen', 'centraal-museum',
  'groninger-museum', 'van-abbemuseum', 'singer-laren', 'fries-museum', 'nederlands-fotomuseum', 'kunsthal-rotterdam',
  'bonnefanten', 'museum-de-fundatie', 'het-noordbrabants-museum', 'hart-museum', 'frans-hals-museum', 'museum-more',
  'de-pont-museum', 'cobra-museum-voor-moderne-kunst', 'dordrechts-museum', 'drents-museum'];

const ams = (d, o) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Amsterdam', ...o }).format(d);
const nu = new Date(), vandaag = ams(nu, { dateStyle: 'short' });
const plus = (s, n) => new Date(Date.parse(s + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const mooi = s => new Intl.DateTimeFormat('nl-NL', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(s + 'T12:00:00Z'));
const ent = s => (s || '').replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+[\u2013\u2014]\s+/g, ', ').replace(/\s+/g, ' ').trim();
async function haal(u) {
  await new Promise(r => setTimeout(r, 250));
  const r = await fetch(u, { headers: { 'user-agent': 'LucBoomerApp/1.0 (persoonlijke agenda)' }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(r.status + ' ' + u);
  return r.text();
}

async function films() {
  // LUX zelf weigert automatische bezoekers, FilmVandaag heeft hetzelfde programma.
  const lijst = await haal(FILM + '/filmladder/186-lux-nijmegen');
  const slugs = [...new Set([...lijst.matchAll(/\/film\/(\d+-[a-z0-9-]+)/g)].map(m => m[1]))].slice(0, 70);
  const MND = ['januari', 'februari', 'maart', 'april', 'mei', 'juni', 'juli', 'augustus', 'september', 'oktober', 'november', 'december'];
  const uit = [];
  for (const s of slugs) try {
    const t = await haal(FILM + '/film/' + s);
    const film = [...t.matchAll(/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
      .flatMap(m => { try { return JSON.parse(m[1]); } catch { return []; } }).find(x => x['@type'] === 'Movie');
    const r = t.replace(/<[^>]+>/g, ' ').match(/Bioscoop:\s*(\d{1,2}) ([a-z]+) (\d{4})/);
    if (!film || !r || !MND.includes(r[2])) continue;
    const sinds = r[3] + '-' + String(MND.indexOf(r[2]) + 1).padStart(2, '0') + '-' + r[1].padStart(2, '0');
    if (sinds < plus(vandaag, -60) || sinds > plus(vandaag, 30)) continue; // geen klassiekers
    const genre = ent([film.genre].flat()[0] || 'film'), regie = [film.director].flat().filter(Boolean).map(d => ent(d.name)).slice(0, 2).join(' en ');
    uit.push({ sinds, titel: ent(film.name), info: genre[0].toUpperCase() + genre.slice(1) + (regie ? ' van ' + regie : '') + (sinds > plus(vandaag, 6) ? ', voorpremière' : '') });
  } catch (e) { console.log('film', s, e.message); }
  uit.sort((a, b) => b.sinds.localeCompare(a.sinds));
  console.log('films gevonden', uit.length, uit.slice(0, 6));
  if (uit.length < 3) return null;
  const wd = (new Date(vandaag + 'T12:00:00Z').getUTCDay() + 3) % 7; // dagen sinds donderdag
  return { week: 'Week van ' + mooi(plus(vandaag, -wd)), films: uit.slice(0, 6).map(({ sinds, ...f }) => f) };
}

async function musea() {
  const uit = [];
  for (const m of MUSEA) try {
    const t = await haal(MUS + m);
    const paden = [...new Set([...t.matchAll(new RegExp('/nl/' + m + '/tentoonstelling/([a-z0-9-]+)', 'g'))].map(x => x[1]))].slice(0, 12);
    for (const p of paden) try {
      const url = `${MUS}${m}/tentoonstelling/${p}`, x = await haal(url);
      const i = x.indexOf('ExhibitionEvent'); if (i < 0) continue;
      const l = x.slice(i, x.indexOf('</script', i));
      const v = k => ent((l.match(new RegExp('"' + k + '"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)"')) || [])[1]);
      const van = v('startDate').slice(0, 10), tot = v('endDate').slice(0, 10);
      if (!van || van < plus(vandaag, -75) || van > plus(vandaag, 10) || (tot && (tot < plus(vandaag, 7) || tot > plus(van, 500)))) continue;
      let titel = v('name'); if (titel === titel.toUpperCase()) titel = titel[0] + titel.slice(1).toLowerCase();
      const meta = (x.match(/<meta[^>]*name="description"[^>]*>/) || [''])[0];
      let info = ent((meta.match(/content="([^"]*)"/) || [])[1]);
      if (!info || /museumkaart/i.test(info)) info = v('description').replace(/(\\[nrt"]|\s)+/g, ' ');
      if (/kinder|voor kids/i.test(titel + info)) continue;
      info = (info.match(/^.{25,170}?[.!?](?=\s|$)/) || [info.length > 170 ? info.slice(0, 165).replace(/\s\S*$/, '') + '…' : info])[0];
      const museum = ent((l.match(/"organizer"[\s\S]*?"name"\s*:\s*"([^"]*)"/) || [])[1]);
      uit.push({ van, titel, museum, stad: v('addressLocality'), tot, info: (van > vandaag ? 'Opent ' + mooi(van) + '. ' : '') + info, url });
    } catch (e) { console.log('museum', p, e.message); }
  } catch (e) { console.log('museum', m, e.message); }
  uit.sort((a, b) => b.van.localeCompare(a.van));
  const kies = uit.filter((f, i) => uit.findIndex(x => x.museum === f.museum) === i || f.stad === 'Nijmegen').slice(0, 4);
  console.log('tentoonstellingen gevonden', uit.length, kies);
  return kies.length ? kies.map(({ van, ...f }) => f) : null;
}

const data = JSON.parse(readFileSync('data.json', 'utf8'));
const f = await films().catch(e => (console.log('films mislukt', e.message), null));
const m = await musea().catch(e => (console.log('musea mislukt', e.message), null));
if (f) data.lux = f;
if (m) data.musea = m;
if (f || m) data.bijgewerkt = ams(nu, { dateStyle: 'short', timeStyle: 'short' }).replace(' ', 'T');
writeFileSync('data.json', JSON.stringify(data, null, 1) + '\n');
if (!f || !m) process.exitCode = 1; // laat GitHub een mail sturen als een bron niet meer werkt
