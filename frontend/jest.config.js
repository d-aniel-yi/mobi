const nextJest = require('next/jest')

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files in your test environment
  dir: './',
})

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'], // For @testing-library/jest-dom
  testEnvironment: 'jest-environment-jsdom', // Should be default with next/jest but explicit for clarity
  testEnvironmentOptions: {
    customExportConditions: [''], // Recommended for Next.js 13+ with Jest 29+
  },
  // testPathIgnorePatterns: ['<rootDir>/node_modules/', '<rootDir>/.next/'], // next/jest should handle this
  // transformIgnorePatterns: [
  //   '/node_modules/',
  //   '^.+\.module\.(css|sass|scss)$',
  // ], // next/jest should handle this
}

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
module.exports = createJestConfig(customJestConfig) 