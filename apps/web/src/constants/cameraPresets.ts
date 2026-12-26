// The team scene's camera shots by name. Three-free, so the loading
// placeholder can lay out the same row of buttons before the 3D chunk lands.
// The labels are message keys, rendered with t().

export type CameraPreset = 'team' | 'courtside' | 'broadcast' | 'rafters' | 'banners';

export const CAMERA_PRESETS: readonly CameraPreset[] = ['team', 'courtside', 'broadcast', 'rafters', 'banners'];

export const PRESET_LABELS: Record<CameraPreset, string> = {
    team: 'scene3d.presets.team',
    courtside: 'scene3d.presets.courtside',
    broadcast: 'scene3d.presets.broadcast',
    rafters: 'scene3d.presets.rafters',
    banners: 'scene3d.presets.banners',
};
