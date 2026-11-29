import {build} from 'esbuild';
await build({entryPoints:['src/core.mjs'],bundle:true,format:'esm',platform:'browser',minify:true,outfile:'public/core.js'});

await build({entryPoints:['src/network-view.mjs'],bundle:true,format:'esm',platform:'browser',minify:true,outfile:'public/graph-engine.js',legalComments:'eof'});
