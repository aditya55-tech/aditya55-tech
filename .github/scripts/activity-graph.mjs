// Renders assets/generated/activity.svg: an animated line graph of the last 31 days of contributions.
// Runs in GitHub Actions (GITHUB_TOKEN + USERNAME). For local testing: LOCAL_DATA=path/to/{"YYYY-MM-DD":count}.json
import fs from 'node:fs';
import path from 'node:path';

const DAYS = 31;
const here = path.dirname(new URL(import.meta.url).pathname);
const out = path.resolve(here, '../../assets/generated/activity.svg');

async function fetchCounts() {
  if (process.env.LOCAL_DATA) return JSON.parse(fs.readFileSync(process.env.LOCAL_DATA, 'utf8'));
  const to = new Date();
  const from = new Date(to.getTime() - 40 * 864e5);
  const query = `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){contributionCalendar{weeks{contributionDays{date contributionCount}}}}}}`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables: { login: process.env.USERNAME, from: from.toISOString(), to: to.toISOString() } }),
  });
  const json = await res.json();
  if (!json.data) throw new Error(JSON.stringify(json));
  const counts = {};
  for (const w of json.data.user.contributionsCollection.contributionCalendar.weeks)
    for (const d of w.contributionDays) counts[d.date] = d.contributionCount;
  return counts;
}

const font = (w) => `@font-face{font-family:'Poppins';font-weight:${w};src:url(data:font/woff2;base64,${fs
  .readFileSync(path.join(here, `fonts/Poppins-${w}.woff2`)).toString('base64')}) format('woff2');}`;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const fmt = (k) => `${MONTHS[+k.slice(5, 7) - 1]} ${+k.slice(8)}`;

function render(counts) {
  const dates = Object.keys(counts).sort();
  const lastKey = process.env.END_DATE || dates[dates.length - 1];
  const days = [];
  for (let i = DAYS - 1; i >= 0; i--) {
    const d = new Date(lastKey + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() - i);
    const k = d.toISOString().slice(0, 10);
    days.push({ k, c: counts[k] || 0 });
  }
  const total = days.reduce((s, d) => s + d.c, 0);
  const best = days.reduce((b, d) => (d.c > b.c ? d : b), days[0]);
  const active = days.filter((d) => d.c > 0).length;
  const max = Math.max(6, Math.ceil(Math.max(...days.map((d) => d.c)) / 3) * 3);
  const W = 1000, H = 380, x0 = 72, x1 = 950, yTop = 120, yBot = 300;
  const X = (i) => x0 + (i * (x1 - x0)) / (DAYS - 1);
  const Y = (c) => yBot - (c / max) * (yBot - yTop);
  const pts = days.map((d, i) => [X(i), Y(d.c)]);
  // smooth curve (monotone-ish cardinal spline, clamped so it never dips below 0)
  let line = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, Math.min(yBot, p1[1] + (p2[1] - p0[1]) / 6)];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, Math.min(yBot, p2[1] - (p3[1] - p1[1]) / 6)];
    line += ` C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`;
  }
  const area = `${line} L${x1},${yBot} L${x0},${yBot} Z`;
  const grid = [0, max / 3, (2 * max) / 3, max].map((v) =>
    `<line x1="${x0}" x2="${x1}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${x0 - 14}" y="${Y(v) + 4}" text-anchor="end" class="axis">${Math.round(v)}</text>`).join('');
  const labels = days.map((d, i) => (i % 5 === 0 || i === DAYS - 1)
    ? `<text x="${X(i)}" y="${yBot + 26}" text-anchor="middle" class="axis">${fmt(d.k)}</text>` : '').join('');
  const dots = pts.map(([x, y], i) => days[i].c
    ? `<g class="dot" style="animation-delay:${(0.4 + (i / DAYS) * 2).toFixed(2)}s"><circle cx="${x}" cy="${y}" r="5.5" fill="#e3b505" stroke="#111" stroke-width="1.6"/></g>`
    : `<circle cx="${x}" cy="${y}" r="2.6" fill="#1d1e5c" opacity=".35"/>`).join('');
  const bi = days.indexOf(best);
  const flag = best.c ? `<g class="flag"><rect x="${Math.min(X(bi) - 56, x1 - 112)}" y="${Y(best.c) - 44}" width="112" height="28" rx="14" fill="#03045e"/><text x="${Math.min(X(bi), x1 - 56)}" y="${Y(best.c) - 25}" text-anchor="middle" class="flagt">best: ${best.c} · ${fmt(best.k)}</text></g>` : '';
  const stat = (x, v, l) => `<g transform="translate(${x},40)"><text class="sv">${v}</text><text y="22" class="sl">${l}</text></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<style>${font(500)}${font(700)}
text{font-family:'Poppins',sans-serif}
.title{font-weight:700;font-size:22px;fill:#1d1e5c}.sub{font-weight:500;font-size:13px;fill:#4a2c17}
.axis{font-weight:500;font-size:11.5px;fill:#4a2c17}.grid{stroke:#1d1e5c;stroke-opacity:.12;stroke-dasharray:4 6}
.sv{font-weight:700;font-size:22px;fill:#03045e}.sl{font-weight:500;font-size:11.5px;fill:#4a2c17}
.flagt{font-weight:700;font-size:11.5px;fill:#f8ed8e}
.line{stroke-dasharray:3000;animation:draw 2.6s .3s cubic-bezier(.4,.1,.2,1) both}
.area{animation:fade 1s 1.6s both}
.dot{transform-box:fill-box;transform-origin:center;animation:pop .45s cubic-bezier(.2,.9,.3,1.6) both}
.flag{animation:fade .6s 3s both}
@keyframes draw{from{stroke-dashoffset:3000}to{stroke-dashoffset:0}}@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes pop{from{opacity:0;transform:scale(0)}to{opacity:1;transform:scale(1)}}
</style>
<rect x="8" y="8" width="${W - 16}" height="${H - 16}" rx="28" fill="#4a2c17"/>
<rect x="2" y="2" width="${W - 16}" height="${H - 16}" rx="28" fill="#fbf8cc" stroke="#111" stroke-width="2.5"/>
<text x="40" y="58" class="title">contribution rhythm</text>
<text x="40" y="80" class="sub">last ${DAYS} days · ${fmt(days[0].k)} – ${fmt(days[DAYS - 1].k)} · updated daily</text>
${stat(640, total, 'contributions')}${stat(770, active, 'active days')}${stat(880, best.c, 'best day')}
${grid}
<path d="${area}" fill="#f5ee84" class="area"/>
<path d="${line}" fill="none" stroke="#1d1e5c" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" class="line"/>
${dots}${flag}${labels}
</svg>`;
}

const counts = await fetchCounts();
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, render(counts));
console.log('wrote', out);
