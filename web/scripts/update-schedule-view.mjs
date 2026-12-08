import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../../');
const htmlPath = path.join(rootDir, 'index.html');
const deskPath = path.join(rootDir, 'DTR-Tournament-Desk.html');
const artifactWeb = '/Users/lecminh/.gemini/antigravity/brain/20524809-ea04-4e4a-8141-8add7228228a/web-app.html';
const artifactIdx = '/Users/lecminh/.gemini/antigravity/brain/20524809-ea04-4e4a-8141-8add7228228a/index.html';
const appJsPath = path.join(__dirname, '../public/app.js');

const scheduleCode = `let scheduleView = 'grid';
function setScheduleView(v){
  scheduleView = v;
  renderScheduleTable();
}

function schedule(){
  let allItems=state.divisions.flatMap(x=>x.matches.map(m=>({...m,div:x}))).sort((a,b)=>(a.time||'z').localeCompare(b.time||'z'));
  let filterText=(scheduleFilter||'').trim().toLowerCase();
  let items=filterText?allItems.filter(m=>team(m.a).toLowerCase().includes(filterText)||team(m.b).toLowerCase().includes(filterText)||(m.court&&String(m.court).includes(filterText))||(m.div.name&&m.div.name.toLowerCase().includes(filterText))):allItems;
  return \`<div class="row"><div><h2>Lịch thi đấu toàn giải</h2><span class="muted">\${allItems.length} trận đấu · \${allItems.filter(m=>m.score).length} trận hoàn thành</span></div>
  <div class="actions">
    <input class="search-box" placeholder="🔍 Tìm đội, sân, nội dung..." value="\${esc(scheduleFilter)}" oninput="scheduleFilter=this.value;renderScheduleTable()">
    <div class="schedule-view-tabs">
      <button class="\${scheduleView==='grid'?'active':''}" onclick="setScheduleView('grid')">⊞ Theo khung giờ & sân (Cột)</button>
      <button class="\${scheduleView==='list'?'active':''}" onclick="setScheduleView('list')">☰ Danh sách dòng</button>
    </div>
    <button onclick="refreshScores()">↻ Cập nhật tỉ số</button>
    <button onclick="exportSchedule()">↓ Xuất CSV</button>
    \${isOwner?'<button class="primary" onclick="scheduleDialog()">◷ Xếp lịch tự động</button>':''}
  </div></div>
  <div id="scheduleList">\${renderScheduleItems(items)}</div>\`;
}

function renderScheduleItems(items){
  if(!items.length)return \`<div class="panel">\${empty('Chưa có trận đấu','Lịch thi đấu sẽ xuất hiện tại đây khi Ban tổ chức công bố hoặc xếp lịch.')}</div>\`;

  if(scheduleView==='list'){
    return \`<div class="panel">\` + items.map(m=>\`<div class="schedule-row"><div><b>\${m.time?new Date(m.time).toLocaleTimeString('vi-VN',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Ho_Chi_Minh'}):'—:—'}</b><small>\${m.time?new Date(m.time).toLocaleDateString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'Chưa xếp giờ'}</small></div>
    <div><span class="tag">\${m.court?'Sân '+m.court:'Chưa xếp sân'}</span><small>\${m.stage==='group'?'Bảng '+esc(m.group):roundName(m.div,m.round)}</small></div>
    <div><span class="match-team">\${esc(team(m.a))} <span class="muted">vs</span> \${esc(team(m.b))}</span><small>\${esc(m.div.name)}</small></div>
    <div class="actions" style="justify-content:flex-end">
      \${m.score?\`<span class="score-badge">\${m.score[0]} – \${m.score[1]}</span>\${m.forfeit?'<small class="muted">(bỏ)</small>':''}\`:'<span class="score-badge pending">Chờ đấu</span>'}
      \${isOwner?\`<button onclick="editTime('\${m.div.id}','\${m.id}')">Giờ</button><button class="primary" onclick="scoreDialog('\${m.div.id}','\${m.id}')">\${m.score?'Sửa':'Điểm'}</button>\`:''}
    </div></div>\`).join('') + \`</div>\`;
  }

  let slotsMap = new Map();
  for (const m of items) {
    let key = m.time || '__unscheduled__';
    if (!slotsMap.has(key)) slotsMap.set(key, []);
    slotsMap.get(key).push(m);
  }

  let html = '';
  for (const [timeKey, slotMatches] of slotsMap.entries()) {
    slotMatches.sort((a,b)=>(a.court||999)-(b.court||999));
    const numCourts = slotMatches.length;

    let formattedTime, formattedDate, isUnscheduled = (timeKey === '__unscheduled__');
    if (isUnscheduled) {
      formattedTime = 'Chưa xếp giờ';
      formattedDate = 'Các trận chờ sắp xếp khung giờ & sân';
    } else {
      const d = new Date(timeKey);
      formattedTime = d.toLocaleTimeString('vi-VN', {hour:'2-digit', minute:'2-digit', timeZone:'Asia/Ho_Chi_Minh'});
      formattedDate = d.toLocaleDateString('vi-VN', {weekday:'long', day:'2-digit', month:'2-digit', year:'numeric', timeZone:'Asia/Ho_Chi_Minh'});
    }

    let gridStyle = numCourts <= 4 
      ? \`grid-template-columns: repeat(\${numCourts}, minmax(0, 1fr));\` 
      : \`grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));\`;

    html += \`
    <div class="time-slot-block">
      <div class="time-slot-header">
        <div class="time-slot-title">
          <span class="time-badge">\${isUnscheduled ? '◷ —:—' : '◷ ' + formattedTime}</span>
          <span class="date-text">\${formattedDate}</span>
        </div>
        <span class="court-count-tag">
          \${isUnscheduled ? \`\${numCourts} trận chưa xếp giờ\` : \`\${numCourts} sân thi đấu cùng khung giờ\`}
        </span>
      </div>

      <div class="time-slot-grid" style="\${gridStyle}">
        \${slotMatches.map(m => {
          const isDone = Boolean(m.score);
          const winA = isDone && m.score[0] > m.score[1];
          const winB = isDone && m.score[1] > m.score[0];
          return \`
          <div class="court-match-card \${isDone ? 'finished' : 'pending'}">
            <div class="court-header">
              <span class="court-pill">\${m.court ? '🏀 Sân ' + m.court : 'Chưa xếp sân'}</span>
              <span class="stage-tag">\${m.stage === 'group' ? 'Bảng ' + esc(m.group) : roundName(m.div, m.round)}</span>
            </div>
            <div class="match-division-name" title="\${esc(m.div.name)}">\${esc(m.div.name)}</div>
            
            <div class="match-teams-box">
              <div class="team-row \${winA ? 'winner' : ''}">
                <span class="team-name" title="\${esc(team(m.a))}">\${esc(team(m.a))}</span>
                <b class="team-score">\${isDone ? m.score[0] : '—'}</b>
              </div>
              <div class="team-vs-divider"><span>vs</span></div>
              <div class="team-row \${winB ? 'winner' : ''}">
                <span class="team-name" title="\${esc(team(m.b))}">\${esc(team(m.b))}</span>
                <b class="team-score">\${isDone ? m.score[1] : '—'}</b>
              </div>
            </div>

            <div class="court-card-footer">
              <div>
                \${isDone ? 
                  \`<span class="score-badge">\${m.score[0]} : \${m.score[1]}\${m.forfeit ? ' (bỏ)' : ''}</span>\` : 
                  \`<span class="score-badge pending">Chờ đấu</span>\`
                }
              </div>
              \${isOwner ? \`
                <div class="card-actions">
                  <button onclick="editTime('\${m.div.id}','\${m.id}')">Giờ</button>
                  <button class="primary" onclick="scoreDialog('\${m.div.id}','\${m.id}')">\${isDone ? 'Sửa' : 'Điểm'}</button>
                </div>
              \` : ''}
            </div>
          </div>
          \`;
        }).join('')}
      </div>
    </div>
    \`;
  }
  return html;
}

function renderScheduleTable(){
  let el=$('#scheduleList');if(!el)return render();
  let allItems=state.divisions.flatMap(x=>x.matches.map(m=>({...m,div:x}))).sort((a,b)=>(a.time||'z').localeCompare(b.time||'z'));
  let filterText=(scheduleFilter||'').trim().toLowerCase();
  let items=filterText?allItems.filter(m=>team(m.a).toLowerCase().includes(filterText)||team(m.b).toLowerCase().includes(filterText)||(m.court&&String(m.court).includes(filterText))||(m.div.name&&m.div.name.toLowerCase().includes(filterText))):allItems;
  el.innerHTML=renderScheduleItems(items);
}

function scheduleDialog(){
  if(!isOwner)return;
  dialog(\`<h2>Xếp lịch tự động</h2><p class="muted">Áp dụng cho các trận vòng bảng chưa có kết quả trong ngày được chọn.</p><form onsubmit="event.preventDefault();autoSchedule()"><div class="form-grid"><label>Ngày thi đấu<input id="sdate" type="date" required value="\${d().date}"></label><label>Giờ bắt đầu (Việt Nam)<input id="stime" type="time" required value="08:00"></label><label>Số sân<input id="scourts" type="number" min="1" max="20" value="2" required></label><label>Thời lượng một lượt (phút)<input id="sduration" type="number" min="10" max="180" value="20" required></label><label>Nghỉ tối thiểu giữa hai trận (phút)<input id="srest" type="number" min="0" max="180" value="20" required></label></div><button class="primary">Tạo lịch trong ngày</button></form>\`);
}
function autoSchedule(){
  if(!isOwner)return;
  let date=$('#sdate').value,divs=state.divisions.filter(x=>x.date===date);let items=divs.flatMap(x=>x.matches.filter(m=>m.stage==='group'));if(!items.length)return toast('Ngày này chưa có trận vòng bảng.');if(items.some(m=>m.score))return toast('Có trận đã đấu; chỉnh giờ từng trận để giữ lịch sử.');Engine.schedule(items,Date.parse(date+'T'+$('#stime').value+':00+07:00'),+$('#sduration').value,+$('#scourts').value,+$('#srest').value);state.slotMinutes=+$('#sduration').value;state.restMinutes=+$('#srest').value;close();save();render();toast('Đã xếp lịch '+items.length+' trận.');
}
function editTime(div,id){
  if(!isOwner)return;
  let m=state.divisions.find(x=>x.id===div).matches.find(m=>m.id===id);let local=m.time?new Date(Date.parse(m.time)+7*3600000).toISOString().slice(0,16):d().date+'T08:00';dialog(\`<h2>Điều chỉnh lịch</h2><p>\${esc(team(m.a))} — \${esc(team(m.b))}</p><form onsubmit="event.preventDefault();setTime('\${div}','\${id}')"><label>Ngày giờ (Việt Nam)<input id="mtime" type="datetime-local" required value="\${local}"></label><label>Sân<input id="mcourt" type="number" min="1" max="20" required value="\${m.court||1}"></label><button class="primary">Lưu lịch</button></form>\`);
}
function setTime(div,id){
  if(!isOwner)return;
  let x=state.divisions.find(x=>x.id===div),m=x.matches.find(m=>m.id===id),at=Date.parse($('#mtime').value+':00+07:00'),court=+$('#mcourt').value,dur=(state.slotMinutes||20)*60000,rest=(state.restMinutes||20)*60000;
  for(let other of state.divisions.flatMap(x=>x.matches)){if(other.id===id||!other.time)continue;let gap=Math.abs(at-Date.parse(other.time));if(other.court===court&&gap<dur)return toast('Trùng thời gian sử dụng sân.');if([m.a,m.b].filter(Boolean).some(t=>[other.a,other.b].includes(t))&&gap<dur+rest)return toast('Trùng đội hoặc chưa đủ thời gian nghỉ.')}
  m.time=new Date(at).toISOString();m.court=court;close();save();render();toast('Đã lưu lịch trận đấu');
}
`;

function replaceSchedule(filePath) {
  if (!fs.existsSync(filePath)) return;
  let content = fs.readFileSync(filePath, 'utf8');
  const startTag = 'function schedule(){';
  const endTag = 'function results(){';
  const sIdx = content.indexOf(startTag);
  const eIdx = content.indexOf(endTag);
  if (sIdx !== -1 && eIdx !== -1) {
    content = content.slice(0, sIdx) + scheduleCode + '\n\n' + content.slice(eIdx);
    fs.writeFileSync(filePath, content, 'utf8');
    console.log('Updated schedule() in:', filePath);
  } else {
    console.warn('Could not find schedule block in:', filePath);
  }
}

replaceSchedule(htmlPath);
replaceSchedule(deskPath);
replaceSchedule(artifactWeb);
replaceSchedule(artifactIdx);
replaceSchedule(appJsPath);
console.log('All files updated successfully!');
