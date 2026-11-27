import { useSyncExternalStore } from 'react';
import SwitchButton from './components/kokonutui/switch-button';

export type Theme = 'system' | 'light' | 'dark';
const query = '(prefers-color-scheme: dark)';
function subscribe(update: () => void) {
  const preference = matchMedia(query);
  preference.addEventListener('change', update);
  return () => preference.removeEventListener('change', update);
}
function prefersDark() {
  return matchMedia(query).matches;
}

export default function StudioAppearance({ value, onChange }: { value: Theme; onChange: (theme: Theme) => void }) {
  const dark = useSyncExternalStore(subscribe, prefersDark);
  const current = value === 'system' ? (dark ? 'dark' : 'light') : value;
  return <div className="studio-appearance" role="group" aria-label="Appearance">
    <span>Appearance</span>
    <div>
      <SwitchButton size="sm" theme={current} onThemeChange={onChange} reveal={false}/>
      <button type="button" className="button secondary" aria-pressed={value === 'system'}
        onClick={() => onChange('system')}>Use system theme</button>
    </div>
  </div>;
}
