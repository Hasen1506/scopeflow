// Lets `node tests/unit.mjs` import lib/*.ts, which use extensionless relative imports.
import {registerHooks} from 'node:module';
// `@/x` is the project root, as in tsconfig.json: a file, or a folder's index.
const root=new URL('../../',import.meta.url);
const nextFiles={'next/server':'next/server.js','next/headers':'next/headers.js','next/cache':'next/cache.js','server-only':'data:text/javascript,'};
registerHooks({
 resolve(specifier,context,next){
  if(nextFiles[specifier])return next(nextFiles[specifier],context);
  if(specifier.startsWith('@/')){const path=new URL(specifier.slice(2),root).href;for(const end of ['.ts','/index.ts',''])try{return next(path+end,context);}catch{/* next spelling */}}
  if(/^\.{1,2}\//.test(specifier)&&!/\.[cm]?[jt]s$/.test(specifier)){try{return next(specifier+'.ts',context);}catch{/* fall through */}}
  return next(specifier,context);
 },
 // The app imports JSON without saying so, as its bundler allows.
 load(url,context,next){return url.startsWith('file:')&&url.endsWith('.json')?next(url,{...context,format:'json',importAttributes:{...context.importAttributes,type:'json'}}):next(url,context);},
});
