import {$,node,button,group,label,form,dateKey,stamp,time} from './ui.mjs';

const emoji = ['❤️','😂','🥰','✨','👍'];
const photoPattern = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
const oldPhotoPattern = /^data:image\/(?:jpeg|png|webp|gif);base64,[A-Za-z0-9+/]+=*$/;
const owner = data => data.uid ?? data.ownerUid ?? data.userId;
const error = publicMessage => Object.assign(new Error(publicMessage),{publicMessage});
export function chatRow(doc,ctx) {
  const data = doc.data({serverTimestamps:'estimate'}), uid = data.uid ?? data.senderUid ?? data.senderId;
  return {...data,id:doc.id,uid,name:ctx.names[ctx.ids.indexOf(uid)] || data.senderName || data.name || 'رسالة محفوظة',
    text:String(data.text ?? data.message ?? ''),createdAt:data.createdAt ?? data.timestamp};
}
export async function sendChat(ctx,text,replyTo = '',questionId = '',image) {
  const value = text.trim();
  if ((!value && !image) || value.length > 5000) throw error('أضف صورة أو اكتب رسالة من ١ إلى ٥٠٠٠ حرف.');
  await ctx.fs.addDoc(ctx.col('royalChat'),{uid:ctx.uid,createdAt:ctx.fs.serverTimestamp(),text:value,replyTo,questionId,...(image?{image}:{})});
}
function imageButton(src,caption = 'صورة مشتركة') {
  if (typeof src !== 'string' || src.length > 1000000 || !oldPhotoPattern.test(src)) return null;
  const open = button('',()=>{
    const dialog = $('photo-view'), image = dialog.querySelector('img');
    image.src = src; image.alt = caption;
    dialog.querySelector('p').textContent = caption;
    dialog.showModal();
  },{ariaLabel:'عرض الصورة بالحجم الكامل',className:'image-button'});
  open.append(node('img',null,{src,loading:'lazy',alt:caption}));
  return open;
}
function linkedText(text) {
  const paragraph = node('p',null,{dir:'auto'});
  for (const part of text.split(/(https?:\/\/[^\s<>]+)/gi)) {
    if (/^https?:\/\//i.test(part)) {
      try {
        const url = new URL(part);
        paragraph.append(node('a',part,{href:url.href,target:'_blank',rel:'noopener noreferrer'}));
        continue;
      } catch { /* Display invalid URLs as text. */ }
    }
    paragraph.append(document.createTextNode(part));
  }
  return paragraph;
}
export function openChat(box,ctx,openQuestion) {
  const {fs} = ctx, active = ctx.activeView(), historical = new Map();
  let cursor, hasMore, legacyCursor, legacyMore = true, reply, searchRun = 0;
  const searchResults = new Map();
  const searchState = node('small',null,{role:'status'});
  const list = group('messages'), replyBar = group('bar');
  const search = node('input',null,{type:'search',ariaLabel:'بحث في الرسائل المحمّلة',placeholder:'بحث في الرسائل المحمّلة'});
  const input = node('textarea',null,{name:'text',maxLength:4000});
  const composer = form(async data => {
    const replyTo = reply?.id;
    if (await ctx.run(async()=>{
      const session = ctx.session, photo = data.get('photo');
      const image = photo?.size ? await compress(photo) : undefined;
      if (ctx.session !== session) return false;
      await sendChat(ctx,data.get('text'),replyTo,'',image);
    })) {
      composer.reset(); setReply(null);
    }
  },replyBar,label('رسالتك',input),
  label('إرفاق صورة',node('input',null,{type:'file',name:'photo',accept:'image/*'})));
  composer.querySelector('button[type=submit],button:last-child').textContent = 'إرسال';
  function setReply(row) {
    reply = row;
    replyBar.replaceChildren();
    if (row) {
      replyBar.append(node('small',`رد على ${row.name}: ${(row.text || (row.image?'صورة':'')).slice(0,100)}`),button('إلغاء الرد',()=>setReply(null)));
      input.focus();
    }
  }
  const older = button('تحميل رسائل أقدم',async () => {
    if (!cursor || !hasMore) return;
    older.disabled = true;
    const result = await ctx.run(()=>fs.getDocs(fs.query(ctx.col('royalChat'),fs.orderBy('createdAt','desc'),fs.startAfter(cursor),fs.limit(30))));
    if (!active()) return;
    if (result) {
      result.docs.forEach(doc=>historical.set(doc.id,chatRow(doc,ctx)));
      cursor = result.docs.at(-1) || cursor;
      hasMore = result.size === 30;
    }
    render();
  });
  const legacy = button('تحميل دفعة من الأرشيف',async () => {
    legacy.disabled = true;
    const clauses = [fs.orderBy(fs.documentId()),...(legacyCursor?[fs.startAfter(legacyCursor)]:[]),fs.limit(30)];
    const result = await ctx.run(()=>fs.getDocs(fs.query(ctx.col('royalChat'),...clauses)));
    if (!active()) return;
    if (result) {
      result.docs.forEach(doc=>historical.set(doc.id,chatRow(doc,ctx)));
      legacyCursor = result.docs.at(-1) || legacyCursor;
      legacyMore = result.size === 30;
    }
    render();
  });
  const termOf = () => search.value.trim().toLocaleLowerCase('ar');
  const matches = (row,term) => `${row.text} ${row.name} ${row.context || ''}`.toLocaleLowerCase('ar').includes(term);
  const scan = button('بحث في السجل بالكامل',async()=>{
    const term = termOf();
    if (!term) return;
    const run = ++searchRun, size = 30;
    scan.disabled = true;
    searchState.textContent = 'جاري البحث في السجل…';
    let position;
    for (;;) {
      const clauses = [fs.orderBy(fs.documentId()),...(position?[fs.startAfter(position)]:[]),fs.limit(size)];
      const snap = await ctx.run(()=>fs.getDocsFromServer(fs.query(ctx.col('royalChat'),...clauses)));
      if (!active() || run !== searchRun) return;
      if (!snap) {
        searchState.textContent = 'تعذر إكمال البحث.';
        break;
      }
      for (const doc of snap.docs) {
        const row = chatRow(doc,ctx);
        if (matches(row,term)) searchResults.set(doc.id,row);
      }
      render();
      if (snap.size < size) {
        searchState.textContent = `اكتمل البحث · ${searchResults.size} نتيجة`;
        break;
      }
      position = snap.docs.at(-1);
    }
    scan.disabled = false;
  },{hidden:true});
  function render() {
    if (hasMore === undefined && ctx.chatInitialized) { cursor = ctx.chatCursor; hasMore = ctx.chatHasMore; }
    older.disabled = !hasMore; legacy.disabled = !legacyMore;
    const all = new Map([...searchResults,...historical,...ctx.messages]);
    const term = termOf();
    const rows = [...all.values()].filter(row=>matches(row,term))
      .sort((a,b)=>(stamp(a.createdAt)||0)-(stamp(b.createdAt)||0)||a.id.localeCompare(b.id));
    const bottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    list.replaceChildren(...rows.map(row=>{
      const original = all.get(row.replyTo);
      const quote = row.replyTo && !original ? button('عرض الرسالة الأصلية',async()=>{
        const originalRef = ctx.doc('royalChat',row.replyTo);
        const snap = await ctx.run(()=>fs.getDoc(originalRef));
        if (active() && snap?.exists()) {historical.set(snap.id,chatRow(snap,ctx));render();}
        else if (active() && snap) ctx.notice('الرسالة الأصلية غير متاحة.');
      }) : original ? node('small',`${original.name}: ${original.text.slice(0,100)}`) : '';
      const reactions = emoji.map(value=>{
        const count = Object.values(row.reactions || {}).filter(item=>item===value).length;
        const control = button(count ? `${value} ${count}` : value,()=>{
          const path = new fs.FieldPath('reactions',ctx.uid);
          const ref = ctx.doc('royalChat',row.id);
          void ctx.run(async()=>{
            await fs.updateDoc(ref,path,row.reactions?.[ctx.uid]===value ? fs.deleteField() : value);
            if (active() && !ctx.messages.has(row.id)) {
              const snap = await fs.getDoc(ref);
              if (active()) {historical.set(row.id,chatRow(snap,ctx));render();}
            }
          });
        },{ariaLabel:`تفاعل ${value}`});
        control.setAttribute('aria-pressed',String(row.reactions?.[ctx.uid]===value));
        return control;
      });
      const actions = group('bar',button('رد',()=>setReply(row)),...reactions);
      if (row.questionId) actions.append(button('فتح التساؤل',()=>openQuestion(row.questionId)));
      return group(`card message ${row.uid===ctx.uid?'mine':''}`,node('strong',row.name),node('small',` · ${time(row.createdAt)}`),
        quote,row.context ? node('p',row.context,{className:'muted'}) : '',linkedText(row.text),
        imageButton(row.image) || '',actions);
    }));
    if (!rows.length) list.append(node('p',term?'لا توجد نتائج في الرسائل المحمّلة.':'ابدآ المحادثة برسالة.'));
    if (bottom) list.scrollTop = list.scrollHeight;
  }
  search.oninput = () => {
    searchRun++; searchResults.clear(); searchState.textContent = '';
    scan.disabled = false; scan.hidden = !termOf();
    render();
  };
  box.append(group('stack',search,group('bar',scan,older,legacy),searchState,list,composer));
  render();
  return render;
}

export async function compress(file) {
  if (!file || !/^image\/(jpeg|png|webp|gif|heic|heif)$/.test(file.type) || file.size > 25*1024*1024) {
    throw error('اختر صورة مدعومة بحجم أقل من ٢٥ ميغابايت.');
  }
  const url = URL.createObjectURL(file);
  try {
    const img = node('img',null,{src:url});
    try { await img.decode(); } catch { throw error('تعذر قراءة الصورة. جرّب تصديرها بصيغة JPEG.'); }
    const canvas = node('canvas'), painter = canvas.getContext('2d');
    for (const [side,quality] of [[1080,.76],[900,.66],[720,.6],[550,.52],[400,.45]]) {
      const scale = Math.min(1,side/Math.max(img.naturalWidth,img.naturalHeight));
      canvas.width = Math.max(1,Math.round(img.naturalWidth*scale));
      canvas.height = Math.max(1,Math.round(img.naturalHeight*scale));
      painter.fillStyle = '#fff';
      painter.fillRect(0,0,canvas.width,canvas.height);
      painter.drawImage(img,0,0,canvas.width,canvas.height);
      const encoded = canvas.toDataURL('image/jpeg',quality);
      if (encoded.length <= 240000 && photoPattern.test(encoded)) return encoded;
    }
    throw error('تعذر ضغط هذه الصورة إلى الحجم المسموح.');
  } finally { URL.revokeObjectURL(url); }
}
export function openAlbum(box,ctx) {
  const {fs} = ctx, active = ctx.activeView(), gallery = group('grid gallery');
  const source = ctx.col('royalAlbum'), latest = new Map(), history = new Map();
  const size = 8;
  let cursor, legacyCursor, more, legacyMore = true, loading = false, paged = false;
  const load = button('تحميل صور أقدم',()=>fetchPage(false));
  const archive = button('تحميل دفعة من الأرشيف',()=>fetchPage(true));
  const upload = form(async data=>{
    if (await ctx.run(async()=>{
      const uid = ctx.uid, session = ctx.session;
      const image = await compress(data.get('photo'));
      if (session !== ctx.session) return false;
      await fs.addDoc(source,{image,uid,caption:String(data.get('caption')).trim(),date:data.get('date'),createdAt:fs.serverTimestamp()});
    },'تمت إضافة الصورة.')) upload.reset();
  },label('الصورة',node('input',null,{type:'file',name:'photo',accept:'image/*',required:true})),
  label('وصف الذكرى',node('input',null,{name:'caption',maxLength:500})),
  label('تاريخ الذكرى',node('input',null,{type:'date',name:'date',required:true,defaultValue:dateKey()})));
  box.append(group('stack',upload,group('bar',load,archive),gallery));
  function render() {
    load.disabled = loading || !more;
    archive.disabled = loading || !legacyMore;
    const rows = new Map([...history,...latest]);
    gallery.replaceChildren(...[...rows].sort(([,a],[,b])=>(stamp(b.createdAt)||0)-(stamp(a.createdAt)||0)).map(([id,data])=>{
      const src = data.image ?? data.dataUrl ?? data.imageData ?? data.photo;
      const card = group('card stack');
      card.append(imageButton(src,data.caption || 'صورة من الألبوم') || node('p','صيغة الصورة المحفوظة غير مدعومة.'));
      card.append(node('span',data.caption || ''),node('small',data.date || data.memoryDate || time(data.createdAt)));
      if (owner(data) === ctx.uid) card.append(button('حذف صورتي',async()=>{
        if (confirm('حذف هذه الصورة من الألبوم؟') && await ctx.run(()=>fs.deleteDoc(ctx.doc('royalAlbum',id)),'تم حذف الصورة.')) {
          history.delete(id); latest.delete(id); render();
        }
      }));
      return card;
    }));
    if (!rows.size) gallery.append(node('p','لا صور في هذه الدفعة.'));
  }
  async function fetchPage(legacy) {
    loading = true;
    render();
    const position = legacy ? legacyCursor : cursor;
    const order = legacy ? fs.orderBy(fs.documentId()) : fs.orderBy('createdAt','desc');
    const query = fs.query(source,order,...(position?[fs.startAfter(position)]:[]),fs.limit(size));
    const snap = await ctx.run(()=>fs.getDocs(query));
    if (!active()) return;
    loading = false;
    if (snap) {
      snap.docs.forEach(doc=>history.set(doc.id,doc.data()));
      if (legacy) { legacyCursor = snap.docs.at(-1) || legacyCursor; legacyMore = snap.size===size; }
      else { paged = true; cursor = snap.docs.at(-1) || cursor; more = snap.size===size; }
    }
    render();
  }
  ctx.listen(fs.query(source,fs.orderBy('createdAt','desc'),fs.limit(size)),snap=>{
    latest.clear();
    snap.docs.forEach(doc=>latest.set(doc.id,doc.data({serverTimestamps:'estimate'})));
    if (!paged && !loading && !snap.metadata.fromCache) { cursor = snap.docs.at(-1); more = snap.size===size; }
    render();
  },true,true);
  render();
}
