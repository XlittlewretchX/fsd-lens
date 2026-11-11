import { extname } from 'node:path';
import ts from 'typescript';

export interface ImportReference {
  specifier: string;
  kind: 'import' | 'export' | 'dynamic';
  typeOnly: boolean;
  line: number;
  column: number;
}

const scriptKinds = new Map([
  ['.js', ts.ScriptKind.JS],
  ['.jsx', ts.ScriptKind.JSX],
  ['.ts', ts.ScriptKind.TS],
  ['.tsx', ts.ScriptKind.TSX],
]);

function hasOnlyTypeSpecifiers(elements: readonly (ts.ImportSpecifier | ts.ExportSpecifier)[]) {
  return elements.length > 0 && elements.every((element) => element.isTypeOnly);
}

/** Extracts module specifiers from source text with one-based literal positions. */
export function extractImports(fileName: string, source: string): ImportReference[] {
  const scriptKind = scriptKinds.get(extname(fileName).toLowerCase());
  if (scriptKind === undefined) {
    throw new TypeError('Import extraction requires a .js, .jsx, .ts or .tsx file');
  }

  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, false, scriptKind);
  const references: ImportReference[] = [];

  function add(specifier: ts.Node | undefined, kind: ImportReference['kind'], typeOnly: boolean) {
    if (!specifier || !ts.isStringLiteralLike(specifier)) return;

    const { line, character } = file.getLineAndCharacterOfPosition(specifier.getStart(file));
    references.push({
      specifier: specifier.text,
      kind,
      typeOnly,
      line: line + 1,
      column: character + 1,
    });
  }

  function visit(node: ts.Node) {
    if (ts.isImportDeclaration(node)) {
      const clause = node.importClause;
      const bindings = clause?.namedBindings;
      const typeOnly =
        clause?.isTypeOnly === true ||
        (!clause?.name &&
          bindings !== undefined &&
          ts.isNamedImports(bindings) &&
          hasOnlyTypeSpecifiers(bindings.elements));
      add(node.moduleSpecifier, 'import', typeOnly);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      const clause = node.exportClause;
      const typeOnly =
        node.isTypeOnly ||
        (clause !== undefined &&
          ts.isNamedExports(clause) &&
          hasOnlyTypeSpecifiers(clause.elements));
      add(node.moduleSpecifier, 'export', typeOnly);
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      add(node.arguments[0], 'dynamic', false);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(node.argument.literal, 'import', true);
    }

    ts.forEachChild(node, visit);
  }

  visit(file);
  return references;
}
