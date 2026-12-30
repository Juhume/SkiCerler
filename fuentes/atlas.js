import { clamp } from './dem.js';
import { labels } from './plano.js';
import { masCercana, puntoEnPista } from './catalogo.js';

const palette = {
  novice: '#0a9762',
  easy: '#166fcf',
  intermediate: '#df4527',
  advanced: '#0e2033',
  itinerary: '#c88a06',
};

// Medir sobre la polilínea, sin unir los dos extremos por un atajo.
// En la ampliación máxima cada dos metros ocupan un píxel del plano.
function markPitch(c, trail, u, v, boxes, short, stroke, segment) {
  const { peak, where, span = 50 } = segment ?? trail.profile;
  const line = Array.from({ length: span + 1 }, (_, i) => puntoEnPista(trail, where + i));
  const x = u(line[span / 2][0]), y = v(line[span / 2][1]);
  stroke(line, '#102c43', short ? 16 : 13);
  stroke(line, '#ffdb69', short ? 10 : 8, trail.status === 'ausente' ? [7, 5] : []);
  c.setLineDash([]);
  const label = segment
    ? Math.round(where) + '–' + Math.round(where + span) + ' m'
    : peak.toFixed(1).replace('.', ',') + '° en 50 m';
  const font = short ? 26 : 19;
  c.font = '720 ' + font + 'px Inter, sans-serif';
  c.textBaseline = 'middle';
  const w = c.measureText(label).width + 24, h = font + 17;
  // Primero a un lado de la pala. En una horquilla, ampliar la búsqueda
  // antes de ocupar el corredor o el rótulo de la salida.
  for (const r of [36, 68, 105, 155, 210]) {
    for (const dy of [0, -r, r]) for (const dx of [1, -1, 0]) {
      if (!dx && !dy) continue;
      const a = x + (dx ? dx * r - (dx < 0 ? w : 0) : -w / 2);
      const b = y + dy - h / 2;
      if (a < 10 || b < 10 || a + w > 790 || b + h > 640) continue;
      if (boxes.some(([p,q,s,t]) => a+w+5 > p && a-5 < s && b+h+5 > q && b-5 < t)) continue;
      boxes.push([a, b, a+w, b+h]);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(clamp(x, a+7, a+w-7), b+h/2);
      c.lineWidth = 2.5;
      c.strokeStyle = '#102c43';
      c.stroke();
      c.beginPath();
      c.roundRect(a, b, w, h, 8);
      c.fillStyle = '#ffdb69';
      c.fill();
      c.stroke();
      c.fillStyle = '#102c43';
      c.fillText(label, a+12, b+h/2+1);
      return {id: 'pista-'+trail.key, slope: true, left:a, top:b, width:w, height:h};
    }
  }
}

// Proyección isótropa del rectángulo 8 × 6,5 km, con el norte arriba.
// Las etiquetas son pulsables y comparten la misma selección que el teclado.
export function atlas(canvas, view) {
  const { app, network, stamps, point, stops } = view;
  const c = canvas.getContext('2d');
  const w = 800,
    h = 650,
    short = canvas.clientWidth < 430;
  const focus=point.trail && !view.overview;
  let zoom=1, cx=0, cz=0;
  if(focus) {
    const xs=point.trail.line.map(p=>p[0]), zs=point.trail.line.map(p=>p[1]);
    const left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...zs),bottom=Math.max(...zs);
    zoom=Math.min(5,5200/(right-left),3350/(bottom-top));
    const mx=4000*(1-1/zoom),mz=3250*(1-1/zoom);
    cx=clamp((left+right)/2,-mx,mx);
    cz=clamp((top+bottom)/2,-mz,mz);
  }
  const u = (x) => 400 + (x-cx)*zoom / 10,
    v = (z) => 325 + (z-cz)*zoom / 10;
  c.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
  c.drawImage(app.map, u(-4000), v(-3250), w*zoom, h*zoom);
  c.fillStyle = '#e2f0f3' + '77';
  c.fillRect(0, 0, w, h);
  c.lineCap = c.lineJoin = 'round';
  function stroke(line, color, width, dash = []) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.setLineDash(dash);
    c.beginPath();
    for (const [x, z] of line) c.lineTo(u(x), v(z));
    c.stroke();
  }
  c.globalAlpha=focus?.64:1;
  for (const { line } of app.data.paths) stroke(line, '#ffffffbb', 5.5);
  for (const path of app.data.paths)
    if (!path.lift && !path.interpolated) stroke(path.line, palette[path.level] ?? '#6e8490', path.type==='connection'?2:short ? 3.7 : 2.9);
  for (const t of view.trails) stroke(t.line,palette[t.level],short?3.7:2.9,t.status==='ausente'?[3,4]:[]);
  for (const lift of network.lifts) {
    const done = stamps.has(lift.id);
    stroke(lift.line, done ? '#016758' : '#112b3e', done ? 5 : 3.4, [8, 7]);
  }
  c.globalAlpha=1;
  if (point.trail) {
    const {line}=point.trail;
    stroke(line,'#102d44',short?15:12);
    stroke(line,'#fff',short?12:9);
    stroke(line,'#fa511e',short?8:6,point.trail.status==='ausente'?[10,8]:[]);
  }
  if (point.valley) {
    const { line, gaps } = view.route;
    // Marcar a trazos el enlace aproximado, sin inventar una pista nueva.
    let first = 0;
    for (const { index } of gaps) {
      stroke(line.slice(first, index), '#1c3147', short ? 12 : 9);
      stroke(line.slice(first, index), '#ffd15e', short ? 7 : 5);
      stroke(line.slice(index - 1, index + 1), '#1c3147', 4, [2, 3]);
      first = index;
    }
    stroke(line.slice(first), '#1c3147', short ? 12 : 9);
    stroke(line.slice(first), '#ffd15e', short ? 7 : 5);
  }
  if (view.active && view.trace.length > 1) {
    stroke(view.trace, '#fff', 10);
    stroke(view.trace, '#fe5a25', 5);
  }
  c.setLineDash([]);
  function dot(x, y, r, fill, edge = '#fff', width = 3) {
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.strokeStyle = edge;
    c.lineWidth = width;
    c.fill();
    c.stroke();
  }
  const hit = [];
  const compact = new Set(['molino', 'cota', 'cielo', 'cogulla', 'pico', 'ampriu', 'basibe', 'castanesa']);
  for (const [id, p] of stops) {
    const x = u(p.x),
      y = v(p.z),
      active = point.stop === id;
    if (focus && (x<18 || y<24 || x>w-18 || y>h-24)) continue;
    const show = point.trail ? false : !short || compact.has(id) || active;
    const size = short ? 25 : 18;
    if (show) {
      const text = network.stops[id];
      c.font = '680 ' + size + 'px Inter, sans-serif';
      const width = c.measureText(text).width + 21,
        height = size + 14;
      const left = clamp((labels[id][0] * w) / 724 - width / 2, 10, w - width - 10);
      const top = clamp((labels[id][1] * h) / 588 - height / 2, 10, h - height - 10);
      c.strokeStyle = active ? '#e55122' : '#203848ad';
      c.lineWidth = active ? 3 : 1.75;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(left + width / 2, top + height / 2);
      c.stroke();
      hit.push({ id, left, top, width, height, text, active });
    }
    dot(x, y, active ? 9 : 5.5, active ? '#ff5926' : '#122e40');
  }
  if (point.valley) {
    const count = point.current ? app.run.itinerary.count : 0;
    view.route.stops.forEach(({ x, z }, i) => {
      dot(u(x), v(z), short ? 11 : 8, i < count ? '#52e3b2' : '#ffd15e', '#132336', 3);
    });
  }
  for (const { left, top, width, height, text, active } of hit) {
    c.fillStyle = active ? '#ff602b' : '#0a2235eb';
    c.beginPath();
    c.roundRect(left, top, width, height, 7);
    c.fill();
    c.fillStyle = active ? '#142231' : '#fff';
    c.textBaseline = 'middle';
    c.fillText(text, left + 10, top + height / 2 + 1);
  }
  if (point.current || view.active) {
    const s = app.run;
    c.save();
    c.translate(u(s.x), v(s.z));
    c.rotate(s.yaw);
    c.fillStyle = '#092035';
    c.strokeStyle = '#fff';
    c.lineWidth = 4;
    c.beginPath();
    c.moveTo(0, -18);
    c.lineTo(12, 13);
    c.lineTo(0, 7);
    c.lineTo(-12, 13);
    c.closePath();
    c.stroke();
    c.fill();
    c.restore();
  }
  if (!point.current) {
    if (point.trail) {
      const t=point.trail, [ex,ez]=t.line.at(-1);
      dot(u(ex),v(ez),short?12:9,'#fff','#0b2338',4);
      dot(u(ex),v(ez),short?5:3.5,'#0b2338','#0b2338',1);
      const size=short?28:21;
      c.font='700 '+size+'px Inter, sans-serif';
      const width=c.measureText(t.name).width+29, height=size+18;
      const [sx,sz]=t.line[0];
      const left=clamp(u(sx)-width/2,10,790-width);
      const top=clamp(v(sz)+(v(ez)>v(sz)?-height-26:26),10,640-height);
      if(focus) {
        // Etiquetas de contexto. Evitar la pista seleccionada, los controles
        // de zoom y la escala. El trazo sigue siendo la zona de selección.
        const boxes=[[left-8,top-8,left+width+8,top+height+8],[0,0,short?370:200,short?132:70],[720,0,w,70],[630,555,w,h]];
        // Reservar el eje entre vértices también en rectas largas.
        for (let i = 1; i < t.line.length; i++) {
          const [a,b] = t.line[i-1], [x,z] = t.line[i];
          const n = Math.max(1, Math.ceil(Math.hypot(u(x)-u(a), v(z)-v(b)) / 22));
          for (let j = 0; j <= n; j++) {
            const px = u(a + (x-a)*j/n), py = v(b + (z-b)*j/n);
            boxes.push([px-14,py-14,px+14,py+14]);
          }
        }
        if (t.profile?.peak != null) {
          const label = markPitch(c, t, u, v, boxes, short, stroke, point.segment);
          if (label) hit.push(label);
        }
        const nearby=[...stops].map(([id,p])=>[network.stops[id],p.x,p.z,id]);
        for (const other of view.trails) {
          if (other===t) continue;
          const [a,b]=other.line[Math.floor(other.line.length/2)];
          nearby.push([other.name,a,b,'pista-'+other.key]);
        }
        const font=short?28:20;
        c.font='640 '+font+'px Inter, sans-serif';
        c.textBaseline='middle';
        let count=0;
        for (const [label,a,b,id] of nearby) {
          const sx=u(a),sy=v(b),l=c.measureText(label).width+18,th=font+12;
          if(sx<10||sy<10||sx>w-10||sy>h-10)continue;
          for(const [x,y] of [[sx+9,sy-th/2],[sx-l-9,sy-th/2],[sx-l/2,sy-th-9]]) {
            if(x<10||y<10||x+l>w-10||y+th>h-10)continue;
            if(boxes.some(([p,q,r,s])=>x+l+8>p&&x-8<r&&y+th+8>q&&y-8<s))continue;
            boxes.push([x,y,x+l,y+th]);
            hit.push({id,left:x,top:y,width:l,height:th});
            c.fillStyle='#f9fcffec'; c.beginPath();c.roundRect(x,y,l,th,7);c.fill();
            c.fillStyle='#264359';c.fillText(label,x+9,y+th/2+1);
            count++; break;
          }
          if(count>=(short?4:8))break;
        }
        c.font='700 '+size+'px Inter, sans-serif';
      }
      c.fillStyle='#102c43';
      c.beginPath();
      c.roundRect(left,top,width,height,9);
      c.fill();
      c.fillStyle='#fff';
      c.textBaseline='middle';
      c.fillText(t.name,left+14,top+height/2+1);
    }
    dot(u(point.x), v(point.z), 16, '#ff592644', '#ff5926', 3);
    dot(u(point.x), v(point.z), 8.5, '#ff5926', '#fff', 4);
  }
  c.fillStyle = '#0c2438';
  c.font = '750 20px Inter, sans-serif';
  c.fillText('N', 755, 51);
  c.beginPath();
  c.moveTo(762, 14);
  c.lineTo(773, 39);
  c.lineTo(762, 34);
  c.lineTo(751, 39);
  c.closePath();
  c.fill();
  c.font = '680 17px Mono, monospace';
  const scale=zoom>=4?200:zoom>=2?500:1000;
  c.fillText(scale===1000?'1 km':scale+' m', 705, 605);
  c.beginPath();
  c.strokeStyle = '#0c2438';
  c.lineWidth = 3;
  c.moveTo(776-scale*zoom/10, 615);
  c.lineTo(776-scale*zoom/10, 623);
  c.lineTo(776, 623);
  c.lineTo(776, 615);
  c.stroke();
  canvas.onclick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * w) / rect.width,
      y = ((e.clientY - rect.top) * h) / rect.height;
    const tag = hit.findLast(
      (b) => x >= b.left && y >= b.top && x <= b.left + b.width && y <= b.top + b.height
    );
    if (tag?.slope) {
      if (!point.segment && !point.from && point.trail.profile.where > 35) view.action('mountainSlope');
      return;
    }
    if (tag) return view.select(tag.id);
    const spot = Array.from(stops.values()).find(
      (p) => Math.hypot(u(p.x) - x, v(p.z) - y) < (short ? 17 : 11)
    );
    if (spot) return view.select(spot.stop);
    const a=(x-400)*10/zoom+cx,b=(y-325)*10/zoom+cz;
    const trail = !e.shiftKey && masCercana(view.trails,a,b,(short?115:70)/zoom,point.trail);
    if (trail) return view.select('pista-'+trail.key);
    view.pick(a,b);
  };
}
