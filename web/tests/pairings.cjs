const vm=require('vm'),fs=require('fs'),assert=require('node:assert/strict');const ctx=vm.createContext({module:{exports:{}},crypto:require('node:crypto').webcrypto});vm.runInContext(fs.readFileSync('public/engine.js','utf8'),ctx);const E=ctx.module.exports;
const rows=['A','B','B','A','B','A','B','A','A'].map((group,i)=>({id:'s'+(i+1),name:'Seed '+(i+1),group}));let p=E.pairings({teams:rows,slots:8,mode:'overall'},rows);
assert.equal(p.pairs[0][0].id,'s1');assert.equal(p.pairs[0][1].id,'s7');assert.equal(p.pairs[2][0].id,'s2');assert.equal(p.pairs[2][1].id,'s8');assert.equal(p.excluded[0].id,'s9');assert.equal(p.conflicts.length,0);
for(const [groups,expected] of [[['A','B'],['A1-B4','B2-A3','B1-A4','A2-B3']],[['A','B','C','D'],['A1-D2','C1-B2','B1-C2','D1-A2']]]){const rows=groups.flatMap(g=>Array.from({length:4},(_,i)=>({id:g+(i+1),name:g+(i+1),group:g})));const p=E.pairings({teams:rows,slots:8,mode:'group'},rows);assert.equal(p.pairs.map(p=>p.map(t=>t.id).join('-')).join(','),expected.join(','));}
// 2 groups with 6 advancing teams (top 3 each group from tournament bracket screenshot)
{
  const rows6 = ['A','B'].flatMap(g=>Array.from({length:3},(_,i)=>({id:g+(i+1),name:g+(i+1),group:g})));
  const p6 = E.pairings({teams:rows6,slots:6,mode:'group'},rows6);
  assert.equal(p6.pairs.map(p=>p.map(t=>t.id).join('-')).join(','), ['A1-B3','B1-A3','A2-B2'].join(','));
  const placeholders = E.getPlaceholderPairings(['A','B'], 6);
  assert.equal(placeholders.length, 3);
  assert.equal(placeholders[0].a.labelVn, 'Nhất Bảng A');
  assert.equal(placeholders[0].b.labelVn, 'Ba Bảng B');
  assert.equal(placeholders[1].a.labelVn, 'Nhất Bảng B');
  assert.equal(placeholders[1].b.labelVn, 'Ba Bảng A');
  assert.equal(placeholders[2].a.labelVn, 'Nhì Bảng A');
  assert.equal(placeholders[2].b.labelVn, 'Nhì Bảng B');
}
// Customizable knockout pairing schemes tests
{
  const rows4 = ['A','B','C','D'].flatMap(g=>Array.from({length:4},(_,i)=>({id:g+(i+1),name:g+(i+1),group:g})));
  // 1. cross_ab_cd: A1-B2, C1-D2, B1-A2, D1-C2
  const pAbCd = E.pairings({teams:rows4,slots:8,mode:'group',koPairingScheme:'cross_ab_cd'},rows4);
  assert.equal(pAbCd.pairs.map(p=>p.map(t=>t.id).join('-')).join(','), ['A1-B2','C1-D2','B1-A2','D1-C2'].join(','));

  // 2. cross_ac_bd: A1-C2, B1-D2, C1-A2, D1-B2
  const pAcBd = E.pairings({teams:rows4,slots:8,mode:'group',koPairingScheme:'cross_ac_bd'},rows4);
  assert.equal(pAcBd.pairs.map(p=>p.map(t=>t.id).join('-')).join(','), ['A1-C2','B1-D2','C1-A2','D1-B2'].join(','));

  // 3. custom scheme
  const customPairs = [
    { a: { group: 'A', rank: 1 }, b: { group: 'B', rank: 1 } },
    { a: { group: 'C', rank: 1 }, b: { group: 'D', rank: 1 } },
    { a: { group: 'A', rank: 2 }, b: { group: 'B', rank: 2 } },
    { a: { group: 'C', rank: 2 }, b: { group: 'D', rank: 2 } }
  ];
  const pCustom = E.pairings({teams:rows4,slots:8,mode:'group',koPairingScheme:'custom',koCustomPairs:customPairs},rows4);
  assert.equal(pCustom.pairs.map(p=>p.map(t=>t.id).join('-')).join(','), ['A1-B1','C1-D1','A2-B2','C2-D2'].join(','));

  // 4. Scheme list check
  const schemeList = E.getPairingSchemeList(['A','B','C','D'], 8);
  assert.ok(schemeList.length >= 4);
  assert.ok(schemeList.some(s => s.id === 'cross_ad_cb'));
  assert.ok(schemeList.some(s => s.id === 'cross_ab_cd'));
  assert.ok(schemeList.some(s => s.id === 'custom'));
}
console.log('PASS: 9 seeds excludes seed 9, swaps seeds 7/8; exact 2-group, 4-group, and customizable playoff schemes');
