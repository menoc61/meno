import { createRoot } from 'react-dom/client';
import ScrollExpand from '../src/components/reactbits/ScrollExpand';

export function mountScrollExpand(target: HTMLElement) {
  const root = createRoot(target);
  root.render(
    <ScrollExpand
      className="site-scroll-expand"
      src="/media/character-swap-poster.jpg"
      alt="Illustrative split portrait of a fictional adult before and after a blue costume transformation. This is a concept image, not a live result."
      title="A new direction."
      scrollHint="Scroll to reveal the full scene"
      startWidth={42}
      startHeight={57}
      startRadius={22}
      mediaZoom={1.18}
      scrollDistance={0.72}
      holdDistance={0.08}
      smoothing={0.09}
      overlayScrim={0.7}
      useWindowScroll
    >
      <span className="scroll-expand-kicker">ILLUSTRATIVE CONCEPT / LIVE OUTPUT VARIES</span>
      <h2>Keep the movement.<br/><em>Choose a new point of view.</em></h2>
      <p>A portrait can guide a new look while your camera brings the motion. This image is a fictional concept, not a live MenoSwap result.</p>
      <a href="/landing/start/">Try the free studio preview <span aria-hidden="true">↗</span></a>
    </ScrollExpand>,
  );
  return () => root.unmount();
}
