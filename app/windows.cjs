
const koffi = require('koffi');
const user = koffi.load('user32.dll');
const rect = koffi.struct('CompanionRect', { left: 'long', top: 'long', right: 'long', bottom: 'long' });
const foreground = user.func('__stdcall', 'GetForegroundWindow', 'void *', []);
const rectangle = user.func('__stdcall', 'GetWindowRect', 'bool', ['void *', koffi.out(koffi.pointer(rect))]);
const visible = user.func('__stdcall', 'IsWindowVisible', 'bool', ['void *']);
const iconic = user.func('__stdcall', 'IsIconic', 'bool', ['void *']);
const pidOf = user.func('__stdcall', 'GetWindowThreadProcessId', 'uint32_t', ['void *', koffi.out(koffi.pointer('uint32_t'))]);
const className=user.func('__stdcall','GetClassNameW','int',['void *','void *','int']);
function isDesktop(hwnd){
  if(!hwnd)return false;
  const buf=Buffer.alloc(200),n=className(hwnd,buf,100);
  return /^(?:Progman|WorkerW|Shell_TrayWnd|Shell_SecondaryTrayWnd)$/i.test(buf.toString('utf16le',0,2*n));
}
function capture() {
  const hwnd = foreground();
  if (!hwnd) return null;
  const pid = [0];
  pidOf(hwnd, pid);
  return pid[0] && pid[0] !== process.pid && !isDesktop(hwnd) ? hwnd : null;
}
function bounds(hwnd, screen) {
  if (!hwnd || !visible(hwnd) || iconic(hwnd)) return null;
  const box = {};
  if (extended(hwnd,9,box,16)!==0 && !rectangle(hwnd, box)) return null;
  const a = screen.screenToDipPoint({ x: box.left, y: box.top });
  const b = screen.screenToDipPoint({ x: box.right, y: box.bottom });
  if (b.x - a.x < 200 || b.y - a.y < 140) return null;
  return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y };
}
const getTitle = user.func('__stdcall', 'GetWindowTextW', 'int', ['void *','void *','int']);
function title(hwnd) {
  if (!hwnd || iconic(hwnd) || !visible(hwnd)) return '';
  const chars = Buffer.alloc(400);
  const length = getTitle(hwnd,chars,200);
  return length > 0 ? chars.toString('utf16le',0,length * 2).trim() : '';
}
const mouseState=user.func('__stdcall','GetAsyncKeyState','short',['int']);
function leftDown(){return (mouseState(1)&0x8000)!==0}
function pressed(){return !!((mouseState(1)|mouseState(2)|mouseState(4))&0x8000)}
const nextWindow=user.func('__stdcall','GetWindow','void *',['void *','uint32_t']);
function under(handle,point,screen){
  let h=handle.readBigUInt64LE();
  for(let i=0;i<256&&h;i++){
    h=nextWindow(h,2);if(!h)break;
    const pid=[0];pidOf(h,pid);if(pid[0]===process.pid||!visible(h)||iconic(h))continue;
    const box=bounds(h,screen);
    if(box&&!isDesktop(h)&&point.x>=box.x&&point.x<box.x+box.width&&point.y>=box.y&&point.y<box.y+box.height&&title(h)&&title(h)!=='Program Manager')return h;
  }
  return null;
}
// Raise only on show or when another process gains focus. Never steal activation.
const setPos=user.func('__stdcall','SetWindowPos','bool',['void *','intptr_t','int','int','int','int','uint32_t']);
// SWP_NOSIZE avoids scaling an already rounded DIP rectangle back to
// physical pixels on every move at 125/150% display scaling.
function move(win,x,y,screen){
  const p=screen.dipToScreenPoint({x,y});
  return setPos(win.getNativeWindowHandle().readBigUInt64LE(),0,p.x|0,p.y|0,0,0,0x0215);
}
function raise(win){
  if(win && !win.isDestroyed() && win.isVisible())
    setPos(win.getNativeWindowHandle().readBigUInt64LE(),-1,0,0,0,0,0x13);
}
function activeId(){return foreground() || 0n}
const dwm=koffi.load('dwmapi.dll');
const extended=dwm.func('__stdcall','DwmGetWindowAttribute','long',['void *','uint32_t',koffi.out(koffi.pointer(rect)),'uint32_t']);
module.exports = { move,leftDown,isDesktop,raise,activeId,under,pressed,capture, bounds, title };