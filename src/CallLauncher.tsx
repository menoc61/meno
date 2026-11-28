import { useState, type FormEvent } from 'react';
import { MessageCircle, Phone, Send } from 'lucide-react';
import { openExternalUrl } from './open-external';

type Props = {
  onNotice: (message: string) => void;
  onError: (message: string) => void;
};

export function whatsappDestination(input: string) {
  const value = input.trim();
  if (!value) return null;

  if (/^https?:\/\//i.test(value)) {
    try {
      const invite = new URL(value);
      if (invite.protocol === 'https:' && invite.hostname === 'call.whatsapp.com' && invite.pathname.length > 1) {
        return { url: invite.toString(), isCallLink: true };
      }
    } catch {
      return null;
    }
    return null;
  }

  if (!/^\+?[\d\s().-]+$/.test(value)) return null;
  const phone = value.replace(/\D/g, '');
  if (!/^\d{7,15}$/.test(phone)) return null;
  return { url: `https://wa.me/${phone}`, isCallLink: false };
}

export function telegramDestination(input: string) {
  const value = input.trim();
  if (!value) return null;

  try {
    const invite = new URL(value);
    if (invite.protocol === 'https:' && ['t.me', 'telegram.me'].includes(invite.hostname)) {
      const path = invite.pathname.replace(/\/$/, '');
      const isConferenceCall = /^\/call\/[a-zA-Z0-9_-]+$/.test(path);
      const isGroupCall = /^\/[a-zA-Z0-9_]{5,32}$/.test(path) && invite.searchParams.has('videochat');
      if (isConferenceCall || isGroupCall) return { url: invite.toString(), isCallLink: true };
      if (/^\/[a-zA-Z0-9_]{5,32}$/.test(path) || /^\/\+\d{7,15}$/.test(path)) {
        return { url: invite.toString(), isCallLink: false };
      }
    }
  } catch {
    // A username or phone number is also accepted.
  }

  if (/^\+?\d[\d\s().-]{5,20}$/.test(value)) {
    const phone = value.replace(/\D/g, '');
    if (/^\d{7,15}$/.test(phone)) return { url: `https://t.me/+${phone}`, isCallLink: false };
  }

  const username = value.replace(/^@/, '');
  if (/^[a-zA-Z][a-zA-Z0-9_]{4,31}$/.test(username)) {
    return { url: `https://t.me/${username}`, isCallLink: false };
  }
  return null;
}

export default function CallLauncher({ onNotice, onError }: Props) {
  const [whatsapp, setWhatsapp] = useState('');
  const [telegram, setTelegram] = useState('');
  const [opening, setOpening] = useState<'whatsapp' | 'telegram' | null>(null);

  async function launch(event: FormEvent<HTMLFormElement>, app: 'whatsapp' | 'telegram') {
    event.preventDefault();
    const destination = app === 'whatsapp' ? whatsappDestination(whatsapp) : telegramDestination(telegram);
    if (!destination) {
      onError(app === 'whatsapp'
        ? 'Enter an international phone number or a WhatsApp call link.'
        : 'Enter a Telegram username, international phone number, or call invite link.');
      return;
    }

    setOpening(app);
    onError('');
    try {
      await openExternalUrl(destination.url);
      const name = app === 'whatsapp' ? 'WhatsApp' : 'Telegram';
      onNotice(destination.isCallLink
        ? `Opening your ${name} call link. Confirm or join the call in ${name}.`
        : `Opening ${name}. Choose the voice or video call button in the conversation.`);
    } catch {
      onError(`Could not open ${app === 'whatsapp' ? 'WhatsApp' : 'Telegram'}. Check that a browser or app is available.`);
    } finally {
      setOpening(null);
    }
  }

  return <section className="call-launcher" aria-labelledby="call-launcher-title">
    <div className="call-launcher-heading">
      <div><span className="call-launcher-eyebrow">CALL FROM YOUR USUAL APP</span><h3 id="call-launcher-title">WhatsApp & Telegram</h3></div>
      <Phone size={17} aria-hidden="true" />
    </div>
    <div className="call-launcher-grid">
      <form className="call-app-card whatsapp-card" onSubmit={event => void launch(event, 'whatsapp')}>
        <div className="call-app-title"><MessageCircle size={17} /><strong>WhatsApp</strong></div>
        <label htmlFor="whatsapp-destination">Phone number or call link</label>
        <input id="whatsapp-destination" value={whatsapp} onChange={event => setWhatsapp(event.target.value)} placeholder="+1 555 123 4567 or call link" autoComplete="off" inputMode="tel" />
        <button type="submit" className="call-app-button" disabled={opening !== null || !whatsapp.trim()}><Phone size={14} />{opening === 'whatsapp' ? 'Opening…' : 'Open WhatsApp'}</button>
      </form>
      <form className="call-app-card telegram-card" onSubmit={event => void launch(event, 'telegram')}>
        <div className="call-app-title"><Send size={17} /><strong>Telegram</strong></div>
        <label htmlFor="telegram-destination">Username, phone, or call link</label>
        <input id="telegram-destination" value={telegram} onChange={event => setTelegram(event.target.value)} placeholder="@username or call link" autoComplete="off" />
        <button type="submit" className="call-app-button" disabled={opening !== null || !telegram.trim()}><Phone size={14} />{opening === 'telegram' ? 'Opening…' : 'Open Telegram'}</button>
      </form>
    </div>
    <p className="call-launcher-note">Meno opens the contact or invite. For a contact, start the call inside WhatsApp or Telegram. Your call app manages its own microphone and camera.</p>
  </section>;
}
