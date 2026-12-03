"use client";

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Check, Loader2, Rocket } from 'lucide-react';
import { Alert, AlertDescription } from './ui/alert';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Input } from './ui/input';
import { Label } from './ui/label';

type LaunchSettings = { prelaunch: boolean; updated_at: string };

export function LaunchControl() {
  const [saved, setSaved] = useState<LaunchSettings | null>(null);
  const [prelaunch, setPrelaunch] = useState(false);
  const [reason, setReason] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/control/launch-settings', { cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? 'Could not load launch settings');
      setSaved(data);
      setPrelaunch(data.prelaunch);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load launch settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason.trim() || reason.trim().length < 5) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/control/launch-settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ prelaunch, reason: reason.trim() }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error ?? 'Could not update launch settings');
      }
      setNotice('Launch mode updated and recorded in the audit log.');
      setReason('');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update launch settings');
    } finally {
      setSaving(false);
    }
  }

  return <div className="grid gap-6 xl:grid-cols-2">
    <Card className="shadow-none">
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="text-sm">Public website access</CardTitle>
          <Badge variant={saved?.prelaunch ? 'outline' : 'secondary'}>{saved?.prelaunch ? 'COMING SOON' : 'STUDIO OPEN'}</Badge>
        </div>
        <CardDescription className="text-xs leading-6">Choose what the public Meno website does when visitors select the studio.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={save} className="space-y-6">
          <label className="flex cursor-pointer items-start gap-3 rounded-lg border p-4">
            <input type="checkbox" className="mt-1 accent-blue-600" checked={prelaunch} disabled={loading || saving} onChange={event => setPrelaunch(event.target.checked)} />
            <span><strong className="block text-xs font-medium">Enable prelaunch mode</strong><small className="mt-2 block text-[10px] leading-5 text-slate-500">Website studio links show “Coming soon” while this is enabled. Turn it off to open the web studio.</small></span>
          </label>
          <div>
            <Label htmlFor="launch-reason">Reason for this change</Label>
            <Input id="launch-reason" className="mt-2" minLength={5} maxLength={500} value={reason} onChange={event => setReason(event.target.value)} placeholder="For example: prepare the public release" />
          </div>
          <Button type="submit" disabled={loading || saving || !saved || reason.trim().length < 5 || prelaunch === saved.prelaunch}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Rocket size={14} />}
            Save launch mode
          </Button>
          {saved && <p className="text-[10px] text-slate-400">Last updated {new Date(saved.updated_at).toLocaleString()}.</p>}
        </form>
      </CardContent>
    </Card>
    <Card className="shadow-none">
      <CardHeader><CardTitle className="text-sm">How this setting behaves</CardTitle><CardDescription className="text-xs">One backend value drives the public web experience.</CardDescription></CardHeader>
      <CardContent className="space-y-4 text-[11px] leading-6 text-slate-500">
        <p className="flex gap-2"><Check size={15} className="mt-1 shrink-0 text-emerald-600" />Changes take effect on the public site without rebuilding its static pages.</p>
        <p className="flex gap-2"><Check size={15} className="mt-1 shrink-0 text-emerald-600" />Every update requires a reason and appears in the administrator audit log.</p>
        <p className="flex gap-2"><Check size={15} className="mt-1 shrink-0 text-emerald-600" />Prelaunch blocks website entry links. Staff can still use the desktop app.</p>
      </CardContent>
    </Card>
    {error && <Alert variant="destructive" role="alert" className="xl:col-span-2"><AlertDescription>{error}</AlertDescription></Alert>}
    {notice && <Alert role="status" className="border-blue-100 bg-blue-50 text-blue-700 xl:col-span-2"><AlertDescription>{notice}</AlertDescription></Alert>}
  </div>;
}
