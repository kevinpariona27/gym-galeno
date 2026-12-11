import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import type { Plugin } from 'vite';
import { parse } from 'yaml';

const source = fileURLToPath(new URL('../../docs/api/memberships.openapi.yaml', import.meta.url));
const moduleId = 'virtual:public-catalog-docs';
const resolvedId = '\0' + moduleId;
const approvedSchemas = new Set(['Catalog', 'Plan', 'PlanCode', 'Centimos']);

function inlineSchema(value: unknown, schemas: Record<string, unknown>): unknown {
  if (Array.isArray(value)) return value.map(item => inlineSchema(item, schemas));
  if (value === null || typeof value !== 'object') return value;

  if ('$ref' in value) {
    const name = typeof value.$ref === 'string' && /^#\/components\/schemas\/([A-Za-z]+)$/.exec(value.$ref)?.[1];
    if (!name || !approvedSchemas.has(name) || !Object.hasOwn(schemas, name) || Object.keys(value).length !== 1) {
      throw new Error('Unexpected schema reference in the public catalog response');
    }
    return inlineSchema(schemas[name], schemas);
  }
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, inlineSchema(child, schemas)]));
}

export function publicCatalogDocs(): Plugin {
  return {
    name: 'gym-public-catalog-docs',
    resolveId(id) {
      if (id === moduleId) return resolvedId;
    },
    async load(id) {
      if (id !== resolvedId) return;
      this.addWatchFile(source);
      const contract = parse(await readFile(source, 'utf8'));
      const path = '/plans';
      const method = 'get';
      const operation = contract.paths?.[path]?.[method];
      const server = contract.servers?.[0]?.url;
      const roles = operation?.['x-authorization']?.roles;
      if (operation?.operationId !== 'readPlanCatalog' || !Array.isArray(operation.security) ||
          operation.security.length !== 0 || !Array.isArray(roles) || roles.length !== 1 || roles[0] !== 'Public' ||
          typeof server !== 'string' || !/^\/api\/v\d+$/.test(server)) {
        throw new Error('Expected the unauthenticated plans catalog operation');
      }

      const status = '200';
      const mediaType = 'application/json';
      const response = operation.responses?.[status];
      const schema = contract.components?.responses?.Catalog?.content?.[mediaType]?.schema;
      if (response?.$ref !== '#/components/responses/Catalog' || !schema) {
        throw new Error('Expected the public catalog JSON response');
      }

      // Only the approved response is serialized into the browser module.
      return `export default ${JSON.stringify({
        method: method.toUpperCase(),
        endpoint: server + path,
        status,
        mediaType,
        schema: inlineSchema(schema, contract.components.schemas)
      })};`;
    }
  };
}
