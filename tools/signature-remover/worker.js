// Runs signature background removal off the main page so the tool stays responsive.
import { removeSignatureBackground } from './clean.js?v=20261207-sig1';
self.onmessage = event => {
  const { pixels, width, height, strength } = event.data || {};
  try {
    const result = removeSignatureBackground(new Uint8ClampedArray(pixels), width, height, strength);
    self.postMessage({ type: 'complete', pixels: result.pixels.buffer, visible: result.visible }, [result.pixels.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', message: String(error?.message || 'The image could not be processed.') });
  }
};
