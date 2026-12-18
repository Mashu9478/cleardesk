'use client';

import { useActionState, startTransition, type FormEvent } from 'react';
import { acceptInvite, type PortalAuthState } from '../../actions';

/** Submit through a transition so React does not reset the fields (keeps input when validation fails). */
function keep(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}

export default function InviteForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState<PortalAuthState, FormData>(acceptInvite, {});
  return (
    <form action={action} onSubmit={keep(action)}>
      <input type="hidden" name="token" value={token} />
      {/* Lets password managers save the login against the right email. */}
      <input type="email" name="username" value={email} autoComplete="username" readOnly hidden />
      <div className="field">
        <label htmlFor="password">Choose a password</label>
        <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" />
        <div className="hint">At least 8 characters.</div>
      </div>
      <div className="field">
        <label htmlFor="confirm">Type it again</label>
        <input id="confirm" name="confirm" type="password" required minLength={8} autoComplete="new-password" />
      </div>
      {state.error ? <div className="notice error" style={{ marginBottom: 12 }}>{state.error}</div> : null}
      <button className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }} disabled={pending}>
        {pending ? 'Please wait…' : 'Set password and open my client area'}
      </button>
    </form>
  );
}
