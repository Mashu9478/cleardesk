'use client';

import { useActionState } from 'react';
import { resetPassword, type LoginState } from './actions';

export default function ResetForm({ resetKey, email }: { resetKey: string; email: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(resetPassword, {});
  return (
    <form action={action}>
      <input type="hidden" name="key" value={resetKey} />
      <p className="muted" style={{ fontSize: 14 }}>
        Set a new password for <b>{email}</b>. This link works once.
      </p>
      <div className="field">
        <label htmlFor="password">New password</label>
        <input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" />
        <div className="hint">At least 10 characters.</div>
      </div>
      <div className="field">
        <label htmlFor="confirm">Confirm new password</label>
        <input id="confirm" name="confirm" type="password" required minLength={10} autoComplete="new-password" />
      </div>
      {state.error ? <div className="notice error" style={{ marginBottom: 12 }}>{state.error}</div> : null}
      <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={pending}>
        {pending ? 'Please wait…' : 'Save new password'}
      </button>
    </form>
  );
}
