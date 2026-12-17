import { describe, expect, it, vi } from 'vitest';
import { canUseNativeHls, configureNativeHls } from './native-hls';

describe('native HLS / AirPlay selection', () => {
  it('uses native playback when the video element supports Apple HLS MIME types', () => {
    const canPlayType = vi.fn((mime: string) =>
      mime === 'application/vnd.apple.mpegurl' ? 'maybe' : ''
    );
    expect(canUseNativeHls({ canPlayType } as Pick<HTMLVideoElement, 'canPlayType'>)).toBe(true);
  });

  it('leaves unsupported browsers on the hls.js path', () => {
    expect(canUseNativeHls({ canPlayType: () => '' })).toBe(false);
  });

  it('configures a stable remote-playback URL instead of a Blob URL', () => {
    const attrs = new Map<string, string>();
    const video = {
      disableRemotePlayback: true,
      src: 'blob:https://example.test/local-only',
      setAttribute: (name: string, value: string) => attrs.set(name, value),
    } as unknown as HTMLVideoElement;

    configureNativeHls(video, 'https://media.example.test/master.m3u8');

    expect(video.src).toBe('https://media.example.test/master.m3u8');
    expect(video.disableRemotePlayback).toBe(false);
    expect(attrs.get('x-webkit-airplay')).toBe('allow');
  });
});
