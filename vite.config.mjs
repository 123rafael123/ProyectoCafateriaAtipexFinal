import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const worker = readFileSync(new URL('./src/kiosk-worker.js', import.meta.url), 'utf8');

export default defineConfig({
  plugins: [{
    name: 'atipax-kiosk-offline',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = new Set();
      function include(chunk) {
        if (!chunk || chunk.type !== 'chunk' || assets.has(chunk.fileName)) return;
        assets.add(chunk.fileName);
        for (const style of chunk.viteMetadata?.importedCss ?? []) assets.add(style);
        for (const imported of chunk.imports) include(bundle[imported]);
      }
      const chunks = Object.values(bundle).filter((entry) => entry.type === 'chunk');
      const kiosk = chunks.find(({ facadeModuleId }) => facadeModuleId?.endsWith('/src/Kiosk.jsx'));
      if (!kiosk) throw new Error('No se encontro el modulo del kiosco para la copia sin conexion.');
      for (const chunk of chunks) if (chunk.isEntry || chunk === kiosk) include(chunk);
      for (const file of [
        'assets/kiosco-cafe.jpg', 'assets/atipax-capuchino.jpg', 'assets/productos/pollo-pesto.jpg', 'assets/productos/caprese.jpg',
        'assets/atipax-mark.png',
      ]) assets.add(file);
      const files = JSON.stringify([...assets].sort());
      const version = createHash('sha256').update(files).update(worker).update(readFileSync(new URL('./index.html', import.meta.url))).digest('hex').slice(0, 16);
      this.emitFile({
        type: 'asset', fileName: 'kiosk-worker.js',
        source: worker.replace('/* @version */ null', JSON.stringify(version))
          .replace('/* @files */ null', files),
      });
    },
  }],
});

