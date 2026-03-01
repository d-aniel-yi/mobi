const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const generator = require('@babel/generator').default;

function removeConsoleLogs(code) {
  const ast = parser.parse(code, {
    sourceType: 'unambiguous',
    plugins: ['jsx', 'typescript'] // add more if needed
  });

  traverse(ast, {
    CallExpression(path) {
      const callee = path.get('callee');
      if (
        callee.isMemberExpression() &&
        callee.get('object').isIdentifier({ name: 'console' }) &&
        callee.get('property').isIdentifier({ name: 'log' })
      ) {
        path.remove();
      }
    }
  });

  const output = generator(ast, {}, code);
  return output.code;
}

function processDirectory(dir) {
  fs.readdirSync(dir).forEach(file => {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);

    if (stat.isDirectory()) {
      processDirectory(fullPath); // recurse into folders
    } else if (/\.(js|jsx|ts|tsx)$/.test(file)) {
      console.log(`Processing ${fullPath}...`);
      const code = fs.readFileSync(fullPath, 'utf8');
      const newCode = removeConsoleLogs(code);
      fs.writeFileSync(fullPath, newCode);
    }
  });
}

// --- Set your project folder here ---
const projectPath = path.join(__dirname, 'src'); // e.g. "src" folder
processDirectory(projectPath);

console.log('✅ Done removing console.log across the codebase!'); 