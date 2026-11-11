import { extname } from 'node:path';
import { parse as parseVue } from '@vue/compiler-sfc';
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
  const extension = extname(fileName).toLowerCase();
  if (extension === '.vue') return extractVueImports(fileName, source);

  const scriptKind = scriptKinds.get(extension);
  if (scriptKind === undefined) {
    throw new TypeError('Import extraction requires a .js, .jsx, .ts, .tsx or .vue file');
  }

  return extractScriptImports(fileName, source, scriptKind);
}

function extractVueImports(fileName: string, source: string): ImportReference[] {
  const { descriptor, errors } = parseVue(source, { filename: fileName, sourceMap: false });
  if (errors.length > 0) {
    const error = errors[0];
    throw new SyntaxError(`${fileName}: ${error.message}`, { cause: error });
  }

  const blocks = [descriptor.script, descriptor.scriptSetup]
    .filter((block) => block !== null)
    .sort((left, right) => left.loc.start.offset - right.loc.start.offset);

  return blocks.flatMap((block) => {
    if (block.attrs.src) return [];

    const lang = block.lang ?? 'js';
    const scriptKind = scriptKinds.get(`.${lang}`);
    if (scriptKind === undefined) {
      throw new TypeError(`${fileName}: unsupported Vue script language "${lang}"`);
    }

    // Preserve the original character offsets and line endings before this block.
    const padding = source.slice(0, block.loc.start.offset).replace(/[^\r\n\u2028\u2029]/g, ' ');
    return extractScriptImports(fileName, padding + block.content, scriptKind);
  });
}

function extractScriptImports(
  fileName: string,
  source: string,
  scriptKind: ts.ScriptKind,
): ImportReference[] {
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
