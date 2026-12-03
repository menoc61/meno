import { useState } from 'react';
import { toast } from 'sonner';
import { ArrowRight, Eye, EyeOff, Loader2 } from 'lucide-react';
import { useAccount } from '../account';

export function AuthForm({ onDone, initialRegister = false }: { onDone: () => void; initialRegister?: boolean }) {
  const { signIn } = useAccount();
  const [mode, setMode] = useState<'login' | 'register' | 'reset'>(initialRegister ? 'register' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const register = mode === 'register';
  const reset = mode === 'reset';
  const strength = Math.min(
    4,
    (password.length >= 12 ? 2 : password.length >= 6 ? 1 : 0) +
      (/[A-Z]/.test(password) && /[0-9]/.test(password) ? 1 : 0) +
      (/[^A-Za-z0-9]/.test(password) ? 1 : 0),
  );

  return (
    <form
      className="auth-form auth-form-v2"
      onSubmit={async e => {
        e.preventDefault();
        setPending(true);
        setError('');
        try {
          await signIn(email, password, register);
          toast.success(register ? 'Account created. Welcome to Meno!' : 'Signed in.');
          onDone();
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Could not sign in';
          const friendly =
            msg === 'registration unavailable'
              ? 'An account with this email already exists. Please sign in.'
              : msg;
          setError(friendly);
          toast.error(friendly);
        } finally {
          setPending(false);
        }
      }}
    >
      {!reset && (
        <div className="auth-tabs" role="tablist" aria-label="Account mode">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={mode === 'login' ? 'active' : ''}
            onClick={() => {
              setError('');
              setMode('login');
            }}
          >
            Sign in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={mode === 'register' ? 'active' : ''}
            onClick={() => {
              setError('');
              setMode('register');
            }}
          >
            Create account
          </button>
        </div>
      )}
      <div className="eyebrow">YOUR MENO ACCOUNT</div>
      <h2>{register ? 'Make room for possibility.' : reset ? 'Password reset is unavailable.' : 'Welcome back.'}</h2>
      <p>
        {register
          ? 'One account for your studio, credits and devices.'
          : reset
            ? 'Password resets are not enabled in this preview. Contact your workspace administrator for help.'
            : 'Your studio is right where you left it.'}
      </p>
      {!reset && (
        <label className="field">
          Email address
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={e => setEmail(e.target.value)}
            placeholder="you@example.com"
          />
        </label>
      )}
      {!reset && (
        <label className="field">
          Password
          <div className="password-field">
            <input
              type={showPassword ? 'text' : 'password'}
              required
              minLength={register ? 12 : 1}
              maxLength={1024}
              autoComplete={register ? 'new-password' : 'current-password'}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder={register ? 'At least 12 characters' : 'Your password'}
            />
            <button
              type="button"
              className="password-toggle"
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              onClick={() => setShowPassword(v => !v)}
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>
      )}
      {register && password.length > 0 && (
        <div className="password-meter" aria-live="polite">
          <div className="password-bars">
            {[1, 2, 3, 4].map(i => (
              <span key={i} className={strength >= i ? 'filled' : ''} />
            ))}
          </div>
          <small>
            {password.length < 12
              ? `${12 - password.length} more characters needed`
              : strength >= 3
                ? 'Strong password'
                : 'Good — add symbols or numbers to strengthen'}
          </small>
        </div>
      )}
      {register && (
        <small>
          By creating an account, you accept the draft Meno terms and privacy notice. This preview does not take real
          payments.
        </small>
      )}
      {error && (
        <div className="message error" role="alert">
          {error}
        </div>
      )}
      {!reset && (
        <button className="button start full" disabled={pending}>
          {pending ? (
            <Loader2 size={15} className="spin" />
          ) : (
            <>
              {register ? 'Create account' : 'Sign in'}
              <ArrowRight size={15} />
            </>
          )}
        </button>
      )}
      <div className="auth-footer-links">
        {reset ? (
          <button
            type="button"
            className="auth-toggle"
            onClick={() => {
              setError('');
              setMode('login');
            }}
          >
            Back to sign in
          </button>
        ) : (
          <button
            type="button"
            className="auth-toggle"
            onClick={() => {
              setError('');
              setMode('reset');
            }}
          >
            Forgot password?
          </button>
        )}
      </div>
    </form>
  );
}
