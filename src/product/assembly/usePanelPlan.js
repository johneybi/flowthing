import { useLayoutEffect, useMemo, useState } from 'react';
import { planScreen } from './planScreen.js';

// Replan on a container class change, never on an individual observation.
// The reference plan remains usable for static exports and the first render.
export function usePanelPlan(ref, {groups,screen,spec}) {
  const [frame,setFrame] = useState(null);
  useLayoutEffect(() => {
    if (!globalThis.ResizeObserver || !ref.current) return;
    const host = ref.current.parentElement;
    let viewport = host;
    while (viewport && !/auto|scroll/.test(getComputedStyle(viewport).overflowY)) {
      viewport = viewport.parentElement;
    }
    const update = () => {
      const w = host.clientWidth;
      const width = w < 344 ? 320 : w < 375 ? 360 : w < 640 ? 390 : w < 882 ? 640 : 882;
      const available = Math.min(window.innerHeight,viewport?.clientHeight || Infinity);
      const height = Math.max(240,Math.floor(available/40)*40);
      setFrame(old => old?.width === width && old.height === height ? old : {width,height});
    };
    const observer = new ResizeObserver(update);
    observer.observe(host);
    if (viewport && host !== viewport) observer.observe(viewport);
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  },[ref]);
  const {device,isOnline} = spec;
  return useMemo(() => !frame || frame.width === screen?.frame?.width && frame.height === screen.frame.height ?
    screen : planScreen(groups, { ...frame,spec:{device,isOnline} }),[frame,groups,screen,device,isOnline]);
}
