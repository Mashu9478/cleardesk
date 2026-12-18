'use client';

import { useActionState, useRef, useState, useEffect, startTransition, type FormEvent } from 'react';
import { clientUpload, type UploadState } from './actions';

/** Submit through a transition so React does not reset the fields (keeps input when validation fails). */
function keep(action: (fd: FormData) => void) {
  return (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startTransition(() => action(fd));
  };
}

const MAX = 3 * 1024 * 1024;

export default function UploadForm() {
  const [state, action, pending] = useActionState<UploadState, FormData>(clientUpload, {});
  const [tooBig, setTooBig] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);
  return (
    <form ref={formRef} action={action} onSubmit={keep(action)}>
      <div className="field">
        <label htmlFor="file">File (up to 3 MB)</label>
        <input
          id="file"
          name="file"
          type="file"
          required
          onChange={(e) => setTooBig((e.currentTarget.files?.[0]?.size ?? 0) > MAX)}
        />
        <div className="hint">PDF, photos of receipts, Word or Excel files all work.</div>
      </div>
      <div className="field">
        <label htmlFor="note">Note (optional)</label>
        <input id="note" name="note" type="text" maxLength={500} placeholder="e.g. November electricity bill" />
      </div>
      {tooBig ? (
        <div className="notice warn" style={{ marginBottom: 12 }}>
          That file is larger than 3 MB. Please send a smaller copy, or a photo instead of a scan.
        </div>
      ) : null}
      {state.error ? <div className="notice error" style={{ marginBottom: 12 }}>{state.error}</div> : null}
      {state.ok ? <div className="notice" style={{ marginBottom: 12 }}>{state.ok}</div> : null}
      <button className="btn btn-primary" disabled={pending || tooBig}>
        {pending ? 'Uploading…' : 'Upload'}
      </button>
    </form>
  );
}
