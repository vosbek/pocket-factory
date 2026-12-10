// Pointer positions stay in CSS pixels so touch, high-DPI and desktop share a camera scale.
let panEnabled=false;
const touches=new Map();
let baseline=null;
function gestureHint(){
  $('hint').textContent=panEnabled?'Drag to pan · '+(phone?'Pinch':'Scroll')+' to zoom':
    phone?'Drag to turn · Two fingers to pan or zoom':'Drag to turn · Shift-drag to pan · Scroll to zoom';
  $('pan').setAttribute('aria-pressed',String(panEnabled));
  canvas.setAttribute('aria-label','Interactive diorama of '+CITY.name+'. Arrow keys '+(panEnabled?'pan':'turn')+', Shift and arrows pan, plus and minus zoom, Home resets.');
}
$('pan').onclick=()=>{panEnabled=!panEnabled;gestureHint()};
gestureHint();
function pointerPair(){
  const [a,b]=touches.values();
  if(!a)return null;
  return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}:{...a,dist:0};
}
function rebase(c){const p=pointerPair();baseline=p?{p,c:{...c}}:null}
function panFrom(c,from,to,zoom){
  const rect=canvas.getBoundingClientRect(),cx=rect.left+rect.width/2,cy=rect.top+rect.height/2;
  const k=Math.sqrt(1.5)*Math.min(rect.width/302,rect.height/202);
  const r=((from.x-cx)/c.zoom-(to.x-cx)/zoom)/k;
  const u=((to.y-cy)/zoom-(from.y-cy)/c.zoom)/k;
  const a=c.yaw*Math.PI/180,b=c.pitch*Math.PI/180;
  return {...c,zoom,x:c.x-r*Math.sin(a)-u*Math.sin(b)*Math.cos(a),
    y:c.y+r*Math.cos(a)-u*Math.sin(b)*Math.sin(a),z:c.z+u*Math.cos(b)};
}
canvas.onpointerdown=e=>{
  if(e.button!==0||touches.size>=2)return;
  canvas.setPointerCapture(e.pointerId);touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  rebase(touches.size===1?camera:goal);
};
canvas.onpointermove=e=>{
  if(!touches.has(e.pointerId)||!baseline)return;
  touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const p=pointerPair(),{c,p:start}=baseline,dx=p.x-start.x,dy=p.y-start.y;
  if(!p.dist&&Math.hypot(dx,dy)<2)return;
  freeView();
  if(p.dist||panEnabled||e.shiftKey){
    const zoom=p.dist?Math.max(minZoom,Math.min(maxZoom,c.zoom*p.dist/start.dist)):c.zoom;
    goal=panFrom(c,start,p,zoom);
  }else goal={...c,yaw:c.yaw-dx*.36,pitch:Math.max(12,Math.min(74,c.pitch+dy*.22))};
  redraw();
};
canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
  if(touches.delete(e.pointerId))rebase(goal);
};
