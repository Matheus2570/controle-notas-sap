import React, {useEffect, useRef, useState} from 'react';
import {Snowflake} from 'lucide-react';
import './christmas.css';
import chaletUrl from './chale-natal.webp';

const preference = 'notaflow-natal';
const colors = ['#ffc957', '#ff5263', '#58efbb', '#92d9ff'];

export function useChristmas() {
  const december = new Date().getMonth() === 11;
  const [enabled, setEnabled] = useState(() => {
    try { return localStorage.getItem(preference) !== 'off'; }
    catch { return true; }
  });
  function toggle() {
    setEnabled(!enabled);
    try { localStorage.setItem(preference, enabled ? 'off' : 'on'); }
    catch { /* A escolha continua válida na sessão. */ }
  }
  const label = enabled ? 'Desativar decoração de Natal' : 'Ativar decoração de Natal';
  const button = december && (
    <button type="button" className="icon-button christmas-toggle" title={label}
      aria-label={label} aria-pressed={enabled} onClick={toggle}>
      <Snowflake size={18}/>
    </button>
  );
  return {active: december && enabled, button};
}

export function Lights() {
  return <div className="christmas-lights" aria-hidden="true">
    {Array.from({length: 12}, (_, i) => <span key={i}>
      {colors.map((color, j) => <i key={color} style={{color, animationDelay: -(i + j * .6) + 's'}}/>)}
    </span>)}
  </div>;
}

function dot(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

function glow(ctx, x, y, radius, color) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color);
  light.addColorStop(1, 'transparent');
  dot(ctx, x, y, radius, light);
}

// The chalet is a 3:1 panorama. Anchor the effects to the painted windows and chimney.
function winterScene(ctx, width, height, chalet) {
  let seed = 25;
  function random() {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  }
  const compact = width < 600;
  const artWidth = compact ? Math.max(420, width) : Math.min(width * .79, height * 3.45);
  const artHeight = artWidth / 3;
  const left = compact ? (width - artWidth) / 2 : width - artWidth;
  const top = height - artHeight;
  const tree = compact ? width * .81 : left + artWidth * .79;
  const night = '#101839';
  ctx.fillStyle = night;
  ctx.fillRect(0, 0, width, height);
  if (chalet.naturalWidth) {
    ctx.drawImage(chalet, left, top, artWidth, artHeight);
    if (!compact) {
      const shade = ctx.createLinearGradient(left, 0, left + artWidth * .35, 0);
      shade.addColorStop(0, night);
      shade.addColorStop(.4, '#101839df');
      shade.addColorStop(1, '#10183900');
      ctx.fillStyle = shade;
      ctx.fillRect(left - 1, 0, artWidth * .35 + 1, height);
    }
    if (top > 0) {
      const blend = ctx.createLinearGradient(0, top, 0, top + 32);
      blend.addColorStop(0, night);
      blend.addColorStop(1, '#10183900');
      ctx.fillStyle = blend;
      ctx.fillRect(0, top - 1, width, 33);
    }
  }
  for (let i = 0; i < width / 5; i++) {
    dot(ctx, random()*width, random()*height*.6, .2 + random()*.7, '#ffe9c499');
  }
  const size = Math.min(1.15, artHeight / 178, width / 410);
  const foot = top + artHeight * .93;
  ctx.save();
  ctx.translate(tree, foot);
  ctx.scale(size, size);
  ctx.translate(-tree, -151);
  ctx.fillStyle = '#31306866';
  ctx.beginPath();
  ctx.ellipse(tree,150,52,5,0,0,Math.PI*2);
  ctx.fill();
  for (let tier = 0; tier < 3; tier++) {
    const base = 66 + tier*36;
    const half = 25 + tier*15;
    ctx.fillStyle = '#063634';
    ctx.beginPath();
    ctx.moveTo(tree, base - 52 - tier*10);
    ctx.lineTo(tree-half, base);
    ctx.quadraticCurveTo(tree, base+8, tree+half, base);
    ctx.fill();
  }
  const bulbs = [];
  ctx.font = 'bold 6px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#53322a';
  ctx.fillText('HHH', tree, 146);
  ctx.fillText('HHH', tree, 151);
  for (let row = 0; row < 27; row++) {
    const radius = row * 1.7 + (row % 9) * 1.3 + 3;
    for (let dx = -radius; dx <= radius; dx += 3.7) {
      const y = 25 + row*4.35 + random();
      const garland = Math.abs((row - 2 * Math.cos(dx/radius * 2) + 2) % 6) < 1;
      ctx.fillStyle = garland ? '#ffe6a1' : ['#2ba887','#67e7ac','#199472','#9be8bf'][Math.floor(random()*4)];
      ctx.fillText('X+v*#'[Math.floor(random()*5)], tree + dx, y);
      if (random() < .078) bulbs.push({x:tree+dx*size, y:foot+(y-153)*size, color:colors[Math.floor(random()*4)]});
    }
  }
  ctx.font = '20px serif';
  ctx.shadowColor = '#ffbc30';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffdf7d';
  ctx.fillText('★', tree, 23);
  ctx.shadowBlur = 0;
  ctx.restore();
  const snow = Array.from({length: Math.ceil(width/5)}, () => ({
    x:random()*width, y:random()*height, size:.4 + random()*1.2
  }));
  return {bulbs, snow, left, top, artWidth, artHeight, tree, star:foot-135*size};
}

function hearth(ctx, scene, time) {
  const {left, top, artWidth, artHeight, tree, star} = scene;
  const pulse = Math.sin(time*2) + .4*Math.sin(time*5);
  glow(ctx, tree, star, 26 + pulse*4, '#ffdf8099');
  for (const [x,y] of [[.36,.69],[.51,.69],[.435,.51]]) {
    glow(ctx, left + x*artWidth, top + y*artHeight, artHeight*.16 + pulse*2, '#ffbf5066');
  }
  for (let i=0; i<18; i++) {
    const age = (time*.22 + i/18) % 1;
    const x = left + artWidth*.5 + age*(22 + 8*Math.sin(time + age*6));
    const y = top + artHeight*(.32 - age*.34);
    ctx.globalAlpha = (1-age)*.18;
    glow(ctx, x, y, 4 + age*14, '#fff1e2');
  }
  ctx.globalAlpha = 1;
}

// Draw in local coordinates so the waving mitten pivots at the shoulder.
function snowman(ctx, scene, time) {
  const {left, top, artWidth, artHeight} = scene;
  ctx.save();
  ctx.translate(left + artWidth * .625, top + artHeight * .97);
  const scale = artHeight / 210;
  ctx.scale(scale, scale);
  ctx.fillStyle = '#32305d88';
  ctx.beginPath();
  ctx.ellipse(0, -2, 25, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 11, -25);
    ctx.scale(side, 1);
    if (side === 1) ctx.rotate(-.8 + .28 * Math.sin(time * 4) * Math.max(0, Math.cos(time)));
    ctx.strokeStyle = '#51272b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(12, -6);
    ctx.stroke();
    dot(ctx, 14, -7, 4, '#c42138');
    dot(ctx, 11, -10, 2, '#ec4052');
    ctx.restore();
  }
  function snowball(y, radius) {
    const ice = ctx.createRadialGradient(-radius*.45, y-radius*.45, 1, 0, y, radius);
    ice.addColorStop(0, '#fff5d7');
    ice.addColorStop(.55, '#fff9ef');
    ice.addColorStop(1, '#9bb2dc');
    dot(ctx, 0, y, radius, ice);
  }
  snowball(-18, 18);
  for (const y of [-22,-15,-8]) dot(ctx, -2,y,1.7,'#212944');
  ctx.translate(0,-35);
  ctx.rotate(.08 * Math.sin(time * 1.7));
  snowball(-9,14);
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#b52235';
  ctx.stroke(new Path2D('M-12 0 Q0 6 12 0 M9 1 L14 13'));
  ctx.fillStyle = '#da263a';
  ctx.fill(new Path2D('M-14 -16 Q-13 -34 3 -30 Q13 -29 14 -16 Z'));
  dot(ctx, 5,-31,4.5,'#fff3da');
  ctx.strokeStyle = '#fff0cf';
  ctx.lineWidth = 4;
  ctx.stroke(new Path2D('M-14 -16 Q0 -20 14 -16'));
  for (const x of [-6,4]) {
    dot(ctx, x,-10,Math.cos(time*1.9) > .995 ? .5 : 1.65,'#162139');
    dot(ctx, x*1.6,-6,2.2,'#f6a592');
  }
  ctx.fillStyle = '#ea7618';
  ctx.fill(new Path2D('M0 -9 L-9 -6 L0 -5 Z'));
  ctx.strokeStyle = '#432e32';
  ctx.lineWidth = 1.4;
  ctx.stroke(new Path2D('M-5 -4 Q-1 0 4 -4'));
  ctx.restore();
}

function fly(ctx, x, y, time) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-.15);
  ctx.scale(.75,.75);
  ctx.fillStyle = ctx.strokeStyle = '#ffe7b1';
  ctx.fill(new Path2D('M-15 0 Q-12 -6 1 -4 L8 -13 L12 -14 L18 -10 Q18 -7 11 -8 L8 2 Q3 7 -11 4 L-18 -4Z'));
  ctx.lineCap = 'round';
  ctx.lineWidth = 1.7;
  ctx.stroke(new Path2D('M10 -13 Q4 -16 3 -23 M6 -17 L1 -19 M7 -16 L8 -22 M10 -15 L13 -21 L13 -24 M13 -21 L17 -23'));
  for (const side of [-1,1]) {
    const stride = Math.sin(time*6)*side;
    ctx.beginPath();
    ctx.moveTo(-9,2);
    ctx.lineTo(-14+stride*3,7);
    ctx.lineTo(-22+stride*6,8-stride*4);
    ctx.moveTo(5,2);
    ctx.lineTo(10+stride*3,6);
    ctx.lineTo(17+stride*4,5+stride*5);
    ctx.stroke();
  }
  dot(ctx,18,-10,2,'#ff5263');
  ctx.restore();
}

export function ChristmasScene() {
  const canvas = useRef(null);
  useEffect(() => {
    const element = canvas.current;
    const ctx = element.getContext('2d');
    const background = document.createElement('canvas');
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const chalet = new Image();
    let frame, last, width, height, scene;
    function draw(ms) {
      if (!motion.matches) frame = requestAnimationFrame(draw);
      if (ms - last < 40) return;
      last = ms;
      const time = ms / 1000;
      ctx.drawImage(background, 0, 0, width, height);
      if (chalet.naturalWidth) {
        hearth(ctx, scene, time);
        snowman(ctx, scene, time);
      }
      scene.bulbs.forEach(({x,y,color}, i) => {
        ctx.shadowColor = color;
        ctx.shadowBlur = 9;
        dot(ctx,x,y,1.6 + Math.sin(time*2.6+i)*.65,color);
      });
      ctx.shadowBlur = 0;
      const flight = (time/17 + .52) % 1;
      const x = flight*(width+100)-50;
      const y = (width < 600 ? 95 : 27) + 6*Math.sin(time*1.5);
      for (let i = 1; i <= 16; i++) {
        dot(ctx,x-14-i*3,y+Math.sin(i+time)*3,1-i/18,'#ffe1a5');
      }
      fly(ctx,x,y,time);
      for (const flake of scene.snow) {
        const drift = 8*Math.sin(time*.8 + flake.y);
        dot(ctx,flake.x + drift,(flake.y + time*flake.size*11)%height,flake.size,'#eefaffb0');
      }
    }
    function reset() {
      cancelAnimationFrame(frame);
      if (document.hidden || !element.clientWidth) return;
      const scale = Math.min(devicePixelRatio,2);
      width = element.clientWidth;
      height = element.clientHeight;
      element.width = background.width = width*scale;
      element.height = background.height = height*scale;
      const still = background.getContext('2d');
      still.scale(scale,scale);
      ctx.scale(scale,scale);
      scene = winterScene(still,width,height,chalet);
      last = -Infinity;
      draw(motion.matches ? 0 : performance.now());
    }
    chalet.onload = reset;
    chalet.src = chaletUrl;
    const observer = new ResizeObserver(reset);
    observer.observe(element);
    motion.addEventListener('change',reset);
    document.addEventListener('visibilitychange',reset);
    return () => {
      cancelAnimationFrame(frame);
      chalet.onload = null;
      observer.disconnect();
      motion.removeEventListener('change',reset);
      document.removeEventListener('visibilitychange',reset);
    };
  }, []);
  return <div className="christmas-scene">
    <canvas ref={canvas} aria-hidden="true"/>
    <div className="christmas-greeting">
      <strong>Feliz Natal!</strong>
      <span>Que bom ter você aqui.</span>
    </div>
  </div>;
}
