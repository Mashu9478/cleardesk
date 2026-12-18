'use client';

import { useActionState, startTransition, type FormEvent } from 'react';
import { clientLogin, type PortalAuthState } from '../actions';

/** Submit through a transition so React does not reset the fields (keeps input when validation fails). */
function keep(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}

export default function LoginForm() {
  const [state, action, pending] = useActionState<PortalAuthState, FormData>(clientLogin, {});
  return (
    <form action={action} onSubmit={keep(action)}>
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="username" />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required autoComplete="current-password" />
      </div>
      {state.error ? <div className="notice error" style={{ marginBottom: 12 }}>{state.error}</div> : null}
      <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </button>
    </form>
  );
}
