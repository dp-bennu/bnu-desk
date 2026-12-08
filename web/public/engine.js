const Engine={
 seedOrder(n){n=Math.max(2,Math.min(128,parseInt(n,10)||2));let order=[1,2];while(order.length<n){let sum=order.length*2+1;order=order.flatMap(v=>[v,sum-v])}return order},
 getBalancedGroupSizes(n,groupCount){
  const g=Math.max(1,Math.min(26,parseInt(groupCount,10)||1));
  const total=Math.max(0,parseInt(n,10)||0);
  const base=Math.floor(total/g), rem=total%g;
  return Array.from({length:g},(_,i)=>base+(i<rem?1:0));
 },
 distributeTeamsBalanced(teams,groupCount,options={}){
  const active=(teams||[]).filter(t=>t&&!t.playInEliminated);
  const g=Math.max(1,Math.min(26,parseInt(groupCount,10)||1));
  const sizes=this.getBalancedGroupSizes(active.length,g);
  const names=Array.from({length:g},(_,i)=>String.fromCharCode(65+i));
  const rng=typeof options.rng==='function'?options.rng:(max=>crypto.getRandomValues(new Uint32Array(1))[0]%max);
  const shuffle=arr=>{
   const copy=[...arr];
   for(let i=copy.length-1;i>0;i--){
    const j=rng(i+1);
    [copy[i],copy[j]]=[copy[j],copy[i]];
   }
   return copy;
  };
  const buckets=names.map((name,idx)=>({name,cap:sizes[idx],teams:[]}));
  const drawMode=options.drawMode==='seeded_smaller_groups'?'seeded_smaller_groups':'random';
  if(drawMode==='seeded_smaller_groups'){
   const seedIds=Array.isArray(options.seeds)&&options.seeds.length?options.seeds:null;
   let topSeeds=[], rest=[];
   if(seedIds){
    const seedSet=new Set(seedIds);
    topSeeds=seedIds.map(id=>active.find(t=>t.id===id)).filter(Boolean);
    rest=shuffle(active.filter(t=>!seedSet.has(t.id)));
   }else{
    topSeeds=active.slice(0,Math.min(g,active.length));
    rest=shuffle(active.slice(topSeeds.length));
   }
   const minCap=Math.min(...sizes);
   // Nguyên tắc 3: Xếp các đội hạt giống mạnh vào các bảng ít đội hơn trước
   const priorityOrder=[
    ...buckets.filter(b=>b.cap===minCap),
    ...buckets.filter(b=>b.cap>minCap)
   ];
   const ordered=[...topSeeds,...rest];
   let pass=0;
   let cursor=0;
   while(cursor<ordered.length){
    const rowOrder=(pass%2===0)?priorityOrder:[...priorityOrder].reverse();
    let placedInPass=false;
    for(const bucket of rowOrder){
     if(cursor>=ordered.length)break;
     if(bucket.teams.length<bucket.cap){
      bucket.teams.push(ordered[cursor++]);
      placedInPass=true;
     }
    }
    if(!placedInPass)break;
    pass++;
   }
  }else{
   // Nguyên tắc 1: Bốc thăm ngẫu nhiên công khai, rải đều số dư (chênh lệch tối đa 1 đội/bảng)
   const shuffled=shuffle(active);
   let cursor=0;
   for(const bucket of buckets){
    while(bucket.teams.length<bucket.cap&&cursor<shuffled.length){
     bucket.teams.push(shuffled[cursor++]);
    }
   }
  }
  const assignments=new Map();
  for(const b of buckets){
   for(const t of b.teams)assignments.set(t.id,b.name);
  }
  return {assignments,groups:buckets.map(b=>({name:b.name,size:b.teams.length,teams:b.teams})),sizes,drawMode};
 },
 createPlayInMatches(teams,targetCount,options={}){
  const active=(teams||[]).filter(t=>t&&!t.playInEliminated);
  const n=active.length;
  const target=parseInt(targetCount,10)||0;
  const matchCount=n-target;
  if(target<4||matchCount<=0||matchCount*2>n){
   throw Error('Số đội mục tiêu Play-in không hợp lệ (cần chọn mốc nhỏ hơn số đội hiện tại và tối đa nửa số đội thi đấu Sơ loại).');
  }
  const rng=typeof options.rng==='function'?options.rng:(max=>crypto.getRandomValues(new Uint32Array(1))[0]%max);
  const shuffle=arr=>{
   const copy=[...arr];
   for(let i=copy.length-1;i>0;i--){
    const j=rng(i+1);
    [copy[i],copy[j]]=[copy[j],copy[i]];
   }
   return copy;
  };
  const mode=options.mode==='random'?'random':'lowest_seeds';
  let playInTeams=[], byeTeams=[];
  if(mode==='random'){
   const shuffled=shuffle(active);
   playInTeams=shuffled.slice(0,matchCount*2);
   byeTeams=shuffled.slice(matchCount*2);
  }else{
   let ordered=active;
   if(Array.isArray(options.seeds)&&options.seeds.length){
    const idx=id=>{let i=options.seeds.indexOf(id);return i===-1?999999:i;};
    ordered=[...active].sort((a,b)=>idx(a.id)-idx(b.id));
   }
   byeTeams=ordered.slice(0,n-matchCount*2);
   playInTeams=ordered.slice(n-matchCount*2);
  }
  const matches=[];
  for(let i=0;i<matchCount;i++){
   const a=mode==='random'?playInTeams[i*2]:playInTeams[i];
   const b=mode==='random'?playInTeams[i*2+1]:playInTeams[playInTeams.length-1-i];
   matches.push({
    id:crypto.randomUUID(),
    a:a.id,
    b:b.id,
    group:'PI',
    round:1,
    stage:'playin',
    score:null,
    playInTarget:target
   });
  }
  return {matches,byeTeams,playInTeams,targetCount:target,matchCount,mode};
 },
 formatSizePattern(sizes){
  if(!Array.isArray(sizes)||!sizes.length)return '';
  if(sizes.length<=8)return sizes.join('-');
  const maxS=Math.max(...sizes), minS=Math.min(...sizes);
  if(maxS===minS)return `${sizes.length}×${maxS} đội`;
  const hi=sizes.filter(s=>s===maxS).length, lo=sizes.length-hi;
  return `${hi}×${maxS} + ${lo}×${minS} đội`;
 },
 getRecommendedGroupPlans(n){
  const total=Math.max(0,parseInt(n,10)||0);
  const rankVn=r=>r===1?'Nhất':r===2?'Nhì':r===3?'Ba':r===4?'Tư':('Hạng '+r);
  const mkPlan=(id,groupCount,slots,strategy,summary,note='',recommended=false)=>{
   const sizes=this.getBalancedGroupSizes(total,groupCount);
   const sizePattern=this.formatSizePattern(sizes);
   const baseAdv=Math.floor(slots/groupCount);
   const wildcardCount=slots-baseAdv*groupCount;
   const wildcardRank=wildcardCount>0?baseAdv+1:null;
   const groupMatches1Leg=sizes.reduce((s,k)=>s+(k*(k-1))/2,0);
   const qualifyDesc=wildcardCount>0
    ? `${baseAdv>=1?Array.from({length:baseAdv},(_,i)=>`${groupCount} ${rankVn(i+1)}`).join(' + ')+' + ':''}${wildcardCount} ${rankVn(wildcardRank)} tốt nhất`
    : (baseAdv===1?`${groupCount} Nhất bảng`:`${Array.from({length:baseAdv},(_,i)=>`${groupCount} ${rankVn(i+1)}`).join(' + ')}`);
   return {
    id,
    groupCount,
    slots,
    strategy,
    sizes,
    sizePattern,
    minGroupSize:sizes.length?Math.min(...sizes):0,
    maxGroupSize:sizes.length?Math.max(...sizes):0,
    baseAdv,
    wildcardCount,
    wildcardRank,
    groupMatches1Leg,
    qualifyDesc,
    summary:summary||`${groupCount} bảng (${sizePattern}) → Lấy ${qualifyDesc}`,
    note,
    recommended
   };
  };

  let semi=[], qf=[], r16=[], r32=[];
  let qfNote='', r16Note='', r32Note='';
  const pat=g=>this.formatSizePattern(this.getBalancedGroupSizes(total,g));

  if(total>=4&&total<=5){
   semi.push(mkPlan('s_2g_4',2,4,'half',`2 bảng (${pat(2)}) → Lấy 2 Nhất + 2 Nhì`,'Bán kết 4 đội',true));
   qfNote='Quá ít đội để thi đấu Tứ kết.';
   r16Note='Không khuyến khích (số đội quá ít để thi đấu vòng 1/8).';
  }else if(total>=6&&total<=8){
   semi.push(mkPlan('s_2g_4',2,4,'half',`2 bảng (${pat(2)}) → Lấy 2 Nhất + 2 Nhì`,'3–4 đội/bảng, không vé vớt',true));
   qfNote='Chưa đủ 9 đội để vào Tứ kết.';
   r16Note='Không khuyến khích (số đội quá ít để thi đấu vòng 1/8).';
  }else if(total>=9&&total<=11){
   qf.push(mkPlan('qf_3g_8',3,8,'wildcard',`3 bảng (${pat(3)}) → Lấy 3 Nhất + 3 Nhì + 2 Ba tốt nhất`,'3–4 đội/bảng, lọc 2 vé vớt hạng Ba',true));
   qf.push(mkPlan('qf_2g_8',2,8,'half',`2 bảng (${pat(2)}) → Lấy 4 đội đầu mỗi bảng`,'Không vé vớt, nhiều trận vòng bảng hơn',false));
   r16Note='Không khuyến khích (số đội quá ít để thi đấu vòng 1/8)';
  }else if(total>=12&&total<=15){
   qf.push(mkPlan('qf_4g_8',4,8,'half',`4 bảng (${pat(4)}) → Lấy 4 Nhất + 4 Nhì (Chuẩn nhất)`,'3–4 đội/bảng, cân bằng không vé vớt',true));
   r16Note='Không khuyến khích (vòng bảng gần như không loại ai)';
  }else if(total>=16&&total<=19){
   qf.push(mkPlan('qf_4g_8',4,8,'half',`4 bảng (${pat(4)}) → Lấy 4 Nhất + 4 Nhì`,'4–5 đội/bảng, không vé vớt',true));
   qf.push(mkPlan('qf_5g_8',5,8,'wildcard',`5 bảng (${pat(5)}) → Lấy 5 Nhất + 3 Nhì tốt nhất`,'3–4 đội/bảng, ít trận hơn',false));
   if(total>=18){
    r16.push(mkPlan('r16_6g_16',6,16,'wildcard',`6 bảng (${pat(6)}) → Lấy 6 Nhất + 6 Nhì + 4 Ba tốt nhất`,'3–4 đội/bảng vào Vòng 1/8',true));
   }else{
    r16Note='Chỉ khuyến khích Vòng 1/8 từ 18 đội trở lên.';
   }
  }else if(total>=20&&total<=23){
   qf.push(mkPlan('qf_5g_8',5,8,'wildcard',`5 bảng (${pat(5)}) → Lấy 5 Nhất + 3 Nhì tốt nhất`,'4–5 đội/bảng',true));
   qf.push(mkPlan('qf_6g_8',6,8,'wildcard',`6 bảng (${pat(6)}) → Lấy 6 Nhất + 2 Nhì tốt nhất`,'3–4 đội/bảng, gọn trận hơn',false));
   r16.push(mkPlan('r16_6g_16',6,16,'wildcard',`6 bảng (${pat(6)}) → Lấy 6 Nhất + 6 Nhì + 4 Ba tốt nhất`,'3–4 đội/bảng vào Vòng 1/8',true));
   if(total>=21){
    r16.push(mkPlan('r16_7g_16',7,16,'wildcard',`7 bảng (${pat(7)}) → Lấy 7 Nhất + 7 Nhì + 2 Ba tốt nhất`,'3–4 đội/bảng, ít vé vớt hơn',false));
   }
  }else if(total>=24&&total<=27){
   qf.push(mkPlan('qf_6g_8',6,8,'wildcard',`6 bảng (${pat(6)}) → Lấy 6 Nhất + 2 Nhì tốt nhất`,'4–5 đội/bảng',true));
   qf.push(mkPlan('qf_8g_8',8,8,'equal',`8 bảng (${pat(8)}) → Lấy 8 Nhất bảng`,'1 đội/bảng, không so chỉ số phụ',false));
   r16.push(mkPlan('r16_8g_16',8,16,'half',`8 bảng (${pat(8)}) → Lấy 8 Nhất + 8 Nhì`,'3–4 đội/bảng, cân bằng nhất',true));
  }else if(total>=28&&total<=32){
   qf.push(mkPlan('qf_8g_8',8,8,'equal',`8 bảng (${pat(8)}) → Lấy 8 Nhất bảng`,'3–4 đội/bảng, không vé vớt',true));
   r16.push(mkPlan('r16_8g_16',8,16,'half',`8 bảng (${pat(8)}) → Lấy 8 Nhất + 8 Nhì`,'3–4 đội/bảng, cân bằng nhất',true));
  }else if(total>=33&&total<=40){
   qf.push(mkPlan('qf_8g_8',8,8,'equal',`8 bảng (${pat(8)}) → Lấy 8 Nhất bảng`,'4–5 đội/bảng, 1 đội/bảng vào Tứ kết',true));
   r16.push(mkPlan('r16_8g_16',8,16,'half',`8 bảng (${pat(8)}) → Lấy 8 Nhất + 8 Nhì`,'4–5 đội/bảng, không vé vớt',true));
   if(total>=36){
    r16.push(mkPlan('r16_12g_16',12,16,'wildcard',`12 bảng (${pat(12)}) → Lấy 12 Nhất + 4 Nhì tốt nhất`,'3–4 đội/bảng, vòng bảng gọn hơn',false));
   }
  }else if(total>=41&&total<=47){
   r16.push(mkPlan('r16_10g_16',10,16,'wildcard',`10 bảng (${pat(10)}) → Lấy 10 Nhất + 6 Nhì tốt nhất`,'4–5 đội/bảng vào Vòng 1/8',true));
   r16.push(mkPlan('r16_12g_16',12,16,'wildcard',`12 bảng (${pat(12)}) → Lấy 12 Nhất + 4 Nhì tốt nhất`,'3–4 đội/bảng, gọn trận hơn',false));
   r32.push(mkPlan('r32_12g_32',12,32,'wildcard',`12 bảng (${pat(12)}) → Lấy 12 Nhất + 12 Nhì + 8 Ba tốt nhất`,'3–4 đội/bảng vào Vòng 1/16',true));
  }else if(total>=48&&total<=64){
   r16.push(mkPlan('r16_16g_16',16,16,'equal',`16 bảng (${pat(16)}) → Lấy 16 Nhất bảng`,'3–4 đội/bảng, 1 đội/bảng sạch sẽ',true));
   r32.push(mkPlan('r32_16g_32',16,32,'half',`16 bảng (${pat(16)}) → Lấy 16 Nhất + 16 Nhì`,'3–4 đội/bảng, cân bằng nhất cho Vòng 1/16',true));
  }else if(total>=65&&total<=80){
   r16.push(mkPlan('r16_16g_16',16,16,'equal',`16 bảng (${pat(16)}) → Lấy 16 Nhất bảng`,'4–5 đội/bảng, lấy 1 đội đầu bảng',true));
   r32.push(mkPlan('r32_16g_32',16,32,'half',`16 bảng (${pat(16)}) → Lấy 16 Nhất + 16 Nhì`,'4–5 đội/bảng, không vé vớt',true));
   r32.push(mkPlan('r32_20g_32',20,32,'wildcard',`20 bảng (${pat(20)}) → Lấy 20 Nhất + 12 Nhì tốt nhất`,'3–4 đội/bảng, vòng bảng gọn hơn',false));
  }else if(total>=81){
   // Giữ quy mô chuẩn 3–5 đội/bảng với tối đa 26 bảng (A–Z) vào Vòng 1/16 (32 đội)
   if(total===100){
    r32.push(mkPlan('r32_25g_32',25,32,'wildcard',`25 bảng (${pat(25)}) → Lấy 25 Nhất + 7 Nhì tốt nhất`,'Chia đều tuyệt đối 4 đội/bảng',true));
    r32.push(mkPlan('r32_20g_32',20,32,'wildcard',`20 bảng (${pat(20)}) → Lấy 20 Nhất + 12 Nhì tốt nhất`,'Chia đều tuyệt đối 5 đội/bảng',false));
   }else if(total>=96&&total<=100){
    r32.push(mkPlan('r32_24g_32',24,32,'wildcard',`24 bảng (${pat(24)}) → Lấy 24 Nhất + 8 Nhì tốt nhất`,'4–5 đội/bảng vào Vòng 1/16',true));
    r32.push(mkPlan('r32_20g_32',20,32,'wildcard',`20 bảng (${pat(20)}) → Lấy 20 Nhất + 12 Nhì tốt nhất`,'4–5 đội/bảng, nhiều suất Nhì hơn',false));
   }else if(total<=95){
    r32.push(mkPlan('r32_20g_32',20,32,'wildcard',`20 bảng (${pat(20)}) → Lấy 20 Nhất + 12 Nhì tốt nhất`,'4–5 đội/bảng vào Vòng 1/16',true));
    if(total>=84){
     r32.push(mkPlan('r32_24g_32',24,32,'wildcard',`24 bảng (${pat(24)}) → Lấy 24 Nhất + 8 Nhì tốt nhất`,'3–4 đội/bảng, gọn trận hơn',false));
    }
   }else{
    r32.push(mkPlan('r32_26g_32',26,32,'wildcard',`26 bảng (${pat(26)}) → Lấy 26 Nhất + 6 Nhì tốt nhất`,'Tối đa 26 bảng (A–Z) vào Vòng 1/16',true));
   }
  }

  // Mô hình 4 (Play-in): chỉ gợi ý 1 mốc gần nhất khi số đội chưa tròn mốc và chỉ cần 1–4 trận Sơ loại
  const cleanMilestones=new Set([12,16,20,24,32,48,64,80,96,100]);
  const milestones=[12,16,20,24,32,48,64,80,96];
  const postMilestoneConfigs={
   12:[{groupCount:4,slots:8,label:'4 bảng 3 đội (Tứ kết)'}],
   16:[{groupCount:4,slots:8,label:'4 bảng 4 đội (Tứ kết)'}],
   20:[{groupCount:5,slots:8,label:'5 bảng 4 đội (Tứ kết)'}],
   24:[
    {groupCount:6,slots:8,label:'6 bảng 4 đội (Tứ kết)'},
    {groupCount:8,slots:8,label:'8 bảng 3 đội (Tứ kết)'},
    {groupCount:8,slots:16,label:'8 bảng 3 đội (Vòng 1/8)'}
   ],
   32:[
    {groupCount:8,slots:8,label:'8 bảng 4 đội (Tứ kết)'},
    {groupCount:8,slots:16,label:'8 bảng 4 đội (Vòng 1/8)'}
   ],
   48:[
    {groupCount:16,slots:16,label:'16 bảng 3 đội (Vòng 1/8)'},
    {groupCount:16,slots:32,label:'16 bảng 3 đội (Vòng 1/16)'}
   ],
   64:[
    {groupCount:16,slots:16,label:'16 bảng 4 đội (Vòng 1/8)'},
    {groupCount:16,slots:32,label:'16 bảng 4 đội (Vòng 1/16)'}
   ],
   80:[
    {groupCount:16,slots:32,label:'16 bảng 5 đội (Vòng 1/16)'},
    {groupCount:20,slots:32,label:'20 bảng 4 đội (Vòng 1/16)'}
   ],
   96:[{groupCount:24,slots:32,label:'24 bảng 4 đội (Vòng 1/16)'}]
  };
  const playInPlans=[];
  if(!cleanMilestones.has(total)){
   for(const m of milestones){
    const diff=total-m;
    if(diff>=1&&diff<=4&&diff<=Math.floor(total/2)){
     playInPlans.push({
      targetCount:m,
      matches:diff,
      participants:diff*2,
      eliminated:diff,
      byeTeams:total-diff*2,
      postOptions:postMilestoneConfigs[m]||[],
      summary:`${diff*2} đội đấu ${diff} trận Sơ loại → Còn ${m} đội chia bảng đều`
     });
    }
   }
   playInPlans.sort((a,b)=>a.matches-b.matches);
   if(playInPlans.length>1)playInPlans.length=1;
  }

  return {
   teamCount:total,
   semi,
   qf,
   r16,
   r32,
   qfNote,
   r16Note,
   r32Note,
   playInPlans
  };
 },
 wildcardStandings(d,rows,targetRank){
  const gs=this.groups(d);
  if(!gs.length)return [];
  const groupRowsMap={};
  for(const g of gs)groupRowsMap[g]=rows.filter(t=>t.group===g);
  const sizes=gs.map(g=>groupRowsMap[g].length).filter(len=>len>0);
  if(!sizes.length)return [];
  const minSize=Math.min(...sizes);
  const maxSize=Math.max(...sizes);
  const needsNorm=maxSize>minSize;

  const pw=Number(d.ptsWin??2), pt=Number(d.ptsTie??1), pl=Number(d.ptsLoss??1);
  const candidates=[];

  for(const g of gs){
   const gRows=groupRowsMap[g];
   if(!gRows||gRows.length<targetRank)continue;
   const cand=gRows[targetRank-1];
   if(!cand)continue;

   const rawStats={
    played:cand.played||0,
    w:cand.w||0,
    l:cand.l||0,
    pts:cand.pts||0,
    pf:cand.pf||0,
    pa:cand.pa||0,
    diff:cand.diff||0,
    avgPf:cand.avgPf||0
   };

   if(needsNorm&&gRows.length>minSize){
    // Nguyên tắc 2: Bỏ kết quả trận gặp đội xếp cuối của bảng nhiều đội hơn để đưa về cùng số trận
    const dropCount=gRows.length-minSize;
    const dropped=gRows.slice(gRows.length-dropCount);
    const droppedIds=new Set(dropped.map(t=>t.id));
    let played=0,w=0,l=0,pts=0,pf=0,pa=0,forfeits=0,validMatchesForAvg=0,validPointsForAvg=0;
    const gMatches=(d.matches||[]).filter(m=>m.stage==='group'&&(m.score||m.forfeit)&&(m.a===cand.id||m.b===cand.id)&&!droppedIds.has(m.a)&&!droppedIds.has(m.b));
    for(const m of gMatches){
     const isA=m.a===cand.id;
     played++;
     if(m.forfeit==='a'){
      if(isA){l++;forfeits++;validMatchesForAvg++;}
      else{w++;pts+=pw;}
     }else if(m.forfeit==='b'){
      if(!isA){l++;forfeits++;validMatchesForAvg++;}
      else{w++;pts+=pw;}
     }else{
      const sA=Number(m.score[0])||0, sB=Number(m.score[1])||0;
      const my=isA?sA:sB, opp=isA?sB:sA;
      pf+=my; pa+=opp;
      if(my===opp){pts+=pt;}
      else if(my>opp){w++;pts+=pw;}
      else{l++;pts+=pl;}
      validMatchesForAvg++;
      validPointsForAvg+=my;
     }
    }
    const diff=pf-pa;
    const avgPf=validMatchesForAvg>0?(validPointsForAvg/validMatchesForAvg):0;
    const winRate=played>0?(w/played):0;
    candidates.push({
     ...cand,
     played,w,l,pts,pf,pa,diff,forfeits,validMatchesForAvg,validPointsForAvg,avgPf,winRate,
     normalized:true,
     droppedTeams:dropped.map(t=>t.name),
     droppedIds:[...droppedIds],
     groupSize:gRows.length,
     compareGroupSize:minSize,
     rawStats
    });
   }else{
    const played=cand.played||0;
    const winRate=played>0?((cand.w||0)/played):0;
    candidates.push({
     ...cand,
     winRate,
     normalized:false,
     droppedTeams:[],
     droppedIds:[],
     groupSize:gRows.length,
     compareGroupSize:minSize,
     rawStats
    });
   }
  }

  const is5x5=(d.sport==='basketball_5x5');
  const rankBy=d.rankBy||(is5x5?'custom_points':'match_wins');
  const tb1=d.tieBreak1||d.tieBreakers?.[0]||'h2h';
  const tb2=d.tieBreak2||d.tieBreakers?.[1]||(is5x5?'point_diff':'avg_points');
  const tb3=d.tieBreak3||d.tieBreakers?.[2]||(is5x5?'points_scored':'point_diff');
  const rules=[tb1,tb2,tb3].filter(r=>r&&r!=='none'&&r!=='h2h');

  return candidates.sort((a,b)=>{
   let primaryDiff=0;
   if(rankBy==='custom_points'){
    primaryDiff=(b.pts-a.pts)||(b.w-a.w);
   }else if(rankBy==='point_diff'){
    primaryDiff=b.diff-a.diff;
   }else if(rankBy==='points_scored'){
    primaryDiff=b.pf-a.pf;
   }else if(rankBy==='avg_points'){
    const diff=b.avgPf-a.avgPf;
    if(Math.abs(diff)>1e-6)primaryDiff=diff>0?1:-1;
   }else{
    const rateDiff=(b.winRate||0)-(a.winRate||0);
    if(Math.abs(rateDiff)>1e-6)primaryDiff=rateDiff>0?1:-1;
    else primaryDiff=(b.w-a.w)||(b.pts-a.pts);
   }
   if(primaryDiff!==0)return primaryDiff;
   for(const rule of rules){
    const res=this.evalTieBreak(d,a,b,rule);
    if(res!==0)return res;
   }
   // Tie-breakers bổ sung cho vé vớt nếu vẫn bằng nhau: hiệu số điểm → tổng điểm ghi → trung bình điểm
   if(b.diff!==a.diff)return b.diff-a.diff;
   if(b.pf!==a.pf)return b.pf-a.pf;
   if(Math.abs((b.avgPf||0)-(a.avgPf||0))>1e-6)return b.avgPf>a.avgPf?1:-1;
   if(d.seeds&&d.seeds.length){
    const sA=d.seeds.indexOf(a.id), sB=d.seeds.indexOf(b.id);
    if(sA!==-1&&sB!==-1&&sA!==sB)return sA-sB;
    if(sA!==-1&&sB===-1)return -1;
    if(sB!==-1&&sA===-1)return 1;
   }
   return (a.name||'').localeCompare(b.name||'','vi');
  });
 },
 solveOppositeHalfBracket(items,slots){
  const n=Math.min(items.length,slots);
  if(n<2)return [];
  const half=Math.floor(n/2);
  const mCount=Math.floor(n/2);
  const rank1Count=items.filter(x=>(x._groupRank||1)===1).length;
  const order=this.seedOrder(n);
  // Seeded initial placement: bracket position i holds seed order[i]-1
  const arr=Array(n);
  for(let i=0;i<n;i++){
   arr[i]=items[order[i]-1]||items[i];
  }
  const targetSeedAt=order.map(v=>v-1);

  const scoreLayout=layout=>{
   let cost=0;
   for(let i=0;i<n;i++){
    const gi=layout[i]?.group;
    if(gi){
     for(let j=i+1;j<n;j++){
      if(layout[j]?.group===gi){
       // Cùng trận vòng 1 (cấm tuyệt đối)
       if(Math.floor(i/2)===Math.floor(j/2))cost+=1000000;
       // Gặp nhau ở vòng 2 (với nhánh 16+ đội)
       else if(n>=16&&Math.floor(i/4)===Math.floor(j/4))cost+=50000;
       // Gặp nhau ở vòng 3 / Tứ kết (với nhánh 32 đội)
       else if(n>=32&&Math.floor(i/8)===Math.floor(j/8))cost+=10000;
       // Cùng nửa nhánh (chỉ chấp nhận nếu cùng bảng có >=3 đội vào vòng trong)
       else if(Math.floor(i/half)===Math.floor(j/half))cost+=2000;
      }
     }
    }
    const seedIdx=layout[i]?._seedIdx??i;
    cost+=Math.abs(seedIdx-targetSeedAt[i])*0.25;
   }
   // Ưu tiên 2 hạt giống cao nhất nằm ở 2 nhánh đối diện
   const p0=layout.findIndex(x=>(x?._seedIdx)===0);
   const p1=layout.findIndex(x=>(x?._seedIdx)===1);
   if(p0>=0&&p1>=0&&Math.floor(p0/half)===Math.floor(p1/half))cost+=150;
   // Tránh 2 đội Nhất bảng đụng nhau ngay vòng 1 khi số đội Nhất <= số trận
   for(let m=0;m<mCount;m++){
    const a=layout[m*2], b=layout[m*2+1];
    if(rank1Count<=mCount&&(a?._groupRank||1)===1&&(b?._groupRank||1)===1)cost+=600;
    if(a?._isWildcard&&b?._isWildcard)cost+=120;
   }
   return cost;
  };

  let curCost=scoreLayout(arr);
  for(let iter=0;iter<40;iter++){
   let bestI=-1, bestJ=-1, bestCost=curCost;
   for(let i=0;i<n;i++){
    for(let j=i+1;j<n;j++){
     [arr[i],arr[j]]=[arr[j],arr[i]];
     const c=scoreLayout(arr);
     if(c<bestCost-1e-9){bestCost=c;bestI=i;bestJ=j;}
     [arr[i],arr[j]]=[arr[j],arr[i]];
    }
   }
   if(bestI>=0){
    [arr[bestI],arr[bestJ]]=[arr[bestJ],arr[bestI]];
    curCost=bestCost;
   }else break;
  }

  const pairs=[];
  for(let m=0;m<mCount;m++){
   let a=arr[m*2], b=arr[m*2+1];
   if((a?._seedIdx??0)>(b?._seedIdx??0))[a,b]=[b,a];
   pairs.push([a,b]);
  }
  return pairs;
 },
 pairings(d,rows){
  const gs=this.groups(d), by=(g,r)=>rows.filter(t=>t.group===g)[r-1];
  let picked=[], pairs=[], wildcards=[], wildcardTable=[], wildcardRank=null, wildcardNormalized=false;
  if(d.mode==='overall'){
   if(d.sport === 'basketball_5x5'){
     const cats = this.crossGroupStandings(d);
     picked = cats.length ? cats.flatMap(c=>c.teams).slice(0, d.slots) : rows.slice(0, d.slots);
   } else {
     picked=rows.slice(0,d.slots);
   }
   const order=this.seedOrder(d.slots);for(let i=0;i<order.length;i+=2)pairs.push([picked[order[i]-1],picked[order[i+1]-1]]);
  }else if(gs.length>0&&d.slots%gs.length===0){
   const q=d.slots/gs.length;
   if(!Number.isInteger(q)||gs.some(g=>rows.filter(t=>t.group===g).length<q))throw Error('Số suất phải chia đều cho các bảng và mỗi bảng phải đủ đội.');
   for(let r=1;r<=q;r++)for(let g of gs)picked.push(by(g,r));
   const scheme=d.koPairingScheme||'cross_ad_cb';
   const customPairs=d.koCustomPairs||null;
   const placeholders=this.getPlaceholderPairings(gs,d.slots,scheme,customPairs);
   if(placeholders&&placeholders.length===Math.floor(d.slots/2)){
    for(let p of placeholders){
     const teamA=by(p.a.group,p.a.rank);
     const teamB=by(p.b.group,p.b.rank);
     if(teamA&&teamB)pairs.push([teamA,teamB]);
    }
   }
   if(!pairs.length){
    if(gs.length===2&&d.slots===8){let [a,b]=gs;pairs=[[by(a,1),by(b,4)],[by(b,2),by(a,3)],[by(b,1),by(a,4)],[by(a,2),by(b,3)]]}
    else if(gs.length===4&&d.slots===8){let [a,b,c,e]=gs;pairs=[[by(a,1),by(e,2)],[by(c,1),by(b,2)],[by(b,1),by(c,2)],[by(e,1),by(a,2)]]}
    else if(gs.length===2&&d.slots===6){let [a,b]=gs;pairs=[[by(a,1),by(b,3)],[by(b,1),by(a,3)],[by(a,2),by(b,2)]]}
    else if(gs.length===2&&d.slots===4){let [a,b]=gs;pairs=[[by(a,1),by(b,2)],[by(b,1),by(a,2)]]}
    else if(gs.length===4&&d.slots===4){let [a,b,c,e]=gs;pairs=[[by(a,1),by(e,1)],[by(b,1),by(c,1)]]}
    else if(gs.length===2&&d.slots===2){let [a,b]=gs;pairs=[[by(a,1),by(b,1)]]}
    else{const order=this.seedOrder(d.slots);for(let i=0;i<order.length;i+=2)pairs.push([picked[order[i]-1],picked[order[i+1]-1]])}
   }
  }else if(gs.length>0){
   // Mô hình 3: Số bảng lẻ / không chia hết cho số suất → Lọc "Vé vớt" (Wildcard) + Nguyên tắc 2 & 4
   const baseAdv=Math.floor(d.slots/gs.length);
   const wcCount=d.slots-baseAdv*gs.length;
   if(rows.length<d.slots)throw Error(`Cần ít nhất ${d.slots} đội để lập nhánh ${d.slots} suất vòng trong.`);
   if(baseAdv>=1&&gs.some(g=>rows.filter(t=>t.group===g).length<baseAdv)){
    throw Error(`Mỗi bảng cần ít nhất ${baseAdv} đội để lấy ${baseAdv} suất đi tiếp trực tiếp.`);
   }
   wildcardRank=baseAdv+1;
   wildcardTable=this.wildcardStandings(d,rows,wildcardRank);
   wildcardNormalized=wildcardTable.some(w=>w.normalized);
   if(wildcardTable.length<wcCount){
    throw Error(`Không đủ đội xếp hạng ${wildcardRank} ở các bảng để chọn ${wcCount} suất vé vớt.`);
   }
   wildcards=wildcardTable.slice(0,wcCount);
   const wcIds=new Set(wildcards.map(w=>w.id));

   const direct=[];
   for(let r=1;r<=baseAdv;r++){
    const tier=gs.map(g=>by(g,r)).filter(Boolean);
    // Xếp hạt giống giữa các đội cùng hạng bảng theo thành tích
    tier.sort((a,b)=>{
     const iA=rows.findIndex(x=>x.id===a.id), iB=rows.findIndex(x=>x.id===b.id);
     return iA-iB;
    });
    for(const t of tier)direct.push(t);
   }
   picked=[...direct,...wildcards];

   const scheme=d.koPairingScheme||'wildcard_auto';
   const customPairs=d.koCustomPairs||null;
   if(scheme==='custom'&&Array.isArray(customPairs)&&customPairs.length===Math.floor(d.slots/2)){
    const resolveCustom=slot=>{
     if(slot?.isWildcard||slot?.wildcardIdx){
      return wildcards[(parseInt(slot.wildcardIdx,10)||1)-1]||null;
     }
     return by(slot?.group,parseInt(slot?.rank,10)||1)||null;
    };
    const customResolved=[];
    let valid=true;
    for(const cp of customPairs){
     const ta=resolveCustom(cp.a), tb=resolveCustom(cp.b);
     if(!ta||!tb){valid=false;break;}
     customResolved.push([ta,tb]);
    }
    if(valid)pairs=customResolved;
   }
   if(!pairs.length){
    const tagged=picked.map((t,idx)=>{
     const grpRank=rows.filter(r=>r.group===t.group).findIndex(r=>r.id===t.id)+1;
     return {...t,_seedIdx:idx,_groupRank:grpRank,_isWildcard:wcIds.has(t.id)};
    });
    const solved=this.solveOppositeHalfBracket(tagged,d.slots);
    const pickedById=new Map(picked.map(t=>[t.id,t]));
    pairs=solved.map(([a,b])=>[pickedById.get(a.id)||a,pickedById.get(b.id)||b]);
   }
  }else{
   throw Error('Chưa có bảng đấu hợp lệ để xếp cặp vòng trong.');
  }
  let original=pairs.map(p=>[...p]),changed=false;
  // Only reseat lower seeds in an eight-team seeded quarterfinal.
  if(d.mode==='overall'&&d.slots===8&&gs.length>1&&pairs.some(([a,b])=>a.group===b.group)){
   let low=pairs.map(p=>p[1]),best=null;
   const visit=(perm,rest)=>{if(rest.length){rest.forEach((t,i)=>visit([...perm,t],rest.filter((_,j)=>j!==i)));return}
   if(perm.some((t,i)=>t.group===pairs[i][0].group))return;
   let moves=perm.reduce((n,t,i)=>n+(t.id!==low[i].id),0),weight=perm.reduce((n,t,i)=>n+(t.id!==low[i].id?rows.findIndex(r=>r.id===t.id)+1:0),0);
   if(!best||moves<best.moves||moves===best.moves&&weight>best.weight)best={perm,moves,weight};};visit([],low);
   if(best){pairs=pairs.map((p,i)=>[p[0],best.perm[i]]);changed=best.moves>0}
  }
  return {
   pairs,
   original,
   picked,
   changed,
   excluded:rows.filter(t=>!picked.some(p=>p.id===t.id)),
   conflicts:gs.length>1?pairs.filter(([a,b])=>a.group&&b.group&&a.group===b.group):[],
   wildcards,
   wildcardTable,
   wildcardRank,
   wildcardNormalized
  };
 },
 getPairingSchemeList(groups,slots=8){
  const gs=(groups&&groups.length)?groups:['A','B'];
  const rankVn=r=>r===1?'Nhất':r===2?'Nhì':r===3?'Ba':r===4?'Tư':('Hạng '+r);
  if(gs.length===4&&slots===8){
   return [
    {id:'cross_ad_cb',name:'Chéo xa A-D & C-B (1A-2D, 1C-2B, 1B-2C, 1D-2A) — Chuẩn FIBA',desc:'Tránh các đội cùng bảng tái đấu ở Bán kết (chỉ gặp lại sớm nhất ở Chung kết).'},
    {id:'cross_ab_cd',name:'Chéo kề A-B & C-D (1A-2B, 1C-2D, 1B-2A, 1D-2C)',desc:'Các bảng kề nhau đấu chéo trực tiếp, tách 2 nhánh đối diện.'},
    {id:'cross_ac_bd',name:'Chéo so le A-C & B-D (1A-2C, 1B-2D, 1C-2A, 1D-2B)',desc:'Xếp chéo cách bảng, tách 2 nhánh đối diện.'},
    {id:'custom',name:'Tùy chỉnh thủ công từng cặp đấu...',desc:'Tự chọn thứ hạng và bảng cho từng trận.'}
   ];
  }
  if(gs.length===8&&slots===16){
   return [
    {id:'cross_adj_opp',name:'Chéo kề tách 2 nhánh (1A-2B, 1C-2D, 1E-2F, 1G-2H | 1B-2A, 1D-2C, 1F-2E, 1H-2G) — Chuẩn FIFA/FIBA',desc:'Tất cả 8 bảng đều có đội Nhất và Nhì ở 2 nhánh đối diện (chỉ tái đấu ở Chung kết).'},
    {id:'cross_far_opp',name:'Chéo xa tách 2 nhánh (1A-2H, 1C-2F, 1E-2D, 1G-2B | 1H-2A, 1F-2C, 1D-2E, 1B-2G)',desc:'Đấu chéo bảng đầu gặp bảng cuối, tách 2 nhánh đối diện tuyệt đối.'},
    {id:'custom',name:'Tùy chỉnh thủ công từng cặp đấu...',desc:'Tự chọn thứ hạng và bảng cho từng trận.'}
   ];
  }
  if(gs.length===8&&slots===8){
   return [
    {id:'cross_fiba',name:'Chéo xa hạt giống (1A-1H, 1D-1E, 1B-1G, 1C-1F) — Chuẩn FIBA',desc:'8 đội Nhất bảng vào thẳng Tứ kết, không phải so sánh chỉ số phụ giữa các bảng.'},
    {id:'cross_adj',name:'Chéo kề (1A-1B, 1C-1D, 1E-1F, 1G-1H)',desc:'Các đội Nhất bảng kề nhau gặp nhau ở Tứ kết.'},
    {id:'custom',name:'Tùy chỉnh thủ công từng cặp đấu...',desc:'Tự chọn bảng cho từng trận.'}
   ];
  }
  if(gs.length===16&&slots===32){
   return [
    {id:'cross_adj_opp',name:'Chéo kề tách 2 nhánh 16 bảng (1A-2B… | 1B-2A…) — Chuẩn FIFA/FIBA',desc:'Tất cả 16 bảng đều có đội Nhất và Nhì ở 2 nhánh đối diện (chỉ tái đấu ở Chung kết).'},
    {id:'custom',name:'Tùy chỉnh thủ công từng cặp đấu...',desc:'Tự chọn thứ hạng và bảng cho từng trận.'}
   ];
  }
  if(gs.length===16&&slots===16){
   return [
    {id:'cross_fiba',name:'Chéo xa hạt giống 16 đội Nhất bảng — Chuẩn FIBA',desc:'16 đội Nhất bảng vào thẳng Vòng 1/8, không cần xét vé vớt.'},
    {id:'custom',name:'Tùy chỉnh thủ công từng cặp đấu...',desc:'Tự chọn bảng cho từng trận.'}
   ];
  }
  if(gs.length===4&&slots===4){
   return [
    {id:'cross_ad_bc',name:'Nhất A gặp Nhất D · Nhất B gặp Nhất C (Chuẩn FIBA)',desc:'Phân nhánh Bán kết cho 4 đội nhất bảng.'},
    {id:'cross_ab_cd',name:'Nhất A gặp Nhất B · Nhất C gặp Nhất D',desc:'Hai bảng kề nhau gặp nhau ở Bán kết.'},
    {id:'cross_ac_bd',name:'Nhất A gặp Nhất C · Nhất B gặp Nhất D',desc:'Hai bảng so le gặp nhau ở Bán kết.'},
    {id:'custom',name:'Tùy chỉnh thủ công từng cặp đấu...',desc:'Tự chọn thứ hạng và bảng cho từng trận.'}
   ];
  }
  if(gs.length===2&&slots===8){
   return [
    {id:'cross_14_23',name:'1A-4B, 2B-3A, 1B-4A, 2A-3B (Chuẩn FIBA)',desc:'Xếp chéo hạt giống 2 bảng.'},
    {id:'cross_14_32',name:'1A-4B, 3A-2B, 1B-4A, 3B-2A',desc:'Đổi cặp nhánh trong.'},
    {id:'custom',name:'Tùy chỉnh thủ công từng cặp đấu...',desc:'Tự chọn thứ hạng và bảng cho từng trận.'}
   ];
  }
  if(gs.length===2&&slots===4){
   return [
    {id:'cross_ab',name:'Nhất A gặp Nhì B · Nhất B gặp Nhì A (Chuẩn)',desc:'Đấu chéo 2 bảng vào Bán kết, chỉ tái đấu ở Chung kết.'},
    {id:'custom',name:'Tùy chỉnh thủ công từng cặp đấu...',desc:'Tự chọn thứ hạng và bảng cho từng trận.'}
   ];
  }
  if(slots%gs.length!==0){
   const baseAdv=Math.floor(slots/gs.length);
   const wcCount=slots-baseAdv*gs.length;
   const wcRank=baseAdv+1;
   return [
    {id:'wildcard_auto',name:`Tự động lọc ${wcCount} suất Vé vớt (${rankVn(wcRank)} tốt nhất) & tách 2 nhánh đối diện`,desc:`Tránh gặp lại cùng bảng ở vòng 1 và bố trí các đội cùng bảng ở 2 nhánh đối diện (chỉ tái đấu sớm nhất ở Bán kết hoặc Chung kết).`},
    {id:'custom',name:'Tùy chỉnh thủ công từng cặp đấu...',desc:'Tự chọn thứ hạng và bảng cho từng trận.'}
   ];
  }
  return [
   {id:'default',name:'Tự động theo thứ hạng hạt giống & tách nhánh đối diện',desc:'Hạt giống cao nhất gặp hạt giống thấp nhất, hạn chế tái đấu cùng bảng sớm.'},
   {id:'custom',name:'Tùy chỉnh thủ công từng cặp đấu...',desc:'Tự chọn thứ hạng và bảng cho từng trận.'}
  ];
 },
 getPlaceholderPairings(groups,slots=8,scheme='cross_ad_cb',customPairs=null){
  const gs=(groups&&groups.length)?groups:['A','B'];
  const rankSuffix=r=>r===1?'1st':r===2?'2nd':r===3?'3rd':(r+'th');
  const rankVn=r=>r===1?'Nhất':r===2?'Nhì':r===3?'Ba':r===4?'Tư':('Hạng '+r);
  const mkSlot=(g,r)=>({
   group:g,
   rank:r,
   labelEn:`${rankSuffix(r)} in Group ${g}`,
   labelVn:`${rankVn(r)} Bảng ${g}`
  });
  const mkWildcard=(r,idx)=>({
   group:'',
   rank:r,
   isWildcard:true,
   wildcardIdx:idx,
   labelEn:`Wildcard #${idx} (Best ${rankSuffix(r)})`,
   labelVn:`Vé vớt #${idx} (${rankVn(r)} tốt nhất)`
  });

  if(scheme==='custom'&&Array.isArray(customPairs)&&customPairs.length>0){
   return customPairs.map((p,idx)=>({
    matchIdx:idx+1,
    a:p.a?.isWildcard?mkWildcard(parseInt(p.a?.rank,10)||2,parseInt(p.a?.wildcardIdx,10)||1):mkSlot(p.a?.group||gs[0],parseInt(p.a?.rank,10)||1),
    b:p.b?.isWildcard?mkWildcard(parseInt(p.b?.rank,10)||2,parseInt(p.b?.wildcardIdx,10)||1):mkSlot(p.b?.group||gs[1]||gs[0],parseInt(p.b?.rank,10)||2)
   }));
  }

  if(gs.length===2&&slots===8){
   let [a,b]=gs;
   if(scheme==='cross_14_32'){
    return [
     {matchIdx:1,a:mkSlot(a,1),b:mkSlot(b,4)},
     {matchIdx:2,a:mkSlot(a,3),b:mkSlot(b,2)},
     {matchIdx:3,a:mkSlot(b,1),b:mkSlot(a,4)},
     {matchIdx:4,a:mkSlot(b,3),b:mkSlot(a,2)}
    ];
   }
   return [
    {matchIdx:1,a:mkSlot(a,1),b:mkSlot(b,4)},
    {matchIdx:2,a:mkSlot(b,2),b:mkSlot(a,3)},
    {matchIdx:3,a:mkSlot(b,1),b:mkSlot(a,4)},
    {matchIdx:4,a:mkSlot(a,2),b:mkSlot(b,3)}
   ];
  }
  if(gs.length===4&&slots===8){
   let [a,b,c,e]=gs;
   if(scheme==='cross_ab_cd'){
    return [
     {matchIdx:1,a:mkSlot(a,1),b:mkSlot(b,2)},
     {matchIdx:2,a:mkSlot(c,1),b:mkSlot(e,2)},
     {matchIdx:3,a:mkSlot(b,1),b:mkSlot(a,2)},
     {matchIdx:4,a:mkSlot(e,1),b:mkSlot(c,2)}
    ];
   }
   if(scheme==='cross_ac_bd'){
    return [
     {matchIdx:1,a:mkSlot(a,1),b:mkSlot(c,2)},
     {matchIdx:2,a:mkSlot(b,1),b:mkSlot(e,2)},
     {matchIdx:3,a:mkSlot(c,1),b:mkSlot(a,2)},
     {matchIdx:4,a:mkSlot(e,1),b:mkSlot(b,2)}
    ];
   }
   return [
    {matchIdx:1,a:mkSlot(a,1),b:mkSlot(e,2)},
    {matchIdx:2,a:mkSlot(c,1),b:mkSlot(b,2)},
    {matchIdx:3,a:mkSlot(b,1),b:mkSlot(c,2)},
    {matchIdx:4,a:mkSlot(e,1),b:mkSlot(a,2)}
   ];
  }
  if(gs.length===8&&slots===16){
   let [a,b,c,d,e,f,g,h]=gs;
   if(scheme==='cross_far_opp'){
    return [
     {matchIdx:1,a:mkSlot(a,1),b:mkSlot(h,2)},
     {matchIdx:2,a:mkSlot(c,1),b:mkSlot(f,2)},
     {matchIdx:3,a:mkSlot(e,1),b:mkSlot(d,2)},
     {matchIdx:4,a:mkSlot(g,1),b:mkSlot(b,2)},
     {matchIdx:5,a:mkSlot(h,1),b:mkSlot(a,2)},
     {matchIdx:6,a:mkSlot(f,1),b:mkSlot(c,2)},
     {matchIdx:7,a:mkSlot(d,1),b:mkSlot(e,2)},
     {matchIdx:8,a:mkSlot(b,1),b:mkSlot(g,2)}
    ];
   }
   return [
    {matchIdx:1,a:mkSlot(a,1),b:mkSlot(b,2)},
    {matchIdx:2,a:mkSlot(c,1),b:mkSlot(d,2)},
    {matchIdx:3,a:mkSlot(e,1),b:mkSlot(f,2)},
    {matchIdx:4,a:mkSlot(g,1),b:mkSlot(h,2)},
    {matchIdx:5,a:mkSlot(b,1),b:mkSlot(a,2)},
    {matchIdx:6,a:mkSlot(d,1),b:mkSlot(c,2)},
    {matchIdx:7,a:mkSlot(f,1),b:mkSlot(e,2)},
    {matchIdx:8,a:mkSlot(h,1),b:mkSlot(g,2)}
   ];
  }
  if(gs.length===8&&slots===8){
   let [a,b,c,d,e,f,g,h]=gs;
   if(scheme==='cross_adj'){
    return [
     {matchIdx:1,a:mkSlot(a,1),b:mkSlot(b,1)},
     {matchIdx:2,a:mkSlot(c,1),b:mkSlot(d,1)},
     {matchIdx:3,a:mkSlot(e,1),b:mkSlot(f,1)},
     {matchIdx:4,a:mkSlot(g,1),b:mkSlot(h,1)}
    ];
   }
   return [
    {matchIdx:1,a:mkSlot(a,1),b:mkSlot(h,1)},
    {matchIdx:2,a:mkSlot(d,1),b:mkSlot(e,1)},
    {matchIdx:3,a:mkSlot(b,1),b:mkSlot(g,1)},
    {matchIdx:4,a:mkSlot(c,1),b:mkSlot(f,1)}
   ];
  }
  if(gs.length===16&&slots===32){
   const pairs=[];
   for(let i=0;i<8;i++){
    pairs.push({matchIdx:i+1,a:mkSlot(gs[i*2],1),b:mkSlot(gs[i*2+1],2)});
   }
   for(let i=0;i<8;i++){
    pairs.push({matchIdx:i+9,a:mkSlot(gs[i*2+1],1),b:mkSlot(gs[i*2],2)});
   }
   return pairs;
  }
  if(gs.length===16&&slots===16){
   const order=this.seedOrder(16);
   const pairs=[];
   for(let i=0;i<16;i+=2){
    pairs.push({matchIdx:(i/2)+1,a:mkSlot(gs[order[i]-1],1),b:mkSlot(gs[order[i+1]-1],1)});
   }
   return pairs;
  }
  if(gs.length===2&&slots===6){
   let [a,b]=gs;
   return [
    {matchIdx:1,a:mkSlot(a,1),b:mkSlot(b,3)},
    {matchIdx:2,a:mkSlot(b,1),b:mkSlot(a,3)},
    {matchIdx:3,a:mkSlot(a,2),b:mkSlot(b,2)}
   ];
  }
  if(gs.length===2&&slots===4){
   let [a,b]=gs;
   return [
    {matchIdx:1,a:mkSlot(a,1),b:mkSlot(b,2)},
    {matchIdx:2,a:mkSlot(b,1),b:mkSlot(a,2)}
   ];
  }
  if(gs.length===4&&slots===4){
   let [a,b,c,e]=gs;
   if(scheme==='cross_ab_cd'){
    return [
     {matchIdx:1,a:mkSlot(a,1),b:mkSlot(b,1)},
     {matchIdx:2,a:mkSlot(c,1),b:mkSlot(e,1)}
    ];
   }
   if(scheme==='cross_ac_bd'){
    return [
     {matchIdx:1,a:mkSlot(a,1),b:mkSlot(c,1)},
     {matchIdx:2,a:mkSlot(b,1),b:mkSlot(e,1)}
    ];
   }
   return [
    {matchIdx:1,a:mkSlot(a,1),b:mkSlot(e,1)},
    {matchIdx:2,a:mkSlot(b,1),b:mkSlot(c,1)}
   ];
  }
  if(gs.length===2&&slots===2){
   let [a,b]=gs;
   return [
    {matchIdx:1,a:mkSlot(a,1),b:mkSlot(b,1)}
   ];
  }
  // Wildcard & tổng quát: tách các đội cùng bảng sang 2 nhánh đối diện
  const baseAdv=Math.floor(slots/gs.length);
  const wcCount=slots-baseAdv*gs.length;
  const wcRank=baseAdv+1;
  const slotList=[];
  for(let r=1;r<=baseAdv;r++){
   for(const g of gs)slotList.push({...mkSlot(g,r),_groupRank:r,_isWildcard:false});
  }
  for(let w=1;w<=wcCount;w++){
   slotList.push({...mkWildcard(wcRank,w),_groupRank:wcRank,_isWildcard:true});
  }
  slotList.forEach((s,idx)=>{s._seedIdx=idx;});
  const solved=this.solveOppositeHalfBracket(slotList,slots);
  return solved.map(([a,b],idx)=>({
   matchIdx:idx+1,
   a:{group:a.group,rank:a.rank,labelEn:a.labelEn,labelVn:a.labelVn,...(a.isWildcard?{isWildcard:true,wildcardIdx:a.wildcardIdx}:{})},
   b:{group:b.group,rank:b.rank,labelEn:b.labelEn,labelVn:b.labelVn,...(b.isWildcard?{isWildcard:true,wildcardIdx:b.wildcardIdx}:{})}
  }));
 },
 winner(m){
  if(!m||!m.score)return null;
  if(m.forfeit==='a')return m.b;
  if(m.forfeit==='b')return m.a;
  let [sA,sB]=m.score;
  if(sA==='W')return m.a;
  if(sB==='W')return m.b;
  let nA=Number(sA)||0,nB=Number(sB)||0;
  return nA>nB?m.a:(nB>nA?m.b:null);
 },
 isWinner(m,side){
  let w=this.winner(m);
  return side==='a'?w===m.a:(side==='b'?w===m.b:false);
 },
 formatScore(m){
  if(!m||!m.score)return 'Chưa diễn ra';
  if(m.forfeit==='a')return '0 : W (bỏ cuộc)';
  if(m.forfeit==='b')return 'W : 0 (bỏ cuộc)';
  return `${m.score[0]} : ${m.score[1]}`;
 },
 standings(d){
  let rows=(d.teams||[]).filter(t=>!t.playInEliminated).map(t=>({
   ...t,
   played:0,
   w:0,
   l:0,
   pts:0,
   pf:0,
   pa:0,
   diff:0,
   forfeits:0,
   validMatchesForAvg:0,
   validPointsForAvg:0,
   avgPf:0
  }));
  let by=Object.fromEntries(rows.map(t=>[t.id,t]));
  let pw=Number(d.ptsWin??2),pt=Number(d.ptsTie??1),pl=Number(d.ptsLoss??1);
  for(const m of d.matches.filter(m=>m.stage==='group'&&(m.score||m.forfeit))){
   let a=by[m.a],b=by[m.b];
   if(!a||!b)continue;
   a.played++;b.played++;
   if(m.forfeit==='a'){
    a.l++; b.w++;
    b.pts+=pw;
    a.pts+=0;
    a.forfeits++;
    // Đội A bỏ cuộc: Đội B thắng do đối thủ bỏ cuộc.
    // Theo Luật bóng rổ 3x3 Điều D.1.3: không tính điểm thắng do đội kia bỏ cuộc
    // Do đó loại trận này khỏi tính điểm ghi trung bình của B.
    // Đối với đội A (bỏ cuộc): tính 0 điểm
    a.validMatchesForAvg++;
    a.validPointsForAvg+=0;
   }else if(m.forfeit==='b'){
    b.l++; a.w++;
    a.pts+=pw;
    b.pts+=0;
    b.forfeits++;
    // Đội B bỏ cuộc: Đội A thắng do đối thủ bỏ cuộc -> loại khỏi tính điểm ghi trung bình của A
    b.validMatchesForAvg++;
    b.validPointsForAvg+=0;
   }else{
    let sA=Number(m.score[0])||0, sB=Number(m.score[1])||0;
    let capA = sA, capB = sB;
    a.pf+=capA; a.pa+=capB;
    b.pf+=capB; b.pa+=capA;
    if(sA===sB){
     a.pts+=pt; b.pts+=pt;
    }else{
     let win=sA>sB?a:b, lose=sA>sB?b:a;
     win.w++; lose.l++;
     win.pts+=pw;
     lose.pts+=pl;
    }
    a.validMatchesForAvg++;
    a.validPointsForAvg+=capA;
    b.validMatchesForAvg++;
    b.validPointsForAvg+=capB;
   }
  }
  rows.forEach(t=>{
   t.diff=t.pf-t.pa;
   t.avgPf=t.validMatchesForAvg>0?(t.validPointsForAvg/t.validMatchesForAvg):0;
  });

  let is5x5 = (d.sport === 'basketball_5x5');
  let rankBy = d.rankBy || (is5x5 ? 'custom_points' : 'match_wins');
  let tb1 = d.tieBreak1 || d.tieBreakers?.[0] || 'h2h';
  let tb2 = d.tieBreak2 || d.tieBreakers?.[1] || (is5x5 ? 'point_diff' : 'avg_points');
  let tb3 = d.tieBreak3 || d.tieBreakers?.[2] || (is5x5 ? 'points_scored' : 'point_diff');
  let rules = [tb1, tb2, tb3].filter(r => r && r !== 'none');

  return rows.sort((a,b)=>{
   let primaryDiff = 0;
   if(rankBy === 'custom_points'){
     primaryDiff = (b.pts - a.pts) || (b.w - a.w);
   } else if(rankBy === 'point_diff'){
     primaryDiff = b.diff - a.diff;
   } else if(rankBy === 'points_scored'){
     primaryDiff = b.pf - a.pf;
   } else if(rankBy === 'avg_points'){
     let diff = b.avgPf - a.avgPf;
     if(Math.abs(diff) > 1e-6) primaryDiff = diff > 0 ? 1 : -1;
   } else {
     // default: match_wins
     if(a.played !== b.played && (a.played > 0 || b.played > 0)){
       let rateA = a.played > 0 ? (a.w / a.played) : 0;
       let rateB = b.played > 0 ? (b.w / b.played) : 0;
       let rateDiff = rateB - rateA;
       if(Math.abs(rateDiff) > 1e-6) primaryDiff = rateDiff > 0 ? 1 : -1;
     } else {
       primaryDiff = (b.w - a.w) || (b.pts - a.pts);
     }
   }
   if(primaryDiff !== 0) return primaryDiff;

   // Tiêu chí phân định khi bằng điểm
   for(let rule of rules){
     let res = this.evalTieBreak(d, a, b, rule);
     if(res !== 0) return res;
   }

   // Hạt giống ban đầu cao hơn
   if(d.seeds && d.seeds.length){
    let sA = d.seeds.indexOf(a.id), sB = d.seeds.indexOf(b.id);
    if(sA !== -1 && sB !== -1 && sA !== sB) return sA - sB;
    if(sA !== -1 && sB === -1) return -1;
    if(sB !== -1 && sA === -1) return 1;
   }
   return a.name.localeCompare(b.name, 'vi');
  });
 },
 crossGroupStandings(d){
  const gs = this.groups(d);
  if(gs.length <= 1) return [];
  const rows = this.standings(d);
  const byGroup = {};
  for(let g of gs) byGroup[g] = rows.filter(t => t.group === g);

  const maxRank = Math.max(...gs.map(g => byGroup[g].length), 0);
  const is5x5 = (d.sport === 'basketball_5x5');
  const rankBy = d.rankBy || d.crossGroupRankBy || 'match_wins';
  const tb1 = d.tieBreak1 || d.tieBreakers?.[0] || 'h2h';
  const tb2 = d.tieBreak2 || d.tieBreakers?.[1] || (is5x5 ? 'point_diff' : 'avg_points');
  const tb3 = d.tieBreak3 || d.tieBreakers?.[2] || (is5x5 ? 'points_scored' : 'point_diff');
  const rules = [tb1, tb2, tb3].filter(r => r && r !== 'none' && r !== 'seed');

  const rankVn = r => r===1?'Nhất':r===2?'Nhì':r===3?'Ba':r===4?'Tư':('Hạng '+r);
  const categories = [];
  let overallSeed = 1;

  for(let r = 1; r <= maxRank; r++){
   let catTeams = [];
   for(let g of gs){
    if(byGroup[g][r - 1]) catTeams.push(byGroup[g][r - 1]);
   }
   if(!catTeams.length) continue;

   catTeams.sort((a, b) => {
    let diff = 0;
    if(rankBy === 'match_wins'){
      if(a.played !== b.played && (a.played > 0 || b.played > 0)){
        let rateA = a.played > 0 ? (a.w / a.played) : 0;
        let rateB = b.played > 0 ? (b.w / b.played) : 0;
        diff = (rateB - rateA) || (b.w - a.w);
      } else {
        diff = (b.w - a.w) || (b.pts - a.pts);
      }
    } else if(rankBy === 'custom_points'){
      diff = (b.pts - a.pts) || (b.w - a.w);
    } else if(rankBy === 'point_diff'){
      diff = (b.diff - a.diff) || (b.pf - a.pf);
    } else if(rankBy === 'points_scored'){
      diff = (b.pf - a.pf) || (b.diff - a.diff);
    } else if(rankBy === 'avg_points'){
      diff = (b.avgPf - a.avgPf) || (b.diff - a.diff);
    }
    if(diff !== 0) return diff;

    for(let rule of rules){
      let rDiff = this.evalTieBreak(d, a, b, rule);
      if(rDiff !== 0) return rDiff;
    }
    return a.name.localeCompare(b.name, 'vi');
   });

   catTeams.forEach((t, i) => {
    t.crossGroupRank = i + 1;
    t.overallSeed = overallSeed++;
   });

   categories.push({
    rank: r,
    rankName: rankVn(r),
    label: `Nhóm các đội ${rankVn(r)} bảng (Hạng ${r})`,
    teams: catTeams
   });
  }
  return categories;
 },
 evalTieBreak(d, a, b, rule){
  if(rule === 'h2h'){
   // Hệ số đối đầu: chỉ áp dụng trong cùng 1 bảng
   if(a.group && b.group && a.group === b.group){
     return this.h2h(d, b.id, a.id);
   }
   return 0;
  }
  if(rule === 'point_diff'){
   // Hiệu số điểm
   return b.diff - a.diff;
  }
  if(rule === 'points_scored'){
   // Tổng số điểm ghi
   return b.pf - a.pf;
  }
  if(rule === 'avg_points'){
   // Số điểm ghi trung bình (không tính điểm thắng do đội kia bỏ cuộc)
   let diff = b.avgPf - a.avgPf;
   if(Math.abs(diff) > 1e-6) return diff > 0 ? 1 : -1;
   return 0;
  }
  if(rule === 'match_wins'){
   // Số trận thắng
   return (b.w - a.w);
  }
  if(rule === 'custom_points'){
   // Tổng điểm xếp hạng
   return (b.pts - a.pts);
  }
  if(rule === 'seed'){
   // Hạt giống ban đầu
   if(d.seeds && d.seeds.length){
     let sA = d.seeds.indexOf(a.id), sB = d.seeds.indexOf(b.id);
     if(sA !== -1 && sB !== -1 && sA !== sB) return sA - sB;
     if(sA !== -1 && sB === -1) return -1;
     if(sB !== -1 && sA === -1) return 1;
   }
   return 0;
  }
  return 0;
 },
 h2h(d,a,b){
  let ms=d.matches.filter(m=>m.stage==='group'&&m.score&&((m.a===a&&m.b===b)||(m.a===b&&m.b===a)));
  let score=0;
  for(let m of ms){
   let w=this.winner(m);
   if(w===a)score+=1;
   else if(w===b)score-=1;
  }
  return score;
 },
 tied(d,a,b){
  if(!a || !b) return false;
  let is5x5 = (d.sport === 'basketball_5x5');
  let rankBy = d.rankBy || (is5x5 ? 'custom_points' : 'match_wins');
  let tb1 = d.tieBreak1 || d.tieBreakers?.[0] || 'h2h';
  let tb2 = d.tieBreak2 || d.tieBreakers?.[1] || (is5x5 ? 'point_diff' : 'avg_points');
  let tb3 = d.tieBreak3 || d.tieBreakers?.[2] || (is5x5 ? 'points_scored' : 'point_diff');
  let rules = [tb1, tb2, tb3].filter(r => r && r !== 'none');

  let primaryDiff = 0;
  if(rankBy === 'custom_points'){
    primaryDiff = (b.pts - a.pts) || (b.w - a.w);
  } else if(rankBy === 'point_diff'){
    primaryDiff = b.diff - a.diff;
  } else if(rankBy === 'points_scored'){
    primaryDiff = b.pf - a.pf;
  } else if(rankBy === 'avg_points'){
    let diff = (b.avgPf ?? 0) - (a.avgPf ?? 0);
    if(Math.abs(diff) > 1e-6) primaryDiff = diff > 0 ? 1 : -1;
  } else {
    if(a.played !== b.played && (a.played > 0 || b.played > 0)){
      let rateA = a.played > 0 ? (a.w / a.played) : 0;
      let rateB = b.played > 0 ? (b.w / b.played) : 0;
      if(Math.abs(rateB - rateA) > 1e-6) return false;
    } else {
      primaryDiff = (b.pts - a.pts) || (b.w - a.w);
    }
  }
  if(primaryDiff !== 0) return false;

  for(let rule of rules){
    if(this.evalTieBreak(d, a, b, rule) !== 0) return false;
  }
  return true;
 },
   groups(d){return [...new Set((d.teams||[]).filter(t=>!t.playInEliminated).map(t=>t.group).filter(Boolean))].sort()},
 fixtures(d){
  let legs = 1;
  if (d.playTimes === 'twice') legs = 2;
  else if (d.playTimes === 'thrice') legs = 3;
  else if (typeof d.playTimes === 'number') legs = Math.max(1, Math.min(5, d.playTimes));

  let ms = [];
  for (const g of this.groups(d)) {
    let ids = (d.teams||[]).filter(t => !t.playInEliminated && t.group === g).map(t => t.id);
    if (ids.length % 2) ids.push(null);
    let numRounds = ids.length - 1;
    let rot = [...ids];
    let legMatches = [];

    for (let r = 0; r < numRounds; r++) {
      for (let i = 0; i < rot.length / 2; i++) {
        let a = rot[i], b = rot[rot.length - 1 - i];
        if (a && b) {
          legMatches.push({ round: r + 1, a, b, group: g });
        }
      }
      rot.splice(1, 0, rot.pop());
    }

    for (let leg = 0; leg < legs; leg++) {
      for (let m of legMatches) {
        let teamA = (leg % 2 === 0) ? m.a : m.b;
        let teamB = (leg % 2 === 0) ? m.b : m.a;
        let roundNumber = leg * numRounds + m.round;
        ms.push({
          id: crypto.randomUUID(),
          a: teamA,
          b: teamB,
          group: g,
          round: roundNumber,
          stage: 'group',
          score: null,
          leg: leg + 1
        });
      }
    }
  }
  return ms.sort((a, b) => a.round - b.round || a.group.localeCompare(b.group));
 },
 schedule(items,start,duration,courts,rest){
  courts=Math.max(1,Math.min(50,parseInt(courts,10)||1));
  const stageOrd=s=>s==='playin'?0:(s==='ko'?2:1);
  items.sort((a,b)=>{
   const sa=stageOrd(a.stage), sb=stageOrd(b.stage);
   if(sa!==sb)return sa-sb;
   return (a.round||1)-(b.round||1);
  });
  let slots=Array(courts).fill(start),last={},pending=[...items],out=[];
  let roundMaxTime={};
  while(pending.length){
   let best;
   for(let i=0;i<pending.length;i++)for(let c=0;c<courts;c++){
    let m=pending[i];
    let minStart=start;
    if(m.stage==='ko'&&m.round>1&&roundMaxTime[m.round-1]){
     minStart=Math.max(minStart,roundMaxTime[m.round-1]);
    }
    let atA = m.a ? (last[m.a] ?? minStart) : minStart;
    let atB = m.b ? (last[m.b] ?? minStart) : minStart;
    let at=Math.max(slots[c], atA, atB);
    if(!best||at<best.at)best={i,c,at};
   }
   if(!best)break;
   let m=pending.splice(best.i,1)[0];
   m.time=new Date(best.at).toISOString();
   m.court=best.c+1;
   let endAt=best.at+duration*60000;
   slots[best.c]=endAt;
   if(m.a)last[m.a]=endAt+rest*60000;
   if(m.b)last[m.b]=endAt+rest*60000;
   if(m.stage==='ko'){
    roundMaxTime[m.round]=Math.max(roundMaxTime[m.round]||0,endAt+rest*60000);
   }
   out.push(m);
  }
  return out;
 },
 scheduleWithSessions(items, dateStr, sessions, duration, courts, rest, options = {}){
  const groupDur = (typeof duration === 'object' && duration.group) ? duration.group : (typeof duration === 'number' ? duration : 17);
  const koDur = (typeof duration === 'object' && duration.ko) ? duration.ko : (typeof duration === 'number' ? duration : 20);
  const getMatchDuration = m => (m.stage === 'ko' ? koDur : groupDur);
  const getDivId = m => m.divId || m.div?.id || (m.div && m.div.id) || m.divisionId || '';
  const staggerKo = options?.staggerKo !== false;
  const koCourtAllocation = options?.koCourtAllocation || 'all_courts';

  const stageOrd=s=>s==='playin'?0:(s==='ko'?2:1);
  items.sort((a,b)=>{
   const sa=stageOrd(a.stage), sb=stageOrd(b.stage);
   if(sa!==sb)return sa-sb;
   let dA = getDivId(a), dB = getDivId(b);
   if(dA !== dB) return dA.localeCompare(dB);
   if((a.round||1)!==(b.round||1)) return (a.round||1)-(b.round||1);
   return (a.isBronze?0:1)-(b.isBronze?0:1);
  });
  const toTimeSec = t => {
   const parts = String(t || '').trim().split(':');
   if(parts.length < 2) return null;
   const h = String(parseInt(parts[0], 10)).padStart(2, '0');
   const m = String(parseInt(parts[1], 10)).padStart(2, '0');
   const s = parts[2] !== undefined ? String(parseInt(parts[2], 10) || 0).padStart(2, '0') : '00';
   if(isNaN(+h) || isNaN(+m)) return null;
   return `${h}:${m}:${s}`;
  };
  const sessionWindows = [];
  const pushDaySessions = (dStr, sessList, stageFilter = 'all', divisionIds = null) => {
   const allowedDivIds = (Array.isArray(divisionIds) && divisionIds.length)
    ? new Set(divisionIds.filter(Boolean))
    : null;
   for(const s of (sessList || [])){
    const sNorm = toTimeSec(s?.start);
    const eNorm = toTimeSec(s?.end);
    if(!sNorm || !eNorm) continue;
    const start = Date.parse(`${dStr}T${sNorm}+07:00`);
    const end = Date.parse(`${dStr}T${eNorm}+07:00`);
    if(!isNaN(start) && !isNaN(end) && end > start){
     sessionWindows.push({
      name: s.name,
      dateStr: dStr,
      stageFilter: s.stageFilter || stageFilter || 'all',
      allowedDivIds,
      start,
      end
     });
    }
   }
  };
  if(Array.isArray(options?.scheduleDays) && options.scheduleDays.length){
   for(const day of options.scheduleDays){
    const dStr = String(day?.date || '').trim();
    if(!dStr) continue;
    let divFilter = null;
    if(Array.isArray(day.divisionIds) && day.divisionIds.length){
     divFilter = day.divisionIds;
    } else if(day.divisionId && day.divisionId !== 'all'){
     divFilter = [day.divisionId];
    }
    let daySess = [];
    if(Array.isArray(day.sessions) && day.sessions.length){
     daySess = day.sessions;
    } else {
     const baseMorn = (sessions || []).find(s => s.name === 'morning') || { start: '08:00', end: '11:30' };
     const baseAft = (sessions || []).find(s => s.name === 'afternoon') || { start: '14:00', end: '17:30' };
     const baseEve = (sessions || []).find(s => s.name === 'evening') || { start: '18:30', end: '21:30' };
     if(day.morning !== false && day.morningEnabled !== false){
      daySess.push({ name: 'morning', start: day.morningStart || day.morning?.start || baseMorn.start, end: day.morningEnd || day.morning?.end || baseMorn.end });
     }
     if(day.afternoon !== false && day.afternoonEnabled !== false){
      daySess.push({ name: 'afternoon', start: day.afternoonStart || day.afternoon?.start || baseAft.start, end: day.afternoonEnd || day.afternoon?.end || baseAft.end });
     }
     if(day.evening === true || day.eveningEnabled === true || (day.evening && day.evening.enabled)){
      daySess.push({ name: 'evening', start: day.eveningStart || day.evening?.start || baseEve.start, end: day.eveningEnd || day.evening?.end || baseEve.end });
     }
    }
    pushDaySessions(dStr, daySess, day.stageFilter || 'all', divFilter);
   }
  } else {
   pushDaySessions(dateStr, sessions, 'all', null);
  }
  sessionWindows.sort((a, b) => a.start - b.start);
  if(!sessionWindows.length){
   const fbDate = dateStr || '2026-01-01';
   sessionWindows.push(
    { name: 'morning', dateStr: fbDate, stageFilter: 'all', allowedDivIds: null, start: Date.parse(`${fbDate}T08:00:00+07:00`), end: Date.parse(`${fbDate}T11:30:00+07:00`) },
    { name: 'afternoon', dateStr: fbDate, stageFilter: 'all', allowedDivIds: null, start: Date.parse(`${fbDate}T14:00:00+07:00`), end: Date.parse(`${fbDate}T17:30:00+07:00`) }
   );
  }
  function fitInSession(ts, durMin, matchStage, matchDivId){
   let durMs = durMin * 60000;
   let isKo = matchStage === 'ko';
   let lastCompatible = null;
   for(let i=0; i<sessionWindows.length; i++){
    let win = sessionWindows[i];
    if(win.stageFilter === 'pre_ko' && isKo) continue;
    if(win.stageFilter === 'ko' && !isKo) continue;
    if(win.allowedDivIds && (!matchDivId || !win.allowedDivIds.has(matchDivId))) continue;
    lastCompatible = win;
    if(ts < win.start) ts = win.start;
    if(ts + durMs <= win.end){
     return ts;
    }
   }
   return lastCompatible ? Math.max(ts, lastCompatible.start) : ts;
  }
  const koEarliestCache = {};
  const getKoEarliestForDiv = divId => {
   const cacheKey = divId || '__default__';
   if(koEarliestCache[cacheKey] !== undefined) return koEarliestCache[cacheKey];
   let divWins = sessionWindows.filter(w => !w.allowedDivIds || (divId && w.allowedDivIds.has(divId)));
   if(!divWins.length) divWins = sessionWindows;
   const firstKoWin = divWins.find(w => w.stageFilter === 'ko');
   let res;
   if(firstKoWin){
    res = firstKoWin.start;
   } else {
    const aftWin = divWins.find(s => s.name === 'afternoon' && s.stageFilter !== 'pre_ko');
    res = aftWin ? aftWin.start : divWins[0].start;
   }
   koEarliestCache[cacheKey] = res;
   return res;
  };

  courts = Math.max(1, Math.min(50, parseInt(courts, 10) || 1));
  let slots = Array(courts).fill(sessionWindows[0].start);
  let last = {};
  let pending = [...items];
  let roundMaxTime = {};
  let playInMaxEndWithRest = {};
  let preKoMaxEndWithRest = {};
  let divHasPreKo = {};
  let priorMatchEnds = {};
  let occupiedByCourt = Array.from({ length: courts }, () => []);

  for(const id of (options?.twoStageDivIds || [])){
   if(id) divHasPreKo[id] = true;
  }
  for(const m of items){
   if(m.stage !== 'ko') divHasPreKo[getDivId(m)] = true;
  }
  for(const pm of (options?.priorMatches || [])){
   if(!pm) continue;
   let divId = getDivId(pm);
   if(pm.stage !== 'ko') divHasPreKo[divId] = true;
   if(!pm.time) continue;
   let pmStart = Date.parse(pm.time);
   if(isNaN(pmStart)) continue;
   let pmDur = getMatchDuration(pm);
   let pmEnd = pmStart + pmDur * 60000;
   let pmRest = (pm.stage === 'ko' && staggerKo) ? Math.max(rest, pmDur) * 60000 : rest * 60000;
   priorMatchEnds[pm.id] = pmEnd;
   let cIdx = /^\d+$/.test(String(pm.court || '')) ? (parseInt(pm.court, 10) - 1) : -1;
   if(cIdx >= 0 && cIdx < courts){
    occupiedByCourt[cIdx].push({ start: pmStart, end: pmEnd });
   }
   if(pm.a) last[pm.a] = Math.max(last[pm.a] || 0, pmEnd + pmRest);
   if(pm.b) last[pm.b] = Math.max(last[pm.b] || 0, pmEnd + pmRest);
   if(pm.stage === 'playin'){
    playInMaxEndWithRest[divId] = Math.max(playInMaxEndWithRest[divId] || 0, pmEnd + pmRest);
    preKoMaxEndWithRest[divId] = Math.max(preKoMaxEndWithRest[divId] || 0, pmEnd + pmRest);
   } else if(pm.stage !== 'ko'){
    preKoMaxEndWithRest[divId] = Math.max(preKoMaxEndWithRest[divId] || 0, pmEnd + pmRest);
   } else {
    roundMaxTime[divId + '_' + (pm.round || 1)] = Math.max(roundMaxTime[divId + '_' + (pm.round || 1)] || 0, pmEnd + pmRest);
   }
  }
  for(const occList of occupiedByCourt) occList.sort((a, b) => a.start - b.start);

  let out = [];

  while(pending.length){
   let best = null;
   for(let i=0; i<pending.length; i++){
    let m = pending[i];
    let divId = getDivId(m);
    if(m.stage === 'group' && pending.some(x => getDivId(x) === divId && x.stage === 'playin')) continue;
    if(m.stage === 'ko'){
     let hasEarlierPending = pending.some(x => getDivId(x) === divId && (x.stage === 'playin' || x.stage === 'group' || (x.stage === 'ko' && (x.round||1) < (m.round||1))));
     if(hasEarlierPending) continue;
    }
    let minStart = sessionWindows[0].start;
    if(m.stage !== 'ko' && m.stage !== 'playin' && playInMaxEndWithRest[divId]){
     minStart = Math.max(minStart, playInMaxEndWithRest[divId]);
    }
    if(m.stage === 'ko'){
     if(divHasPreKo[divId]){
      minStart = Math.max(minStart, getKoEarliestForDiv(divId), preKoMaxEndWithRest[divId] || 0);
     }
     if(m.round > 1 && roundMaxTime[divId + '_' + (m.round - 1)]){
      minStart = Math.max(minStart, roundMaxTime[divId + '_' + (m.round - 1)]);
     }
     if(staggerKo){
      let minGap = Math.max(rest, getMatchDuration(m)) * 60000;
      for(const depId of [m.aFrom, m.bFrom, m.aFromLoser, m.bFromLoser]){
       if(!depId) continue;
       let fromM = out.find(x => x.id === depId);
       let fromEnd = (fromM && fromM.time) ? (Date.parse(fromM.time) + getMatchDuration(fromM) * 60000) : priorMatchEnds[depId];
       if(fromEnd) minStart = Math.max(minStart, fromEnd + minGap);
      }
     }
    }

    let mDur = getMatchDuration(m);

    for(let c=0; c<courts; c++){
     if(m.stage === 'ko'){
      if(koCourtAllocation === 'all_1court' && c > 0) continue;
      if(koCourtAllocation === 'semis_finals_1court' || koCourtAllocation === 'finals_1court'){
       let koMatchesInDiv = items.filter(x => x.stage === 'ko' && getDivId(x) === divId && !x.isBronze);
       let maxKoRound = Math.max(...koMatchesInDiv.map(x => x.round || 1), 1);
       let distFromFinal = m.isBronze ? 0 : (maxKoRound - (m.round || 1));
       if(koCourtAllocation === 'semis_finals_1court' && distFromFinal <= 1 && c > 0) continue;
       if(koCourtAllocation === 'finals_1court' && distFromFinal === 0 && c > 0) continue;
      }
     }
     let atA = m.a ? (last[m.a] ?? minStart) : minStart;
     let atB = m.b ? (last[m.b] ?? minStart) : minStart;
     let candidateAt = Math.max(slots[c], atA, atB, minStart);
     let validAt = fitInSession(candidateAt, mDur, m.stage, divId);
     const durMs = mDur * 60000;
     for(const occ of occupiedByCourt[c]){
      if(validAt < occ.end && validAt + durMs > occ.start){
       validAt = fitInSession(occ.end, mDur, m.stage, divId);
      }
     }

     let score = -(m.round || 1) * 0.01 - (m.isBronze ? 0 : 0.001);
     let matchesAtT = out.filter(x => Date.parse(x.time) === validAt);
     if(matchesAtT.length > 0){
      let dominantDivId = getDivId(matchesAtT[0]);
      if(divId && dominantDivId && divId === dominantDivId) score += 1000;
      else if(divId && dominantDivId) score -= 500;
     } else {
      let prevMatches = out.filter(x => Date.parse(x.time) < validAt);
      if(prevMatches.length){
       let lastTime = Math.max(...prevMatches.map(x => Date.parse(x.time)));
       let lastSlotMatches = prevMatches.filter(x => Date.parse(x.time) === lastTime);
       let lastDivId = getDivId(lastSlotMatches[0]);
       if(divId && lastDivId && divId !== lastDivId) score += 100;
      }
     }

     let isBetter = false;
     if(!best){
      isBetter = true;
     } else if(validAt < best.at){
      isBetter = true;
     } else if(validAt === best.at){
      if(score > best.score){
       isBetter = true;
      } else if(score === best.score){
       if(c < best.c) isBetter = true;
      }
     }

     if(isBetter){
      best = { i, c, at: validAt, score, mDur };
     }
    }
   }
   if(!best) break;
   let m = pending.splice(best.i, 1)[0];
   m.time = new Date(best.at).toISOString();
   m.court = best.c + 1;
   let mDur = best.mDur;
   let endAt = best.at + mDur * 60000;
   slots[best.c] = endAt;
   let restMs = rest * 60000;
   if(m.stage === 'ko' && staggerKo){
    restMs = Math.max(restMs, mDur * 60000);
   }
   if(m.a) last[m.a] = endAt + restMs;
   if(m.b) last[m.b] = endAt + restMs;
   let divId = getDivId(m);
   if(m.stage === 'playin'){
    playInMaxEndWithRest[divId] = Math.max(playInMaxEndWithRest[divId] || 0, endAt + restMs);
    preKoMaxEndWithRest[divId] = Math.max(preKoMaxEndWithRest[divId] || 0, endAt + restMs);
   } else if(m.stage !== 'ko'){
    preKoMaxEndWithRest[divId] = Math.max(preKoMaxEndWithRest[divId] || 0, endAt + restMs);
   } else {
    roundMaxTime[divId + '_' + (m.round || 1)] = Math.max(roundMaxTime[divId + '_' + (m.round || 1)] || 0, endAt + restMs);
   }
   out.push(m);
  }
  return out;
 },
 advance(d){
  let rounds=[...new Set(d.matches.filter(m=>m.stage==='ko').map(m=>m.round))].sort((a,b)=>a-b);
  for(let r of rounds){
   let ms=d.matches.filter(m=>m.stage==='ko'&&m.round===r);
   for(let m of ms){
    for(const side of ['a','b']){
     if(m[side+'From']){
      let prev=d.matches.find(x=>x.id===m[side+'From']);
      let v=prev?.score?this.winner(prev):null;
      if(m[side]!==v){m[side]=v;m.score=null}
     }
     if(m[side+'FromLoser']){
      let prev=d.matches.find(x=>x.id===m[side+'FromLoser']);
      let v=prev?.score?(this.winner(prev)===prev.a?prev.b:prev.a):null;
      if(m[side]!==v){m[side]=v;m.score=null}
     }
    }
   }
  }
 },
 csv(text){let rows=[],row=[],v='',quote=false;for(let i=0;i<text.length;i++){let c=text[i];if(c==='"'){if(quote&&text[i+1]==='"'){v+='"';i++}else quote=!quote}else if((c===','||c==='\t')&&!quote){row.push(v);v=''}else if((c==='\n'||c==='\r')&&!quote){if(c==='\r'&&text[i+1]==='\n')i++;row.push(v);if(row.some(Boolean))rows.push(row);row=[];v=''}else v+=c}row.push(v);if(row.some(Boolean))rows.push(row);return rows},
 getRestViolations(divisions, restMin = 15, slotDuration = 17){
  if (!divisions) return new Map();
  let divs = Array.isArray(divisions) ? divisions : [divisions];
  let violations = new Map();

  let allMatches = [];
  let teamsMap = new Map();
  for (let d of divs){
   if (!d) continue;
   for (let t of (d.teams || [])){
    if (t && t.id) teamsMap.set(t.id, t.name || t.id);
   }
   for (let m of (d.matches || [])){
    if (m && m.time){
     allMatches.push({ ...m, divId: d.id, divName: d.name });
    }
   }
  }

  for (let [teamId, teamName] of teamsMap.entries()){
   let teamMatches = allMatches.filter(m => m.a === teamId || m.b === teamId);
   if (teamMatches.length < 2) continue;

   teamMatches.sort((a, b) => Date.parse(a.time) - Date.parse(b.time));

   for (let i = 0; i < teamMatches.length - 1; i++){
    let m1 = teamMatches[i];
    let m2 = teamMatches[i + 1];
    let start1 = Date.parse(m1.time);
    let dur1 = typeof slotDuration === 'object' 
      ? (m1.stage === 'ko' ? (slotDuration.ko || 20) : (slotDuration.group || 17))
      : (slotDuration || 17);
    let end1 = start1 + dur1 * 60000;
    let start2 = Date.parse(m2.time);

    let actualRestMin = Math.round((start2 - end1) / 60000);
    let isConflict = actualRestMin < 0;
    if (actualRestMin < restMin && (start2 - end1) < 8 * 3600000){
     if (!violations.has(m1.id)) violations.set(m1.id, []);
     if (!violations.has(m2.id)) violations.set(m2.id, []);

     if (!violations.get(m1.id).some(v => v.otherMatchId === m2.id && v.teamId === teamId)){
      violations.get(m1.id).push({
       teamId,
       teamName,
       actualRest: actualRestMin,
       requiredRest: restMin,
       otherMatchId: m2.id,
       isEarlier: true,
       isConflict
      });
     }
     if (!violations.get(m2.id).some(v => v.otherMatchId === m1.id && v.teamId === teamId)){
      violations.get(m2.id).push({
       teamId,
       teamName,
       actualRest: actualRestMin,
       requiredRest: restMin,
       otherMatchId: m1.id,
       isEarlier: false,
       isConflict
      });
     }
    }
   }
  }

  for (let m2 of allMatches){
   if (m2.stage === 'ko'){
    let parents = [m2.aFrom, m2.bFrom, m2.aFromLoser, m2.bFromLoser].filter(Boolean);
    for (let pId of parents){
     let m1 = allMatches.find(x => x.id === pId);
     if (m1 && m1.time && m2.time){
      let start1 = Date.parse(m1.time);
      let dur1 = typeof slotDuration === 'object' 
        ? (m1.stage === 'ko' ? (slotDuration.ko || 20) : (slotDuration.group || 17))
        : (slotDuration || 20);
      let end1 = start1 + dur1 * 60000;
      let start2 = Date.parse(m2.time);
      let actualRestMin = Math.round((start2 - end1) / 60000);
      if (actualRestMin < restMin && (start2 - end1) < 8 * 3600000){
       if (!violations.has(m1.id)) violations.set(m1.id, []);
       if (!violations.has(m2.id)) violations.set(m2.id, []);

       let label = 'Đội tiến vào';
       if (!violations.get(m1.id).some(v => v.otherMatchId === m2.id)){
        violations.get(m1.id).push({
         teamId: null,
         teamName: label,
         actualRest: actualRestMin,
         requiredRest: restMin,
         otherMatchId: m2.id,
         isEarlier: true
        });
       }
       if (!violations.get(m2.id).some(v => v.otherMatchId === m1.id)){
        violations.get(m2.id).push({
         teamId: null,
         teamName: label,
         actualRest: actualRestMin,
         requiredRest: restMin,
         otherMatchId: m1.id,
         isEarlier: false
        });
       }
      }
     }
    }
   }
  }

  return violations;
 },

 validateFormat(div, options = {}){
  const issues = [];
  if (!div) return issues;
  const activeTeams = (div.teams || []).filter(t => t && !t.playInEliminated);
  const n = activeTeams.length;
  const stageType = div.stageType || (['single_elim','double_elim','round_robin','free_for_all','leaderboard'].includes(div.format) ? 'single' : 'two_stage');
  const curFmt = div.format || (stageType === 'single' ? 'single_elim' : 'two_stage_group');
  const isTwoStage = stageType === 'two_stage' || ['two_stage','two_stage_group','two_stage_overall','two_stage_double'].includes(curFmt);
  const count = div.groupCount || 2;
  const slots = div.slots || (count * (div.advancePerGroup || 2)) || 4;
  const isWildcard = count > 1 && slots % count !== 0;
  const baseAdv = Math.floor(slots / count);
  const adv = isWildcard ? baseAdv : (div.advancePerGroup || Math.max(1, Math.round(slots / count)));
  const balancedSizes = n > 0 ? this.getBalancedGroupSizes(n, count) : [];
  const minBal = balancedSizes.length ? Math.min(...balancedSizes) : 0;
  const maxBal = balancedSizes.length ? Math.max(...balancedSizes) : 0;
  const size = div.groupSize || Math.max(2, Math.round(n / count));

  if (isTwoStage) {
    // 1. Kiểm tra số đội tối thiểu
    if (n > 0 && n < 4) {
      issues.push({
        type: 'two_stage_few_teams',
        level: 'warning',
        title: 'Nội dung có quá ít đội (' + n + ' đội) cho thể thức Chia bảng + Vòng trong',
        message: 'Thể thức Thi đấu 2 giai đoạn (Chia bảng + Vòng trong) cần ít nhất 4 đội để có thể chia bảng và thi đấu vòng trong. Với ' + n + ' đội, các bảng sẽ không đủ tính cạnh tranh.',
        suggestion: 'Khuyến nghị: Thêm đội tham gia hoặc chuyển sang thể thức [Vòng tròn tính điểm] hoặc [Loại trực tiếp].'
      });
    }

    // 2. Kiểm tra số bảng quá nhiều so với số đội (Bảng < 2 đội)
    if (count > 1 && n > 0 && n < count * 2) {
      issues.push({
        type: 'group_too_many',
        level: 'error',
        title: 'Không thể chia ' + count + ' bảng cho ' + n + ' đội (Có bảng bị thiếu đội)',
        message: 'Mỗi bảng đấu bắt buộc phải có ít nhất 2 đội để có thể thi đấu vòng tròn. Hiện tại ' + n + ' đội chia vào ' + count + ' bảng sẽ dẫn đến có bảng chỉ có 1 đội hoặc 0 đội.',
        suggestion: 'Khắc phục: Giảm số bảng xuống còn ' + Math.max(1, Math.floor(n / 2)) + ' bảng (mỗi bảng có từ 3–5 đội theo quy chuẩn).'
      });
    }

    // 2b. Nguyên tắc 1: Kiểm tra rải đều số dư (chênh lệch tối đa 1 đội giữa các bảng đã chia)
    const assignedGroups = [...new Set(activeTeams.map(t => t.group).filter(Boolean))].sort();
    if (assignedGroups.length > 1) {
      const actualSizes = assignedGroups.map(g => activeTeams.filter(t => t.group === g).length);
      if (Math.max(...actualSizes) - Math.min(...actualSizes) > 1) {
        const targetPattern = this.formatSizePattern(this.getBalancedGroupSizes(activeTeams.filter(t => t.group).length, assignedGroups.length));
        issues.push({
          type: 'group_unbalanced',
          level: 'error',
          title: 'Các bảng đang chênh nhau quá 1 đội (' + this.formatSizePattern(actualSizes) + ')',
          message: 'Nguyên tắc rải đều số dư bắt buộc chênh lệch giữa các bảng tối đa là 1 đội (ví dụ 14 đội chia 4 bảng phải là 4-4-3-3, tuyệt đối không dồn thành 5-3-3-3).',
          suggestion: 'Khắc phục: Chuyển bớt đội để đạt phân bổ cân bằng ' + targetPattern + ' hoặc bấm nút Chia bảng cân bằng.'
        });
      }
    }

    // 3. Quy tắc 3–5 đội/bảng: Cảnh báo bảng 2 đội (quá ít trận)
    if (count > 1 && n >= count * 2 && minBal === 2) {
      issues.push({
        type: 'group_size_two',
        level: 'warning',
        title: 'Có bảng chỉ có 2 đội (' + this.formatSizePattern(balancedSizes) + ')',
        message: 'Quy tắc chuẩn nên giữ từ 3 đến 5 đội mỗi bảng. Bảng 2 đội chỉ có đúng 1 trận đấu ở lượt đi, quá ít trận cọ xát.',
        suggestion: 'Gợi ý: Giảm bớt số bảng xuống ' + Math.max(1, Math.floor(n / 3)) + ' bảng (giữ 3–5 đội/bảng) hoặc chọn "Số lượt đấu: 2 lượt".'
      });
    }

    // 3b. Quy tắc 3–5 đội/bảng: Cảnh báo bảng từ 6 đội trở lên (vòng tròn quá dài)
    if (count >= 1 && maxBal >= 6) {
      issues.push({
        type: 'group_size_too_large',
        level: 'warning',
        title: 'Có bảng từ ' + maxBal + ' đội trở lên (' + this.formatSizePattern(balancedSizes) + ') — Vòng tròn quá dài',
        message: 'Quy tắc chuẩn là giữ quy mô mỗi bảng từ 3 đến 5 đội. Bảng có ' + maxBal + ' đội sẽ cần tới ' + (maxBal * (maxBal - 1) / 2) + ' trận vòng bảng riêng cho bảng đó.',
        suggestion: 'Gợi ý: Tăng số bảng lên ' + Math.min(26, Math.ceil(n / 4)) + ' bảng hoặc chọn phương án gợi ý chia bảng chuẩn.'
      });
    }

    // 4. Số suất vào vòng trong >= Tổng số đội
    if (n > 0 && slots >= n) {
      issues.push({
        type: 'slots_exceed_teams',
        level: 'warning',
        title: 'Số suất vào vòng trong (' + slots + ' suất) lấy toàn bộ ' + n + ' đội',
        message: 'Cài đặt lấy ' + slots + ' đội vào vòng chung kết trong khi cả nội dung chỉ có ' + n + ' đội. Toàn bộ 100% đội đều đi tiếp, vòng bảng không loại ai và làm nhánh loại trực tiếp bị dư thừa vòng không cần thiết.',
        suggestion: 'Khuyến nghị: Giảm số suất vào vòng trong xuống ' + (n >= 12 ? 8 : (n >= 6 ? 4 : 2)) + ' đội (Tứ kết hoặc Bán kết) để vòng bảng có tính loại trừ cạnh tranh.'
      });
    }

    // 5. Số đội mỗi bảng đi tiếp >= Quy mô bảng
    const checkSize = minBal > 0 ? minBal : size;
    if (count > 1 && n > 0 && checkSize > 1 && adv >= checkSize) {
      issues.push({
        type: 'advance_exceed_groupsize',
        level: 'warning',
        title: 'Lấy toàn bộ các đội trong mỗi bảng đi tiếp (' + adv + '/' + checkSize + ' đội/bảng)',
        message: 'Có bảng chỉ có ' + checkSize + ' đội nhưng lấy tới ' + adv + ' đội đi tiếp trực tiếp mỗi bảng. Không có đội nào trong bảng bị loại sau vòng bảng.',
        suggestion: 'Khuyến nghị: Giảm số đội đi tiếp mỗi bảng xuống ' + Math.max(1, checkSize - 1) + ' đội hoặc chọn phương án chia bảng chuẩn bên dưới.'
      });
    }

    // 6. Số suất vào vòng trong không thuộc lũy thừa của 2 hoặc số nhánh chuẩn
    if (![2, 4, 6, 8, 12, 16, 32].includes(slots)) {
      issues.push({
        type: 'irregular_slots',
        level: 'error',
        title: 'Số suất vào vòng trong (' + slots + ' đội) không thể tạo nhánh loại trực tiếp đối xứng',
        message: 'Sơ đồ thi đấu loại trực tiếp chuẩn bắt buộc số đội phải là lũy thừa của 2 (2, 4, 8, 16, 32) hoặc số chuẩn có vòng vé vớt (6, 12). Quy mô ' + slots + ' đội sẽ khiến vòng Bán kết/Tứ kết bị lẻ đội không thể ghép cặp.',
        suggestion: 'Khắc phục: Điều chỉnh số bảng hoặc số đội đi tiếp để tổng số suất là ' + (slots < 4 ? 2 : (slots < 6 ? 4 : (slots < 8 ? 6 : (slots < 12 ? 8 : (slots < 24 ? 16 : 32))))) + ' đội.'
      });
    }

    // 7. Chế độ Vé vớt (Wildcard) khi số suất không chia hết cho số bảng
    if (isWildcard && [4, 8, 16, 32].includes(slots) && n > slots) {
      const wcCount = slots - baseAdv * count;
      const rankVn = r => r === 1 ? 'Nhất' : r === 2 ? 'Nhì' : r === 3 ? 'Ba' : ('Hạng ' + r);
      const uneven = n % count !== 0;
      const pat = this.formatSizePattern(balancedSizes);
      issues.push({
        type: 'wildcard_mode_info',
        level: 'info',
        title: 'Chế độ Lọc Vé vớt: ' + (baseAdv >= 1 ? (count + ' đội ' + Array.from({length: baseAdv}, (_, i) => rankVn(i + 1)).join('/') + ' + ') : '') + wcCount + ' suất ' + rankVn(baseAdv + 1) + ' tốt nhất (= ' + slots + ' suất)',
        message: uneven
          ? 'Các bảng có số đội chênh 1 đội (' + pat + '). Khi so sánh vé vớt giữa các bảng, hệ thống sẽ tự động bỏ kết quả với đội xếp cuối của bảng nhiều đội hơn để đưa tất cả về cùng số trận, đồng thời tách các đội cùng bảng sang 2 nhánh đối diện ở vòng loại trực tiếp.'
          : 'Tất cả các bảng có số đội bằng nhau (' + pat + '). Hệ thống tự động chọn ' + wcCount + ' đội hạng ' + rankVn(baseAdv + 1) + ' có thành tích tốt nhất và bố trí 2 đội cùng bảng ở 2 nhánh đối diện.',
        suggestion: 'BTC cần thông báo rõ tiêu chí xét vé vớt ngay từ điều lệ giải.'
      });
    } else if (count % 2 !== 0 && count > 1) {
      issues.push({
        type: 'odd_groups_crossover',
        level: 'info',
        title: 'Số bảng lẻ (' + count + ' bảng) — Tự động tách nhánh đối diện',
        message: 'Hệ thống sẽ tự động bố trí các cặp vòng trong để hạn chế tái đấu cùng bảng ở vòng đầu.',
        suggestion: 'Gợi ý: Có thể chọn phương án 4 bảng / 8 bảng hoặc thi đấu Vòng Sơ loại nếu muốn sơ đồ chéo đối xứng tuyệt đối.'
      });
    }
  } else {
    // Single Stage
    if (curFmt === 'single_elim') {
      if (n > 2 && Math.log2(n) % 1 !== 0) {
        let nextPow = Math.pow(2, Math.ceil(Math.log2(n)));
        let byes = nextPow - n;
        issues.push({
          type: 'single_elim_byes',
          level: 'info',
          title: 'Nhánh đấu loại trực tiếp có ' + byes + ' suất miễn đấu vòng 1',
          message: 'Với ' + n + ' đội tham gia, sơ đồ nhánh ' + nextPow + ' đội sẽ có ' + byes + ' đội hạt giống được đặc cách vào thẳng vòng trong mà không cần thi đấu vòng 1.',
          suggestion: 'Nếu muốn tất cả các đội đều được thi đấu nhiều trận, bạn có thể chuyển sang cấu trúc [Thi đấu 2 giai đoạn (Chia bảng + Vòng trong)].'
        });
      }
    } else if (curFmt === 'round_robin') {
      let totalM = n * (n - 1) / 2;
      if (n >= 8) {
        issues.push({
          type: 'round_robin_too_many_matches',
          level: 'warning',
          title: 'Số trận vòng tròn rất lớn (' + totalM + ' trận cho ' + n + ' đội)',
          message: 'Thể thức vòng tròn toàn giải với ' + n + ' đội sẽ tạo ra ' + totalM + ' trận đấu. Các đội sẽ phải thi đấu liên tục nhiều trận, dễ dẫn đến quá tải thời gian và kiệt sức VĐV.',
          suggestion: 'Khuyến nghị: Chuyển sang chia bảng (Two-Stage) theo quy tắc 3–5 đội/bảng để rút ngắn số vòng đấu.'
        });
      }
    }
  }

  return issues;
 },

 estimateScheduleFeasibility(divisions, options = {}){
  const divs = Array.isArray(divisions) ? divisions : (divisions ? [divisions] : []);
  const issues = [];
  if (!divs.length) return { totalMatches: 0, totalMatchMin: 0, totalSessionMin: 0, estimatedTimeNeededOnCourts: 0, issues };

  const courts = Math.max(1, options.courtsCount || 2);
  const sessions = options.scheduleSessions || {};
  const morn = sessions.morning || { start: '08:00', end: '11:30' };
  const aft = sessions.afternoon || { start: '14:00', end: '17:30' };
  const eve = sessions.evening || { enabled: false, start: '18:30', end: '21:30' };

  const parseTimeMin = t => {
    if (!t) return 0;
    let parts = String(t).split(':').map(Number);
    return (parts[0] || 0) * 60 + (parts[1] || 0);
  };

  let mornMin = Math.max(0, parseTimeMin(morn.end) - parseTimeMin(morn.start));
  let aftMin = Math.max(0, parseTimeMin(aft.end) - parseTimeMin(aft.start));
  let eveMin = Math.max(0, parseTimeMin(eve.end) - parseTimeMin(eve.start));
  let totalSessionMin = 0;
  if (Array.isArray(options.scheduleDays) && options.scheduleDays.length) {
    for (const day of options.scheduleDays) {
      if (!day || !day.date) continue;
      if (day.morning !== false && day.morningEnabled !== false) {
        totalSessionMin += day.morningStart && day.morningEnd ? Math.max(0, parseTimeMin(day.morningEnd) - parseTimeMin(day.morningStart)) : mornMin;
      }
      if (day.afternoon !== false && day.afternoonEnabled !== false) {
        totalSessionMin += day.afternoonStart && day.afternoonEnd ? Math.max(0, parseTimeMin(day.afternoonEnd) - parseTimeMin(day.afternoonStart)) : aftMin;
      }
      if (day.evening === true || day.eveningEnabled === true || (day.evening && day.evening.enabled)) {
        totalSessionMin += day.eveningStart && day.eveningEnd ? Math.max(0, parseTimeMin(day.eveningEnd) - parseTimeMin(day.eveningStart)) : eveMin;
      }
    }
  } else {
    totalSessionMin = mornMin + aftMin + (eve.enabled ? eveMin : 0);
  }

  const durGroup = options.slotMinutesGroup || options.slotMinutes || 17;
  const durKo = options.slotMinutesKo || options.slotMinutes || 20;

  let totalMatches = 0;
  let totalMatchMin = 0;
  let hasSmallGroupOnMultiCourts = false;

  for (let div of divs) {
    if (!div) continue;
    let unplayed = (div.matches || []).filter(m => !m.score);
    if (!unplayed.length) {
      let n = (div.teams || []).filter(t => t && !t.playInEliminated).length;
      let stageType = div.stageType || (['single_elim','double_elim','round_robin'].includes(div.format) ? 'single' : 'two_stage');
      let curFmt = div.format || (stageType === 'single' ? 'single_elim' : 'two_stage_group');
      let legs = div.playTimes === 'twice' ? 2 : (div.playTimes === 'thrice' ? 3 : 1);
      if (stageType === 'two_stage') {
        let count = div.groupCount || 2;
        let sizes = this.getBalancedGroupSizes(n, count);
        let groupMatches = sizes.reduce((sum, sz) => sum + (sz * (sz - 1) / 2), 0) * legs;
        let slots = div.slots || 8;
        let koMatches = slots - 1;
        totalMatches += (groupMatches + koMatches);
        totalMatchMin += (groupMatches * durGroup + koMatches * durKo);
        if (sizes.includes(3) && courts >= 2) hasSmallGroupOnMultiCourts = true;
      } else if (curFmt === 'round_robin') {
        let mCount = (n * (n - 1) / 2) * legs;
        totalMatches += mCount;
        totalMatchMin += mCount * durGroup;
      } else if (curFmt === 'single_elim') {
        totalMatches += Math.max(0, n - 1);
        totalMatchMin += Math.max(0, n - 1) * durKo;
      }
    } else {
      totalMatches += unplayed.length;
      for (let m of unplayed) {
        totalMatchMin += (m.stage === 'ko' ? durKo : durGroup);
      }
    }
  }

  let estimatedTimeNeededOnCourts = Math.ceil(totalMatchMin / courts);
  if (totalSessionMin > 0 && estimatedTimeNeededOnCourts > totalSessionMin) {
    let overflowMin = estimatedTimeNeededOnCourts - totalSessionMin;
    issues.push({
      type: 'time_overflow',
      level: 'error',
      title: 'Nguy cơ tràn khung giờ thi đấu (Thiếu khoảng ' + overflowMin + ' phút)',
      message: 'Ước tính ' + totalMatches + ' trận đấu cần khoảng ' + estimatedTimeNeededOnCourts + ' phút thi đấu trên ' + courts + ' sân. Tuy nhiên, tổng quỹ thời gian các ca chỉ có ' + totalSessionMin + ' phút (Sáng: ' + mornMin + 'p, Chiều: ' + aftMin + 'p' + (eve.enabled ? ', Tối: ' + eveMin + 'p' : '') + ').',
      suggestion: 'Khắc phục: ' + (!eve.enabled ? 'Bật thêm Buổi tối, ' : '') + 'tăng số sân thi đấu (lên ' + (courts + 1) + ' sân), giảm số phút mỗi trận, hoặc kéo dài giờ kết thúc buổi chiều/tối.'
    });
  }

  if (hasSmallGroupOnMultiCourts && courts >= 2) {
    issues.push({
      type: 'small_group_multi_court',
      level: 'warning',
      title: 'Lưu ý thời gian nghỉ: Có bảng 3 đội xếp trên ' + courts + ' sân',
      message: 'Bảng có 3 đội không thể diễn ra 2 trận cùng lúc. Hệ thống sẽ xếp so le lần lượt trên 1 sân để các đội có đủ thời gian nghỉ theo quy ước.',
      suggestion: 'Nếu muốn 2 sân hoạt động liên tục hết công suất, nên tổ chức các bảng có từ 4 đội trở lên hoặc xếp đan xen với các nội dung khác.'
    });
  }

  return {
    totalMatches,
    totalMatchMin,
    totalSessionMin,
    estimatedTimeNeededOnCourts,
    courts,
    issues
  };
 }
};if(typeof module!=='undefined')module.exports=Engine;
if(typeof window!=='undefined')window.Engine=Engine;
