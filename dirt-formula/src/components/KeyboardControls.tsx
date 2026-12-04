import { useState } from 'react';

interface Props {
  modeKey: string;
  manualTransmission: boolean;
  expanded?: boolean;
}

export function KeyboardControls({ modeKey, manualTransmission, expanded = true }: Props) {
  const [open, setOpen] = useState(expanded);
  const shortcuts = (
    <dl>
      <dt><kbd>{modeKey}</kbd></dt><dd>Switch Formula / Rally</dd>
      <dt><kbd>O</kbd></dt><dd>Change energy deployment</dd>
      <dt><kbd>C</kbd></dt><dd>Switch camera</dd>
      <dt><kbd>Esc</kbd> / <kbd>P</kbd></dt><dd>Pause</dd>
      {manualTransmission && <><dt><kbd>Q</kbd> / <kbd>E</kbd></dt><dd>Shift down / up</dd></>}
      <dt><kbd>H</kbd></dt><dd>Horn</dd>
      <dt><kbd>Z</kbd> / <kbd>X</kbd> / <kbd>G</kbd></dt><dd>Indicators / hazards</dd>
    </dl>
  );
  return (
    <aside className="keyboard-controls" aria-label="Keyboard driving controls">
      <h3><button type="button" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="pointer-events-auto font-bold text-left">Keyboard controls <span className="text-sky-300">{open ? '· Hide' : '· Show'}</span></button></h3>
      {open && <>
      <dl>
        <dt><kbd>W</kbd> / <kbd>↑</kbd></dt><dd>Accelerate</dd>
        <dt><kbd>S</kbd> / <kbd>↓</kbd></dt><dd>Brake</dd>
        <dt><kbd>A</kbd> <kbd>D</kbd> / <kbd>←</kbd> <kbd>→</kbd></dt><dd>Steer</dd>
        <dt><kbd>Space</kbd></dt><dd>Handbrake</dd>
      </dl>
      {shortcuts}
      </>}
    </aside>
  );
}
