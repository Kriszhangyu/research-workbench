export const THEMES = {
  cloud: { label: '云白', background: '#f5f7fb', accent: '#2463d8' },
  mist: { label: '雾蓝', background: '#e9f1fa', accent: '#296bc2' },
  sage: { label: '青雾', background: '#edf4ef', accent: '#27785d' },
  lavender: { label: '淡紫', background: '#f3eefb', accent: '#784bb5' },
};

export const DEFAULT_APPEARANCE = {
  background: THEMES.cloud.background, accent: THEMES.cloud.accent,
  transparency: 8, motion: true, wallpaper: '', wallpaperTransparency: 75, backgroundScope: 'workspace',
};

const colorPattern = /^#[0-9a-f]{6}$/i;
const imagePattern = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
const maxWallpaperLength = 480_000;

export function isAppearance(value) {
  return value !== null && typeof value === 'object'
    && typeof value.background === 'string' && colorPattern.test(value.background)
    && typeof value.accent === 'string' && colorPattern.test(value.accent)
    && Number.isInteger(value.transparency) && value.transparency >= 0 && value.transparency <= 30
    && Number.isInteger(value.wallpaperTransparency) && value.wallpaperTransparency >= 0 && value.wallpaperTransparency <= 100
    && ['content-only', 'workspace'].includes(value.backgroundScope)
    && typeof value.motion === 'boolean' && typeof value.wallpaper === 'string'
    && value.wallpaper.length <= maxWallpaperLength && (value.wallpaper === '' || imagePattern.test(value.wallpaper));
}

function rgb(hex) {
  return [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16));
}

function luminance(rgbValues) {
  const [r, g, b] = rgbValues.map(value => {
    const channel = value / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  });
  return r * .2126 + g * .7152 + b * .0722;
}

function legibleAccent(color) {
  let values = rgb(color);
  while (luminance(values) > .13) values = values.map(value => Math.floor(value * .9));
  return 'rgb(' + values.join(' ') + ')';
}

function legibleBackground(color) {
  let values = rgb(color);
  while (luminance(values) < .74) values = values.map(value => Math.ceil(value + (255 - value) * .18));
  return 'rgb(' + values.join(' ') + ')';
}

export function paintAppearance(appearance) {
  const root = document.documentElement;
  const accent = legibleAccent(appearance.accent);
  root.style.setProperty('--theme-base', legibleBackground(appearance.background));
  root.style.setProperty('--blue', accent);
  root.style.setProperty('--focus', accent);
  root.style.setProperty('--panel-opacity', String(1 - appearance.transparency / 100));
  root.style.setProperty('--wallpaper-opacity', String(1 - appearance.wallpaperTransparency / 100));
  root.style.setProperty('--wallpaper', appearance.wallpaper ? 'url("' + appearance.wallpaper + '")' : 'none');
  root.dataset.backgroundScope = appearance.backgroundScope;
  root.dataset.wallpaperPresent = String(Boolean(appearance.wallpaper) && appearance.wallpaperTransparency < 100);
  root.dataset.motion = appearance.motion ? 'on' : 'off';
}

export async function prepareWallpaper(file) {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 15_000_000) {
    throw new Error('请选择 15 MB 以内的 PNG、JPG 或 WebP 图片。');
  }
  const source = URL.createObjectURL(file);
  const image = new Image();
  try {
    image.src = source;
    await image.decode();
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (image.naturalWidth * image.naturalHeight > 60_000_000 || !context) {
      throw new Error('这张图片的尺寸过大，试试更小的图片。');
    }
    for (const maxSide of [1440, 1040, 720, 480]) {
      const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const result = canvas.toDataURL('image/webp', .75);
      if (result.length <= maxWallpaperLength && imagePattern.test(result)) return result;
    }
  } catch (error) {
    if (error instanceof DOMException) throw new Error('无法读取这张背景图片。');
    throw error;
  } finally {
    URL.revokeObjectURL(source);
  }
  throw new Error('图片仍然太大，请选择尺寸更小的图片。');
}
