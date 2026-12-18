export default {
  extends: ['stylelint-config-standard'],
  rules: {
    'declaration-no-important': true,
    'selector-max-id': 0,
    'selector-max-specificity': '0,3,2',
    'max-nesting-depth': 2,
    'color-no-invalid-hex': true,
    'block-no-empty': true,
    'no-descending-specificity': true,
  },
}
