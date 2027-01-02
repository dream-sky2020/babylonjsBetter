import { resolvePublicResourceUrl } from './appAssetUrl.ts';
export function modelDependencyUrl(url: string): string {
  const marker = '/__shared_textures__/'; const at = url.lastIndexOf(marker);
  if (at < 0) return url;
  const name = url.slice(at + marker.length);
  // Author directories mirror GLB/artist_*; a single optional directory retains legacy URI support.
  if (!/^(?:artist_[a-z0-9][a-z0-9_-]{0,79}\/)?[a-f0-9]{64}\.(png|jpg)$/.test(name)) throw new Error('无效共享贴图标记');
  return resolvePublicResourceUrl(`resources/Model/SharedTextures/${name}`);
}
