import {parse} from 'acorn'
import {randomCalls,randomNames} from '../random/random.js'

// Acorn only parses. No script source is passed to the JS engine.
const math={...Object.fromEntries('abs round floor ceil min max pow sqrt sin cos atan2 hypot'.split(' ').map(k=>[k,Math[k]])),
  clamp:(x,a,b)=>Math.min(b,Math.max(a,x)),lerp:(a,b,t)=>a+(b-a)*t,
  degrees:x=>x*180/Math.PI, radians:x=>x*Math.PI/180,
  distance:(x,y,u,v)=>Math.hypot(u-x,v-y)}
const binary={
  '+':(a,b)=>a+b,'-':(a,b)=>a-b,'*':(a,b)=>a*b,'/':(a,b)=>a/b,'%':(a,b)=>a%b,
  '<':(a,b)=>a<b,'>':(a,b)=>a>b,'<=':(a,b)=>a<=b,'>=':(a,b)=>a>=b,
  '==':(a,b)=>a===b,'===':(a,b)=>a===b,'!=':(a,b)=>a!==b,'!==':(a,b)=>a!==b
}
const allowed=new Set(('Program BlockStatement EmptyStatement ExpressionStatement VariableDeclaration VariableDeclarator Identifier Literal '+
  'IfStatement ForOfStatement ForStatement UpdateExpression FunctionDeclaration ReturnStatement CallExpression MemberExpression '+
  'AssignmentExpression BinaryExpression LogicalExpression ConditionalExpression UnaryExpression ObjectExpression Property ArrayExpression').split(' '))
function fail(n,msg){throw Error('第 '+n.loc.start.line+' 行，第 '+(n.loc.start.column+1)+' 列 · '+msg)}
export function compile(source=''){
  if(source.length>16384)throw Error('脚本超过 16384 字符')
  const tree=parse(source,{ecmaVersion:2022,locations:true})
  function check(n,depth){
    if(!n?.type)return
    if(depth>48||!allowed.has(n.type))fail(n,'不支持 '+n.type)
    if(n.type==='Literal'&&(n.regex||n.bigint)||n.type==='Property'&&(n.computed||n.method||n.kind!=='init')
      ||n.type==='CallExpression'&&n.callee.type!=='Identifier'
      ||n.type==='FunctionDeclaration'&&(n.async||n.generator)
      ||n.type==='AssignmentExpression'&&(n.operator!=='='||n.left.type!=='Identifier')
      ||n.type==='ForOfStatement'&&n.left.type!=='VariableDeclaration')fail(n,'不支持此语法')
    for(const child of Object.values(n)){
      if(Array.isArray(child))child.forEach(c=>check(c,depth+1))
      else if(child?.type)check(child,depth+1)
    }
  }
  check(tree,0)
  return tree
}
export const scope=(parent,values={})=>({parent,values:new Map(Object.entries(values)),functions:new Map()})
export function run(tree,root,{spawn,output,seed=1,frame,expression=false,budget={left:20000}}={}){
  let randomCall
  let depth=0
  function lookup(env,name,key='values'){
    for(let s=env;s;s=s.parent)if(s[key].has(name))return s[key]
  }
  function number(x,n){
    if(!Number.isFinite(x))fail(n,'需要有限数值')
    return x
  }
  function expr(n,s){
    if(--budget.left<0)fail(n,'超出脚本计算预算')
    const read=node=>expr(node,s)
    switch(n.type){
      case 'Literal':return typeof n.value==='number'?number(n.value,n):n.value
      case 'Identifier':{
        const m=lookup(s,n.name)
        if(!m)fail(n,'未知变量 '+n.name)
        return m.get(n.name)
      }
      case 'ObjectExpression':return Object.fromEntries(n.properties.map(p=>[p.key.name??p.key.value,read(p.value)]))
      case 'ArrayExpression':return n.elements.map(read)
      case 'MemberExpression':{
        const obj=read(n.object),k=n.computed?read(n.property):n.property.name
        if(!['string','number'].includes(typeof k)||['constructor','__proto__','prototype'].includes(k))fail(n,'无效属性')
        if(obj==null||!Object.hasOwn(obj,k))return undefined
        return obj[k]
      }
      case 'LogicalExpression':{
        const a=read(n.left)
        return n.operator==='&&'?a&&read(n.right):n.operator==='||'?a||read(n.right):a??read(n.right)
      }
      case 'ConditionalExpression':return read(n.test)?read(n.consequent):read(n.alternate)
      case 'UnaryExpression':{
        const a=read(n.argument)
        if(n.operator==='!')return !a
        if(['+','-'].includes(n.operator))return number(a,n)*(n.operator==='-'?-1:1)
        break
      }
      case 'BinaryExpression':{
        const a=read(n.left),b=read(n.right)
        if(!Object.hasOwn(binary,n.operator))break
        if(!['==','===','!=','!=='].includes(n.operator)){number(a,n);number(b,n)}
        const v=binary[n.operator](a,b)
        return typeof v==='boolean'?v:number(v,n)
      }
      case 'AssignmentExpression':{
        const key=n.left.name
        if(!output||!Object.hasOwn(output,key))fail(n,'只能设置更新属性 '+key)
        const v=read(n.right)
        root.values.set(key,v)
        return output[key]=v
      }
      case 'UpdateExpression':{
        const name=n.argument.name,m=lookup(s,name)
        if(!m||m!==s.values)fail(n,'仅允许更新本层循环计数')
        const v=number(m.get(name),n)
        m.set(name,v+(n.operator==='++'?1:-1))
        return n.prefix?m.get(name):v
      }
      case 'CallExpression':{
        const name=n.callee.name,args=n.arguments.map(read)
        if(randomNames.has(name)){
          randomCall??=randomCalls(seed,frame,budget)
          try{return randomCall(name,args)}catch(e){fail(n,e.message)}
        }
        if(name==='spawn'&&spawn){
          if(args.length>1)fail(n,'spawn 只接受一个对象')
          try{return spawn(...args)}catch(e){fail(n,e.message)}
        }
        if(Object.hasOwn(math,name))return number(math[name](...args.map(a=>number(a,n))),n)
        const fn=lookup(s,name,'functions')?.get(name)
        if(!fn)fail(n,'未知函数 '+name)
        if(++depth>12)fail(n,'函数调用过深')
        const local=scope(fn.env)
        fn.node.params.forEach((p,i)=>local.values.set(p.name,args[i]))
        const result=stmt(fn.node.body,local)
        depth--
        return result?.value
      }
    }
    fail(n,'不支持此表达式')
  }
  function stmt(n,s){
    if(--budget.left<0)fail(n,'超出脚本计算预算')
    switch(n.type){
      case 'Program':
      case 'BlockStatement':{
        const local=n.type==='Program'?s:scope(s)
        for(const child of n.body){
          const result=stmt(child,local)
          if(result)return result
        }
        break
      }
      case 'EmptyStatement':break
      case 'VariableDeclaration':
        for(const v of n.declarations)s.values.set(v.id.name,v.init?expr(v.init,s):undefined)
        break
      case 'ExpressionStatement':expr(n.expression,s);break
      case 'FunctionDeclaration':s.functions.set(n.id.name,{node:n,env:s});break
      case 'ReturnStatement':return {value:n.argument?expr(n.argument,s):undefined}
      case 'IfStatement':{
        const branch=expr(n.test,s)?n.consequent:n.alternate
        if(branch)return stmt(branch,s)
        break
      }
      case 'ForOfStatement':{
        const list=expr(n.right,s)
        if(!Array.isArray(list))fail(n,'for of 需要数组')
        for(const item of list){
          const result=stmt(n.body,scope(s,{[n.left.declarations[0].id.name]:item}))
          if(result)return result
        }
        break
      }
      case 'ForStatement':{
        const local=scope(s)
        if(n.init)stmt(n.init,local)
        while(!n.test||expr(n.test,local)){
          const result=stmt(n.body,local)
          if(result)return result
          if(n.update)expr(n.update,local)
        }
        break
      }
      default:fail(n,'不支持此语句')
    }
  }
  if(expression){
    if(tree.body.length!==1||tree.body[0].type!=='ExpressionStatement')throw Error('随机规则需要单个表达式')
    return expr(tree.body[0].expression,root)
  }
  if(tree)stmt(tree,root)
}
