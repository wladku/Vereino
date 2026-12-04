// Work a module runs right before the member shell signs out (web push spec Q-WP02 item 3; #1123): the push client
// removes this device's subscription, so the next person on a shared family phone gets none of the previous member's
// pushes. Framework-free; the shell's sign-out form calls `signOutSubmitHandler`. With no hook registered the form
// posts at once, as before; with hooks it waits for them (at most `SIGN_OUT_HOOK_TIMEOUT_MS`, a failing hook never
// blocks the sign-out) and then posts.

export type BeforeSignOutHook = () => Promise<void>

export const SIGN_OUT_HOOK_TIMEOUT_MS = 2000

const hooks = new Set<BeforeSignOutHook>()

/** Registers a hook; returns its removal. */
export function registerBeforeSignOut(hook: BeforeSignOutHook): () => void {
  hooks.add(hook)
  return () => {
    hooks.delete(hook)
  }
}

export function hasBeforeSignOut(): boolean {
  return hooks.size > 0
}

/** Runs every hook; resolves when all settled or after the timeout, never rejects. */
export function runBeforeSignOut(
  timeoutMs: number = SIGN_OUT_HOOK_TIMEOUT_MS,
  setTimer: (done: () => void, ms: number) => unknown = setTimeout,
): Promise<void> {
  const settled = Promise.allSettled([...hooks].map((hook) => Promise.resolve().then(hook))).then(() => undefined)
  const timeout = new Promise<void>((resolve) => {
    setTimer(resolve, timeoutMs)
  })
  return Promise.race([settled, timeout])
}

type SubmitEvent = { preventDefault(): void; currentTarget: { submit(): void } }

/** The sign-out form's `onSubmit`: the frame's own callback, then the hooks, then the post. */
export function signOutSubmitHandler(
  onSignOut?: () => void,
  run: () => Promise<void> = () => runBeforeSignOut(),
): (event: SubmitEvent) => void {
  return (event) => {
    onSignOut?.()
    if (!hasBeforeSignOut()) return
    event.preventDefault()
    const form = event.currentTarget
    void run().then(() => {
      form.submit()
    })
  }
}
