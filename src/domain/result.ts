export type Actor =
  | { kind: 'owner'; ownerId: string; deviceId?: string }
  | { kind: 'staff'; staffId: string; deviceId: string };

export type CommandResult<T> =
  | { kind: 'success'; data: T; title: string; detail?: string; undoable?: boolean }
  | { kind: 'warning'; data: T; title: string; detail?: string }
  | { kind: 'error'; title: string; detail?: string; field?: string }
  | { kind: 'confirm'; title: string; detail: string; token: string };

export type ErrorResult = Extract<CommandResult<never>, { kind: 'error' }>;

export const success = <T>(data: T, title: string, detail?: string, undoable?: boolean): CommandResult<T> => ({
  kind: 'success',
  data,
  title,
  ...(detail ? { detail } : {}),
  ...(undoable ? { undoable } : {}),
});

export const warning = <T>(data: T, title: string, detail?: string): CommandResult<T> => ({
  kind: 'warning',
  data,
  title,
  ...(detail ? { detail } : {}),
});

export const error = (title: string, detail?: string, field?: string): ErrorResult => ({
  kind: 'error',
  title,
  ...(detail ? { detail } : {}),
  ...(field ? { field } : {}),
});

/** How an actor is stamped on rows: "owner:<id>" or "staff:<id>". */
export const actorRef = (a: Actor) => (a.kind === 'owner' ? `owner:${a.ownerId}` : `staff:${a.staffId}`);

export const ownerOnly = (a: Actor, what: string): ErrorResult | null =>
  a.kind === 'owner' ? null : error(`Only an owner can ${what}`, 'Ask Jake or Erica.');
