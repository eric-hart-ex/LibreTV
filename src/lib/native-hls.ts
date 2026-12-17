export const HLS_MIME_TYPES = [
  'application/vnd.apple.mpegurl',
  'application/x-mpegURL',
] as const;

/**
 * Safari/tvOS can play HLS without MSE. Prefer that path whenever the media
 * element advertises support: unlike an hls.js MediaSource Blob URL, the
 * original HTTPS playlist is a stable URL that AirPlay can hand to Apple TV.
 */
export function canUseNativeHls(video: Pick<HTMLVideoElement, 'canPlayType'>): boolean {
  return HLS_MIME_TYPES.some((mime) => video.canPlayType(mime) !== '');
}

/** Keep the native AirPlay picker enabled and expose the real HLS URL. */
export function configureNativeHls(video: HTMLVideoElement, mediaUrl: string): void {
  video.setAttribute('x-webkit-airplay', 'allow');
  video.disableRemotePlayback = false;
  video.src = mediaUrl;
}
