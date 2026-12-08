import { resolveAppAssetUrl } from '../../../resources/appAssetUrl';

import { pixelPanelScale } from './pixelPanelGrid';

export { pixelPanelScale };

type PixelPanelSamplingOption = { value: string; label: string; factor: number; sharpen?: true };

export const pixelPanelSamplingOptions: PixelPanelSamplingOption[] = [
  { value: 'nearest', label: '最近邻', factor: 0 },
  { value: 'sharp-bilinear', label: '原图 1× + 锐化双线性', factor: 1, sharpen: true },
  { value: 'sharp-bilinear-2x', label: '最近邻预放大 2× + 锐化双线性', factor: 2, sharpen: true },
  { value: 'sharp-bilinear-3x', label: '最近邻预放大 3× + 锐化双线性', factor: 3, sharpen: true },
  { value: 'sharp-bilinear-4x', label: '最近邻预放大 4× + 锐化双线性', factor: 4, sharpen: true },
  { value: 'trilinear-1x', label: '原图 1× + 三线性', factor: 1 },
  { value: 'trilinear-2x', label: '最近邻预放大 2× + 三线性', factor: 2 },
  { value: 'trilinear-3x', label: '最近邻预放大 3× + 三线性', factor: 3 },
  { value: 'trilinear-4x', label: '最近邻预放大 4× + 三线性', factor: 4 },
  { value: 'trilinear-5x', label: '最近邻预放大 5× + 三线性', factor: 5 },
];

export const getPixelPanelSampling = (value: unknown) =>
  pixelPanelSamplingOptions.find(option => option.value === value) ?? pixelPanelSamplingOptions[0];

export const normalizePixelPanelScale = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(pixelPanelScale.max, Math.max(pixelPanelScale.min, value))
    : pixelPanelScale.defaultValue;

const individualFrames = [
  'assembly', 'bone_breakers', 'frame_01', 'frame_02', 'frame_03', 'frame_04',
  'frame_05', 'frame_06', 'northern_wastes', 'polis_sanctuary', 'simple', 'simple2',
  'spacing_guild', 'spikecore', 'star_fleet', 'thorny_growth', 'weathered_temple', 'ziggurat',
];

export const pixelPanelFrames = [
  ...individualFrames.map(id => ({ id, label: id, file: `${id}.png`, slice: 32 })),
  ...Array.from({ length: 9 }, (_, index) => {
    const number = String(index + 1).padStart(2, '0');
    const id = `atlas_${number}`;
    return { id, label: `图集 ${number}`, file: `atlas/${id}.png`, slice: 30 };
  }),
];

const framesById = new Map(pixelPanelFrames.map(frame => [frame.id, frame]));
export const defaultPixelPanelFrame = pixelPanelFrames[0];
export const getPixelPanelFrame = (id: unknown) =>
  (typeof id === 'string' ? framesById.get(id) : undefined) ?? defaultPixelPanelFrame;
export const getPixelPanelFrameUrl = (frame: { file: string }) =>
  resolveAppAssetUrl(`resources/Panels/${frame.file}`);
