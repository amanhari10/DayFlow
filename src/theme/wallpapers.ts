import { WallpaperTheme } from '../types';

export interface WallpaperOption {
  id: WallpaperTheme;
  name: string;
  description: string;
  background: string;
}

export const WALLPAPER_THEMES: readonly WallpaperOption[] = [
  {
    id: 'midnight',
    name: 'Midnight',
    description: 'Deep navy with soft aurora light',
    background: 'radial-gradient(ellipse at 18% 14%, rgba(39, 173, 161, 0.42) 0%, transparent 36%), radial-gradient(ellipse at 78% 18%, rgba(105, 87, 198, 0.38) 0%, transparent 40%), radial-gradient(ellipse at 63% 84%, rgba(24, 117, 178, 0.35) 0%, transparent 44%), linear-gradient(145deg, #07111f 0%, #0b1731 52%, #080c18 100%)',
  },
  {
    id: 'aurora',
    name: 'Aurora',
    description: 'Northern lights in a midnight sky',
    background: 'radial-gradient(ellipse at 18% 16%, #14655c 0%, transparent 38%), radial-gradient(ellipse at 78% 24%, #44317a 0%, transparent 42%), radial-gradient(ellipse at 65% 90%, #104b6b 0%, transparent 46%), linear-gradient(145deg, #07141c, #111528 60%, #090e1b)',
  },
  {
    id: 'ocean',
    name: 'Ocean',
    description: 'Layered deep blues and sea glass',
    background: 'radial-gradient(ellipse at 82% 15%, #1c6a8a 0%, transparent 40%), radial-gradient(ellipse at 22% 78%, #123d70 0%, transparent 48%), linear-gradient(155deg, #061322, #0b3150 54%, #071b31)',
  },
  {
    id: 'forest',
    name: 'Forest',
    description: 'Evergreen shade and mountain light',
    background: 'radial-gradient(ellipse at 16% 18%, #42765a 0%, transparent 40%), radial-gradient(ellipse at 86% 85%, #1b594a 0%, transparent 45%), linear-gradient(145deg, #101b19, #1e332b 54%, #0c1717)',
  },
  {
    id: 'sandstone',
    name: 'Sandstone',
    description: 'Warm stone, linen, and soft light',
    background: 'radial-gradient(ellipse at 84% 10%, #f5d6a5 0%, transparent 44%), radial-gradient(ellipse at 12% 90%, #c58f66 0%, transparent 42%), linear-gradient(145deg, #786453, #bba58c 54%, #8c7561)',
  },
  {
    id: 'lavender',
    name: 'Lavender',
    description: 'Soft violet with a dusk-blue edge',
    background: 'radial-gradient(ellipse at 18% 12%, #9b87cf 0%, transparent 42%), radial-gradient(ellipse at 88% 86%, #555b9c 0%, transparent 46%), linear-gradient(145deg, #29243f, #62577e 54%, #302c4a)',
  },
  {
    id: 'sakura',
    name: 'Sakura',
    description: 'Petal pink with a soft plum dusk',
    background: 'radial-gradient(ellipse at 15% 15%, #e9a6b8 0%, transparent 40%), radial-gradient(ellipse at 88% 82%, #9b637e 0%, transparent 44%), linear-gradient(145deg, #493442, #a27786 54%, #55404e)',
  },
  {
    id: 'sunset',
    name: 'Sunset',
    description: 'Golden hour melting into warm plum',
    background: 'radial-gradient(ellipse at 82% 14%, #f2b35e 0%, transparent 38%), radial-gradient(ellipse at 15% 88%, #bf674e 0%, transparent 48%), linear-gradient(145deg, #34233a, #8f5361 54%, #493047)',
  },
  {
    id: 'himalaya',
    name: 'Himalaya',
    description: 'Snow peaks under a crisp alpine sky',
    background: 'radial-gradient(ellipse at 78% 14%, #d7ecf2 0%, transparent 42%), radial-gradient(ellipse at 20% 82%, #789eb4 0%, transparent 44%), linear-gradient(145deg, #344d63, #8aa8b8 56%, #476277)',
  },
  {
    id: 'obsidian',
    name: 'Obsidian',
    description: 'Polished black glass and graphite',
    background: 'radial-gradient(ellipse at 80% 8%, #454857 0%, transparent 42%), radial-gradient(ellipse at 10% 92%, #303541 0%, transparent 48%), linear-gradient(145deg, #090a0d, #20232c 52%, #0b0c10)',
  },
];
