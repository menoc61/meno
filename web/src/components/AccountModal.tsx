import { useState } from 'react';
import { toast } from 'sonner';
import { LogOut, Monitor, ShieldCheck, Wallet, X } from 'lucide-react';
import StudioDialog from '../StudioDialog';
import AccountActivity from '../AccountActivity';
import { api, useAccount } from '../account';
import { command, desktop } from '../realtime';
import { AuthForm } from './AuthForm';

export function AccountModal({ close }: { close: () => void }) {
  const { profile, signOut } = useAccount();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  return (
    <StudioDialog close={close} label="Meno account">
      <button className="modal-close" aria-label="Close account" onClick={close}>
        <X size={19} />
      </button>
      {!profile ? (
        <AuthForm onDone={close} />
      ) : (
        <>
          <div className="eyebrow">YOUR WORKSPACE</div>
          <h2>{profile.email}</h2>
          <div className="account-license">
            <ShieldCheck />
            <div>
              <strong>{profile.license?.active ? 'Studio licence active' : 'No active Studio licence'}</strong>
              <p>
                {profile.license?.active
                  ? `${profile.license.seats} devices included · cloud credits billed separately`
                  : 'This account does not have an active Studio licence. Contact an administrator for access.'}
              </p>
            </div>
          </div>
          <div className="wallet-total">
            <Wallet size={20} />
            <strong>{profile.role === 'admin' ? '∞' : profile.balance.available.toLocaleString()}</strong>
            <span>{profile.role === 'admin' ? 'unlimited admin credits' : 'credits available'}</span>
          </div>
          <AccountActivity />
          <h3 className="section-label">Your devices</h3>
          {profile.devices.length ? (
            profile.devices.map(d => (
              <div className="device-row" key={d.id}>
                <Monitor size={16} />
                <span>{d.name}</span>
                <button
                  onClick={async () => {
                    try {
                      await api(`/api/v1/licenses/devices/${d.id}`, 'DELETE');
                      location.reload();
                    } catch {
                      setError('Could not remove this device');
                    }
                  }}
                >
                  Remove
                </button>
              </div>
            ))
          ) : (
            <p className="subtext">No activated devices.</p>
          )}
          <button
            className="button secondary full"
            disabled={pending || !profile.license?.active}
            onClick={async () => {
              setPending(true);
              setError('');
              try {
                let device = desktop ? await command<string>('get_installation_id') : localStorage.getItem('meno.device');
                if (!device) {
                  device = crypto.randomUUID();
                  localStorage.setItem('meno.device', device);
                }
                const result = await api<{ license: string }>('/api/v1/licenses/activate', 'POST', {
                  device_id: device,
                  device_name: 'Meno desktop',
                });
                if (desktop) await command('save_license', { license: result.license });
                setError('Device activated. The signed licence is valid for 24 hours.');
                toast.success('Device activated for 24 hours.');
              } catch (err) {
                const msg = err instanceof Error ? err.message : 'Activation failed';
                setError(msg);
                toast.error(msg);
              } finally {
                setPending(false);
              }
            }}
          >
            Activate this device
            <ShieldCheck size={14} />
          </button>
          {error && (
            <div className="message" role="status">
              {error}
            </div>
          )}
          <button
            className="auth-toggle"
            onClick={() => {
              signOut();
              toast.success('Signed out.');
              close();
            }}
          >
            <LogOut size={13} />
            Sign out
          </button>
        </>
      )}
    </StudioDialog>
  );
}
