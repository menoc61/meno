import { useCallback, useEffect, useRef, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import './ScrollExpand.css';

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const smoothstep = (a: number, b: number, value: number) => {
  const t = clamp((value - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

type Props = HTMLAttributes<HTMLDivElement> & {
  src?: string; mediaType?: 'image' | 'video'; poster?: string; alt?: string; title?: string; scrollHint?: string;
  startWidth?: number; startHeight?: number; startRadius?: number; endRadius?: number; mediaZoom?: number;
  scrollDistance?: number; holdDistance?: number; smoothing?: number; overlayScrim?: number;
  useWindowScroll?: boolean; enabled?: boolean; children?: ReactNode; className?: string; style?: CSSProperties;
};
type Config = Required<Pick<Props,'startWidth'|'startHeight'|'startRadius'|'endRadius'|'mediaZoom'|'scrollDistance'|'holdDistance'|'smoothing'|'overlayScrim'|'useWindowScroll'|'enabled'>>;

export default function ScrollExpand({
  src='',mediaType='image',poster='',alt='',title='',scrollHint='',startWidth=42,startHeight=58,startRadius=24,
  endRadius=0,mediaZoom=1.35,scrollDistance=1.2,holdDistance=.35,smoothing=.1,overlayScrim=.45,
  useWindowScroll=false,enabled=true,children,className='',style,...rest
}:Props){
  const rootRef=useRef<HTMLDivElement>(null),trackRef=useRef<HTMLDivElement>(null),stageRef=useRef<HTMLDivElement>(null);
  const frameRef=useRef<HTMLDivElement>(null),imageRef=useRef<HTMLImageElement>(null),videoRef=useRef<HTMLVideoElement>(null);
  const titleRef=useRef<HTMLDivElement>(null),overlayRef=useRef<HTMLDivElement>(null),scrimRef=useRef<HTMLDivElement>(null),hintRef=useRef<HTMLDivElement>(null);
  const configRef=useRef<Config>({startWidth,startHeight,startRadius,endRadius,mediaZoom,scrollDistance,holdDistance,smoothing,overlayScrim,useWindowScroll,enabled});
  configRef.current={startWidth,startHeight,startRadius,endRadius,mediaZoom,scrollDistance,holdDistance,smoothing,overlayScrim,useWindowScroll,enabled};

  const applyProgress=useCallback((progress:number)=>{
    const frame=frameRef.current,media=videoRef.current??imageRef.current;
    if(!frame||!media)return;
    const c=configRef.current,e=smoothstep(0,1,progress);
    const w=c.startWidth+(100-c.startWidth)*e,h=c.startHeight+(100-c.startHeight)*e;
    const x=Math.max(0,(100-w)/2),y=Math.max(0,(100-h)/2),r=c.startRadius+(c.endRadius-c.startRadius)*e;
    frame.style.clipPath=`inset(${y}% ${x}% ${y}% ${x}% round ${r}px)`;
    media.style.transform=`scale(${c.mediaZoom+(1-c.mediaZoom)*e})`;
    if(scrimRef.current)scrimRef.current.style.opacity=`${c.overlayScrim*e}`;
    if(titleRef.current){const out=smoothstep(.4,.88,progress);titleRef.current.style.opacity=`${1-out}`;titleRef.current.style.transform=`translate3d(0,${-28*out}px,0) scale(${1+.06*out})`;}
    if(hintRef.current){const gone=smoothstep(0,.12,progress);hintRef.current.style.opacity=`${1-gone}`;hintRef.current.style.transform=`translate3d(0,${8*gone}px,0)`;}
    if(overlayRef.current){const incoming=smoothstep(.68,1,progress),hidden=incoming<.98;overlayRef.current.style.opacity=`${incoming}`;overlayRef.current.style.transform=`translate3d(0,${18*(1-incoming)}px,0)`;overlayRef.current.style.pointerEvents=hidden?'none':'auto';if(overlayRef.current.inert!==hidden)overlayRef.current.inert=hidden;if(overlayRef.current.getAttribute('aria-hidden')!==String(hidden))overlayRef.current.setAttribute('aria-hidden',String(hidden));}
  },[]);

  useEffect(()=>{
    const root=rootRef.current,track=trackRef.current,stage=stageRef.current;
    if(!root||!track||!stage)return;
    const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let raf=0,current=0,target=0,height=0,running=false;
    const measure=()=>{const c=configRef.current;height=c.useWindowScroll?window.innerHeight:root.clientHeight;if(height<=0)return;stage.style.height=`${height}px`;track.style.height=`${height*(1+Math.max(0,c.scrollDistance)+Math.max(0,c.holdDistance))}px`;stage.style.setProperty('--se-title-size',`${clamp((root.clientWidth||height)*.075,20,84)}px`);};
    const read=()=>{const c=configRef.current;if(!c.enabled)return 1;const span=height*Math.max(.01,c.scrollDistance);return c.useWindowScroll?clamp(-track.getBoundingClientRect().top/span,0,1):clamp(root.scrollTop/span,0,1);};
    const tick=()=>{const k=configRef.current.smoothing<=0?1:1-Math.exp(-1/(60*configRef.current.smoothing));current+=(target-current)*k;if(Math.abs(target-current)<.0004){current=target;running=false;}applyProgress(current);raf=running?requestAnimationFrame(tick):0;};
    const kick=()=>{if(running)return;running=true;if(!raf)raf=requestAnimationFrame(tick);};
    const onScroll=()=>{target=read();if(configRef.current.smoothing<=0||reduceMotion){current=target;applyProgress(current);return;}kick();};
    const onResize=()=>{measure();target=read();current=target;applyProgress(current);};
    measure();target=read();current=target;applyProgress(current);
    const scroller:Window|HTMLDivElement=useWindowScroll?window:root;
    scroller.addEventListener('scroll',onScroll,{passive:true});window.addEventListener('resize',onResize);
    const observer=new ResizeObserver(onResize);observer.observe(root);
    return()=>{if(raf)cancelAnimationFrame(raf);scroller.removeEventListener('scroll',onScroll);window.removeEventListener('resize',onResize);observer.disconnect();};
  },[applyProgress,useWindowScroll]);

  const media=mediaType==='video'
    ? <video ref={videoRef} className="scroll-expand__media" src={src} poster={poster} autoPlay muted loop playsInline aria-label={alt}/>
    : <img ref={imageRef} className="scroll-expand__media" src={src} alt={alt} draggable={false}/>;
  return <div ref={rootRef} className={`scroll-expand ${useWindowScroll?'':'scroll-expand--scroller'} ${className}`.trim()} style={style} {...rest}>
    <div ref={trackRef} className="scroll-expand__track"><div ref={stageRef} className="scroll-expand__stage">
      <div ref={frameRef} className="scroll-expand__frame">{media}<div ref={scrimRef} className="scroll-expand__scrim"/>
        {children&&<div ref={overlayRef} className="scroll-expand__overlay" inert aria-hidden="true">{children}</div>}
      </div>
      {title&&<div ref={titleRef} className="scroll-expand__title" aria-hidden="true">{title}</div>}
      {scrollHint&&<div ref={hintRef} className="scroll-expand__hint" aria-hidden="true">{scrollHint}</div>}
    </div></div>
  </div>;
}
