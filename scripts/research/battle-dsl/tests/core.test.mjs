import {test} from 'node:test'
import assert from 'node:assert/strict'
import {scan,create,parse,resolution} from '../lib/core.mjs'
test('nested fields, escaping, category counts and co-occurrence',()=>{
  const d=create()
  const sample={AbilityList:[{Name:'A','x~/':[{$type:'P',list:[{$type:'Q'},{$type:'Q',x:0}]}]}]}
  for(const n of ['one','two']) scan(d,sample,n,n)
  assert.equal(d.types.Q.examples[0][1],'/AbilityList/0/x~0~1/0/list/0')
  assert.equal(d.types.Q.files,2)
  assert.equal(d.types.Q.n,4)
  assert.equal(d.types.Q.categories.one,2)
  assert.equal(d.types.Q.fields.x.n,2)
  assert.equal(d.parents['P|Q'],4)
  assert.equal(d.pairs['P|Q'],2)
})
test('candidate, ambiguity, unmatched and wrappers',()=>{
  const d=create()
  const a={AbilityList:[{Name:'A',AbilityName:{Value:'A'},ModifierName:'M'}]}
  scan(d,a,'a','c')
  assert.equal(resolution(d.refs['Ability|A']),'candidate')
  assert.equal(resolution(d.refs['Modifier|M']),'unmatched')
  scan(d,a,'b','c')
  assert.equal(resolution(d.refs['Ability|A']),'ambiguous')
})
test('malformed JSON, BOM and dictionary keys',()=>{
  assert.throws(()=>parse('{'),SyntaxError)
  const d=create()
  scan(d,parse('\uFEFF{"__proto__":"constructor","a":null}'),'a','b')
  assert.equal(d.fields.__proto__.values.constructor,1)
  assert.equal(d.fields.a.kinds.null,1)
})
