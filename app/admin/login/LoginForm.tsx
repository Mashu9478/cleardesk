'use client';

import { useActionState } from 'react';
import { login, setup, type LoginState } from './actions';

export default function LoginForm({ firstRun, setupKey = '' }: { firstRun: boolean; setupKey?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(firstRun ? setup : login, {});
  return (
    <form action={action}>
      {firstRun ? <input type="hidden" name="key" value={setupKey} /> : null}
      {firstRun ? (
        <p className="muted" style={{ fontSize: 14 }}>
          First visit: create your admin account. This page only works once.
        </p>
      ) : null}
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="username" />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          name="password"
          type="password"
          required
          autoComplete={firstRun ? 'new-password' : 'current-password'}
        />
      </div>
      {firstRun ? (
        <div className="field">
          <label htmlFor="confirm">Confirm password</label>
          <input id="confirm" name="confirm" type="password" required autoComplete="new-password" />
        </div>
      ) : null}
      {state.error ? <div className="notice error" style={{ marginBottom: 12 }}>{state.error}</div> : null}
      <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={pending}>
        {pending ? 'Please wait…' : firstRun ? 'Create admin account' : 'Sign in'}
      </button>
    </form>
  );
}
