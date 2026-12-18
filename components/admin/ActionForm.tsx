'use client';

import {
  createContext,
  startTransition,
  useActionState,
  useContext,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import type { ActionState, FormAction } from './types';

type Ctx = { pending: boolean; clicked: string };
const FormCtx = createContext<Ctx>({ pending: false, clicked: '' });

/**
 * A form that runs a server action and shows its result ("Saved", or the error) underneath.
 * Inputs keep what was typed when the action fails; on success the form resets to the
 * (freshly re-rendered) default values unless resetOnSuccess is false.
 * Buttons inside should be <SubmitButton intent="..."> — the action reads form.get('intent').
 */
export function ActionForm({
  action,
  children,
  className,
  style,
  resetOnSuccess = true,
  resultStyle,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  resetOnSuccess?: boolean;
  resultStyle?: CSSProperties;
}) {
  const [state, run, pending] = useActionState<ActionState, FormData>(action, {});
  const [clicked, setClicked] = useState('');
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.ok && resetOnSuccess) ref.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form
      ref={ref}
      className={className}
      style={style}
      onSubmit={(e) => {
        e.preventDefault();
        if (pending) return;
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        setClicked(submitter?.value ?? '');
        const fd = new FormData(e.currentTarget, submitter);
        startTransition(() => run(fd));
      }}
    >
      <FormCtx.Provider value={{ pending, clicked }}>{children}</FormCtx.Provider>
      {!pending && state.error ? (
        <div className="notice error" style={{ marginTop: 10, ...resultStyle }} role="alert">
          {state.error}
        </div>
      ) : null}
      {!pending && state.ok ? (
        <div className="notice" style={{ marginTop: 10, ...resultStyle }} role="status">
          {state.ok}
        </div>
      ) : null}
    </form>
  );
}

/** Submit button for <ActionForm>. Shows a "working" label while its own click is running. */
export function SubmitButton({
  children,
  intent = '',
  className = 'btn btn-primary',
  confirm,
  pendingText = 'Working…',
  style,
  title,
}: {
  children: ReactNode;
  intent?: string;
  className?: string;
  confirm?: string;
  pendingText?: string;
  style?: CSSProperties;
  title?: string;
}) {
  const { pending, clicked } = useContext(FormCtx);
  const mine = pending && clicked === intent;
  return (
    <button
      type="submit"
      name="intent"
      value={intent}
      className={className}
      style={style}
      title={title}
      disabled={pending}
      onClick={
        confirm
          ? (e) => {
              if (!window.confirm(confirm)) e.preventDefault();
            }
          : undefined
      }
    >
      {mine ? pendingText : children}
    </button>
  );
}

/** "Select all" checkbox for a table of <input type="checkbox" name={name}> inside the same form. */
export function SelectAll({ name = 'ids' }: { name?: string }) {
  return (
    <input
      type="checkbox"
      aria-label="Select all on this page"
      title="Select all on this page"
      onChange={(e) => {
        const on = e.currentTarget.checked;
        e.currentTarget.form
          ?.querySelectorAll<HTMLInputElement>(`input[type=checkbox][name="${name}"]`)
          .forEach((c) => {
            c.checked = on;
          });
      }}
    />
  );
}
