'use strict'

const neostandard = require('neostandard')

module.exports = [
  ...neostandard({ env: ['node'] }),
  {
    files: ['index.js', 'lib/**/*.js'],
    languageOptions: {
      ecmaVersion: 2019
    }
  },
  {
    files: ['test/**/*.js'],
    languageOptions: {
      globals: {
        before: 'readonly',
        describe: 'readonly',
        it: 'readonly'
      }
    }
  }
]
