import React, { useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';

export default function SessionDialog() {
  const ref = useRef(null);
  const { resumeSession, currentUser, authLoading, loginError, handleLogout } = useApp();

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className="rounded-lg p-6 shadow-xl backdrop:bg-slate-900/50"
      aria-labelledby="session-dialog-title" onCancel={(event) => event.preventDefault()}>
      <form className="grid gap-3" onSubmit={resumeSession}>
        <h2 id="session-dialog-title" className="text-xl font-semibold">Sign in to resume</h2>
        <p>Your session ended. Sign in with the same account to continue your work.</p>
        <label className="grid gap-1">
          Username
          <input name="username" autoComplete="username" defaultValue={currentUser?.username} required />
        </label>
        <label className="grid gap-1">
          Password
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        {loginError && <p role="alert">{loginError}</p>}
        <button type="submit" disabled={authLoading}>{authLoading ? 'Signing in…' : 'Sign in'}</button>
        <button type="button" disabled={authLoading} onClick={handleLogout}>Sign out and discard unsaved work</button>
      </form>
    </dialog>
  );
}
