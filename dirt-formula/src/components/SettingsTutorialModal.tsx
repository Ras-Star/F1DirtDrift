import { TouchShifterSelector } from './TouchShifterSelector';
import React, { useEffect, useState } from 'react';
import { ArrowLeft, Cloud, Compass, Download, Play } from 'lucide-react';
import { useOfflineReadiness, usePWAInstall } from '../pwa/usePWA';
import { resetInCarCameraSettings } from '../storage/saveSystem';
import {
  CameraMode,
  DrivetrainMode,
  GameSettings,
  GraphicsQuality,
  ModeAssistSetting,
  RadioVoiceGender,
  RadioVoiceRole,
  RadioVoiceStyle,
  TransmissionMode,
  TutorialLesson,
} from '../types/game';

interface SettingsTutorialModalProps {
  settings: GameSettings;
  liveTiltSteer: number;
  tiltRawDeg?: number;
  tiltOrientationLabel?: string;
  tiltSupported: boolean;
  tiltHasSignal?: boolean;
  onUpdateSettings: (next: GameSettings) => void;
  onEnableTilt: () => Promise<void>;
  onCalibrateTilt: () => void;
  onStartTutorial: (lesson: TutorialLesson) => void;
  onBack: () => void;
  onOpenDriveSync?: () => void;
  onPreviewVoice: (role: RadioVoiceRole) => void;
}

function formatKeyCodeLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}

export const SettingsTutorialModal: React.FC<SettingsTutorialModalProps> = ({
  settings,
  liveTiltSteer,
  tiltRawDeg = 0,
  tiltOrientationLabel = 'landscape-primary',
  tiltSupported,
  tiltHasSignal = false,
  onUpdateSettings,
  onEnableTilt,
  onCalibrateTilt,
  onStartTutorial,
  onBack,
  onOpenDriveSync,
  onPreviewVoice,
}) => {
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const { isOnline, offlineReady } = useOfflineReadiness();
  const [section, setSection] = useState('Display');
  const [rebindingModeKey, setRebindingModeKey] = useState(false);

  useEffect(() => {
    if (!rebindingModeKey) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code !== 'Escape') {
        onUpdateSettings({ ...settings, modeToggleKey: e.code });
      }
      setRebindingModeKey(false);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onUpdateSettings, rebindingModeKey, settings]);

  const updateTouch = (patch: Partial<GameSettings['touch']>) =>
    onUpdateSettings({ ...settings, touch: { ...settings.touch, ...patch } });

  const updateTilt = (patch: Partial<GameSettings['tilt']>) =>
    onUpdateSettings({ ...settings, tilt: { ...settings.tilt, ...patch } });

  const updateAssists = (patch: Partial<GameSettings['assists']>) =>
    onUpdateSettings({ ...settings, assists: { ...settings.assists, ...patch } });

  const updateAudio = (patch: Partial<GameSettings['audio']>) =>
    onUpdateSettings({ ...settings, audio: { ...settings.audio, ...patch } });

  const updateInCar = (patch: Partial<GameSettings['inCar']>) =>
    onUpdateSettings({ ...settings, inCar: { ...settings.inCar, ...patch } });

  const previewScale =
    settings.touch.size === 'compact' ? 0.86 : settings.touch.size === 'large' ? 1.08 : 0.98;
  const previewBottomPx = 6 + Math.round(settings.touch.bottomOffset * 0.35);

  return (
    <div className="menu-dialog absolute inset-0 z-30 flex items-center justify-center p-2.5 sm:p-4 md:p-8 bg-[#0B0F14]/94 safe-area-inset">
      <div className="w-full max-w-4xl rounded-lg bg-[#111720] border border-slate-700 p-4 sm:p-5 md:p-7 menu-workspace">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded bg-[#1A222E] hover:bg-[#253041] text-slate-200 cursor-pointer"
              aria-label="Back to menu"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h2 className="font-display text-2xl font-bold uppercase text-white">
                Settings & Driver School
              </h2>
              <p className="text-xs text-slate-400">
                Touch ergonomics, HUD placement preview, tilt steering, keybinds, assists &amp; PWA status
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onOpenDriveSync && (
              <button
                type="button"
                onClick={onOpenDriveSync}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#161E29] hover:bg-[#1E293B] border border-sky-500/40 text-sky-300 text-xs font-bold cursor-pointer"
              >
                <Cloud className="w-3.5 h-3.5" />
                Cloud Save
              </button>
            )}
            <span className="text-xs text-slate-300 px-3 py-1.5 rounded bg-[#161E29] border border-slate-700">
              {!isOnline ? 'Offline Mode' : offlineReady ? 'Ready offline' : 'Caching assets'}
            </span>
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={() => {
                  void install();
                }}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Install App
              </button>
            )}
          </div>
        </div>

        <nav aria-label="Settings sections" className="settings-sections">
          {['Display', 'Driving', 'Controls', 'Audio', 'School'].map(name => (
            <button type="button" key={name} aria-pressed={section === name} className="career-button"
              onClick={() => { setRebindingModeKey(false); setSection(name); }}>{name}</button>
          ))}
        </nav>
        <div key={section} className="menu-workspace-body">
            <div hidden={section !== 'Display'} className="p-4 rounded bg-[#161E29] border border-slate-700 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Display & Camera
              </div>

              <div>
                <div className="text-xs text-slate-300 mb-1.5">Graphics Quality</div>
                <div className="flex gap-1">
                  {(['auto', 'low', 'medium', 'high'] as GraphicsQuality[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, graphics: g })}
                      className={`flex-1 py-1.5 rounded text-xs font-bold uppercase cursor-pointer ${
                        settings.graphics === g
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#0E141D] text-slate-300'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs text-slate-300 mb-1.5">Default Camera</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'near_chase', label: 'Near Chase' },
                      { id: 'far_chase', label: 'Far Chase' },
                      { id: 'cockpit', label: 'Cockpit' },
                      { id: 'driver', label: 'Driver View' },
                      { id: 'nose', label: 'Nose Cam' },
                    ] as Array<{ id: CameraMode; label: string }>
                  ).map((cam) => (
                    <button
                      key={cam.id}
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, cameraMode: cam.id })}
                      className={`py-1.5 rounded text-xs font-semibold cursor-pointer ${
                        settings.cameraMode === cam.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#0E141D] text-slate-300'
                      }`}
                    >
                      {cam.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between text-xs text-slate-300">
                <span>Camera Shake ({Math.round(settings.cameraShake * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={settings.cameraShake}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, cameraShake: Number(e.target.value) })
                  }
                  className="w-32 accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>Reduced Motion</span>
                <input
                  type="checkbox"
                  checked={settings.reducedMotion}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, reducedMotion: e.target.checked })
                  }
                  className="accent-amber-500 w-4 h-4"
                />
              </label>

              {/* In-Car Ergonomics & Driver View Controls */}
              <div className="pt-2.5 border-t border-slate-800 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                    In-Car Camera &amp; Cockpit HUD
                  </span>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings(resetInCarCameraSettings(settings))}
                    className="px-2 py-0.5 rounded bg-[#0E141D] hover:bg-slate-800 border border-slate-600 text-[10px] font-bold uppercase text-slate-300 cursor-pointer"
                  >
                    Reset Defaults
                  </button>
                </div>

                <label className="flex items-center justify-between text-xs text-slate-300">
                  <span>Seat Height ({Math.round(settings.inCar.seatHeight * 100)} cm)</span>
                  <input
                    type="range"
                    min={-0.06}
                    max={0.08}
                    step={0.01}
                    value={settings.inCar.seatHeight}
                    onChange={(e) => updateInCar({ seatHeight: Number(e.target.value) })}
                    className="w-32 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-slate-300">
                  <span>Seat Distance ({Math.round(settings.inCar.seatDistance * 100)} cm)</span>
                  <input
                    type="range"
                    min={-0.1}
                    max={0.1}
                    step={0.01}
                    value={settings.inCar.seatDistance}
                    onChange={(e) => updateInCar({ seatDistance: Number(e.target.value) })}
                    className="w-32 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-slate-300">
                  <span>In-Car FOV ({settings.inCar.inCarFov}°)</span>
                  <input
                    type="range"
                    min={56}
                    max={82}
                    step={2}
                    value={settings.inCar.inCarFov}
                    onChange={(e) => updateInCar({ inCarFov: Number(e.target.value) })}
                    className="w-32 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-slate-300">
                  <span>Driver Head Motion ({Math.round(settings.inCar.headMotion * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.inCar.headMotion}
                    onChange={(e) => updateInCar({ headMotion: Number(e.target.value) })}
                    className="w-32 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-slate-300">
                  <span>Corner Look-Ahead ({Math.round(settings.inCar.lookAhead * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.inCar.lookAhead}
                    onChange={(e) => updateInCar({ lookAhead: Number(e.target.value) })}
                    className="w-32 accent-amber-500"
                  />
                </label>

                <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                  <span>Compact In-Car HUD (Use Car Gauges)</span>
                  <input
                    type="checkbox"
                    checked={settings.inCar.compactHud}
                    onChange={(e) => updateInCar({ compactHud: e.target.checked })}
                    className="accent-amber-500 w-4 h-4"
                  />
                </label>
              </div>
            </div>

            {/* Driving Assists */}
            <div hidden={section !== 'Driving'} className="p-4 rounded bg-[#161E29] border border-slate-700 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Driving Assists
              </div>

              <div>
                <div className="text-xs text-slate-300 mb-1.5">Formula / Rally Mode Assist</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['manual', 'suggested', 'automatic'] as ModeAssistSetting[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => updateAssists({ modeAssist: m })}
                      className={`py-1.5 rounded text-[11px] font-bold uppercase cursor-pointer ${
                        settings.assists.modeAssist === m
                          ? 'bg-sky-500 text-slate-950'
                          : 'bg-[#0E141D] text-slate-300'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <div className="text-[11px] text-slate-300 mb-1">Transmission</div>
                  <div className="grid grid-cols-2 gap-1">
                    {(['automatic', 'manual'] as TransmissionMode[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, transmission: t })}
                        className={`py-1.5 rounded text-[10px] font-bold uppercase cursor-pointer ${
                          settings.transmission === t
                            ? 'bg-amber-500 text-slate-950'
                            : 'bg-[#0E141D] text-slate-300'
                        }`}
                      >
                        {t === 'automatic' ? 'Auto' : 'Manual'}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-300 mb-1">Drivetrain</div>
                  <div className="grid grid-cols-2 gap-1">
                    {(['4wd', '2wd'] as DrivetrainMode[]).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, drivetrain: d })}
                        className={`py-1.5 rounded text-[10px] font-bold uppercase cursor-pointer ${
                          settings.drivetrain === d
                            ? 'bg-sky-500 text-slate-950'
                            : 'bg-[#0E141D] text-slate-300'
                        }`}
                      >
                        {d.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <p className="text-[10px] text-slate-400">
                Assists, Manual/Auto gearbox, and 4WD/2WD preserve competitive lap-pace parity with zero stalls or power nerfs.
              </p>

              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>Traction Assist (Loose-Surface Stability)</span>
                <input
                  type="checkbox"
                  checked={settings.assists.tractionAssist}
                  onChange={(e) => updateAssists({ tractionAssist: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>Countersteer Drift Assist</span>
                <input
                  type="checkbox"
                  checked={settings.assists.countersteerAssist}
                  onChange={(e) => updateAssists({ countersteerAssist: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>Pit Lane Steering Assist</span>
                <input
                  type="checkbox"
                  checked={settings.assists.pitSteerAssist}
                  onChange={(e) => updateAssists({ pitSteerAssist: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>Dynamic Braking & Racing Line</span>
                <input
                  type="checkbox"
                  checked={settings.assists.racingLine}
                  onChange={(e) => updateAssists({ racingLine: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
              </label>
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                <span>Show Time Trial Ghost</span>
                <input
                  type="checkbox"
                  checked={settings.showGhost}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, showGhost: e.target.checked })
                  }
                  className="accent-amber-500 w-4 h-4"
                />
              </label>
            </div>

            <div hidden={section !== 'Controls'} className="p-4 rounded bg-[#161E29] border border-slate-700 space-y-3">
              <div className="flex items-center justify-between">
                <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                  Steering & Controls
                </div>
                <span className="text-[10px] text-slate-400">
                  Gamepad X / Button 2 Toggles Mode
                </span>
              </div>

              <div>
                <div className="text-xs text-slate-300 mb-1">Steering Mode</div>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      { id: 'pad', label: 'Pad' },
                      { id: 'buttons', label: 'Buttons' },
                      { id: 'wheel', label: 'Wheel' },
                      { id: 'tilt', label: 'Tilt' },
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => updateTouch({ steeringMode: m.id })}
                      className={`py-1.5 rounded text-xs font-bold uppercase cursor-pointer ${
                        settings.touch.steeringMode === m.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#0E141D] text-slate-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <TouchShifterSelector value={settings.touch.shifterStyle} onChange={(shifterStyle) => updateTouch({ shifterStyle })} />

              {settings.touch.steeringMode === 'tilt' && (
                <div className="p-3 rounded bg-[#0E141D] border border-slate-700/80 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        void onEnableTilt();
                      }}
                      className="px-3 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold uppercase cursor-pointer"
                    >
                      Enable Tilt
                    </button>
                    <button
                      type="button"
                      onClick={onCalibrateTilt}
                      className="px-3 py-1.5 rounded bg-[#1A222E] hover:bg-[#253041] border border-slate-600 text-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      Calibrate Neutral
                    </button>
                    <span className="text-[10px] font-mono-num uppercase text-slate-400">
                      {!tiltSupported
                        ? 'Unsupported'
                        : settings.tilt.permissionState}
                    </span>
                  </div>

                  {(!tiltSupported || settings.tilt.permissionState === 'denied' || !tiltHasSignal) && (
                    <div
                      role="status"
                      className="px-2.5 py-1.5 rounded bg-amber-950/90 border border-amber-500/60 text-[11px] text-amber-200"
                    >
                      {!tiltSupported
                        ? 'Tilt sensors are unavailable on this device or browser. Use Pad, Buttons, Wheel, or Keyboard.'
                        : settings.tilt.permissionState === 'denied'
                          ? 'Motion permission was denied. Enable motion access in browser settings or switch to Pad, Buttons, or Wheel.'
                          : 'No live tilt sensor reading detected yet (desktop browser or permission required). Tap Enable Tilt on mobile, or use Pad, Buttons, Wheel, or Keyboard.'}
                    </div>
                  )}

                  {/* Live Tilt Bar */}
                  <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400">
                    <span>Raw: {tiltRawDeg >= 0 ? `+${tiltRawDeg.toFixed(1)}` : tiltRawDeg.toFixed(1)}°</span>
                    <span>{tiltOrientationLabel}</span>
                    <span>Cmd: {(liveTiltSteer * 100).toFixed(0)}%</span>
                  </div>
                  <div className="h-2 w-full rounded bg-slate-800 relative overflow-hidden">
                    <div className="absolute left-1/2 top-0 bottom-0 w-0.5 bg-slate-500" />
                    <div
                      className="absolute top-0 bottom-0 w-3 bg-amber-400 rounded transition-transform duration-75"
                      style={{
                        left: 'calc(50% - 6px)',
                        transform: `translateX(${-liveTiltSteer * 80}px)`,
                      }}
                    />
                  </div>

                  <label className="flex items-center justify-between text-xs text-slate-300">
                    <span>Tilt Sensitivity ({settings.tilt.sensitivity.toFixed(1)}x)</span>
                    <input
                      type="range"
                      min={0.6}
                      max={2.0}
                      step={0.1}
                      value={settings.tilt.sensitivity}
                      onChange={(e) => updateTilt({ sensitivity: Number(e.target.value) })}
                      className="w-32 accent-amber-500"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs text-slate-300">
                    <span>Dead Zone ({settings.tilt.deadZoneDeg.toFixed(1)}°)</span>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.5}
                      value={settings.tilt.deadZoneDeg}
                      onChange={(e) => updateTilt({ deadZoneDeg: Number(e.target.value) })}
                      className="w-32 accent-amber-500"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs text-slate-300">
                    <span>Smoothing ({Math.round(settings.tilt.smoothing * 100)}%)</span>
                    <input
                      type="range"
                      min={0}
                      max={0.85}
                      step={0.05}
                      value={settings.tilt.smoothing}
                      onChange={(e) => updateTilt({ smoothing: Number(e.target.value) })}
                      className="w-32 accent-amber-500"
                    />
                  </label>

                  <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer">
                    <span>Invert Tilt Direction</span>
                    <input
                      type="checkbox"
                      checked={settings.tilt.invert}
                      onChange={(e) => updateTilt({ invert: e.target.checked })}
                      className="accent-amber-500 w-4 h-4"
                    />
                  </label>
                </div>
              )}

              <div>
                <div className="text-xs text-slate-300 mb-1">Touch Button Size</div>
                <div className="flex gap-1">
                  {(['compact', 'standard', 'large'] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => updateTouch({ size: sz })}
                      className={`flex-1 py-1.5 rounded text-[11px] font-bold uppercase cursor-pointer ${
                        settings.touch.size === sz
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-[#0E141D] text-slate-300'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between text-xs text-slate-300">
                <span>Touch Sensitivity ({settings.touch.steeringSensitivity.toFixed(1)}x)</span>
                <input
                  type="range"
                  min={0.6}
                  max={1.6}
                  step={0.1}
                  value={settings.touch.steeringSensitivity}
                  onChange={(e) =>
                    updateTouch({ steeringSensitivity: Number(e.target.value) })
                  }
                  className="w-32 accent-amber-500"
                />
              </label>

              <label className="flex items-center justify-between text-xs text-slate-300">
                <span>Control Bottom Offset ({settings.touch.bottomOffset}px)</span>
                <input
                  type="range"
                  min={0}
                  max={32}
                  step={4}
                  value={settings.touch.bottomOffset}
                  onChange={(e) => updateTouch({ bottomOffset: Number(e.target.value) })}
                  className="w-32 accent-amber-500"
                />
              </label>

              {/* Remap Formula/Rally Keyboard Key */}
              <div className="flex items-center justify-between pt-1 border-t border-slate-800">
                <span className="text-xs text-slate-300">Formula / Rally Mode Key</span>
                <button
                  type="button"
                  onClick={() => setRebindingModeKey((v) => !v)}
                  className={`px-3 py-1 rounded text-xs font-mono-num font-bold uppercase cursor-pointer ${
                    rebindingModeKey
                      ? 'bg-sky-500 text-slate-950'
                      : 'bg-[#0E141D] border border-slate-600 text-amber-300 hover:border-amber-400'
                  }`}
                >
                  {rebindingModeKey
                    ? 'Press any key...'
                    : formatKeyCodeLabel(settings.modeToggleKey || 'KeyM')}
                </button>
              </div>

              {/* Interactive HUD Placement Preview */}
              <div
                data-testid="hud-placement-preview"
                className="rounded bg-[#0B0F14] border border-slate-800 p-2.5"
              >
                <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400 mb-2">
                  <span>Live Landscape HUD Placement Preview</span>
                  <span>
                    {settings.touch.steeringMode} · {settings.touch.size}
                  </span>
                </div>
                <div className="relative h-24 rounded bg-gradient-to-b from-slate-900 to-[#0E141D] border border-slate-800/80 overflow-hidden px-2.5">
                  {/* Top corners */}
                  <div className="absolute top-1.5 left-2 px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-[9px] font-mono-num text-amber-400">
                    P1 · 0:24.1
                  </div>
                  <div className="absolute top-1.5 right-2 px-1.5 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-[9px] text-slate-300">
                    MAP · CAM
                  </div>

                  {/* Bottom controls preview */}
                  <div
                    className="absolute inset-x-2 flex items-end justify-between"
                    style={{ bottom: `${previewBottomPx}px` }}
                  >
                    <div
                      className="origin-bottom-left"
                      style={{ transform: `scale(${previewScale})` }}
                    >
                      {settings.touch.steeringMode === 'buttons' ? (
                        <div className="flex gap-1">
                          <span className="px-2 py-1.5 rounded bg-slate-800 border border-slate-600 text-[9px] text-white">
                            ◀
                          </span>
                          <span className="px-2 py-1.5 rounded bg-slate-800 border border-slate-600 text-[9px] text-white">
                            ▶
                          </span>
                        </div>
                      ) : settings.touch.steeringMode === 'wheel' ? (
                        <div className="w-9 h-9 rounded-full border-2 border-slate-400 flex items-center justify-center text-[8px] text-amber-400 font-bold">
                          DF
                        </div>
                      ) : settings.touch.steeringMode === 'tilt' ? (
                        <div className="px-2 py-1 rounded bg-slate-800 border border-slate-600 text-[8px] text-amber-400 flex items-center gap-1">
                          <Compass className="w-2.5 h-2.5" /> TILT
                        </div>
                      ) : (
                        <div className="w-16 h-6 rounded bg-slate-800 border border-slate-600 flex items-center justify-center text-[8px] text-amber-400 font-bold">
                          STEER PAD
                        </div>
                      )}
                    </div>

                    <div className="px-2 py-1 rounded bg-slate-900/95 border border-slate-700 text-center">
                      <div className="text-[10px] font-mono-num font-bold text-white leading-none">
                        142 KM/H
                      </div>
                      <div className="text-[8px] font-bold text-sky-400 uppercase mt-0.5">
                        FORMULA
                      </div>
                    </div>

                    <div
                      className="flex items-end gap-1 origin-bottom-right"
                      style={{ transform: `scale(${previewScale})` }}
                    >
                      <span className="px-1.5 py-1 rounded bg-sky-600/80 border border-sky-400 text-[8px] font-bold text-white">
                        F/R
                      </span>
                      <span className="px-1.5 py-1.5 rounded bg-rose-900/80 border border-rose-500 text-[8px] font-bold text-white">
                        BRK
                      </span>
                      <span className="px-1.5 py-2 rounded bg-emerald-800/80 border border-emerald-400 text-[8px] font-bold text-white">
                        GAS
                      </span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="p-2.5 rounded bg-[#0E141D] border border-slate-800 text-[10px] text-slate-300 leading-relaxed">
                <span className="text-amber-400 font-bold uppercase mr-1">Hotkeys:</span>
                [O] Energy use · [H] Horn · [Z/X/G] Blinkers &amp; Hazards · [Q/E] Manual Gears · [C] Camera
              </div>
            </div>

            <div hidden={section !== 'Audio'} className="p-4 rounded bg-[#161E29] border border-slate-700 space-y-2.5">
              <div className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Audio Levels &amp; Coach
              </div>
              <label className="flex items-center justify-between text-xs text-slate-300 cursor-pointer pb-1 border-b border-slate-800">
                <span>Spoken Audio Coach Instructions</span>
                <input
                  type="checkbox"
                  checked={settings.audio.coachVoice !== false}
                  onChange={(e) => updateAudio({ coachVoice: e.target.checked })}
                  className="accent-amber-500 w-4 h-4"
                />
              </label>
              <section className="space-y-2 border-b border-slate-800 pb-2" aria-label="Radio voice profiles">
                <p className="text-[10px] font-bold uppercase tracking-wider text-sky-200">Radio voices · available voices on this device</p>
                {([
                  ['engineer', 'Engineer'], ['adviser', 'Race adviser'], ['teammate', 'Teammate'], ['codriver', 'Rally co-driver'],
                ] as const).map(([role, name]) => {
                  const defaultProfile = role === 'adviser'
                    ? { gender: 'masculine' as const, style: 'competitive' as const }
                    : { gender: 'feminine' as const, style: role === 'teammate' ? 'team_builder' as const : 'calm' as const };
                  const profile = settings.audio.radioVoices?.[role] ?? defaultProfile;
                  const updateProfile = (patch: { gender?: RadioVoiceGender; style?: RadioVoiceStyle }) => updateAudio({
                    radioVoices: { ...settings.audio.radioVoices, [role]: { ...profile, ...patch } },
                  });
                  return <div key={role} className="grid grid-cols-[1fr_auto_auto_auto] items-center gap-1.5 text-[10px]">
                    <span>{name}</span>
                    <select aria-label={name + ' voice gender'} className="rounded border border-slate-600 bg-slate-950 px-1 py-1" value={profile.gender}
                      onChange={(event) => updateProfile({ gender: event.target.value as RadioVoiceGender })}>
                      <option value="feminine">Female</option><option value="masculine">Male</option>
                    </select>
                    <select aria-label={name + ' voice style'} className="rounded border border-slate-600 bg-slate-950 px-1 py-1" value={profile.style}
                      onChange={(event) => updateProfile({ style: event.target.value as RadioVoiceStyle })}>
                      <option value="calm">Calm</option><option value="relaxed">Relaxed</option><option value="competitive">Competitive</option><option value="team_builder">Team builder</option><option value="funny">Light</option>
                    </select>
                    <button type="button" className="text-sky-200" onClick={() => onPreviewVoice(role)}>Preview</button>
                  </div>;
                })}
              </section>
              {(
                [
                  { key: 'master', label: 'Master' },
                  { key: 'engine', label: 'Engine' },
                  { key: 'effects', label: 'Tyres & Radio' },
                  { key: 'ambience', label: 'Crowd & Rain' },
                  { key: 'music', label: 'Intro Music' },
                ] as const
              ).map((item) => (
                <label
                  key={item.key}
                  className="flex items-center justify-between text-xs text-slate-300"
                >
                  <span>
                    {item.label} ({Math.round(settings.audio[item.key] * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.audio[item.key]}
                    onChange={(e) => updateAudio({ [item.key]: Number(e.target.value) })}
                    className="w-32 accent-amber-500"
                  />
                </label>
              ))}
            </div>

        {/* Playable Mini-Tutorials */}
        <div hidden={section !== 'School'} className="p-4 rounded bg-[#161E29] border border-slate-700">
          <div className="text-xs font-bold uppercase tracking-wider text-amber-400 mb-3">
            Playable Driver School &amp; Hybrid Practice
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(
              [
                { id: 'hybrid_practice', label: '1. Hybrid Sector Practice' },
                { id: 'drifting', label: '2. Drifting on Red Clay' },
                { id: 'pitting', label: '3. Pit Lane & Tyre Box' },
                { id: 'rejoining', label: '4. Off-Track & Rejoin' },
              ] as const
            ).map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => onStartTutorial(l.id)}
                className="flex items-center justify-between px-3.5 py-3 rounded bg-[#0E141D] hover:bg-[#1E293B] border border-slate-700 text-xs font-bold text-white cursor-pointer"
              >
                <span>{l.label}</span>
                <Play className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              </button>
            ))}
          </div>
        </div>
        </div>
      </div>
    </div>
  );
};
