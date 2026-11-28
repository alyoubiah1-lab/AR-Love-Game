import {auth,db,signInWithEmailAndPassword,onAuthStateChanged,signOut} from './firebase-client.mjs';
import * as fs from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import {ids,names} from './identity.mjs';
import {categories,questions} from './questions.mjs';
import {$,node,button,group,label,select,dateKey,stamp,time} from './ui.mjs';
import {openChat, openAlbum, sendChat, chatRow} from './memories.mjs';
import {openJournal, openCapsules, exportData, journal} from './journal.mjs';
import {openGames} from './games.mjs';

if (location.hostname === 'localhost' && new URLSearchParams(location.search).has('emulator')) {
  const {connectAuthEmulator} = await import('https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js');
  connectAuthEmulator(auth,'http://localhost:9099',{disableWarnings:true});
  fs.connectFirestoreEmulator(db,'localhost',8080);
}

const ctx = {
  fs, ids, names,
  col: (...path) => fs.collection(db,...path),
  doc: (...path) => fs.doc(db,...path),
  answers: new Map(), favorites:new Set(), messages:new Map(),
  session:0, viewSession:0, progress:new Map(), viewStops:[], stops:[], uid:null, readAt:null,
  notice: value => $('notice').textContent = value,
  async run(action, success) {
    const session = ctx.session;
    try {
      const result = await action();
      if (success && ctx.session === session) ctx.notice(success);
      return result ?? true;
    } catch (error) {
      if (ctx.session !== session) return false;
      const messages = {
        'permission-denied':'ليس لديك إذن لتنفيذ هذه العملية.',
        'resource-exhausted':'بلغ المشروع حد الاستخدام. جرّب لاحقًا.',
        'unavailable':'الخدمة غير متاحة الآن. تحقق من الاتصال.',
        'auth/invalid-credential':'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
        'auth/too-many-requests':'محاولات كثيرة. جرّب لاحقًا.',
        'auth/network-request-failed':'تعذر الاتصال بخدمة الدخول.'
      };
      ctx.notice(messages[error.code] || error.publicMessage || 'تعذر إتمام العملية. حاول مجددًا.');
      return false;
    }
  },
  listen(ref, action, scoped = true, metadata = false) {
    const session = ctx.session, view = ctx.viewSession;
    const active = () => session === ctx.session && (!scoped || view === ctx.viewSession);
    const stop = fs.onSnapshot(ref,{includeMetadataChanges:metadata}, snapshot => {
      if (active()) action(snapshot);
    }, error => {
      if (active()) void ctx.run(() => Promise.reject(error));
    });
    const list = scoped ? ctx.viewStops : ctx.stops;
    const release = () => {
      stop();
      const index = list.indexOf(release);
      if (index >= 0) list.splice(index,1);
    };
    list.push(release);
    return release;
  },
  activeView() {
    const session = ctx.session, view = ctx.viewSession;
    return () => session === ctx.session && view === ctx.viewSession;
  }
};

const sections = {
  home:'الرئيسية', questions:'تساؤلات', chat:'المحادثة', album:'الألبوم',
  games:'الألعاب', journal:'حياتنا', backup:'النسخ الاحتياطي'
};
let page = 'home', selectedId = questions[0].id, journalSection = 'diary';
let updateHome = () => {}, updateQuestions = () => {}, updateChat = () => {};
let readPending = false, unread = 0;
const questionById = new Map(questions.map(item => [item.id,item]));
function nav() {
  $('nav').replaceChildren(...Object.entries(sections).map(([key,title]) => {
    const item = button(key === 'chat' && unread ? `${title} (${unread})` : title, () => show(key));
    if (key === page) item.setAttribute('aria-current','page');
    return item;
  }));
}
function redrawUnread() {
  unread = [...ctx.messages.values()].filter(row =>
    row.uid !== ctx.uid && Number.isFinite(stamp(row.createdAt)) &&
    stamp(row.createdAt) > (stamp(ctx.readAt) || 0)).length;
  nav();
}
async function markChat() {
  if (readPending || !unread) return;
  const session = ctx.session;
  readPending = true;
  const result = await ctx.run(() => fs.setDoc(ctx.doc('royalProfiles',ctx.uid,'state','chat'),{readAt:fs.serverTimestamp()}));
  if (session === ctx.session) {
    readPending = false;
    if (result && page === 'chat' && unread) redrawUnread();
  }
}
function show(next) {
  if (!ctx.uid) return;
  ctx.viewSession++;
  ctx.viewStops.splice(0).forEach(stop => stop());
  updateHome = updateQuestions = updateChat = () => {};
  page = next;
  nav();
  const box = $('view');
  box.replaceChildren(node('h2',sections[next],{id:'view-title'}));
  if (next === 'home') dashboard(box);
  if (next === 'questions') questionView(box);
  if (next === 'chat') {
    updateChat = openChat(box,ctx,id => {
      if (questionById.has(id)) { selectedId = id; show('questions'); }
    });
    void markChat();
  }
  if (next === 'album') openAlbum(box,ctx);
  if (next === 'games') openGames(box,ctx);
  if (next === 'journal') {
    const tabs = select({...Object.fromEntries(Object.entries(journal).map(([key,val])=>[key,val.title])),capsules:'كبسولات الزمن'},
      {ariaLabel:'قسم حياتنا',value:journalSection});
    tabs.value = journalSection;
    tabs.onchange = () => { journalSection = tabs.value; show('journal'); };
    const child = group('stack');
    box.append(group('stack',tabs,child));
    if (journalSection === 'capsules') openCapsules(child,ctx);
    else openJournal(child,ctx,journalSection);
  }
  if (next === 'backup') box.append(node('p','احفظ ملف JSON خاصًا بأجوبتك والمحتوى المشترك المتاح لحسابك. يحتوي الملف على بيانات شخصية.'),button('تنزيل نسخة احتياطية',async event => {
    event.currentTarget.disabled = true;
    const control = event.currentTarget;
    try { await ctx.run(() => exportData(ctx),'تم تجهيز النسخة الاحتياطية.'); }
    finally { control.disabled = false; }
  }));
}

function preferenceButton(title,key) {
  const control = button(title,()=>{
    const enabled = document.body.classList.toggle(key);
    try { localStorage.setItem(key,enabled?'1':'0'); } catch { /* Apply to this visit. */ }
    control.setAttribute('aria-pressed',String(enabled));
  });
  control.setAttribute('aria-pressed',String(document.body.classList.contains(key)));
  return control;
}
for (const key of ['light','no-motion']) {
  try { document.body.classList.toggle(key,localStorage.getItem(key)==='1'); } catch { /* Use defaults. */ }
}

function dashboard(box) {
  const countdown = node('strong');
  const update = () => {
    const ms = Date.parse('2026-12-12T00:00:00+03:00') - Date.now();
    countdown.textContent = ms <= 0 ? 'حلّ يوم زفافنا ♡' :
      `${Math.floor(ms/86400000)} يوم · ${Math.floor(ms/3600000)%24} ساعة · ${Math.floor(ms/60000)%60} دقيقة`;
  };
  update();
  const timer = setInterval(update,1000);
  ctx.viewStops.push(() => clearInterval(timer));
  const stats = group('grid'), recent = group('stack');
  box.append(group('card stat',node('small','زفافنا · ١٢ ديسمبر ٢٠٢٦'),countdown),
    node('h3','إنجازاتنا'),stats,node('h3','آخر الأنشطة'),recent,
    group('bar',preferenceButton('المظهر الفاتح','light'),preferenceButton('تقليل الحركة','no-motion')));
  const tile = (title,value) => group('card stat',node('small',title),node('strong',value));
  updateHome = () => {
    const total = ctx.answers.size, points = total*10, level = 1+Math.floor(total/10);
    stats.replaceChildren(tile('تساؤلاتي المجابة',total),tile('نقاطي',points),tile('مستواي',level),
      tile(`تقدم ${names[ids.indexOf(ctx.other)]}`,ctx.progress.get(ctx.other) ?? 'بانتظار المزامنة'),tile('المفضلة',ctx.favorites.size),tile('الأوسمة',[total>=1?'أول إجابة':null,total>=10?'عشر لحظات':null,total>=50?'خمسون إجابة':null].filter(Boolean).join(' · ') || 'أجب لفتح أول وسام'));
    const items = [
      ...[...ctx.answers.values()].map(data=>({title:'إجابة على تساؤل',at:data.updatedAt})),
      ...[...ctx.messages.values()].map(data=>({title:`رسالة من ${data.name}`,at:data.createdAt}))
    ].filter(item=>Number.isFinite(stamp(item.at))).sort((a,b)=>stamp(b.at)-stamp(a.at)).slice(0,5);
    recent.replaceChildren(...(items.length ? items.map(item=>group('card',node('span',item.title),node('p',time(item.at),{className:'muted'}))) : [node('p','ستظهر أنشطتنا هنا.')]));
  };
  updateHome();
}

function questionView(box) {
  const category = select({...categories,favorites:'المفضلة'},{ariaLabel:'تصنيف التساؤلات'});
  category.value = questionById.get(selectedId).category;
  const question = node('h3'), progress = node('progress',null,{max:1000}), progressText = node('small');
  const answer = node('textarea',null,{maxLength:4000,required:true});
  const partner = node('p'), position = node('small'), reactions = group('bar');
  const save = button('حفظ إجابتي',async () => {
    const item = questionById.get(selectedId), value = answer.value.trim();
    if (!value) return ctx.notice('اكتب إجابة أولًا.');
    save.disabled = true;
    try {
      await ctx.run(() => fs.setDoc(ctx.doc('answers',ctx.uid,'questions',item.id),{
        answer:value,question:item.text,updatedAt:fs.serverTimestamp()
      }),'تم حفظ إجابتك.');
    } finally { save.disabled = false; }
  },{className:'primary'});
  let unsubscribe, watching, dirty = false, partnerAnswer, reactionStops = [];
  const reactionValues = new Map();
  ctx.viewStops.push(() => {unsubscribe?.(); reactionStops.forEach(stop=>stop());});
  const favorite = button('المفضلة',() => {
    const ref = ctx.doc('royalProfiles',ctx.uid,'favorites',selectedId);
    void ctx.run(() => ctx.favorites.has(selectedId)
      ? fs.deleteDoc(ref) : fs.setDoc(ref,{savedAt:fs.serverTimestamp()}));
  });
  const share = button('مشاركة التساؤل', () => {
    const item = questionById.get(selectedId);
    void ctx.run(() => sendChat(ctx,item.text,'',item.id),'تمت المشاركة في المحادثة.');
  });
  const shareAnswer = button('مشاركة إجابتي', () => {
    const item = questionById.get(selectedId), own = ctx.answers.get(item.id)?.answer;
    if (own && partnerAnswer) void ctx.run(() => sendChat(ctx,`${item.text}\n${own}`,'',item.id),'تمت المشاركة في المحادثة.');
  });
  const pool = () => questions.filter(item => category.value === 'favorites' ? ctx.favorites.has(item.id) : item.category === category.value);
  const controls = group('bar',button('السابق',()=>cycle(-1)),button('التالي',()=>cycle(1)),favorite,share,shareAnswer);
  const editor = group('stack',position,question,controls,label('إجابتي',answer),save,partner,reactions);
  box.append(group('stack',progressText,progress,group('bar',button('تساؤل اليوم',() => {
    const day = Date.parse(dateKey())/86400000;
    choose(questions[day % questions.length],true);
  }),button('تساؤل عشوائي',() => {
    const random = questions.filter(q => q.id !== selectedId);
    choose(random[Math.floor(Math.random()*random.length)],true);
  })),category,editor,node('p','لا توجد تساؤلات محفوظة في المفضلة.',{id:'empty-favorites',hidden:true})));
  function choose(item, changeCategory = false) {
    if (!item) return updateQuestions();
    if (changeCategory) category.value = item.category;
    selectedId = item.id;
    dirty = false;
    updateQuestions();
  }
  function cycle(direction) {
    const list = pool();
    const i = list.findIndex(q => q.id === selectedId);
    choose(list[(i + direction + list.length) % list.length]);
  }
  category.onchange = () => choose(pool()[0]);
  answer.oninput = () => { dirty = true; };
  updateQuestions = () => {
    const list = pool();
    if (list.length && !list.some(q=>q.id===selectedId)) { selectedId=list[0].id; dirty=false; }
    editor.hidden = !list.length;
    $('empty-favorites').hidden = !!list.length;
    progress.value = questions.filter(q=>ctx.answers.has(q.id)).length;
    progressText.textContent = `${progress.value} / 1000 من التساؤلات`;
    const item = questionById.get(selectedId), own = ctx.answers.get(item.id);
    question.textContent = item.text;
    position.textContent = `${list.findIndex(q=>q.id===item.id)+1} / ${list.length}`;
    favorite.setAttribute('aria-pressed',String(ctx.favorites.has(item.id)));
    if (!dirty || own?.answer === answer.value.trim()) { answer.value = own?.answer || ''; dirty = false; }
    const target = list.length && own && !own.pending ? item.id : null;
    if (target !== watching) {
      unsubscribe?.();
      watching = target;
      partnerAnswer = '';
      reactionStops.splice(0).forEach(stop=>stop());
      reactionValues.clear();
      if (target) unsubscribe = ctx.listen(ctx.doc('answers',ctx.other,'questions',target), snap => {
        if (target !== watching) return;
        partnerAnswer = snap.data()?.answer || '';
        if (partnerAnswer && !reactionStops.length) {
          reactionStops = ids.map(uid=>ctx.listen(ctx.doc('royalAnswerReactions',target,'by',uid),value=>{
            if (target !== watching) return;
            reactionValues.set(uid,value.data()?.emoji);
            renderReactions(target);
          }));
        }
        updateQuestions();
      });
    }
    renderReactions(item.id);
    shareAnswer.hidden = !partnerAnswer;
    partner.textContent = partnerAnswer ? `${names[ids.indexOf(ctx.other)]}\n${partnerAnswer}` :
      'تظهر الإجابتان بعد أن يجيب كل منكما.';
  };
  function renderReactions(id) {
    reactions.replaceChildren();
    if (!partnerAnswer) return;
    const own = reactionValues.get(ctx.uid), theirs = reactionValues.get(ctx.other);
    for (const emoji of ['❤️','😍','🤝','🥰']) {
      const control = button(emoji,()=>{
        const ref = ctx.doc('royalAnswerReactions',id,'by',ctx.uid);
        return ctx.run(()=>own===emoji?fs.deleteDoc(ref):fs.setDoc(ref,{emoji}));
      },{ariaLabel:`تفاعل ${emoji}`});
      control.setAttribute('aria-pressed',String(own===emoji));
      reactions.append(control);
    }
    if (theirs) reactions.append(node('small',`تفاعل ${names[ids.indexOf(ctx.other)]}: ${theirs}`));
  }
  updateQuestions();
}

$('login').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget, button = form.querySelector('button');
  const data = new FormData(form);
  button.disabled = true;
  try { await ctx.run(() => signInWithEmailAndPassword(auth,String(data.get('email')).trim(),data.get('password'))); }
  finally { form.elements.password.value = ''; button.disabled = false; }
};
$('logout').onclick = () => ctx.run(() => signOut(auth));
$('close-photo').onclick = () => $('photo-view').close();
$('photo-view').addEventListener('close', () => {
  $('photo-view').querySelector('img').removeAttribute('src');
  $('photo-view').querySelector('p').textContent = '';
});

onAuthStateChanged(auth,user => {
  ctx.session++;
  ctx.viewStops.splice(0).forEach(stop=>stop());
  ctx.stops.splice(0).forEach(stop=>stop());
  ctx.answers.clear();
  ctx.progress.clear();
  ctx.favorites.clear();
  ctx.messages.clear();
  ctx.readAt = null;
  ctx.chatCursor = null;
  ctx.chatInitialized = false;
  readPending = false;
  unread = 0;
  selectedId = questions[0].id;
  journalSection = 'diary';
  $('view').replaceChildren();
  if ($('photo-view').open) $('photo-view').close();
  ctx.uid = ids.includes(user?.uid) ? user.uid : null;
  $('app').hidden = $('logout').hidden = !ctx.uid;
  $('login').hidden = !!ctx.uid;
  if (!ctx.uid) {
    ctx.notice(user ? 'الحساب غير مصرح له بالدخول.' : '');
    if (user) void ctx.run(() => signOut(auth),'الحساب غير مصرح له بالدخول.');
    return;
  }
  ctx.other = ids.find(uid=>uid!==ctx.uid);
  ctx.notice(`أهلًا ${names[ids.indexOf(ctx.uid)]} ♡`);
  show('home');
  const session = ctx.session;
  let serverTotal, storedTotal, progressReady = false, reportedTotal;
  const progressRef = ctx.doc('royalProfiles',ctx.uid,'state','progress');
  function syncProgress() {
    if (!progressReady || serverTotal===undefined || storedTotal===serverTotal || reportedTotal===serverTotal) return;
    const total=serverTotal;
    reportedTotal=total;
    fs.setDoc(progressRef,{total}).catch(()=>{
      if (session===ctx.session && reportedTotal===total) reportedTotal=undefined;
    });
  }
  ctx.listen(progressRef,snap=>{
    if (snap.metadata.fromCache) return;
    storedTotal=snap.data()?.total;
    progressReady=true;
    syncProgress();
  },false,true);
  ctx.listen(ctx.doc('royalProfiles',ctx.other,'state','progress'),snap=>{
    const value=snap.data()?.total;
    if (Number.isInteger(value)) ctx.progress.set(ctx.other,value);
    updateHome();
  },false);
  ctx.stops.push(fs.onSnapshot(fs.query(ctx.col('answers',ctx.uid,'questions'),fs.orderBy('question')),{includeMetadataChanges:true},snap=>{
    if (session !== ctx.session) return;
    ctx.answers = new Map(snap.docs.filter(doc=>questionById.has(doc.id)).map(doc => [doc.id,{...doc.data(),pending:doc.metadata.hasPendingWrites}]));
    if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
      serverTotal=ctx.answers.size;
      syncProgress();
    }
    updateHome(); updateQuestions();
  },error=>{ if (session === ctx.session) void ctx.run(()=>Promise.reject(error)); }));
  ctx.listen(ctx.col('royalProfiles',ctx.uid,'favorites'),snap=>{
    ctx.favorites = new Set(snap.docs.map(doc=>doc.id));
    updateHome(); updateQuestions();
  },false);
  ctx.listen(ctx.doc('royalProfiles',ctx.uid,'state','chat'),snap=>{
    ctx.readAt = snap.data({serverTimestamps:'estimate'})?.readAt;
    redrawUnread();
  },false);
  ctx.listen(fs.query(ctx.col('royalChat'),fs.orderBy('createdAt','desc'),fs.limit(30)),snap=>{
    const incoming = [];
    for (const doc of snap.docs) {
      const row = chatRow(doc,ctx);
      if (!ctx.messages.has(doc.id) && ctx.chatInitialized && !doc.metadata.hasPendingWrites && row.uid !== ctx.uid) incoming.push(row);
      ctx.messages.set(doc.id,row);
    }
    if (!ctx.chatInitialized && !snap.metadata.fromCache) {
      ctx.chatCursor = snap.docs.at(-1) || null;
      ctx.chatHasMore = snap.size === 30;
      ctx.chatInitialized = true;
    }
    redrawUnread(); updateHome(); updateChat();
    if (incoming.length && page !== 'chat') ctx.notice(`رسالة جديدة من ${incoming.at(-1).name}`);
    if (page === 'chat') void markChat();
  },false,true);
});

if ('serviceWorker' in navigator && !new URLSearchParams(location.search).has('emulator')) {
  navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
