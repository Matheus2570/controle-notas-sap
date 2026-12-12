import React from 'react';

export function Mark() {
  return <svg viewBox="0 0 40 42" width="40" height="42" fill="none" aria-hidden="true">
    <path d="M20 1 39 11 20 21 1 11Z" fill="var(--mark-light)"/>
    <path d="m1 15 19 10 19-10v7L20 32 1 22Z" fill="var(--mark-mid)"/>
    <path d="m1 26 19 10 19-10v6L20 42 1 32Z" fill="var(--mark-base)"/>
  </svg>;
}

// Isometric line drawing for the navigation rail.
export function Tower() {
  return <svg className="tower" aria-hidden="true" viewBox="0 0 260 220" fill="none" stroke="currentColor" strokeWidth=".85" strokeLinejoin="round">
    <g opacity=".48" strokeDasharray="3 4">
      <path d="M0 203 260 73M0 180 260 50M0 125 190 220M0 87 260 217M80 0v200M210 32v160M18 93v107M145 0v218"/>
    </g>
    <path opacity=".7" d="M-12 181 147 100 284 168M-10 194 146 114 278 181M0 161 110 216 270 136M-10 145 111 206 270 126"/>
    <g fill="var(--nav)">
      <path d="m19 155 65-33 61 30v12l-65 33-61-31zM19 155l61 31 65-34M80 186v11"/>
      <path d="M84 141 113 36h18l30 105-38 20zM113 36l10 125 8-125M88 126l35 17 34-17M94 105l28 14 29-14M100 84l22 11 23-11M106 63l16 8 17-8"/>
      <path d="m88 126 34-7-28-14 29 38-23-59 22 35 23-35-22 59 28-38-29 14 35 7M84 141l39 2 38-2M100 84l22-13-16-8 16 32 17-32-17 8 23 13M94 105l28-10 29 10M106 63l16-11 17 11"/>
      <path d="m94 33 28-14 28 14v9l-28 14-28-14zM94 33l28 14 28-14M122 47v9M122 33V5m-4 25 4-14 5 14"/>
      <path d="m50 56 46-23v8L50 64l-11-5zM50 56v8m100-31 46 23v8l-46-23M90 89 42 113v-8l48-24M42 105l-10-4 57-28M154 82l47 24v8l-47-24"/>
      <path d="m149 153 56-28 40 20v28l-56 28-40-20zM149 153l40 20 56-28m-56 28v28M159 152l46-23 31 16-47 23z"/>
      <path d="m181 148 3-59 4-2 5 2 2 59-7 4zM184 89l4 2 5-2m-5 2v61m17-10 2-36 5-2 5 2 2 36-7 3zM207 106l5 3 5-3m-5 3v36"/>
      <path d="m199 190 37-18v-16l-37 18zM209 169v16m9-20v15m9-20v16M154 162l30 15v6l-30-15z"/>
    </g>
    <path d="M-20 38Q10 70 45 60m150 2q32 29 90-11M-10 81q22 28 48 29m160 3q26 30 86 7"/>
    {[ [122,5], [45,60], [195,62], [38,110], [198,113] ].map(([cx,cy]) => <circle key={cx} cx={cx} cy={cy} r="2.6" fill="currentColor"/>)}
  </svg>;
}

function Cube({x,y}) {
  return <g transform={'translate('+x+' '+y+')'}>
    <path d="M0 10 19 0 38 10 19 20Z" fill="var(--art-top)"/>
    <path d="M0 10 19 20V42L0 32Z" fill="var(--art-front)"/>
    <path d="M38 10 19 20V42l19-10Z" fill="var(--art-side)"/>
    <path d="M8 6l19 10v7l5-3v-7L13 3Z" fill="var(--art-line)"/>
    <path d="m4 27 5 2.5m-5 1 7 3.5"/>
  </g>;
}

export function Art({type}) {
  return <svg className="stat-art" viewBox="0 0 110 100" stroke="var(--art-line)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" fill="none" aria-hidden="true">
    <path d="m3 71 51-26 53 26-51 26z" fill="var(--art-top)" stroke="none" opacity=".65"/>
    <path d="m3 71 53 26 51-26M11 77l46-23m-30 31 48-24M44 93l51-26M3 60l62 32m-46-39 63 31M34 45l64 31" strokeWidth=".7" opacity=".32"/>
    {type === 'materials' && <><Cube x={14} y={40}/><Cube x={56} y={40}/><Cube x={35} y={15}/></>}
    {type === 'orders' && <g>
      <path d="M21 55v-8a34 31 0 0 1 68 0v8a34 31 0 0 1-68 0" fill="var(--art-side)"/>
      <circle cx="55" cy="47" r="33" fill="var(--art-front)"/>
      <circle cx="55" cy="47" r="26" fill="var(--art-top)"/>
      <path d="M55 25v3m0 38v3M33 47h3m38 0h3M40 32l2 2m26 26 2 2M40 62l2-2m26-26 2-2" strokeWidth="2"/>
      <path d="M55 33v14l11 7" strokeWidth="4"/><circle cx="55" cy="47" r="3" fill="var(--art-line)"/>
    </g>}
    {type === 'notes' && <g>
      <path d="M35 24 70 9l12 6 3 52-41 18-9-5z" fill="var(--art-side)"/>
      <path d="m26 28 43-17 8 4v54L34 87l-8-5z" fill="var(--art-front)"/>
      <path d="m34 32 43-17v55L34 87z" fill="var(--art-top)"/>
      <path d="m42 40 24-10m-24 16 17-7m-17 16 27-11m-27 18 27-11m-27 18 12-5" strokeWidth="2.6"/>
      <circle cx="75" cy="68" r="14" fill="var(--art-side)"/><path d="m68 68 5 5 9-10" strokeWidth="3" stroke="white"/>
    </g>}
    {type === 'value' && <g strokeWidth="1.6">
      {[[59,66,6],[33,74,3],[76,79,2]].map(([cx,y,n]) => <g key={cx}>
        {Array.from({length:n},(_,i) => <g key={i} transform={'translate('+cx+' '+(y-8*i)+')'}>
          <path d="M-20 0v7a20 9 0 0 0 40 0V0" fill="var(--art-side)"/>
          <ellipse rx="20" ry="9" fill="var(--art-front)"/>
          <ellipse rx="14" ry="5.5"/>
          <path d="M-12 8v7M-6 9v7M0 9v7m6-7v7m6-8v7" opacity=".5"/>
        </g>)}
      </g>)}
    </g>}
  </svg>;
}
