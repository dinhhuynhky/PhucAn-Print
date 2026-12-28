// Puts the three surfaces under one page: preview/dist/index.html.
import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
const here = new URL('.', import.meta.url).pathname;
const dist = here + 'dist/';
renameSync(dist + 'index.html', dist + 'device.html');
copyFileSync(here + 'shell.html', dist + 'index.html');
for (const f of ['device.html', 'setup.html']) writeFileSync(dist + f, readFileSync(dist + f, 'utf8').replace(/ *<link rel="icon"[^>]*>\n/, ''));

const out = dist + 'flasher.html';
execFileSync('node', [here + '../../flasher/build.mjs', out, '--no-firmware'], { stdio: 'inherit' });
// no USB in the preview: flashing and finding are acted out
const before = `<script>Object.defineProperty(navigator,'serial',{value:{},configurable:true});
addEventListener('message',(e)=>{if(e.source===parent&&/^(light|dark)$/.test(e.data?.theme))document.documentElement.dataset.theme=e.data.theme});parent.postMessage({ready:true},'*')</script>`;
const after = `<script>{
const $=(id)=>document.getElementById(id),wait=(ms)=>new Promise((r)=>setTimeout(r,ms));
$('flash').onclick=async()=>{$('flash').disabled=true;$('done').hidden=true;$('phase').className='';
$('phase').textContent='Đang kết nối với mạch…';await wait(900);
for(let i=0;i<=20;i++){$('sheet').style.setProperty('--out',i/20);$('bar').value=i/20;$('phase').textContent='Đang nạp '+i*5+'%, đừng rút cáp…';await wait(130)}
$('phase').textContent='Đã nạp xong bản 25/12/2026.2';$('phase').className='ok';$('done').hidden=false;$('kept').hidden=$('wipe').checked;$('flash').disabled=false};
$('find').onclick=async()=>{$('where').className='';$('where').textContent='Đang hỏi mạch, có thể mất tới 30 giây…';await wait(1500);
$('where').className='ok';$('where').innerHTML='Mạch đang ở <a>http://192.168.1.45/</a>. Máy tính cần ở cùng mạng để mở.'}
}</script>`;
const html = readFileSync(out, 'utf8');
const cut = html.lastIndexOf('</body>');
writeFileSync(out, html.slice(0, cut).replace('<head>', '<head>' + before) + after + html.slice(cut));
rmSync(dist + 'icon.png', { force: true });
