// Only emit validated descendants of a generated scope. Never use document IDs as scopes.
export const nodeCssLimit = 8192;
const typography = new Set(('color font font-size font-family font-weight font-style font-variant font-variant-numeric line-height letter-spacing word-spacing text-align text-shadow text-decoration text-decoration-color text-decoration-line text-transform white-space overflow-wrap word-break text-overflow -webkit-text-stroke -webkit-text-stroke-color -webkit-text-stroke-width -webkit-text-fill-color').split(' '));
const visual = new Set(('fill fill-opacity stroke stroke-width stroke-opacity background background-color background-image background-position background-repeat background-size background-clip -webkit-background-clip border-radius border border-width border-color border-style box-shadow outline outline-offset opacity filter backdrop-filter image-rendering object-fit object-position padding').split(' '));
for (const side of ['left','right','top','bottom']) {
  visual.add('padding-' + side);
  for (const suffix of ['', '-color', '-style', '-width']) visual.add('border-' + side + suffix);
}
for (const y of ['top','bottom']) for (const x of ['left','right']) visual.add('border-' + y + '-' + x + '-radius');
const functions = new Set(('rgb rgba hsl hsla hwb oklab oklch lab lch color color-mix linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient repeating-conic-gradient calc min max clamp blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia').split(' '));
const innerLayout = new Set(('display width min-width max-width height min-height max-height margin margin-top margin-bottom margin-left margin-right gap row-gap column-gap flex flex-direction flex-wrap flex-grow flex-shrink flex-basis align-items align-self align-content justify-content justify-items justify-self grid-template-columns grid-template-rows grid-column grid-row order box-sizing').split(' '));

// Start at the component root. Only consume compounds and downward combinators.
// No selector lists, siblings, escapes, arbitrary pseudo-functions or nesting.
function localSelector(token: string) {
  if (!token.startsWith('&') || token.length>512) return;
  const part = /(?:[.#][-a-zA-Z_][\w-]*|\[(?:data-[\w-]+|aria-[\w-]+|role|type|disabled|checked)(?:=(?:"[\p{L}\p{M}\p{N}_ ./:-]*"|'[\p{L}\p{M}\p{N}_ ./:-]*'|[a-zA-Z_][\w-]*))?\]|:(?:hover|active|focus-visible|focus-within|focus|disabled|checked|first-child|last-child|only-child|first-of-type|last-of-type|nth-(?:child|of-type)\((?:[1-9]\d*|odd|even)\)))/uy;
  const tag = /(?:[a-zA-Z][\w-]*|\*)/y;
  const down = /(?:\s*>\s*|\s+)/y;
  let at=1, inner=false;
  const take=(pattern:RegExp)=>{
    pattern.lastIndex=at;
    if (!pattern.test(token)) return false;
    at=pattern.lastIndex;
    return true;
  };
  while (at<token.length) {
    if (take(part)) continue;
    if (!take(down) || (!take(tag) && !take(part))) return;
    inner=true;
  }
  return {suffix:token.slice(1),inner};
}
type Issue = { line: number; message: string };
type Block = { suffix: string; inner: boolean; box: string; text: string };
const block = (selector = {suffix:'',inner:false}): Block => ({ ...selector, box: '', text: '' });

function parse(source: string, declaration?:(suffix:string, prop:string, start:number, end:number)=>void) {
  const issues: Issue[] = [];
  const base = block(), blocks = [base];
  let count = 0;
  const result = () => ({ issues, blocks, count });
  if (source.length > nodeCssLimit) {
    issues.push({ line: 1, message: '样式超过 ' + nodeCssLimit + ' 字符，未应用' });
    return result();
  }
  // Preserve offsets for diagnostics. No nested rules or string escapes.
  const clean = source.replace(/\/\*[\s\S]*?(?:\*\/|$)/g, comment => {
    if (!comment.endsWith('*/')) issues.push({line: source.slice(0,source.lastIndexOf(comment)).split('\n').length, message:'注释未闭合'});
    return comment.replace(/[^\n]/g,' ');
  });
  let current = base, depth = 0, start = 0, line = 1, opened = 1;
  for (let i=0; i<=clean.length; i++) {
    const ch = clean[i];
    if (i<clean.length && ch!==';' && ch!=='{' && ch!=='}') continue;
    const raw = clean.slice(start,i), token = raw.trim();
    const at = line + raw.slice(0, raw.length - raw.trimStart().length).split('\n').length - 1;
    line += raw.split('\n').length - 1;
    start = i+1;
    const warn = (message:string) => issues.push({line:at, message});
    if (ch==='{') {
      if (!depth) opened = at;
      depth++;
      const selector = depth===1 && localSelector(token);
      if (selector) {
        current = block(selector);
        blocks.push(current);
      } else {
        warn('选择器须以 & 开头，仅支持当前组件和内部元素，例如 & .title > span');
        if (depth===1) current = base;
      }
      continue;
    }
    if (token && (!depth || (depth===1 && current!==base))) {
      const colon = token.indexOf(':');
      const prop = token.slice(0,colon).trim().toLowerCase(), value = token.slice(colon+1).trim();
      const text = typography.has(prop);
      if (colon<1 || !value) warn('请填写 属性: 值;');
      else if (!text && !visual.has(prop) && !(current.inner && innerLayout.has(prop))) warn('不支持属性 ' + prop.slice(0,40));
      else if (/[\\!@{}<>]/.test(value) || /\p{Cc}/u.test(value.replace(/[\t\r\n]/g,'')) ||
        [...value.matchAll(/([-\w]*)\(/g)].some(m => !functions.has(m[1].toLowerCase()) && m[1]!=='')) {
        warn('不支持外部资源、转义、变量或此函数');
      } else if (!balanced(value) || (typeof CSS!=='undefined' && CSS.supports && !CSS.supports(prop,value))) {
        warn(prop + ' 的值无效');
      } else {
        if(declaration){
          const tail=raw.slice(raw.indexOf(':')+1);
          declaration(current.suffix,prop,i-tail.trimStart().length,i-raw.length+raw.trimEnd().length);
        }
        current[text?'text':'box'] += prop + ':' + value + ' !important;';
        count++;
      }
    }
    if (ch==='}') {
      if (!depth) warn('多余的 }');
      else if (--depth===0) current = base;
    }
  }
  if (depth) issues.push({line:opened,message:'缺少 }'});
  return result();
}

function balanced(value:string) {
  let quote = '', depth = 0;
  for (const ch of value) {
    if (quote) {
      if (ch===quote) quote='';
      else if (/[\r\n\f]/.test(ch)) return false;
    } else if (ch==='"' || ch==="'") quote=ch;
    else if (ch==='(') depth++;
    else if (ch===')' && --depth<0) return false;
    else if (ch==='[' || ch===']') return false;
  }
  return !depth && !quote;
}

// Repeated list items and runtime renders share validation, never the selector.
const cache = new Map<string,ReturnType<typeof parse>>();
export function inspectNodeCss(source:string) {
  const hit = cache.get(source);
  if (hit) return hit;
  const result = parse(source);
  if (source.length<=nodeCssLimit) {
    if (cache.size>=256) cache.delete(cache.keys().next().value!);
    cache.set(source,result);
  }
  return result;
}

export function nodeCssRules(source:string, token:string, type:string) {
  const selector = '[data-ui-skin="' + token + '"]';
  let rules = '';
  for (const {suffix,inner,box,text} of inspectNodeCss(source).blocks) {
    const target = selector + (type==='group'?'':' > *') + suffix;
    if (box) rules += target + '{' + box + '}';
    if (text) rules += target + (type==='label' && !inner?' > span':'') + '{' + text + '}';
  }
  return rules;
}

// Edit the last matching declaration without serializing unrelated rules or comments.
export function setNodeStyle(source:string, property:string, value:string, selector='&'){
  const prop=property.trim().toLowerCase();
  const local=localSelector(selector);
  if(!local || !/^[a-z-]+$/.test(prop) || /[;{}]/.test(value) || value.includes('/*'))
    throw Error('无效的 CSS 属性、值或选择器');
  const declaration=prop+': '+value.trim()+';';
  const rule=selector==='&'?declaration:selector+' { '+declaration+' }';
  const check=inspectNodeCss(rule);
  if(check.issues.length || check.count!==1)throw Error('CSS '+(check.issues[0]?.message??'声明无效'));
  let from=-1,to=-1;
  const parsed=parse(source,(suffix,key,start,end)=>{
    if(local.suffix===suffix && prop===key){from=start;to=end}
  });
  if(parsed.issues.length)throw Error('请先修复原 CSS 第 '+parsed.issues[0].line+' 行');
  if(from>=0)return source.slice(0,from)+value.trim()+source.slice(to);
  const separator=source.trim() && !/[;}]$/.test(source.trimEnd())?';':'';
  return source+separator+(source?'\n':'')+rule;
}
