export const VIEWER_STAGE_CSS = `#stage.zoomed { overflow-x: hidden; touch-action: none; }
#stage #slide-full { position: relative; }
#stage #full { position: relative; transform-origin: center; }
#stage .side-placeholder, #stage #placeholder { position: absolute; inset: 0; height: 100%; filter: blur(8px); }
#stage .slide { container-type: size; }
#stage #slide-prev, #stage #slide-next { position: relative; overflow: hidden; }
#stage .side-placeholder.sized, #stage #placeholder.sized { inset: 0; margin: auto; flex: none; height: auto; width: min(100cqw, calc(100cqh * var(--ar-num))); aspect-ratio: var(--ar); object-fit: fill; }
#stage #slide-full:not(.loading) #placeholder, #stage .slide:not(.loading) .side-placeholder { display: none; }
#stage .loading :is(#prev-img, #next-img) { opacity: 0; }
#stage #full { opacity: 1; }
#stage .loading #full { opacity: 0; }`;
