export type ActionState = { ok?: boolean; error?: string; message?: string; data?: Record<string, unknown>; ts?: number };
export const initialState: ActionState = {};
