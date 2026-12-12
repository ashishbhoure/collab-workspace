import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone', // small production image
  outputFileTracingRoot: path.join(here, '../../'), // monorepo root, so standalone traces workspace deps
};

export default nextConfig;
