'use client';

/** Submit button that shows a "working" label while its form's server action runs. */
import { useFormStatus } from 'react-dom';

export default function SubmitButton({
  children,
  pendingText = 'Working…',
  className = 'btn btn-primary',
  formAction,
  confirm,
}: {
  children: React.ReactNode;
  pendingText?: string;
  className?: string;
  formAction?: (formData: FormData) => void | Promise<void>;
  confirm?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={pending}
      formAction={formAction}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? pendingText : children}
    </button>
  );
}
