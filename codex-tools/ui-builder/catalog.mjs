import { readdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { guidance } from './guidance.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
const file = new URL('component-catalog.json', import.meta.url);

async function generate() {
  // Use the Lab's eager glob and actual registration path without serving HTTP.
  const vite = await createServer({
    root, configFile: false, logLevel: 'error', resolve: { alias: { '@': root } },
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }, cacheDir: resolve(root, 'node_modules/.cache/ui-catalog'),
  });
  try {
    const { createReactUiDefinitionRegistry } = await vite.ssrLoadModule('/core/ui-document/react/uiReactDefinitions.ts');
    const { reactUiPrefabs } = await vite.ssrLoadModule('/core/ui/prefabs/catalog.ts');
    const registry = createReactUiDefinitionRegistry();
    const sources = new Map(reactUiPrefabs.map(p => [p.definition.type, p.source]));
    const expected = (await readdir(resolve(root,'core/ui/prefabs'), { recursive: true }))
      .filter(f => f.endsWith('.ui.tsx')).map(f => f.replaceAll('\\','/')).sort();
    if (JSON.stringify(expected) !== JSON.stringify([...sources.values()].sort()))
      throw Error('注册表与 .ui.tsx 文件不一致，请检查重复类型、无效导出或跳过的文件');
    const types = [...sources.keys()].sort();
    const missing = types.filter(type => !Object.hasOwn(guidance,type));
    const stale = Object.keys(guidance).filter(type => !sources.has(type));
    if (missing.length || stale.length) throw Error('未分类 ['+missing+']，已失效 ['+stale+']，请更新 guidance.mjs');
    const components = {};
    for (const type of types) {
      const d = registry.require(type);
      const policy = guidance[type];
      for (const alt of policy.alternatives) {
        if (!sources.has(alt) || guidance[alt].role === 'specialized') throw Error(type+' 的组合建议无效 '+alt);
      }
      const source = sources.get(type);
      const container = type==='group' || type==='panel';
      const props = d.createDefaultProps();
      components[type] = {
        type, label:d.label, ...policy, source:'core/ui/prefabs/'+source,
        menu: [...source.split('/').slice(0,-1), d.label],
        definitionVersion:d.version, defaultSize:d.defaultSize,
        autoLayout:container, dynamicList:container,
        bindings:d.bindableFields ?? [], defaultProps:props,
        fields:d.fields.map(({when,...field}) => when
          ? {...field, conditional:true, visibleByDefault:!!when(props)} : field),
      };
    }
    return {
      schemaVersion:1,
      commonBindings:['visible','enabled','prop:<field>'],
      listProps:['listSource','listTemplate','listKey','listHideEmpty','listInputs'],
      components,
    };
  } finally { await vite.close(); }
}

const [command='--list',...args] = process.argv.slice(2);
if (command === '--write' || command === '--check') {
  const data = await generate();
  const json = JSON.stringify(data,null,2)+'\n';
  if (command === '--write') await writeFile(file,json);
  else if ((await readFile(file,'utf8')).replaceAll('\r\n','\n') !== json)
    throw Error('组件目录过期，请运行 npm run ui:catalog -- --write');
  console.log(Object.keys(data.components).length+' 个组件，目录'+(command==='--write'?'已更新':'与注册表一致'));
} else {
  const {components} = JSON.parse(await readFile(file,'utf8'));
  if (command === '--list') {
    for (const {type,label,role,usage,alternatives} of Object.values(components))
      console.log([role,type,label,usage,alternatives.join(' + ')].join('\t'));
  } else {
    for (const type of [command,...args]) {
      if (!Object.hasOwn(components,type)) throw Error('未知组件 '+type+'，运行 npm run ui:catalog 查看类型');
      console.log(JSON.stringify(components[type],null,2));
    }
  }
}
