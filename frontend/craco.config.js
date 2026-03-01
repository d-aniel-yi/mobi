const TsconfigPathsPlugin = require('tsconfig-paths-webpack-plugin');

module.exports = {
  webpack: {
    configure: (webpackConfig, { env, paths }) => {
      // Remove the ModuleScopePlugin to allow importing outside of src/
      // Optional: May not be needed if all aliases point within src/
      // webpackConfig.resolve.plugins = webpackConfig.resolve.plugins.filter(
      //   plugin => plugin.constructor.name !== 'ModuleScopePlugin'
      // );

      // Add the TsconfigPathsPlugin
      if (!webpackConfig.resolve.plugins) {
        webpackConfig.resolve.plugins = [];
      }
      webpackConfig.resolve.plugins.push(new TsconfigPathsPlugin({
        configFile: paths.appTsConfig // Use the path provided by craco
      }));

      return webpackConfig;
    },
  },
  jest: {
    configure: (jestConfig, { env, paths, resolve, rootDir }) => {
      jestConfig.moduleNameMapper = {
        ...jestConfig.moduleNameMapper, // Preserve any existing mappers from craco/react-scripts
        '^@core/(.*)$': '<rootDir>/src/core/$1',
        '^@services/(.*)$': '<rootDir>/src/services/$1',
        '^@app-types/(.*)$': '<rootDir>/src/app-types/$1',
        '^@pages/(.*)$': '<rootDir>/src/pages/$1',
      };
      // Ensure axios is transformed
      jestConfig.transformIgnorePatterns = [
        '/node_modules/(?!axios)',
        '\\.pnp\\.[^\\/]+$'
      ];
      // Add jest-junit reporter
      jestConfig.reporters = [
        'default',
        ['jest-junit', { outputDirectory: 'reports/jest', outputName: 'junit.xml' }]
      ];
      // Add Coverage Configuration
      jestConfig.collectCoverage = true;
      jestConfig.coverageReporters = ['text', 'lcov', 'clover', 'json-summary']; // Added json-summary for easier parsing
      jestConfig.coverageDirectory = '<rootDir>/reports/coverage';
      // Optional: Specify which files to collect coverage from
      jestConfig.collectCoverageFrom = [
        'src/**/*.{js,jsx,ts,tsx}',
        '!src/**/*.d.ts',
        '!src/index.tsx', // Or your main entry point
        '!src/reportWebVitals.ts',
        '!src/react-app-env.d.ts',
        '!src/**/types.ts', // Assuming type definition files
        '!src/**/types/*',   // Assuming type definition files in subfolders
        '!src/**/*.test.{js,jsx,ts,tsx}', // Exclude test files themselves
        '!src/**/mocks/**', // Exclude mocks
      ];
      return jestConfig;
    },
  },
}; 