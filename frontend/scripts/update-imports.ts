import { Project, SyntaxKind, ImportDeclaration } from "ts-morph";
import path from "path";
import { fileURLToPath } from 'url'; // Import fileURLToPath

// Get the directory of the current module using import.meta.url
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const tsConfigFilePath = path.resolve(__dirname, "../tsconfig.json"); // Resolve path relative to script location
const projectDirectory = path.dirname(tsConfigFilePath);

// Initialize the project using the tsconfig.json file
const project = new Project({
  tsConfigFilePath: tsConfigFilePath,
});

// Get compiler options, especially baseUrl and paths
const compilerOptions = project.getCompilerOptions();
// Resolve baseUrl relative to the tsconfig.json file location
const baseUrl = path.resolve(projectDirectory, compilerOptions.baseUrl || ".");
const aliases = compilerOptions.paths || {};

// Prepare aliases for easier matching
const preparedAliases: { alias: string; prefix: string; dirPath: string }[] = [];
for (const alias in aliases) {
  // Ensure alias ends with /* and has a corresponding path entry
  if (alias.endsWith("/*") && aliases[alias] && aliases[alias].length > 0) {
    const aliasPath = aliases[alias][0]; // Assuming only one path per alias for simplicity
    if (aliasPath.endsWith("/*")) {
      const prefix = alias.replace("/*", "");
      // Resolve the alias directory path relative to the baseUrl
      const dirPath = path.resolve(baseUrl, aliasPath.replace("/*", ""));
      preparedAliases.push({ alias, prefix, dirPath });
      console.log(`Prepared alias: ${prefix} -> ${dirPath}`); // Log prepared aliases
    }
  }
}

// Load all source files from the project
const sourceFiles = project.getSourceFiles();
console.log(`Found ${sourceFiles.length} source files to analyze.`);

// Iterate through each source file
sourceFiles.forEach(sourceFile => {
  const sourceFilePath = sourceFile.getFilePath();
  console.log(`Processing: ${sourceFilePath}`);
  const importDeclarations = sourceFile.getImportDeclarations();

  // Iterate through each import declaration in the file
  importDeclarations.forEach(importDecl => {
    const moduleSpecifierValue = importDecl.getModuleSpecifierValue();

    // Only process relative paths
    if (!moduleSpecifierValue.startsWith(".")) {
      return;
    }

    try {
      const importedSourceFile = importDecl.getModuleSpecifierSourceFile();
      if (importedSourceFile) {
        const importedFilePath = path.resolve(importedSourceFile.getFilePath());

        // Check if the imported file path matches any alias directory
        for (const { alias, prefix, dirPath } of preparedAliases) {
          // Check if the imported path starts with the resolved alias directory path
          if (importedFilePath.startsWith(dirPath + path.sep)) {
            // Calculate the path relative to the alias directory
            const relativePath = path.relative(dirPath, importedFilePath);
            // Remove file extension (.ts, .tsx, .js, .jsx)
            const pathWithoutExt = relativePath.replace(/(\.([tj]sx?))$/i, "");
            // Ensure consistent path separators (forward slashes)
            const newSpecifier = (prefix + "/" + pathWithoutExt).replace(/\\/g, "/");

            console.log(`  Replacing '${moduleSpecifierValue}' with '${newSpecifier}' in ${sourceFilePath}`);
            importDecl.setModuleSpecifier(newSpecifier);
            break; // Stop checking aliases once a match is found
          }
        }
      } else {
        // Log if the source file for the module specifier couldn't be found
        console.warn(`  Could not find source file for module specifier '${moduleSpecifierValue}' in ${sourceFilePath}`);
      }
    } catch (error: any) { // Added ': any' type annotation for error
      // Log any errors encountered during processing of an import declaration
      console.error(`  Error processing import '${moduleSpecifierValue}' in ${sourceFilePath}. Error: ${error.message || error}`);
    }
  });
});

// Save the changes (currently commented out for dry run)
/*
project.save().then(() => {
  console.log("Finished updating imports and saved changes.");
}).catch(err => {
  console.error("Error saving changes:", err);
});
*/

console.log("Script finished. Review the logs above. Uncomment project.save() to apply changes."); 