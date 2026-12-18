/** Result returned by every dashboard server action that feeds an <ActionForm>. */
export type ActionState = { ok?: string; error?: string };

export type FormAction = (state: ActionState, form: FormData) => Promise<ActionState>;
