import { CreditCard, History, Monitor, Settings2 } from 'lucide-react';
import ActionSearchBar, { type CommandItem } from './components/kokonutui/action-search-bar';
import StudioDialog from './StudioDialog';

const commands = [
  { id: 'settings', label: 'Studio settings', icon: <Settings2 size={17}/>, keywords: ['theme', 'appearance', 'token'] },
  { id: 'history', label: 'Session history', icon: <History size={17}/>, keywords: ['record', 'session'] },
  { id: 'guide', label: 'Virtual camera setup', icon: <Monitor size={17}/>, keywords: ['driver', 'linux', 'output'] },
  { id: 'credits', label: 'Credits & licence', icon: <CreditCard size={17}/>, keywords: ['billing', 'wallet', 'payment'] },
] satisfies CommandItem[];

export default function StudioCommands({ close, run }: { close: () => void; run: (id: string) => void }) {
  return <StudioDialog close={close} labelledBy="studio-commands-title" className="studio-commands">
    <h2 id="studio-commands-title">Studio commands</h2>
    <ActionSearchBar defaultOpen items={commands} label="Search studio commands" placeholder="Find a studio command…"
      onOpenChange={open => { if (!open) close(); }}
      onSelect={item => { close(); run(item.id); }}/>
  </StudioDialog>;
}
