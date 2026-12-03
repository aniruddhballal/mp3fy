// The Linux NVIDIA ANGLE/OpenGL path can hang its GPU watchdog and leave a
// blank window. This player uses a 2D interface and needs no WebGL acceleration.
export function useSoftwareRendering(platform: string, nvidiaDriverLoaded: boolean) {
  return platform === 'linux' && nvidiaDriverLoaded;
}
