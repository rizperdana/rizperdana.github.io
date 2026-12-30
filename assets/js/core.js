const $=(s,c=document)=>c.querySelector(s),$$=(s,c=document)=>[...c.querySelectorAll(s)],R=document.documentElement;
const theme=(t,s)=>{R.dataset.theme=t;if(s)try{localStorage.setItem('rp-theme',t)}catch(_){}$$('[data-theme-toggle]').forEach(b=>b.setAttribute('aria-pressed',t==='light'))};
theme(R.dataset.theme||'light');
let toast,timer;
function showToast(m){if(!toast){toast=document.createElement('div');toast.className='toast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');document.body.append(toast)}toast.textContent=m;toast.dataset.open='true';clearTimeout(timer);timer=setTimeout(()=>toast.dataset.open='false',2200)}
window.showToast=showToast;
async function copyText(t,m){let ok=false;try{await navigator.clipboard.writeText(t);ok=true}catch(_){}if(!ok){const a=document.createElement('textarea');a.value=t;a.style.cssText='position:fixed;opacity:0';document.body.append(a);a.select();try{ok=document.execCommand('copy')}catch(_){}a.remove()}if(m)showToast(ok?m:'Copy unavailable')}
window.rpCopy=copyText;
const CMDS=[['Home','Index','./'],['PIN','SourceSage','https://pin.sourcesage.co/'],['COLLAGE','Live','https://rizperdana.github.io/COLLAGE/'],['BloodyDocs','Live','https://rizperdana.github.io/bloodydocs/'],['Wikwok','Live','https://rizperdana.github.io/wikwok/'],['Curriculum Vitae','cv.html','./cv.html'],['Blog','blog','./blog/index.html'],['GitHub','@rizperdana','https://github.com/rizperdana'],['Toggle Theme','Dark / Light','']];
function initReveal(){const es=$$('.reveal');if(!('IntersectionObserver' in window)){es.forEach(e=>e.dataset.revealed='true');return}const io=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){e.target.dataset.revealed='true';io.unobserve(e.target)}},{threshold:.08});es.forEach(e=>{if(e.dataset.revealed!=='true')io.observe(e)})}
document.addEventListener('click',e=>{if(e.target.closest('[data-theme-toggle]'))theme(R.dataset.theme==='dark'?'light':'dark',true);else{const c=e.target.closest('[data-copy]');if(c)copyText(c.dataset.copy,c.dataset.copyMsg||'Copied')}});
function initCmdk(){const d=$('#cmdk');if(!d||typeof d.showModal!=='function')return;const i=$('#cmdk-input',d),l=$('#klist',d);let it=[],n=0;
const draw=(q='')=>{const s=q.trim().toLowerCase();it=CMDS.filter(c=>!s||c[0].toLowerCase().includes(s)||c[1].toLowerCase().includes(s));n=0;l.textContent='';if(!it.length){const x=document.createElement('li');x.className='kempty';x.textContent='No matches';l.append(x);return}it.forEach((c,k)=>{const li=document.createElement('li'),b=document.createElement('button'),a=document.createElement('span'),h=document.createElement('span');b.type='button';b.className='kitem';b.dataset.active=k===0;a.textContent=c[0];h.className='khint';h.textContent=c[1];b.append(a,h);b.onclick=()=>run(c);li.append(b);l.append(li)})};
const move=v=>{const bs=$$('.kitem',l);if(!bs.length)return;n=(n+v+bs.length)%bs.length;bs.forEach((b,k)=>b.dataset.active=k===n);bs[n].scrollIntoView({block:'nearest'})};
const run=c=>{d.close();if(!c[2]){theme(R.dataset.theme==='dark'?'light':'dark',true);return}if(c[2]==='./'&&/\/(index\.html)?$/.test(location.pathname)){scrollTo({top:0,behavior:'smooth'});return}if(/^https?:/.test(c[2]))open(c[2],'_blank','noopener');else location.href=c[2]};
const openDlg=()=>{if(d.open)return;i.value='';draw();d.showModal();i.focus()};
d.addEventListener('click',e=>{if(e.target===d)d.close()});
i.addEventListener('input',()=>draw(i.value));
i.addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();move(1)}else if(e.key==='ArrowUp'){e.preventDefault();move(-1)}else if(e.key==='Enter'){e.preventDefault();if(it[n])run(it[n])}});
document.addEventListener('click',e=>{if(e.target.closest('[data-cmdk-open]')){e.preventDefault();openDlg()}});
document.addEventListener('keydown',e=>{const t=e.target,ty=t&&(/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)||t.isContentEditable);if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();d.open?d.close():openDlg()}else if(e.key==='/'&&!ty&&!d.open){e.preventDefault();openDlg()}})}
window.rpReveal=initReveal;
const boot=()=>{theme(R.dataset.theme||'light');initReveal();initCmdk()};
document.readyState==='loading'?document.addEventListener('DOMContentLoaded',boot):boot();
