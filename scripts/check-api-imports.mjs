import { parse } from '@babel/parser';
import { posix as path } from 'node:path';

const domains = {
  Identity: [
    'email-verification.ts', 'expected-account.ts', 'member-medical.ts', 'member-onboarding.ts',
    'member-profile.ts', 'member-recovery.ts', 'own-sessions.ts', 'staff-deactivation.ts',
  ],
  Membership: ['memberships.ts', 'promotions.ts'],
  Finance: ['payments-cash.ts'],
  Access: ['entry-confirmation.ts', 'entry-preflight.ts', 'entry-qr.ts', 'member-attendance.ts'],
  Training: [
    'training-assignment.ts', 'training-catalog.ts', 'training-routines.ts',
    'workout-history.ts', 'workout-records.ts', 'workout-sessions.ts',
  ],
  'Front desk': ['front-desk.ts'],
  'Staff dashboards': ['staff-dashboards.ts'],
  Platform: ['response-headers.ts'],
  Composition: ['index.ts'],
};
const domainByFile = new Map(Object.entries(domains).flatMap(([domain, files]) => (
  files.map(file => [file, domain])
)));

const publicBindings = new Map([
  ['index.ts', 'type AppEnv'],
  ['response-headers.ts', 'apiResponseHeaders'],
]);

// Existing internal imports at d33afd4. Each exception names its consumer, target and bindings.
const exceptions = [
  ['front-desk.ts', 'member-onboarding.ts', ['allowedStaff', 'memberIssuer']],
  ['front-desk.ts', 'staff-deactivation.ts', ['notDeactivated']],
  ['staff-dashboards.ts', 'entry-preflight.ts', ['dates']],
  ['staff-deactivation.ts', 'memberships.ts', ['adminGuard']],
  ['training-assignment.ts', 'staff-deactivation.ts', ['notDeactivated']],
  ['workout-history.ts', 'entry-preflight.ts', ['dates']],
  ['workout-sessions.ts', 'entry-preflight.ts', ['dates']],
];

function labelBinding(name, typeOnly) {
  return typeOnly ? `type ${name}` : name;
}

function* moduleReferences(node) {
  switch (node.type) {
    case 'ImportDeclaration':
    case 'ExportNamedDeclaration':
    case 'ExportAllDeclaration': {
      if (!node.source) break;
      const typeOnly = node.importKind === 'type' || node.exportKind === 'type';
      const bindings = node.specifiers?.map(specifier => {
        const exportedName = specifier.imported ?? specifier.local;
        const name = exportedName?.name ?? exportedName?.value
          ?? (specifier.type === 'ImportDefaultSpecifier' ? 'default' : '*');
        return labelBinding(name, typeOnly || specifier.importKind === 'type' || specifier.exportKind === 'type');
      });
      yield {
        node,
        target: node.source.value,
        bindings: bindings?.length ? bindings : [labelBinding(node.type === 'ExportAllDeclaration' ? '*' : '(side effect)', typeOnly)],
      };
      break;
    }
    case 'ImportExpression': {
      const source = node.source;
      if (source.type === 'StringLiteral') yield { node, target: source.value, bindings: ['*'] };
      if (source.type === 'TemplateLiteral' && source.expressions.length === 0) {
        yield { node, target: source.quasis[0].value.cooked, bindings: ['*'] };
      }
      break;
    }
    case 'TSImportType':
      yield { node, target: node.argument.value, bindings: [labelBinding(node.qualifier?.name ?? '*', true)] };
      break;
    case 'TSExternalModuleReference':
      yield { node, target: node.expression.value, bindings: ['*'] };
      break;
  }

  for (const child of Object.values(node).flat()) {
    if (child?.type) yield* moduleReferences(child);
  }
}

// Sources are keyed by paths relative to apps/api/src, with forward slashes.
export function checkApiImports(sources) {
  const errors = [];
  const edge = (from, to, binding) => `${from} -> ${to} (${binding})`;
  const allowedExceptions = new Set(exceptions.flatMap(([from, to, bindings]) => (
    bindings.map(binding => edge(from, to, binding))
  )));
  const usedExceptions = new Set();

  for (const [from, source] of sources) {
    const domain = domainByFile.get(from);
    if (!domain) {
      errors.push(`apps/api/src/${from}: assign this file to an API domain in scripts/check-api-imports.mjs.`);
      continue;
    }
    if (domain === 'Composition') continue;

    const ast = parse(source, { sourceType: 'module', plugins: ['typescript'], createImportExpressions: true });
    for (const { node, target, bindings } of moduleReferences(ast.program)) {
      if (!target.startsWith('./') && !target.startsWith('../')) continue;
      const to = path.join(path.dirname(from), target).replace(/\.js$/, '.ts');
      const targetDomain = domainByFile.get(to);
      if (!targetDomain || targetDomain === domain) continue;

      for (const binding of bindings) {
        if (publicBindings.get(to) === binding) continue;
        const dependency = edge(from, to, binding);
        if (node.type === 'ImportDeclaration' && allowedExceptions.has(dependency)) {
          usedExceptions.add(dependency);
          continue;
        }
        const { line, column } = node.loc.start;
        errors.push(`apps/api/src/${from}:${line}:${column + 1}: ${domain} depends on ${targetDomain} internal ${to} (${binding}). Use a documented public interface (docs/architecture.md).`);
      }
    }
  }

  for (const dependency of allowedExceptions) {
    if (!usedExceptions.has(dependency)) errors.push(`Stale API import exception: ${dependency}. Remove it from scripts/check-api-imports.mjs.`);
  }
  return errors;
}
