const path = require('path');

module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.(t|j)s$': [
      'ts-jest',
      {
        tsconfig: {
          rootDir: path.resolve(__dirname, '../../../..'),
          module: 'nodenext',
          moduleResolution: 'nodenext',
          resolvePackageJsonExports: true,
          esModuleInterop: true,
          experimentalDecorators: true,
          emitDecoratorMetadata: true,
          strict: true,
          strictPropertyInitialization: false,
          skipLibCheck: true,
          target: 'ES2023',
        },
      },
    ],
  },
  moduleNameMapper: {
    '^@app/common$': path.resolve(__dirname, '../../../../libs/common/src'),
    '^@app/common/(.*)$': path.resolve(__dirname, '../../../../libs/common/src/$1'),
    '^@app/events$': path.resolve(__dirname, '../../../../libs/events/src'),
    '^@app/events/(.*)$': path.resolve(__dirname, '../../../../libs/events/src/$1'),
  },
  testEnvironment: 'node',
};
