import { useId, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { DEFAULT_DRIVER_NAME, DRIVER_NAME_LIMIT, normalizeDriverName } from '../data/driverProfile';

interface Props {
  name: string;
  onSave: (name: string) => void;
}

export function DriverProfile({ name, onSave }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState('');
  const titleId = useId();
  const inputId = useId();
  const hintId = useId();
  const unnamed = name === DEFAULT_DRIVER_NAME;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        aria-label={unnamed ? 'Set driver name' : `Edit driver name: ${name}`}
        onClick={() => {
          setDraft(unnamed ? '' : name);
          dialogRef.current?.showModal();
        }}
        className="driver-profile-button"
      >
        <Pencil size={13} aria-hidden="true" />
        <span>{unnamed ? 'Set driver name' : name}</span>
      </button>
      <dialog ref={dialogRef} aria-labelledby={titleId} onClose={() => buttonRef.current?.focus()} className="driver-profile-dialog">
        <form onSubmit={event => {
          event.preventDefault();
          onSave(normalizeDriverName(draft));
          dialogRef.current?.close();
        }}>
          <h2 id={titleId}>Driver profile</h2>
          <label htmlFor={inputId}>Driver name</label>
          <input
            autoFocus
            id={inputId}
            type="text"
            autoComplete="nickname"
            placeholder={DEFAULT_DRIVER_NAME}
            maxLength={DRIVER_NAME_LIMIT * 2}
            value={draft}
            aria-describedby={hintId}
            onChange={event => setDraft(event.target.value)}
          />
          <p id={hintId}>Up to {DRIVER_NAME_LIMIT} characters. Leave blank to use {DEFAULT_DRIVER_NAME}.</p>
          <div className="driver-profile-actions">
            <button type="button" onClick={() => dialogRef.current?.close()}>Cancel</button>
            <button type="submit">Save name</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
