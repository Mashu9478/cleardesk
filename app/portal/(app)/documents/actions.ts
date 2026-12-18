'use server';

import { revalidatePath } from 'next/cache';
import { requireClient } from '@/lib/auth';
import { saveUpload } from '@/lib/clients';

export type UploadState = { ok?: string; error?: string };

export async function clientUpload(_: UploadState, form: FormData): Promise<UploadState> {
  const me = await requireClient();
  const note = String(form.get('note') || '').trim();
  const r = await saveUpload(me.id, form.get('file'), 'client', note);
  if (!r.ok) return { error: r.error };
  revalidatePath('/portal/documents');
  revalidatePath('/portal');
  return { ok: 'Uploaded. Thank you, we will take it from here.' };
}
