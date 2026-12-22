// Test double: resizing isn't available in tests, so photos are kept as they are.
export const SaveFormat = { JPEG: 'jpeg', PNG: 'png', WEBP: 'webp' };
export const ImageManipulator = {
  manipulate: () => ({
    resize() { return this; },
    renderAsync: async () => { throw new Error('image resizing is not available in tests'); },
  }),
};
