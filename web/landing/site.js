import './enhancements.js';

const expandMount = document.querySelector('#scroll-expand-root');
if (expandMount) {
  let mounted = false;
  const loadExpand = async () => {
    if (mounted) return;
    mounted = true;
    const { mountScrollExpand } = await import('./ScrollExpandIsland.tsx');
    if (expandMount.isConnected) mountScrollExpand(expandMount);
  };
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        void loadExpand();
      }
    }, { rootMargin: '400px 0px' });
    observer.observe(expandMount);
  } else {
    void loadExpand();
  }
}
import {gsap} from 'gsap';
import { manageMotion, observeReveals } from './motion.js';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
gsap.registerPlugin(ScrollTrigger);
const nav=document.querySelector('#site-nav');
let scheduled=false;
addEventListener('scroll',()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{nav.classList.toggle('stuck',scrollY>70);scheduled=false;});},{passive:true});
const looks=[{name:'Studio glow',position:'0 0'},{name:'Anime world',position:'50% 0'},{name:'Superhero',position:'100% 0'},{name:'Neon nights',position:'0 100%'},{name:'Claymation',position:'50% 100%'},{name:'Glass universe',position:'100% 100%'}];
let animateLook;
const heroOrder=[0,3,1,4],heroButtons=[...document.querySelectorAll('[data-hero]')];let heroIndex=0;
function heroLook(index){heroIndex=(index+heroOrder.length)%heroOrder.length;const look=looks[heroOrder[heroIndex]];const portrait=document.querySelector('#hero-portrait');animateLook?.();portrait.style.backgroundPosition=look.position;portrait.setAttribute('aria-label',`Illustrative ${look.name} portrait`);document.querySelector('#hero-look-name').textContent=look.name;document.querySelector('#hero-number').textContent=String(heroIndex+1).padStart(2,'0');heroButtons.forEach((b,i)=>{b.classList.toggle('active',i===heroIndex);b.setAttribute('aria-pressed',String(i===heroIndex));});}
heroButtons.forEach((b,i)=>b.addEventListener('click',()=>heroLook(i)));
document.querySelector('#hero-prev').addEventListener('click',()=>heroLook(heroIndex-1));document.querySelector('#hero-next').addEventListener('click',()=>heroLook(heroIndex+1));
document.querySelector('.hero').addEventListener('keydown',e=>{if(e.key==='ArrowRight'){e.preventDefault();heroLook(heroIndex+1)}else if(e.key==='ArrowLeft'){e.preventDefault();heroLook(heroIndex-1)}});
let touchX=0;const hero=document.querySelector('.hero');hero.addEventListener('touchstart',e=>{touchX=e.changedTouches[0].clientX},{passive:true});hero.addEventListener('touchend',e=>{const delta=e.changedTouches[0].clientX-touchX;if(Math.abs(delta)>70)heroLook(heroIndex+(delta<0?1:-1))},{passive:true});

// Hero auto-rotate every 5s, pauses on interaction
let heroAutoTimer = setInterval(() => {
  if (!document.body.classList.contains('motion-paused') && !document.hidden) {
    heroLook(heroIndex + 1);
  }
}, 5000);
hero.addEventListener('pointerdown', () => { clearInterval(heroAutoTimer); });
hero.addEventListener('keydown', () => { clearInterval(heroAutoTimer); });
manageMotion(context => {
  const portraitTransition = gsap.fromTo('#hero-portrait', { opacity: 0.55, scale: 1.025 }, {
    opacity: 1, scale: 1, duration: 0.48, ease: 'power2.out',
    paused: true, immediateRender: false,
  });
  animateLook = () => portraitTransition.restart();

  gsap.timeline({ defaults: { ease: 'power3.out' } })
    .from('.hero-top > span', { y: -14, opacity: 0, duration: 0.55, stagger: 0.08 })
    .from('.hero-kicker', { y: 12, opacity: 0, duration: 0.45 }, '-=0.3')
    .from('.hero-copy h1>span,.hero-copy h1>em', { y: 28, opacity: 0, duration: 0.72, stagger: 0.08 }, '-=0.2')
    .from('.hero-description', { y: 16, opacity: 0, duration: 0.5 }, '-=0.35')
    .from('.hero-index > button', { x: 16, opacity: 0, duration: 0.45, stagger: 0.06 }, '-=0.35');
  gsap.to('.hero__media', {
    yPercent: 10, scale: 1.05, ease: 'none',
    scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: 0.5 },
  });
  gsap.to('.footer-word-fill', {
    clipPath: 'inset(0 0% 0 0)', ease: 'none',
    scrollTrigger: { trigger: '.footer-giant-word', start: 'top 92%', end: 'bottom 88%', scrub: 0.6 },
  });
  document.querySelectorAll('.gallery-frame, .comparison, .demo-player').forEach(el => {
    gsap.from(el, {
      clipPath: 'inset(8% 0% 8% 0%)', duration: 0.85, ease: 'power3.out',
      scrollTrigger: { trigger: el, start: 'top 86%', toggleActions: 'play none none reverse' },
    });
  });

  // Video Reel section scroll-linked entrance
  const videoReelSection = document.querySelector('.video-reel-section');
  if (videoReelSection) {
    gsap.from('.video-reel-head', {
      y: 40, opacity: 0, duration: 0.8, ease: 'power3.out',
      scrollTrigger: { trigger: '.video-reel-section', start: 'top 75%' },
    });
    gsap.from('.video-reel-card', {
      y: 60, opacity: 0, duration: 0.7, ease: 'power3.out', stagger: 0.12,
      scrollTrigger: { trigger: '.video-reel-grid', start: 'top 80%' },
    });
    gsap.from('.video-reel-stats .stat', {
      y: 30, opacity: 0, duration: 0.6, ease: 'power2.out', stagger: 0.1,
      scrollTrigger: { trigger: '.video-reel-stats', start: 'top 88%' },
    });
  }

  // Statement section parallax
  if (document.querySelector('.statement-lead')) {
    gsap.to('.statement-lead', {
      y: -18, ease: 'none',
      scrollTrigger: { trigger: '.statement', start: 'top 80%', end: 'bottom 20%', scrub: 0.4 },
    });
  }

  // Principle cards stagger animation
  gsap.from('.principle-list > article', {
    y: 24, opacity: 0.4, duration: 0.55, ease: 'power2.out', stagger: 0.08,
    scrollTrigger: { trigger: '.principle-list', start: 'top 82%' },
  });

  // Footer CTA row entrance
  if (document.querySelector('.footer-cta-row')) {
    gsap.from('.footer-cta-row', {
      y: 30, opacity: 0, duration: 0.7, ease: 'power3.out',
      scrollTrigger: { trigger: '.footer-cta-row', start: 'top 90%' },
    });
  }

  // Pricing cards entrance
  gsap.from('.pricing-grid > article', {
    y: 40, opacity: 0, duration: 0.6, ease: 'power3.out', stagger: 0.1,
    scrollTrigger: { trigger: '.pricing-grid', start: 'top 82%' },
  });

  // Section headings parallax
  document.querySelectorAll('.section-head > h2').forEach(h2 => {
    gsap.from(h2, {
      y: 20, letterSpacing: '-1px', duration: 0.7, ease: 'power2.out',
      scrollTrigger: { trigger: h2, start: 'top 85%' },
    });
  });

  // Marquee speed-up on scroll
  const marqueeTrack = document.querySelector('.marquee-track');
  if (marqueeTrack) {
    gsap.to(marqueeTrack, {
      animationDuration: '20s', ease: 'none',
      scrollTrigger: { trigger: '.marquee', start: 'top bottom', end: 'bottom top', scrub: true,
        onUpdate: self => { marqueeTrack.style.animationDuration = `${40 - self.progress * 20}s`; }
      },
    });
  }

  // Animated hero atmospheric particle-wave canvas (Deep Navy + Signal Blue + Sky Blue)
  const canvas = document.getElementById('hero-canvas');
  let canvasRaf = 0;
  if (canvas instanceof HTMLCanvasElement) {
    const ctx = canvas.getContext('2d');
    let pointerX = 0.5, pointerY = 0.5, t = 0;
    const resizeCanvas = () => {
      canvas.width = canvas.clientWidth || window.innerWidth;
      canvas.height = canvas.clientHeight || window.innerHeight;
    };
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);
    const drawHero = () => {
      if (!ctx || document.body.classList.contains('motion-paused') || document.hidden) {
        canvasRaf = requestAnimationFrame(drawHero);
        return;
      }
      t += 0.012;
      const w = canvas.width, h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      const gx = w * (0.35 + pointerX * 0.4), gy = h * (0.25 + pointerY * 0.45);
      const grad = ctx.createRadialGradient(gx, gy, 20, gx, gy, Math.max(w, h) * 0.6);
      grad.addColorStop(0, 'rgba(13, 140, 253, 0.24)');
      grad.addColorStop(0.5, 'rgba(0, 94, 255, 0.08)');
      grad.addColorStop(1, 'rgba(0, 9, 31, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(194, 217, 253, 0.09)';
      ctx.lineWidth = 1;
      for (let i = 0; i < 6; i++) {
        ctx.beginPath();
        const baseY = h * (0.22 + i * 0.12);
        for (let x = 0; x <= w; x += 28) {
          const y = baseY + Math.sin(x * 0.004 + t + i * 0.9) * (22 + i * 4) + (pointerY - 0.5) * 28;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      canvasRaf = requestAnimationFrame(drawHero);
    };
    canvasRaf = requestAnimationFrame(drawHero);
    document.querySelector('.hero')?.addEventListener('pointermove', e => {
      const r = e.currentTarget.getBoundingClientRect();
      pointerX = (e.clientX - r.left) / r.width;
      pointerY = (e.clientY - r.top) / r.height;
    });
  }

  // Interactive 3D video showcase stage + footer point-light
  const stage = document.getElementById('showcase-stage');
  if (stage && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    stage.addEventListener('pointermove', e => {
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      stage.style.setProperty('--sx', `${(x * 100).toFixed(1)}%`);
      stage.style.setProperty('--sy', `${(y * 100).toFixed(1)}%`);
      stage.style.transform = `perspective(1200px) rotateX(${((0.5 - y) * 3.5).toFixed(2)}deg) rotateY(${((x - 0.5) * 4).toFixed(2)}deg)`;
    });
    stage.addEventListener('pointerleave', () => { stage.style.transform = ''; });
  }
  const siteFooter = document.querySelector('.site-footer');
  if (siteFooter && matchMedia('(hover: hover) and (pointer: fine)').matches) {
    siteFooter.addEventListener('pointermove', e => {
      const r = siteFooter.getBoundingClientRect();
      siteFooter.style.setProperty('--fx', `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}%`);
      siteFooter.style.setProperty('--fy', `${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`);
    });
  }

  const disconnect = observeReveals(context.add(null, target => {
    gsap.from(target, { y: 22, opacity: 0.55, duration: 0.62, ease: 'power2.out' });
  }));
  const listeners = new AbortController();
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.magnetic').forEach(element => {
      const x = gsap.quickTo(element, 'x', { duration: 0.35, ease: 'power2.out' });
      const y = gsap.quickTo(element, 'y', { duration: 0.35, ease: 'power2.out' });
      const options = { signal: listeners.signal };
      let bounds;
      element.addEventListener('pointerenter', () => { bounds = element.getBoundingClientRect(); }, options);
      element.addEventListener('pointermove', event => {
        if (!bounds || event.pointerType === 'touch') return;
        x((event.clientX - bounds.left - bounds.width / 2) * 0.12);
        y((event.clientY - bounds.top - bounds.height / 2) * 0.12);
      }, options);
      element.addEventListener('pointerleave', () => { x(0); y(0); }, options);
    });
  }

  return () => {
    if (canvasRaf) cancelAnimationFrame(canvasRaf);
    animateLook = undefined;
    disconnect();
    listeners.abort();
  };
});
const showcaseClips = [
  { src: '/media/character-swap-concept.mp4', poster: '/media/character-swap-poster.jpg', badge: 'CONCEPT FILM · ILLUSTRATIVE' },
  { src: '/media/creator-source-loop.mp4', poster: '/media/creator-source-poster.jpg', badge: 'SOURCE FOOTAGE · CREATOR' },
  { src: '/media/portrait-diverse-source-loop.mp4', poster: '/media/portrait-diverse-source-poster.jpg', badge: 'SOURCE FOOTAGE · PORTRAIT' },
  { src: '/media/duo-creator-source-loop.mp4', poster: '/media/duo-creator-source-poster.jpg', badge: 'SOURCE FOOTAGE · PEOPLE' },
];
const showcaseVideo = document.getElementById('showcase-video');
const showcaseBadge = document.getElementById('showcase-badge');
const showcasePlay = document.getElementById('showcase-play');
const showcaseTabs = [...document.querySelectorAll('[data-showcase]')];
if (showcaseVideo instanceof HTMLVideoElement && showcasePlay) {
  showcasePlay.addEventListener('click', () => {
    if (showcaseVideo.paused) {
      showcaseVideo.play().then(() => {
        showcasePlay.textContent = 'Pause clip';
        showcasePlay.setAttribute('aria-pressed', 'true');
      }).catch(() => {});
    } else {
      showcaseVideo.pause();
      showcasePlay.textContent = 'Play clip';
      showcasePlay.setAttribute('aria-pressed', 'false');
    }
  });
  showcaseTabs.forEach(tab => tab.addEventListener('click', () => {
    const clip = showcaseClips[Number(tab.dataset.showcase)];
    if (!clip) return;
    showcaseTabs.forEach(t => {
      const active = t === tab;
      t.classList.toggle('active', active);
      t.setAttribute('aria-selected', String(active));
    });
    showcaseVideo.pause();
    showcaseVideo.poster = clip.poster;
    showcaseVideo.querySelector('source').src = clip.src;
    showcaseVideo.load();
    if (showcaseBadge) showcaseBadge.textContent = clip.badge;
    showcaseVideo.play().then(() => {
      showcasePlay.textContent = 'Pause clip';
      showcasePlay.setAttribute('aria-pressed', 'true');
    }).catch(() => {});
  }));
}
const entries=[['Good light.<br>Good to go.','A quieter background, softer light, a considered first impression. Your everyday camera, with room to create.'],['A different<br>dimension.','Bring a hand-drawn point of view to your camera. Try a style, keep your movement, and explore a little further.'],['Your main<br>character moment.','A cinematic costume and a new perspective. Creative references help describe the character you want to become.'],['A little<br>after-hours energy.','Let blue and magenta set the tone. Change the atmosphere while staying in control of the scene.'],['A touch<br>of the unexpected.','Tactile textures and a softer world. Let an illustrative style give your camera a different kind of character.'],['Imagine<br>something new.','A reference is a starting point. Bring a visual idea, describe the change and see where your imagination takes you.']];
const tabs=[...document.querySelectorAll('[data-look]')];function selectLook(button){const index=Number(button.dataset.look);tabs.forEach(b=>{b.classList.toggle('active',b===button);b.setAttribute('aria-selected',String(b===button));b.tabIndex=b===button?0:-1;});document.querySelector('#gallery-image').style.backgroundPosition=looks[index].position;document.querySelector('#look-title').innerHTML=entries[index][0];document.querySelector('#look-description').textContent=entries[index][1];document.querySelector('#look-index').textContent=`0${index+1} / 06`;}
tabs.forEach((b,i)=>{b.tabIndex=i? -1:0;b.addEventListener('click',()=>selectLook(b));b.addEventListener('keydown',e=>{if(['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){e.preventDefault();const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(i+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;selectLook(tabs[next]);tabs[next].focus();}});});
const range=document.querySelector('.comparison input');range.addEventListener('input',()=>range.parentElement.style.setProperty('--split',`${range.value}%`));
const notices={privacy:['Your privacy, in plain words.','<p>This is a development preview. Local preview does not send camera frames to the cloud. Starting a cloud session transmits video and the reference image to Decart, our processing provider, under its API terms and data processing agreement.</p><p>The app does not record video or enable SDK telemetry. Account records, credit transactions, licences and administrative audit events are stored to operate the service. Reference images are held in application memory; the provider’s own handling is governed by its contract.</p><p>A complete production privacy policy, retention schedule, support contact, data-rights process and subprocessor register must be approved before commercial launch. This preview notice is not a claim of end-to-end encryption or local-only AI processing.</p>'],terms:['Terms & software licence — draft.','<p>Meno is a MenoCorp application. Preview access is provided for evaluation. Paid credit packs are proposed; real commercial checkout is not enabled.</p><p>A Studio software licence is designed for two personal devices. Cloud usage is charged separately in credits. Use only images and likenesses you have permission to use, and do not misrepresent generated output as an authentic recording.</p><p>MenoSwap 1.0 is the product feature name. Third-party processing is governed by applicable provider terms. Decart is not responsible for the Meno application or the relationship between MenoCorp and its users; applicable provider disclaimers must be finalized in the end-user agreement.</p><p>Final contract terms, refunds, consumer rights, tax rules and commercial API permissions require launch review. © 2026 MenoCorp. All rights reserved in original Meno code and branding; third-party licences remain with their owners.</p>'],contact:['Let’s keep the conversation clear.','<p>Production support details have not been configured for this preview. No support email or response-time commitment is invented here.</p><p>Before launch, MenoCorp will publish a verified support address, billing help, abuse-reporting route and data-rights contact. The admin workspace already includes account, credit, licence and integration management.</p>']};
const dialog=document.querySelector('#legal');document.querySelectorAll('[data-legal]').forEach(b=>b.addEventListener('click',()=>{const [title,body]=notices[b.dataset.legal];document.querySelector('#legal-title').textContent=title;document.querySelector('#legal-body').innerHTML=body;dialog.showModal()}));document.querySelector('#legal-close').addEventListener('click',()=>dialog.close());dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close()});


// --- VIDEO REEL: Autoplay on scroll, click to toggle ---
const reelCards = [...document.querySelectorAll('.video-reel-card')];
const reelBgVideo = document.querySelector('.video-reel-bg-video');
if (reelCards.length) {
  // Autoplay the background video when it enters viewport
  if (reelBgVideo instanceof HTMLVideoElement && 'IntersectionObserver' in window) {
    const bgObserver = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          reelBgVideo.play().catch(() => {});
        } else {
          reelBgVideo.pause();
        }
      }
    }, { threshold: 0.15 });
    bgObserver.observe(reelBgVideo);
  }

  // Click-to-play individual reel cards
  reelCards.forEach(card => {
    const frame = card.querySelector('.video-reel-frame');
    const video = card.querySelector('video');
    if (!(video instanceof HTMLVideoElement) || !frame) return;

    frame.addEventListener('click', () => {
      if (video.paused) {
        // Pause all other reel videos first
        reelCards.forEach(other => {
          const otherVideo = other.querySelector('video');
          if (otherVideo && otherVideo !== video && !otherVideo.paused) {
            otherVideo.pause();
            other.querySelector('.video-reel-frame')?.classList.remove('playing');
          }
        });
        video.play().then(() => frame.classList.add('playing')).catch(() => {});
      } else {
        video.pause();
        frame.classList.remove('playing');
      }
    });

    // Auto-pause when off-screen
    if ('IntersectionObserver' in window) {
      const obs = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting && !video.paused) {
            video.pause();
            frame.classList.remove('playing');
          }
        }
      }, { threshold: 0.05 });
      obs.observe(video);
    }
  });
}

// --- COUNTER ANIMATION: Animate stat numbers on scroll ---
const statNumbers = [...document.querySelectorAll('[data-count]')];
if (statNumbers.length && 'IntersectionObserver' in window) {
  const counterObserver = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      counterObserver.unobserve(entry.target);
      const el = entry.target;
      const target = parseInt(el.dataset.count, 10);
      const duration = 1200;
      const start = performance.now();
      const easeOut = t => 1 - Math.pow(1 - t, 3);
      const tick = now => {
        const progress = Math.min((now - start) / duration, 1);
        el.textContent = String(Math.round(easeOut(progress) * target));
        if (progress < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }, { threshold: 0.3 });
  statNumbers.forEach(el => counterObserver.observe(el));
}

// --- SMOOTH BACK TO TOP ---
const backToTop = document.querySelector('.back-to-top');
if (backToTop) {
  backToTop.addEventListener('click', e => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });
}
