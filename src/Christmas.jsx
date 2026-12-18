import React, {useEffect, useRef, useState} from 'react';
import {Snowflake} from 'lucide-react';
import './christmas.css';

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

// Keep the landscape and individual letters fixed while the lights twinkle.
function winterScene(ctx, width) {
  let seed = 25;
  function random() {
    seed = seed * 16807 % 2147483647;
    return seed / 2147483647;
  }
  const tree = width - Math.min(185, width * .21);
  const sky = ctx.createRadialGradient(tree, 84, 0, tree, 84, width * .72);
  sky.addColorStop(0, '#166564');
  sky.addColorStop(.48, '#10324a');
  sky.addColorStop(1, '#09162f');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, 156);
  for (let i = 0; i < width / 4; i++) {
    dot(ctx, random()*width, random()*130, .2 + random()*.7, '#defcff99');
  }
  const moon = width * .48;
  ctx.shadowBlur = 26;
  ctx.shadowColor = '#ffe4a2';
  dot(ctx, moon, 34, 11, '#ffedbf');
  ctx.shadowBlur = 0;
  for (const layer of [0,1,2]) {
    ctx.fillStyle = ['#164157','#0a2b41','#061c30'][layer];
    for (let x = 0; x <= width + 8; x += 5) {
      const ground = 118 + layer*16 + Math.sin(x/54 + layer)*8 + Math.cos(x/27)*4;
      ctx.fillRect(x, ground, 6, 60);
      const h = 6 + random()*20;
      for (let b = 0; b < 3; b++) {
        const y = ground - h + b*h*.24;
        const r = h*(.12 + b*.05);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x-r, y+h*.55);
        ctx.lineTo(x+r, y+h*.55);
        ctx.fill();
      }
    }
  }
  const bulbs = [];
  ctx.font = 'bold 6px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#b58456';
  ctx.fillText('HHH', tree, 146);
  ctx.fillText('HHH', tree, 151);
  for (let row = 0; row < 27; row++) {
    const radius = row * 1.7 + (row % 9) * 1.3 + 3;
    for (let dx = -radius; dx <= radius; dx += 3.7) {
      const y = 25 + row*4.35 + random();
      const garland = Math.abs((row - 2 * Math.cos(dx/radius * 2) + 2) % 6) < 1;
      ctx.fillStyle = garland ? '#ffe6a1' : ['#2ba887','#67e7ac','#199472','#9be8bf'][Math.floor(random()*4)];
      ctx.fillText('X+v*#'[Math.floor(random()*5)], tree + dx, y);
      if (random() < .078) bulbs.push({x:tree+dx, y:y-2, color:colors[Math.floor(random()*4)]});
    }
  }
  ctx.font = '20px serif';
  ctx.shadowColor = '#ffbc30';
  ctx.shadowBlur = 12;
  ctx.fillStyle = '#ffdf7d';
  ctx.fillText('★', tree, 23);
  ctx.shadowBlur = 0;
  const snow = Array.from({length: Math.ceil(width/5)}, () => ({
    x:random()*width, y:random()*156, size:.4 + random()*1.2
  }));
  return {bulbs, snow};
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
    let frame, last, width, scene;
    function draw(ms) {
      if (!motion.matches) frame = requestAnimationFrame(draw);
      if (ms - last < 40) return;
      last = ms;
      const time = ms / 1000;
      ctx.drawImage(background, 0, 0, width, 156);
      scene.bulbs.forEach(({x,y,color}, i) => {
        ctx.shadowColor = color;
        ctx.shadowBlur = 9;
        dot(ctx,x,y,1.6 + Math.sin(time*2.6+i)*.65,color);
      });
      ctx.shadowBlur = 0;
      const flight = (time/14 + .57) % 1;
      const x = flight*(width+100)-50;
      const y = 38 + 11*Math.sin(time*1.5);
      for (let i = 1; i <= 16; i++) {
        dot(ctx,x-14-i*3,y+Math.sin(i+time)*3,1-i/18,'#ffe1a5');
      }
      fly(ctx,x,y,time);
      for (const flake of scene.snow) {
        const drift = 8*Math.sin(time*.8 + flake.y);
        dot(ctx,flake.x + drift,(flake.y + time*flake.size*14)%156,flake.size,'#eefaffb0');
      }
    }
    function reset() {
      cancelAnimationFrame(frame);
      if (document.hidden || !element.clientWidth) return;
      const scale = Math.min(devicePixelRatio,2);
      width = element.clientWidth;
      element.width = background.width = width*scale;
      element.height = background.height = 156*scale;
      const still = background.getContext('2d');
      still.scale(scale,scale);
      ctx.scale(scale,scale);
      scene = winterScene(still,width);
      last = -Infinity;
      draw(motion.matches ? 0 : performance.now());
    }
    const observer = new ResizeObserver(reset);
    observer.observe(element);
    motion.addEventListener('change',reset);
    document.addEventListener('visibilitychange',reset);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      motion.removeEventListener('change',reset);
      document.removeEventListener('visibilitychange',reset);
    };
  }, []);
  return <div className="christmas-scene">
    <canvas ref={canvas} aria-hidden="true"/>
    <span>Feliz Natal!</span>
  </div>;
}
