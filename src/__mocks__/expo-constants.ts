/**
 * jest-expo's expo-constants gives an empty `expoConfig`. A real build embeds app.json's config there,
 * so this keeps the rest of jest-expo's stand-in and fills `expoConfig` from app.json.
 */
import appJson from '../../app.json';

const actual = jest.requireActual('expo-constants');
const base = actual.default ?? actual;

export default { ...base, expoConfig: { ...base.expoConfig, ...appJson.expo } };
