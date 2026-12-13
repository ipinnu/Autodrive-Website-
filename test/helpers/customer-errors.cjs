const { readFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');

module.exports = function loadCustomerErrors(navigator) {
  const exports = {};
  const { outputText } = ts.transpileModule(readFileSync('src/lib/customer-errors.ts', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  runInNewContext(outputText, { exports, navigator });
  return exports;
};
