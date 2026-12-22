import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';

const __dirname = dirname(fileURLToPath(import.meta.url));
const inputPath = resolve(__dirname, '../../../apps/api/openapi.json');
const outputPath = resolve(__dirname, '../src/schema.d.ts');

const raw = readFileSync(inputPath, 'utf-8');
const schema = JSON.parse(raw);
const ast = await openapiTS(schema);
const banner = '// Auto-generated from apps/api/openapi.json. Do not edit manually.\n\n';
writeFileSync(outputPath, banner + astToString(ast), 'utf-8');
console.log(`Generated ${outputPath}`);
