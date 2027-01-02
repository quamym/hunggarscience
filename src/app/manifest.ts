import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'QMMA Interactive Hung Gar Learning Center',
    short_name: 'QMMA Hung Gar',
    description:
      'Scientific Hung Gar Kung Fu training portal, dynamic workout builder, and progression tracker.',
    start_url: '/app/today',
    display: 'standalone',
    background_color: '#F7F4EC',
    theme_color: '#B22222',
    orientation: 'portrait-primary',
    icons: [
      {
        src: '/brand/tiger-crane-seal.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/brand/hung-gar-crest.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
    ],
  };
}
