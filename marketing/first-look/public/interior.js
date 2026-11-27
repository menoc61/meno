const gsap = window.gsap;
if (gsap && window.ScrollTrigger) gsap.registerPlugin(window.ScrollTrigger);
const contactForm = document.querySelector('#contact-form');
if (contactForm) {
  const topic = new URLSearchParams(location.search).get('topic')?.toLowerCase();
  const topics = { partnership: 'Partnership', sponsorship: 'Sponsorship', product: 'Product', support: 'Support', privacy: 'Privacy' };
  if (topic && topics[topic]) {
    const selected = [...contactForm.querySelectorAll('input[name="topic"]')].find(input => input.value === topics[topic]);
    if (selected) selected.checked = true;
    const message = contactForm.querySelector('#message');
    if (message && topic === 'partnership') message.placeholder = 'Tell us how you would like to collaborate…';
    if (message && topic === 'sponsorship') message.placeholder = 'Tell us how you would like to support the project…';
  }
  window.setupSiteForm?.(contactForm);
}
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const videos = [...document.querySelectorAll('video[autoplay]')];
const visibleVideos = new WeakSet();
function syncVideos(){videos.forEach(video => document.hidden || reduced.matches || !window.menoPreferences?.enhanced || !visibleVideos.has(video) ? video.pause() : video.play().catch(()=>{}));}
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if(entry.isIntersecting){visibleVideos.add(entry.target);entry.target.preload='metadata'}
      else visibleVideos.delete(entry.target);
    });
    syncVideos();
  },{rootMargin:'80px 0px',threshold:.1});
  videos.forEach(video => observer.observe(video));
} else videos.forEach(video => visibleVideos.add(video));
document.addEventListener('visibilitychange',syncVideos);
reduced.addEventListener('change',syncVideos);
window.addEventListener('meno-preferences-change',syncVideos);
syncVideos();
if(gsap && window.ScrollTrigger){
  const media=gsap.matchMedia();
  media.add('(prefers-reduced-motion: no-preference)',()=>{
    if(document.querySelector('.interior-hero')){
      gsap.from('.interior-hero-copy>*',{opacity:0,y:35,duration:1,stagger:.12,ease:'power3.out'});
      gsap.to('.interior-hero>video',{yPercent:18,ease:'none',scrollTrigger:{trigger:'.interior-hero',start:'top top',end:'bottom top',scrub:true}});
    }
    document.querySelectorAll('[data-rise]').forEach(node=>gsap.from(node,{opacity:0,y:35,duration:.8,ease:'power3.out',scrollTrigger:{trigger:node,start:'top 92%',toggleActions:'play none none reverse'}}));
  });
}
