/** In-test stand-in for expo-sqlite's key-value store. Tests set return values with the jest.fn()s. */
export default {
  getItemSync: jest.fn(),
  setItemSync: jest.fn(),
};
