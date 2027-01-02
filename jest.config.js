const shim = (n) => `<rootDir>/test/shims/${n}.ts`;
module.exports = {
  testEnvironment: 'node',
  testTimeout: 30_000, // the usual five seconds failed sound tests whenever the computer was busy; something that hangs still fails
  roots: ['<rootDir>/src'],
  testMatch: ['**/__tests__/**/*.test.ts'],
  transform: {
    '^.+\\.tsx?$': ['ts-jest', { tsconfig: { strict: true, esModuleInterop: true, target: 'es2022', module: 'commonjs', jsx: 'react-jsx', types: ['jest', 'node'] }, diagnostics: { warnOnly: false } }],
  },
  // Native modules are replaced with test doubles; everything else is the real app code.
  moduleNameMapper: {
    '^expo-sqlite$': shim('expo-sqlite'),
    '^expo-location$': shim('expo-location'),
    '^expo-task-manager$': shim('expo-task-manager'),
    '^react-native$': shim('react-native'),
    '^expo-intent-launcher$': shim('empty'),
    '^expo-crypto$': shim('expo-crypto'),
    '^expo-secure-store$': shim('expo-secure-store'),
    '^expo-file-system(/legacy)?$': shim('expo-file-system'),
    '^expo-sharing$': shim('empty'),
    '^expo-image-manipulator$': shim('expo-image-manipulator'),
    '^expo-notifications$': shim('expo-notifications'),
    '^react-native-url-polyfill(/auto)?$': shim('empty'),
    '\\.(jpg|jpeg|png|mp4|ttf|zip)$': '<rootDir>/test/shims/asset.js',
  },
};
