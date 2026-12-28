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
const go=(n)=>{document.body.dataset.step=n;[...$('stepper').children].forEach((li,i)=>{li.className=i+1<n?'past':i+1===n?'on':''})};
$('flash').onclick=async()=>{go(3);$('phase').textContent='Đang nạp, đừng rút cáp…';
for(let i=0;i<=20;i++){$('sheet').style.setProperty('--out',i/20);$('pct').textContent=i*5+'%';await wait(130)}
$('fin').textContent='Bản xem thử: đã nạp xong.';go(4)};
}</script>`;
const html = readFileSync(out, 'utf8');
const cut = html.lastIndexOf('</body>');
writeFileSync(out, html.slice(0, cut).replace('<head>', '<head>' + before) + after + html.slice(cut));
rmSync(dist + 'icon.png', { force: true });
