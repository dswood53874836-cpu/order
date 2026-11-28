/* A single A4 renderer is used by preview, printing and JPEG downloads. */
(function(global){
'use strict';
const W=794,H=1123,M=45,BOTTOM=1065;
const COLS=[40,105,64,113,56,220,106];
const META_COLS=[146,160,226,172];
const COLUMN_NAMES=['No.','제품','색상','사이즈','수량','비고','라벨'];
const META_FIELDS=[['발주일','date'],['현장명','site'],['담당자','person'],['납기일','delivery']];
// The A4 drawing uses 96 logical pixels per inch; document fonts are specified in points.
const HEADER={title:11*96/72,label:10*96/72,value:11*96/72,
 metaY:82,metaHeight:49,noteLabelWidth:43,notePadding:5,noteLine:18};
const ITEM_FIELDS=['product','color','size','qty','note'];
const ITEM_FONT={min:8,defaultSize:11,max:17};
const FONT='"Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
function font(ctx,size,weight=400){ctx.font=weight+' '+size+'px '+FONT;}
function textWidth(ctx,text,size){font(ctx,size);return ctx.measureText(String(text)).width;}
function fitSize(ctx,text,width,base=11){const measured=textWidth(ctx,text,base);return measured>width?base*width/measured:base;}
function wrap(ctx,text,width,size=11){
 const result=[];
 for(const paragraph of String(text||'').split('\n')){
  let line='';for(const character of paragraph){if(line&&textWidth(ctx,line+character,size)>width){result.push(line);line=character;}else line+=character;}result.push(line);
 }
 return result;
}
function noteLayout(ctx,note,width,baseSize=ITEM_FONT.defaultSize){
 const chunks=String(note||'').match(/[^,]*,|[^,]+$/g)||[''];
 let size=baseSize;for(const chunk of chunks)size=Math.min(size,fitSize(ctx,chunk.trim(),width,baseSize));
 const lines=[];let line='';
 for(const raw of chunks){const chunk=raw.trim();const candidate=line?line+' '+chunk:chunk;if(line&&textWidth(ctx,candidate,size)>width){lines.push(line);line=chunk;}else line=candidate;}
 lines.push(line);return {size,lines};
}
function itemText(ctx,key,value,width,baseSize){
 const available=width-12;
 if(key==='note'){
  const {lines,size}=noteLayout(ctx,value,available,baseSize);
  return {lines,size,line:Math.max(13,size*1.5)};
 }
 if(key==='product'||key==='size'){
  const text=String(value??'');
  const size=fitSize(ctx,text,available-2,baseSize);
  return {lines:[text],size,line:size*1.45};
 }
 return {lines:wrap(ctx,value,available,baseSize),size:baseSize,line:baseSize*1.45};
}
function getHeader(ctx,model){
 const contact=[model.person,model.phone].map(value=>String(value||'').trim()).filter(Boolean).join(' ');
 const fields=META_FIELDS.map(([label,key],i)=>{
  const value=(key==='person'?contact:model[key])||'—';
  return {label,value,size:fitSize(ctx,value,META_COLS[i]-16,HEADER.value)};
 });
 const general=wrap(ctx,model.note,W-2*M-HEADER.noteLabelWidth-14,HEADER.label);
 const noteY=HEADER.metaY+HEADER.metaHeight;
 const noteHeight=2*HEADER.notePadding+general.length*HEADER.noteLine;
 return {fields,general,noteY,noteHeight,tableY:noteY+noteHeight};
}
function paginate(ctx,model){
 const header=getHeader(ctx,model);const start=header.tableY+30;
 const itemFontSize=Number.isFinite(model.itemFontSize)
  ?Math.min(ITEM_FONT.max,Math.max(ITEM_FONT.min,model.itemFontSize))
  :ITEM_FONT.defaultSize;
 const usable=BOTTOM-start;const pages=[[]];let used=0;
 for(let groupIndex=0;groupIndex<model.groups.length;groupIndex++){
  const group=model.groups[groupIndex];
  const rowCells=group.rows.map(row=>ITEM_FIELDS.map((key,index)=>itemText(ctx,key,row[key],COLS[index+1],itemFontSize)));
  const heights=rowCells.map(cells=>Math.max(37,...cells.map(cell=>cell.lines.length*cell.line+14)));
  const label=String(group.rows[0]?.label||'');
  const labelText=itemText(ctx,'label',label,COLS[6],itemFontSize);
  const labelHeight=labelText.lines.length*labelText.line+14;
  const total=heights.reduce((a,b)=>a+b,0);
  if(total<labelHeight)heights[heights.length-1]+=labelHeight-total;
  const groupHeight=heights.reduce((a,b)=>a+b,0);
  if(groupHeight<=usable&&used+groupHeight>usable&&used){pages.push([]);used=0;}
  let rowIndex=0;
  while(rowIndex<group.rows.length){
   const chunk={number:groupIndex+1,rows:[],cells:[],heights:[],label,labelText};
   while(rowIndex<group.rows.length){
    const height=heights[rowIndex];
    if(height>usable)throw new Error('제품 '+(groupIndex+1)+'번의 비고가 한 페이지보다 깁니다. 내용을 나누어 입력해 주세요.');
    if(used+height>usable){if(chunk.rows.length)break;pages.push([]);used=0;}
    chunk.rows.push(group.rows[rowIndex]);chunk.cells.push(rowCells[rowIndex]);chunk.heights.push(height);used+=height;rowIndex++;
    if(used>=usable)break;
   }
   if(chunk.rows.length)pages[pages.length-1].push(chunk);
   if(rowIndex<group.rows.length){pages.push([]);used=0;}
  }
 }
 return {pages,header,start,usable};
}
function center(ctx,text,x,y,w,h,size=11,nowrap=false){
 text=String(text||'');
 const actual=nowrap?fitSize(ctx,text,w-12,size):size;
 const lines=nowrap?[text]:wrap(ctx,text,w-12,actual);
 drawCellText(ctx,{lines,size:actual,line:actual*1.45},x,y,w,h);
}
function drawCellText(ctx,{lines,size,line},x,y,w,h){
 font(ctx,size);ctx.fillStyle='#24382d';ctx.textAlign='center';ctx.textBaseline='middle';
 lines.forEach((text,i)=>ctx.fillText(text,x+w/2,y+h/2+(i-(lines.length-1)/2)*line));
}
function rect(ctx,x,y,w,h,fill){if(fill){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);}ctx.strokeStyle='#a9b8ac';ctx.lineWidth=.65;ctx.strokeRect(x,y,w,h);}
function headerCell(ctx,{label,value,size},x,y){
 font(ctx,HEADER.label);ctx.textAlign='left';ctx.textBaseline='top';ctx.fillStyle='#67776b';ctx.fillText(label,x+7,y+4);
 font(ctx,size);ctx.fillStyle='#24382d';ctx.fillText(value,x+7,y+25);
}
function svgContext(svg,measurement){
 const NS='http://www.w3.org/2000/svg';
 const context={font:'400 11px '+FONT,fillStyle:'#24382d',strokeStyle:'#a9b8ac',lineWidth:.65,textAlign:'left',textBaseline:'top',scale(){},measureText(value){measurement.font=this.font;return measurement.measureText(value);}};
 function rectangle(x,y,width,height,fill,stroke){const node=document.createElementNS(NS,'rect');for(const[key,value]of Object.entries({x,y,width,height,fill,stroke,'stroke-width':context.lineWidth}))node.setAttribute(key,value);svg.append(node);}
 context.fillRect=(x,y,w,h)=>rectangle(x,y,w,h,context.fillStyle,'none');
 context.strokeRect=(x,y,w,h)=>rectangle(x,y,w,h,'none',context.strokeStyle);
 context.fillText=(value,x,y)=>{const node=document.createElementNS(NS,'text');const parsed=context.font.match(/^(\d+)\s+([\d.]+)px\s+(.+)$/);const attributes={x,y,fill:context.fillStyle,'font-family':parsed?parsed[3]:FONT,'font-size':parsed?parsed[2]:11,'font-weight':parsed?parsed[1]:400,'text-anchor':context.textAlign==='center'?'middle':context.textAlign==='right'?'end':'start','dominant-baseline':context.textBaseline==='middle'?'central':context.textBaseline==='top'?'text-before-edge':'alphabetic','xml:space':'preserve'};for(const[key,val]of Object.entries(attributes))node.setAttribute(key,val);node.textContent=String(value);svg.append(node);};
 return context;
}
function draw(model,options={}){
 const measurement=document.createElement('canvas').getContext('2d');
 const layout=paginate(measurement,model);
 return layout.pages.map((chunks,pageIndex)=>{
  let canvas,ctx;
  const contentBottom=layout.start+chunks.reduce((sum,chunk)=>sum+chunk.heights.reduce((a,b)=>a+b,0),0);
  if(options.vector){
   canvas=document.createElementNS('http://www.w3.org/2000/svg','svg');
   const contentHeight=contentBottom+24;
   const visibleHeight=options.crop?Math.min(H,contentHeight):H;
   canvas.setAttribute('viewBox','0 0 '+W+' '+visibleHeight);canvas.setAttribute('width',W);canvas.setAttribute('height',visibleHeight);canvas.setAttribute('xmlns','http://www.w3.org/2000/svg');
   ctx=svgContext(canvas,measurement);
  }else{canvas=document.createElement('canvas');const inset=options.trimImage?27:0;
   canvas.width=(W-2*inset)*3;canvas.height=options.trimImage?Math.ceil((contentBottom+10)*3):H*3;
   ctx=canvas.getContext('2d');ctx.scale(3,3);
   if(options.trimImage)ctx.translate(-inset,-16);}
  ctx.fillStyle='#fff';ctx.fillRect(0,0,W,H);
  ctx.fillStyle='#24382d';ctx.textAlign='left';ctx.textBaseline='top';font(ctx,HEADER.title,600);ctx.fillText(model.type,M,32);
  font(ctx,HEADER.label);ctx.fillText('수신처',M,59);
  const recipientX=M+ctx.measureText('수신처  ').width;
  const recipient=model.recipient||'—';
  font(ctx,fitSize(ctx,recipient,(W-2*M)*.65-(recipientX-M)-2,HEADER.label));ctx.fillText(recipient,recipientX,59);
  font(ctx,HEADER.label);ctx.textAlign='right';ctx.fillText('발신처  안양 대산우드',W-M,59);
  let x=M;
  const {fields,noteY,noteHeight,general}=layout.header;
  fields.forEach((field,i)=>{rect(ctx,x,HEADER.metaY,META_COLS[i],HEADER.metaHeight);headerCell(ctx,field,x,HEADER.metaY);x+=META_COLS[i];});
  const noteX=M+HEADER.noteLabelWidth;
  rect(ctx,M,noteY,HEADER.noteLabelWidth,noteHeight);
  rect(ctx,noteX,noteY,W-M-noteX,noteHeight);
  font(ctx,HEADER.label);ctx.textAlign='left';ctx.fillStyle='#67776b';ctx.fillText('비고',M+7,noteY+HEADER.notePadding);
  ctx.fillStyle='#24382d';general.forEach((line,i)=>ctx.fillText(line,noteX+7,noteY+HEADER.notePadding+i*HEADER.noteLine));
  x=M;const names=COLUMN_NAMES;
  COLS.forEach((w,i)=>{rect(ctx,x,layout.header.tableY,w,30,'#f0f4ef');center(ctx,names[i],x,layout.header.tableY,w,30,12);x+=w;});
  let y=layout.start;const groupSeparators=[];
  chunks.forEach((chunk,chunkIndex)=>{
   if(chunkIndex>0)groupSeparators.push(y);
   const total=chunk.heights.reduce((a,b)=>a+b,0);
   rect(ctx,M,y,COLS[0],total);center(ctx,chunk.number,M,y,COLS[0],total,11,true);
   rect(ctx,W-M-COLS[6],y,COLS[6],total);drawCellText(ctx,chunk.labelText,W-M-COLS[6],y,COLS[6],total);
   chunk.cells.forEach((cells,rowIndex)=>{
    let cellX=M+COLS[0];const height=chunk.heights[rowIndex];
    cells.forEach((cell,i)=>{const width=COLS[i+1];rect(ctx,cellX,y,width,height);
     drawCellText(ctx,cell,cellX,y,width,height);cellX+=width;
    });y+=height;
   });
  });
  // Empty guide rows are visual space only and never receive document numbers.
  if(!options.trimImage&&layout.pages.length===1)while(y+37<=Math.min(BOTTOM,layout.start+333)){let cx=M;COLS.forEach(w=>{rect(ctx,cx,y,w,37);cx+=w;});y+=37;}
  // Draw group boundaries last so merged No./label cells and thin cell borders cannot cover them.
  ctx.fillStyle='#435b4a';groupSeparators.forEach(boundary=>ctx.fillRect(M,boundary-1.75,W-2*M,3.5));
  if(!options.trimImage){font(ctx,9);ctx.fillStyle='#6b7c70';ctx.textAlign='right';ctx.textBaseline='top';ctx.fillText((pageIndex+1)+' / '+layout.pages.length,W-M,1084);}
  canvas.setAttribute('role','img');canvas.setAttribute('aria-label',model.type+' '+(pageIndex+1)+'페이지. 현장 '+(model.site||'미입력')+'. 제품 '+model.groups.reduce((n,g)=>n+g.rows.length,0)+'개.');
  return canvas;
 });
}
function filename(model){return [String(model.date||'').replace(/-/g,''),String(model.recipient||'').trim()||'수신처미입력',String(model.site||'').trim()||'현장미입력'].join('_').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');}
function download(blob,name){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
function jpeg(canvas){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('JPG 생성에 실패했습니다.')),'image/jpeg',.96));}
// Store-only ZIP: multiple JPG pages are downloaded in one user action.
const crcTable=Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc32(bytes){let c=0xffffffff;for(const b of bytes)c=crcTable[(c^b)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function binaryHeader(size){const a=new Uint8Array(size);return {a,v:new DataView(a.buffer)};}
function zip(files){
 const local=[],central=[];let offset=0,centralSize=0;
 for(const file of files){const name=new TextEncoder().encode(file.name),crc=crc32(file.bytes),size=file.bytes.length;
  const h=binaryHeader(30);h.v.setUint32(0,0x04034b50,true);h.v.setUint16(4,20,true);h.v.setUint16(6,0x800,true);h.v.setUint32(14,crc,true);h.v.setUint32(18,size,true);h.v.setUint32(22,size,true);h.v.setUint16(26,name.length,true);local.push(h.a,name,file.bytes);
  const c=binaryHeader(46);c.v.setUint32(0,0x02014b50,true);c.v.setUint16(4,20,true);c.v.setUint16(6,20,true);c.v.setUint16(8,0x800,true);c.v.setUint32(16,crc,true);c.v.setUint32(20,size,true);c.v.setUint32(24,size,true);c.v.setUint16(28,name.length,true);c.v.setUint32(42,offset,true);central.push(c.a,name);centralSize+=46+name.length;offset+=30+name.length+size;
 }
 const end=binaryHeader(22);end.v.setUint32(0,0x06054b50,true);end.v.setUint16(8,files.length,true);end.v.setUint16(10,files.length,true);end.v.setUint32(12,centralSize,true);end.v.setUint32(16,offset,true);
 return new Blob([...local,...central,end.a],{type:'application/zip'});
}
async function saveJpg(model){
 const pages=draw(model,{trimImage:true});
 const base=filename(model);
 if(pages.length===1){download(await jpeg(pages[0]),base+'.jpg');return 'JPG 다운로드를 시작했습니다.';}
 const files=[];for(let i=0;i<pages.length;i++)files.push({name:base+'_'+String(i+1).padStart(2,'0')+'.jpg',bytes:new Uint8Array(await(await jpeg(pages[i])).arrayBuffer())});
 download(zip(files),base+'_JPG.zip');return pages.length+'페이지 JPG를 ZIP 파일로 다운로드합니다.';
}
function png(canvas){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('복사할 이미지 생성에 실패했습니다.')),'image/png'));}
function copyImage(model){
 if(!global.navigator?.clipboard?.write||typeof global.ClipboardItem!=='function')throw new Error('이 환경에서는 이미지 복사를 지원하지 않습니다. 온라인 앱을 브라우저로 열거나 JPG 저장을 이용해 주세요.');
 if(typeof global.ClipboardItem.supports==='function'&&!global.ClipboardItem.supports('image/png'))throw new Error('이 브라우저는 이미지 복사를 지원하지 않습니다. JPG 저장을 이용해 주세요.');
 const snapshot=JSON.parse(JSON.stringify(model));let pageCount=1,reduced=false;
 // Start clipboard.write inside the click gesture; create the PNG asynchronously.
 const imagePromise=Promise.resolve(document.fonts?.ready).then(async()=>{
  const pages=draw(snapshot,{trimImage:true});pageCount=pages.length;
  if(pageCount===1)return png(pages[0]);
  const width=Math.max(...pages.map(page=>page.width));
  const height=pages.reduce((total,page)=>total+page.height,0);
  const ratio=Math.min(1,16384/height,Math.sqrt(32000000/(width*height)));reduced=ratio<1;
  const combined=document.createElement('canvas');combined.width=Math.max(1,Math.floor(width*ratio));combined.height=Math.max(1,Math.floor(height*ratio));
  const context=combined.getContext('2d');if(!context)throw new Error('복사할 이미지 생성에 실패했습니다.');
  context.fillStyle='#fff';context.fillRect(0,0,combined.width,combined.height);
  let y=0;for(const page of pages){context.drawImage(page,0,y,page.width*ratio,page.height*ratio);y+=page.height*ratio;}
  return png(combined);
 });
 imagePromise.catch(()=>{});
 const item=new global.ClipboardItem({'image/png':imagePromise});
 return global.navigator.clipboard.write([item]).then(()=>pageCount===1?'이미지를 복사했습니다. 원하는 곳에 붙여넣기 하세요.':pageCount+'페이지를 세로로 이어 복사했습니다.'+(reduced?' 이미지가 길어 자동 축소했습니다. 원본 해상도가 필요하면 JPG 저장을 이용해 주세요.':''));
}
async function print(pages,model){
 document.querySelector('.dw-print-surface')?.remove();
 const surface=document.createElement('div');surface.className='dw-print-surface';
 for(const page of pages){const image=document.createElement('img');image.src=page.toDataURL('image/png');image.alt=model.type;surface.append(image);}
 document.body.append(surface);await Promise.all([...surface.children].map(img=>img.decode()));
 const oldTitle=document.title;document.title=filename(model);
 const cleanup=()=>{surface.remove();document.title=oldTitle;};window.addEventListener('afterprint',cleanup,{once:true});
 window.print();
}
global.OrderOutput={draw,saveJpg,copyImage,print,filename,download,zip,paginate,noteLayout,fitSize,wrap,itemFont:ITEM_FONT,
 geometry:{width:W,margin:M,bottom:BOTTOM,columns:COLS,metaColumns:META_COLS,columnNames:COLUMN_NAMES,metaFields:META_FIELDS,header:HEADER}};
})(globalThis);
