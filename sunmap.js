// Points cardinaux et course du soleil autour du point choisi
(function () {
  let map, layer, info;
  L.Map.addInitHook(function () {
    map = this;
    layer = L.layerGroup().addTo(this);
    this.on('zoomend resize', draw);
  });

  function position(date, lat, lon) {
    const r = Math.PI / 180;
    const d = date.getTime() / 86400000 + 2440587.5 - 2451545;
    const g = (357.529 + 0.98560028 * d) * r;
    const L0 = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * r;
    const e = 23.439 * r;
    const dec = Math.asin(Math.sin(e) * Math.sin(L0));
    const ra = Math.atan2(Math.cos(e) * Math.sin(L0), Math.cos(L0));
    const H = (18.697374558 + 24.06570982441908 * d) * 15 * r + lon * r - ra;
    const el = Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(H));
    const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat * r) - Math.tan(dec) * Math.cos(lat * r));
    return { el: el / r, az: (az / r + 540) % 360 };
  }

  function draw() {
    if (!map || !info) return;
    layer.clearLayers();
    const { day, tz, lat, lon } = info;
    const size = map.getSize();
    const R = Math.min(size.x, size.y) * 0.4;
    if (!R) return;
    const center = map.project([lat, lon]);
    const at = (az, dist) => map.unproject(center.add([dist * Math.sin(az * Math.PI / 180), -dist * Math.cos(az * Math.PI / 180)]));
    const text = (ll, html, color) => L.marker(ll, {
      interactive: false,
      icon: L.divIcon({ className: '', iconSize: [0, 0], html: `<span class="sunlabel" style="color:${color}">${html}</span>` })
    }).addTo(layer);
    const line = (pts, opts) => L.polyline(pts, Object.assign({ interactive: false }, opts)).addTo(layer);

    line(Array.from({ length: 73 }, (_, i) => at(i * 5, R)), { color: '#24452c', weight: 1.5 });
    [['N', 0], ['E', 90], ['S', 180], ['O', 270]].forEach(([n, az]) => text(at(az, R + 12), n, '#14301c'));

    const fmt = t => t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
    const localDay = t => t.toLocaleDateString('en-CA', { timeZone: tz });
    const hour = t => Number(t.toLocaleTimeString('en-GB', { timeZone: tz }).slice(0, 2));
    const start = Date.parse(day + 'T00:00:00Z') - 14 * 3600000;
    const up = [];
    for (let m = 0; m <= 52 * 60; m += 5) {
      const t = new Date(start + m * 60000);
      if (localDay(t) !== day) continue;
      const p = position(t, lat, lon);
      // Plus le soleil est haut, plus il est proche du centre
      if (p.el > -0.833) up.push({ t, el: p.el, az: p.az, ll: at(p.az, R * (1 - Math.max(0, p.el) / 90)) });
    }
    if (!up.length) return;
    for (let i = 1; i < up.length; i++) {
      line([up[i - 1].ll, up[i].ll], { color: up[i].el < 6 ? '#e8590c' : '#f5b700', weight: 5 });
    }
    up.filter(p => p.t.getUTCMinutes() === 0 && hour(p.t) % 2 === 0).forEach(p => {
      L.circleMarker(p.ll, { radius: 3, color: '#7a4b00', interactive: false }).addTo(layer);
      text(p.ll, hour(p.t) + 'h', '#7a4b00');
    });
    [[up[0], 'Lever', '#e8590c'], [up[up.length - 1], 'Coucher', '#b02a1a']].forEach(([p, name, color]) => {
      line([[lat, lon], at(p.az, R)], { color, weight: 2.5 });
      text(at(p.az, R * 0.75), `${name} ${fmt(p.t)}<br>${Math.round(p.az)}°`, color);
    });
    const now = new Date();
    if (localDay(now) === day) {
      const p = position(now, lat, lon);
      if (p.el > 0) {
        line([[lat, lon], at(p.az, R * (1 - p.el / 90))], { color: '#f5b700', weight: 2, dashArray: '5 5' });
        text(at(p.az, R * (1 - p.el / 90)), '☀️', '#000');
      }
    }
  }

  window.showSunOnMap = data => { info = data; setTimeout(draw, 150); };
})();

// Même présentation des heures de lumière que dans Nature & Photo
window.sunDisplay = function (c, tz) {
  const fmt = t => t.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: tz });
  const pct = t => {
    const [h, m] = fmt(t).split(':').map(Number);
    return ((h * 60 + m) / 14.4).toFixed(2) + '%';
  };
  const item = (label, from, to, color, right) =>
    `<div style="${right ? 'text-align:right' : ''}"><b style="font-size:1rem;color:#fff">${fmt(from)}</b>
      <div style="font-size:0.7rem;text-transform:uppercase;color:#fff;line-height:1.2">${label}<br>jusqu’à ${fmt(to)}</div></div>`;
  const night = '#14306b', blue = '#2f7de1', yellow = '#ffd21f', green = '#4caf50';
  const gradient = `linear-gradient(90deg, ${night} 0% ${pct(c.blueStart)}, ${blue} ${pct(c.blueStart)}, ${yellow} ${pct(c.dayStart)}, ` +
    `${green} ${pct(c.dayStart)} ${pct(c.goldEvening)}, ${yellow} ${pct(c.goldEvening)}, ${blue} ${pct(c.blueEnd)}, ${night} ${pct(c.blueEnd)} 100%)`;
  return `<div class="sunbox" style="color:#fff"><div style="display:grid;grid-template-columns:auto auto 1fr auto auto;gap:8px;margin:10px 0">
      ${item('Heure bleue', c.blueStart, c.goldStart, '#1d4f91')}${item('Heure dorée', c.goldStart, c.rise, '#a86b00')}<div></div>
      ${item('Heure dorée', c.goldEvening, c.blueEvening, '#a86b00', true)}${item('Heure bleue', c.blueEvening, c.blueEnd, '#1d4f91', true)}
    </div>
    <div style="height:10px;border-radius:5px;background:${gradient}"></div>
    <div style="font-size:0.8rem;margin-top:8px">Lever ${fmt(c.rise)} · Coucher ${fmt(c.set)}</div></div>`;
};
