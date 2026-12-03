import { useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import StudioDialog from './StudioDialog';

type Block = { kind: 'heading' | 'paragraph' | 'list'; level?: number; text?: string; items?: string[] };

function parseMarkdown(markdown: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let items: string[] = [];
  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: paragraph.join('\n') });
    paragraph = [];
  };
  const flushList = () => {
    if (items.length) blocks.push({ kind: 'list', items });
    items = [];
  };
  for (const line of markdown.replaceAll('\r', '').split('\n')) {
    if (!line.trim()) { flushParagraph(); flushList(); continue; }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading) { flushParagraph(); flushList(); blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] }); continue; }
    const bullet = /^\s*[-*]\s+(.+)$/.exec(line);
    if (bullet) { flushParagraph(); items.push(bullet[1]); continue; }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return blocks;
}

function InlineText({ text }: { text: string }) {
  const pattern = /\[([^\]]+)\]\((https:\/\/[^\s)]+)\)|`([^`]+)`|(https:\/\/[^\s<]+)/g;
  const nodes = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text))) {
    if (match.index > cursor) nodes.push(text.slice(cursor, match.index));
    if (match[2]) nodes.push(<a key={match.index} href={match[2]} target="_blank" rel="noreferrer">{match[1]}</a>);
    else if (match[3]?.startsWith('docs/licenses/')) {
      const file = match[3].slice('docs/licenses/'.length);
      nodes.push(<a key={match.index} href={`/notices/licenses/${encodeURIComponent(file)}`} download>{file}</a>);
    } else if (match[3]) nodes.push(<code key={match.index}>{match[3]}</code>);
    else if (match[4]) nodes.push(<a key={match.index} href={match[4]} target="_blank" rel="noreferrer">{match[4]}</a>);
    cursor = pattern.lastIndex;
  }
  if (cursor < text.length) nodes.push(text.slice(cursor));
  return <>{nodes}</>;
}

export default function ThirdPartyNoticesDialog({ close }: { close: () => void }) {
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [hasRustLicenseIndex, setHasRustLicenseIndex] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/notices/THIRD_PARTY_NOTICES.md', { signal: controller.signal })
      .then((response) => { if (!response.ok) throw new Error('The bundled notice file is unavailable.'); return response.text(); })
      .then(setNotice)
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'Could not load the notice file.'); });
    fetch('/notices/licenses/rust/index.json', { signal: controller.signal })
      .then((response) => { if (response.ok) setHasRustLicenseIndex(true); })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  return <StudioDialog close={close} labelledBy="third-party-notices-title" className="studio-settings-dialog third-party-dialog">
    <button className="modal-close" aria-label="Close third-party notices" onClick={close}><X size={19} /></button>
    <header className="settings-header">
      <span className="settings-brand"><img src="/brand/meno-product-mark-colour.svg" alt="" width="34" height="30" /><span>Meno</span></span>
      <div className="eyebrow">ABOUT / OPEN SOURCE</div>
      <h2 id="third-party-notices-title">Licenses &amp; disclaimers</h2>
      <p>Open-source licenses and media acknowledgements for this build. Third-party names and marks belong to their owners; listing them does not imply affiliation or endorsement.</p>
    </header>
    <a className="notices-download" href="/notices/THIRD_PARTY_NOTICES.md" download><Download size={14} />Download the full notice file</a>
    <a className="notices-download" href="/notices/licenses/npm/index.json" download><Download size={14} />Download the npm dependency license index</a>
    <a className="notices-download" href="/notices/licenses/stageshow-MIT.txt" download><Download size={14} />Download the included Stageshow MIT license</a>
    {hasRustLicenseIndex && <a className="notices-download" href="/notices/licenses/rust/index.json" download><Download size={14} />Download the Rust crate license index</a>}
    {error ? <p className="notices-error" role="alert">{error} <a href="/notices/THIRD_PARTY_NOTICES.md" download>Download notices</a></p> : !notice ? <p className="notices-loading" role="status">Loading bundled notices…</p> : <article className="notices-document">
      {parseMarkdown(notice).map((block, index) => {
        if (block.kind === 'heading') {
          const Heading = block.level === 1 ? 'h3' : block.level === 2 ? 'h4' : 'h5';
          return <Heading key={index}>{block.text}</Heading>;
        }
        if (block.kind === 'list') return <ul key={index}>{block.items?.map((item, itemIndex) => <li key={itemIndex}><InlineText text={item} /></li>)}</ul>;
        return <p key={index}><InlineText text={block.text ?? ''} /></p>;
      })}
    </article>}
    <footer className="notices-dialog-footer"><span>Full third-party notices are included in the Meno desktop installer.</span><button type="button" className="button apply" onClick={close}>Done</button></footer>
  </StudioDialog>;
}
