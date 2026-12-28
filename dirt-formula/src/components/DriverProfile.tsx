import { useId, useRef, useState } from 'react';
import { Pencil } from 'lucide-react';
import { DEFAULT_DRIVER_NAME, DRIVER_NAME_LIMIT, normalizeDriverName } from '../data/driverProfile';

import { driverIdentity } from '../data/driverIdentity';
import { DriverPhoto } from './DriverPhoto';
import type { PhotoHeadwear } from '../types/game';
interface Props {
  avatarSlot?: number;
  headwear?: PhotoHeadwear;
  name: string;
  onSave: (name: string, slot: number, hat: PhotoHeadwear) => void;
}

export function DriverProfile({ name, onSave, avatarSlot, headwear = 'bare' }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [draft, setDraft] = useState('');
  const [slot,setSlot] = useState(avatarSlot ?? driverIdentity(name).portrait);
  const [hat,setHat] = useState(headwear);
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
          setSlot(avatarSlot ?? driverIdentity(name).portrait); setHat(headwear);
          setDraft(unnamed ? '' : name);
          dialogRef.current?.showModal();
        }}
        className="driver-profile-button"
      >
        <Pencil size={13} aria-hidden="true" />
        <span>{unnamed ? 'Driver profile' : name}</span>
      </button>
      <dialog ref={dialogRef} aria-labelledby={titleId} onClose={() => buttonRef.current?.focus()} className="driver-profile-dialog">
        <form onSubmit={event => {
          event.preventDefault();
          onSave(normalizeDriverName(draft), slot, hat);
          dialogRef.current?.close();
        }}>
          <h2 id={titleId}>Driver profile</h2>
          <fieldset className="avatar-picker"><legend>Driver avatar</legend>
            {Array.from({length:12},(_,i)=><button type="button" key={i} aria-label={'Avatar '+(i+1)} aria-pressed={slot===i} onClick={()=>setSlot(i)}>
              <DriverPhoto name={name} slot={i} headwear={slot===i ? hat : 'bare'}/>
            </button>)}
          </fieldset>
          <label>Weekend photos <select value={hat} onChange={e=>setHat(e.target.value as PhotoHeadwear)}>
            <option value="bare">No headwear</option><option value="cap">Team cap</option><option value="helmet">Race helmet</option>
          </select></label>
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
            <button type="submit">Save profile</button>
          </div>
        </form>
      </dialog>
    </>
  );
}
