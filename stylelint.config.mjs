const config = {
  extends: ['stylelint-config-standard'],
  rules: {
    'declaration-no-important': true,
    'import-notation': 'string',
    'property-no-deprecated': [
      true,
      {
        ignoreProperties: ['page-break-inside'],
      },
    ],
    'property-no-vendor-prefix': [
      true,
      {
        ignoreProperties: [
          '-webkit-text-size-adjust',
          '-webkit-appearance',
          '-webkit-user-select',
        ],
      },
    ],
    'rule-empty-line-before': [
      'always-multi-line',
      {
        except: ['first-nested'],
        ignore: ['after-comment', 'inside-block'],
      },
    ],
  },
};

export default config;
