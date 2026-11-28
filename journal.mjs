import {node,button,group,label,form,select,dateKey,stamp,time} from './ui.mjs';
import {questions} from './questions.mjs';

const questionIds = new Set(questions.map(item=>item.id));

export const journal = {
  diary:{title:'يومياتنا',name:'عنوان اليوم',body:'ما الذي حدث اليوم؟'},
  letters:{title:'رسائل الحب',name:'عنوان الرسالة',body:'رسالتك'},
  mood:{title:'مزاجنا',choices:['سعيد','هادئ','متحمس','متعب','قلق','حزين'],name:'كيف تشعر؟',body:'ملاحظة اختيارية'},
  calendar:{title:'تقويمنا',name:'اسم الموعد',body:'تفاصيل الموعد'},
  goals:{title:'أهدافنا المستقبلية',name:'الهدف',body:'الخطوة الأولى',check:true},
  travel:{title:'وجهات نتمناها',name:'الوجهة',body:'ما الذي نريد تجربته؟'},
  songs:{title:'أغانينا المفضلة',name:'اسم الأغنية',body:'الفنان أو ذكرى الأغنية'},
  timeline:{title:'خط علاقتنا الزمني',name:'اسم اللحظة',body:'تفاصيل الذكرى'},
  gifts:{title:'هدايا افتراضية',choices:['🌹 وردة','💌 بطاقة','☕ قهوة','🎁 مفاجأة','👑 تاج'],name:'اختيار الهدية',body:'إهداء اختياري'},
  dreams:{title:'خطط الرحلات',name:'عنوان الرحلة',body:'الأنشطة والخطة',check:true}
};
function calendar(box,ctx,dateInput) {
  const {fs} = ctx;
  const days = group('calendar-grid'), monthLabel = node('h3'), agenda = group('stack');
  const dayDetails = group('stack');
  const weekdays = ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'];
  let month = new Date(dateKey().slice(0,7)+'-01T12:00:00Z'), selected = dateKey(), stop;
  const dateOf = (date,day) => `${date.toISOString().slice(0,7)}-${String(day).padStart(2,'0')}`;
  const move = direction => {
    month = new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+direction,1,12));
    selected = dateOf(month,1);
    show();
  };
  box.append(group('stack',group('bar',button('الشهر السابق',()=>move(-1)),monthLabel,
    button('الشهر التالي',()=>move(1))),days,dayDetails,agenda));
  ctx.viewStops.push(()=>stop?.());
  function show() {
    const after = new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,1,12));
    monthLabel.textContent = new Intl.DateTimeFormat('ar-SA',{month:'long',year:'numeric',calendar:'gregory',timeZone:'UTC'}).format(month);
    function render(rows) {
      const length = new Date(after.getTime()-86400000).getUTCDate();
      days.replaceChildren(...weekdays.map(day=>node('small',day.slice(0,3),{title:day})),
        ...Array.from({length:month.getUTCDay()},()=>node('span')),
        ...Array.from({length},(_,i)=>{
          const value = dateOf(month,i+1);
          const eventful = value==='2026-12-12' || rows.some(row=>row.date===value);
          const el = button(`${i+1}${eventful?' •':''}`,()=>{selected=value;dateInput.value=value;render(rows);},{ariaLabel:value});
          el.setAttribute('aria-pressed',String(value===selected));
          return el;
        }));
      const items = rows.filter(row=>row.date===selected).map(row=>node('p',row.title));
      if (selected==='2026-12-12') items.unshift(node('p','يوم زفافنا ♡'));
      dayDetails.replaceChildren(node('strong',selected),...(items.length ? items : [node('p','لا مواعيد لهذا اليوم.')]));
    }
    render([]);
    stop?.();
    stop=ctx.listen(fs.query(ctx.col('royalJournal','calendar','entries'),fs.where('date','>=',dateOf(month,1)),
      fs.where('date','<',dateOf(after,1)),fs.orderBy('date'),fs.limit(100)),snap=>{
      render(snap.docs.map(doc=>doc.data()));
      agenda.replaceChildren(...(snap.size===100 ? [node('small','تعرض الشبكة أول ١٠٠ موعد لهذا الشهر. تظهر بقية المواعيد في السجل أدناه.')] : []));
    });
  }
  show();
}

export function openJournal(box,ctx,key) {
  const {fs} = ctx, config = journal[key], collection = ctx.col('royalJournal',key,'entries');
  const title = config.choices ? select(Object.fromEntries(config.choices.map(v=>[v,v])),{name:'title'}) :
    node('input',null,{name:'title',required:true,maxLength:120});
  const dateInput = node('input',null,{type:'date',name:'date',required:true,defaultValue:dateKey()});
  const editor = form(async data=>{
    const value = String(data.get('title')).trim();
    if (!value) return ctx.notice('أضف عنوانًا.');
    if (await ctx.run(()=>fs.addDoc(collection,{uid:ctx.uid,createdAt:fs.serverTimestamp(),title:value,
      body:String(data.get('body')).trim(),date:data.get('date'),done:false}),'تم الحفظ.')) editor.reset();
  },label(config.name,title),label(config.body,node('textarea',null,{name:'body',maxLength:4000})),
  label('التاريخ',dateInput));
  if (key==='calendar') calendar(box,ctx,dateInput);

  const entries = group('stack'), active = ctx.activeView(), history = new Map();
  let cursor, head = [], more;
  const sortField = ['calendar','timeline'].includes(key) ? 'date' : 'createdAt';
  const order = fs.orderBy(sortField,'desc');
  const next = button('عرض المزيد',async()=>{
    next.disabled = true;
    const snap = await ctx.run(()=>fs.getDocs(fs.query(collection,order,fs.startAfter(cursor),fs.limit(20))));
    if (!active()) return;
    if (snap) {
      snap.docs.forEach(doc=>history.set(doc.id,doc));
      cursor = snap.docs.at(-1) || cursor; more = snap.size === 20;
    }
    render();
  },{disabled:true});
  function render() {
    next.disabled = !more;
    const rows = new Map(history);
    head.forEach(doc=>rows.set(doc.id,doc));
    entries.replaceChildren(...[...rows.values()].sort((a,b)=>{
      const av = a.data()[sortField], bv = b.data()[sortField];
      return sortField === 'date' ? bv.localeCompare(av) : stamp(bv)-stamp(av);
    }).map(doc=>{
      const data = doc.data(), owner = ctx.names[ctx.ids.indexOf(data.uid)] || '';
      const card = group('card',node('h3',data.title),node('small',`${data.date} · ${owner}`),node('p',data.body,{dir:'auto'}));
      if (config.check) card.append(button(data.done?'إعادة فتح الهدف':'إتمام الهدف',
        async()=>{
          if (await ctx.run(()=>fs.updateDoc(doc.ref,{done:!data.done})) && active() && history.has(doc.id)) {
            const latest = await ctx.run(()=>fs.getDoc(doc.ref));
            if (active() && latest?.exists()) { history.set(doc.id,latest);render(); }
          }
        }));
      if (data.uid === ctx.uid) card.append(button('حذف',async()=>{
        if (confirm('حذف هذا السجل؟') && await ctx.run(()=>fs.deleteDoc(doc.ref))) {
          history.delete(doc.id); head = head.filter(item=>item.id!==doc.id); render();
        }
      }));
      return card;
    }));
    if (!rows.size) entries.append(node('p','لا توجد سجلات في هذا القسم.'));
  }
  box.append(editor,entries,next);
  ctx.listen(fs.query(collection,order,fs.limit(20)),snap=>{
    if (!cursor && !snap.metadata.fromCache) { cursor = snap.docs.at(-1); more = snap.size === 20; }
    head = snap.docs; render();
  });
}

export function openCapsules(box,ctx) {
  const {fs} = ctx, collection = ctx.col('royalCapsules'), items = group('stack');
  const editor = form(async data=>{
    const title = String(data.get('title')).trim(), body = String(data.get('body')).trim();
    const when = Date.parse(data.get('date') + 'T00:00:00+03:00');
    if (!title || !body || !Number.isFinite(when) || when <= Date.now()) return ctx.notice('أضف عنوانًا ورسالة واختر يومًا في المستقبل.');
    if (await ctx.run(async()=>{
      const uid = ctx.uid, ref = fs.doc(collection), unlockAt = fs.Timestamp.fromMillis(when);
      const batch = fs.writeBatch(ref.firestore);
      batch.set(ref,{uid,title,unlockAt,createdAt:fs.serverTimestamp()});
      batch.set(ctx.doc('royalCapsuleContent',ref.id),{uid,unlockAt,body});
      await batch.commit();
    },'تم إغلاق كبسولة الزمن.')) editor.reset();
  },label('عنوان الكبسولة',node('input',null,{name:'title',required:true,maxLength:120})),
  label('رسالتك',node('textarea',null,{name:'body',required:true,maxLength:4000})),
  label('تاريخ الفتح',node('input',null,{name:'date',type:'date',required:true})));
  let cursor, history = new Map(), head = [], more;
  const active = ctx.activeView(), order = fs.orderBy('unlockAt','desc');
  const next = button('عرض المزيد',async()=>{
    next.disabled = true;
    const snap = await ctx.run(()=>fs.getDocs(fs.query(collection,order,fs.startAfter(cursor),fs.limit(20))));
    if (!active()) return;
    if (snap) {
      snap.docs.forEach(doc=>history.set(doc.id,doc));
      cursor = snap.docs.at(-1) || cursor; more = snap.size === 20;
    }
    render();
  },{disabled:true});
  function render() {
    next.disabled = !more;
    const rows = new Map(head.map(doc=>[doc.id,doc]));
    history.forEach((doc,id)=>rows.set(id,doc));
    items.replaceChildren(...[...rows.values()].map(doc=>{
      const data = doc.data(), body = node('p');
      return group('card',node('h3',data.title),node('p',`موعد الفتح: ${time(data.unlockAt)}`),
        button('فتح الكبسولة',async()=>{
          if (stamp(data.unlockAt) > Date.now()) return ctx.notice('لم يحن موعد فتح هذه الكبسولة.');
          const result = await ctx.run(()=>fs.getDocFromServer(ctx.doc('royalCapsuleContent',doc.id)));
          if (result && active()) body.textContent = result.data()?.body || '';
        }),body);
    }));
    if (!rows.size) items.append(node('p','لا توجد كبسولات بعد.'));
  }
  box.append(editor,items,next);
  ctx.listen(fs.query(collection,order,fs.limit(20)),snap=>{
    if (!cursor && !snap.metadata.fromCache) { cursor = snap.docs.at(-1); more = snap.size === 20; }
    head = snap.docs; render();
  });
}

export async function exportData(ctx) {
  const {fs} = ctx, uid = ctx.uid, session = ctx.session;
  const collections = [
    ['answers',ctx.col('answers',uid,'questions')],['favorites',ctx.col('royalProfiles',uid,'favorites')],
    ['dailyChallenges',ctx.col('royalProfiles',uid,'daily')],
    ['chat',ctx.col('royalChat')],['album',ctx.col('royalAlbum')],['capsules',ctx.col('royalCapsules')],
    ...Object.keys(journal).map(key=>[key,ctx.col('royalJournal',key,'entries')])
  ];
  const data = {version:2,exportedAt:new Date().toISOString()};
  const checkSession = () => {
    if (ctx.session !== session) throw new Error('Session changed');
  };
  for (const [key,ref] of collections) {
    data[key] = [];
    let cursor;
    for (;;) {
      checkSession();
      const page = await fs.getDocsFromServer(fs.query(ref,fs.orderBy(fs.documentId()),
        ...(cursor?[fs.startAfter(cursor)]:[]),fs.limit(key==='album'?12:100)));
      data[key].push(...page.docs.map(doc=>({id:doc.id,data:doc.data()})));
      if (page.size < (key==='album'?12:100)) break;
      cursor = page.docs.at(-1);
    }
  }
  data.partnerAnswers = [];
  data.answerReactions = [];
  data.compatibility = [];
  data.capsuleContent = [];
  for (const {id:key} of data.answers) {
    if (!questionIds.has(key)) continue;
    checkSession();
    const other = ctx.other;
    const doc = await fs.getDocFromServer(ctx.doc('answers',other,'questions',key));
    if (!doc.exists()) continue;
    data.partnerAnswers.push({id:doc.id,data:doc.data()});
    for (const author of [uid,other]) {
      checkSession();
      const value = await fs.getDocFromServer(ctx.doc('royalAnswerReactions',key,'by',author));
      if (value.exists()) data.answerReactions.push({questionId:key,uid:author,data:value.data()});
    }
  }
  for (let i=0;i<5;i++) {
    checkSession();
    const key=String(i), other=ctx.other;
    const own=await fs.getDocFromServer(ctx.doc('royalCompatibility',key,'choices',uid));
    if (!own.exists()) continue;
    data.compatibility.push({round:i,uid,data:own.data()});
    checkSession();
    const theirs=await fs.getDocFromServer(ctx.doc('royalCompatibility',key,'choices',other));
    if (theirs.exists()) data.compatibility.push({round:i,uid:other,data:theirs.data()});
  }
  for (const {id,data:meta} of data.capsules) {
    checkSession();
    if (stamp(meta.unlockAt) > Date.now()) continue;
    const doc = await fs.getDocFromServer(ctx.doc('royalCapsuleContent',id));
    if (doc.exists()) data.capsuleContent.push({id:doc.id,data:doc.data()});
  }
  checkSession();
  const blob = new Blob([JSON.stringify(data,null,2)],{type:'application/json'});
  const url = URL.createObjectURL(blob);
  const link = node('a',null,{href:url,download:`ar-royal-${dateKey()}.json`});
  document.body.append(link); link.click(); link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
